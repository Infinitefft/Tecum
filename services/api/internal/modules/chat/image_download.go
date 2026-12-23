package chat

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"syscall"
	"time"
)

const maxOriginalBytes = 32 << 20

var errSource = errors.New("invalid image source")

// 校验实际连接地址，避免域名解析结果变化绕过内网限制。
func checkImageAddress(_, address string, _ syscall.RawConn) error {
	target, err := netip.ParseAddrPort(address)
	if err != nil {
		return errSource
	}
	ip := target.Addr().Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || netip.MustParsePrefix("100.64.0.0/10").Contains(ip) || (ip.Is6() && !netip.MustParsePrefix("2000::/3").Contains(ip)) {
		return errSource
	}
	return nil
}

func newImageClient() *http.Client {
	d := net.Dialer{Timeout: 5 * time.Second, Control: checkImageAddress}
	return &http.Client{Timeout: 30 * time.Second, Transport: &http.Transport{
		DialContext: d.DialContext, DisableCompression: true, IdleConnTimeout: 30 * time.Second,
	}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func downloadImage(ctx context.Context, client *http.Client, raw string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, errSource
	}
	u := req.URL
	host := strings.ToLower(u.Hostname())
	if u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") || u.Fragment != "" ||
		!(strings.HasSuffix(host, ".volces.com") || strings.HasSuffix(host, ".volccdn.com") || strings.HasSuffix(host, ".aliyuncs.com") || strings.HasSuffix(host, ".volces.cn")) {
		return nil, errSource
	}
	for attempt := 0; ; attempt++ {
		data, err := fetchOriginal(client, req)
		if err == nil || attempt >= 2 || !errors.Is(err, errTemporarySource) {
			return data, err
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(200 * time.Millisecond << attempt):
		}
	}
}

var errTemporarySource = errors.New("temporary image download failure")

func fetchOriginal(client *http.Client, req *http.Request) ([]byte, error) {
	resp, err := client.Do(req)
	if err != nil {
		var network net.Error
		if errors.As(err, &network) && network.Timeout() {
			return nil, errTemporarySource
		}
		return nil, errSource
	}
	defer resp.Body.Close()
	if resp.StatusCode == 429 || resp.StatusCode >= 500 {
		return nil, errTemporarySource
	}
	if resp.StatusCode != http.StatusOK || resp.ContentLength > maxOriginalBytes {
		return nil, errSource
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxOriginalBytes+1))
	if errors.Is(err, io.ErrUnexpectedEOF) {
		return nil, errTemporarySource
	}
	if err != nil || len(data) == 0 || len(data) > maxOriginalBytes {
		return nil, errSource
	}
	return data, nil
}
