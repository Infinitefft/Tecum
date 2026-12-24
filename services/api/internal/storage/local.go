package storage

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
)

type Store interface {
	FileStore
	SignedURL(context.Context, string) (string, error)
}

type Local struct {
	dir, origin, secret string
	legacy              Store
}

func New(cfg config.Config) (Store, error) {
	var legacy Store
	if cfg.OSS.Enabled() {
		legacy = NewOSSStore(cfg.OSS)
	}
	if cfg.FileDir == "" {
		return legacy, nil
	}
	u, err := url.Parse(cfg.FileOrigin)
	devLoopback := err == nil && cfg.AppEnv == "development" && u.Scheme == "http" && u.Hostname() == "localhost"
	if err != nil || (u.Scheme != "https" && !devLoopback) || u.Hostname() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || cfg.JWTAccessSecret == "" {
		return nil, errors.New("invalid FILE_PUBLIC_ORIGIN or missing signing secret")
	}
	if err = os.MkdirAll(cfg.FileDir, 0700); err != nil {
		return nil, err
	}
	return &Local{cfg.FileDir, cfg.FileOrigin, cfg.JWTAccessSecret, legacy}, nil
}

func validKey(key string) bool {
	return fs.ValidPath(key) && !strings.ContainsAny(key, "\\:\x00") && (strings.HasPrefix(key, "creation/") || strings.HasPrefix(key, "templates/") || strings.HasPrefix(key, "knowledge/"))
}

// OpenLocal 只读本地文件，避免为尚未生成的派生图请求旧 OSS。
func (s *Local) OpenLocal(key string) (*os.File, error) {
	if !validKey(key) {
		return nil, fs.ErrInvalid
	}
	return os.OpenInRoot(s.dir, key)
}

func (s *Local) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	f, err := s.OpenLocal(key)
	if errors.Is(err, fs.ErrNotExist) && s.legacy != nil {
		return s.legacy.Get(ctx, key)
	}
	if err != nil {
		return nil, err
	}
	return f, nil
}

func (s *Local) Delete(ctx context.Context, key string) error {
	if !validKey(key) {
		return fs.ErrInvalid
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	root, err := os.OpenRoot(s.dir)
	if err != nil {
		return err
	}
	defer root.Close()
	err = root.Remove(key)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return err
}

func (s *Local) Put(ctx context.Context, key, _ string, data []byte) error {
	return s.write(ctx, key, bytes.NewReader(data), false)
}

func (s *Local) write(ctx context.Context, key string, src io.Reader, exclusive bool) error {
	if !validKey(key) {
		return fs.ErrInvalid
	}
	root, err := os.OpenRoot(s.dir)
	if err != nil {
		return err
	}
	defer root.Close()
	if err = root.MkdirAll(path.Dir(key), 0700); err != nil {
		return err
	}
	tmp := ".upload-" + rand.Text()
	f, err := root.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer root.Remove(tmp)
	n, err := io.Copy(f, src)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if n == 0 {
		return io.ErrUnexpectedEOF
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	// 迁移期间若应用已写入同名文件，保留应用版本。
	if exclusive {
		return root.Link(tmp, key)
	}
	return root.Rename(tmp, key)
}

// Migrate 只复制缺失的历史文件，保留 OSS 原件。
func (s *Local) Migrate(ctx context.Context, key string, dry bool) (bool, error) {
	f, err := s.OpenLocal(key)
	if err == nil {
		defer f.Close()
		info, e := f.Stat()
		if e != nil {
			return false, e
		}
		if !info.Mode().IsRegular() || info.Size() == 0 {
			return false, fs.ErrInvalid
		}
		return false, nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return false, err
	}
	if dry {
		return true, nil
	}
	if s.legacy == nil {
		return true, errors.New("OSS not configured")
	}
	r, err := s.legacy.Get(ctx, key)
	if err != nil {
		return true, err
	}
	defer r.Close()
	return true, s.write(ctx, key, r, true)
}

const ReferencePath = "/api/reference-image"

func (s *Local) signature(key, expires string) string {
	mac := hmac.New(sha256.New, []byte(s.secret))
	io.WriteString(mac, "tecum-reference-v1\n"+expires+"\n"+key)
	return hex.EncodeToString(mac.Sum(nil))
}

func (s *Local) SignedURL(ctx context.Context, key string) (string, error) {
	if !validKey(key) || strings.HasPrefix(key, "knowledge/") {
		return "", fs.ErrInvalid
	}
	f, err := s.OpenLocal(key)
	if errors.Is(err, fs.ErrNotExist) && s.legacy != nil {
		return s.legacy.SignedURL(ctx, key)
	}
	if err != nil {
		return "", err
	}
	f.Close()
	expires := strconv.FormatInt(time.Now().Add(time.Hour).Unix(), 10)
	return s.origin + ReferencePath + "?key=" + url.QueryEscape(key) + "&expires=" + expires + "&sig=" + s.signature(key, expires), nil
}

func (s *Local) ServeReference(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	key, exp := q.Get("key"), q.Get("expires")
	until, err := strconv.ParseInt(exp, 10, 64)
	if err != nil || until <= time.Now().Unix() || strings.HasPrefix(key, "knowledge/") || !hmac.Equal([]byte(q.Get("sig")), []byte(s.signature(key, exp))) {
		http.NotFound(w, r)
		return
	}
	f, err := s.OpenLocal(key)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, key, time.Time{}, f)
}
