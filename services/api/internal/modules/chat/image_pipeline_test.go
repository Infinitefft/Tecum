package chat

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/auth"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type imageTransport func(*http.Request) (*http.Response, error)

func (f imageTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type testImageStore struct {
	sync.Mutex
	files map[string][]byte
	fail  string
}

func (s *testImageStore) Put(_ context.Context, key, _ string, b []byte) error {
	s.Lock()
	defer s.Unlock()
	if s.fail != "" && strings.HasSuffix(key, s.fail) {
		return errors.New("failed upload")
	}
	s.files[key] = b
	return nil
}
func (s *testImageStore) Get(_ context.Context, key string) (io.ReadCloser, error) {
	b, ok := s.files[key]
	if !ok {
		return nil, errors.New("missing")
	}
	return io.NopCloser(bytes.NewReader(b)), nil
}
func (s *testImageStore) Delete(_ context.Context, key string) error {
	delete(s.files, key)
	return nil
}
func (s *testImageStore) SignedURL(_ context.Context, key string) (string, error) {
	return "https://store.test/" + key, nil
}

func TestImageDownloadRestrictions(t *testing.T) {
	client := &http.Client{Transport: imageTransport(func(*http.Request) (*http.Response, error) { t.Fatal("unsafe URL requested"); return nil, nil })}
	for _, url := range []string{"http://image.volces.com/x", "https://127.0.0.1/x", "https://a.aliyuncs.com.evil.test", "https://a.volces.com:8080/x", "https://u:p@a.volces.com"} {
		if _, err := downloadImage(t.Context(), client, url); err == nil {
			t.Fatal(url)
		}
	}
	for _, address := range []string{"127.0.0.1:443", "[::1]:443", "169.254.169.254:443", "100.100.100.200:443", "10.1.2.3:443"} {
		if checkImageAddress("tcp", address, nil) == nil {
			t.Fatal(address)
		}
	}
}

func TestImageDownloadRetry(t *testing.T) {
	calls := 0
	client := &http.Client{Transport: imageTransport(func(*http.Request) (*http.Response, error) {
		calls++
		status := http.StatusServiceUnavailable
		if calls == 2 {
			status = http.StatusOK
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader("data"))}, nil
	})}
	data, err := downloadImage(t.Context(), client, "https://image.volces.com/file")
	if err != nil || calls != 2 || string(data) != "data" {
		t.Fatalf("retry: %d calls, %v", calls, err)
	}
}

func TestImageWithoutThumbnails(t *testing.T) {
	img := CreationImage{ID: uuid.New(), ObjectKey: "old.png", MimeType: "image/png"}
	key, mime, tag, ok := img.variant("640")
	if !ok || key != img.ObjectKey || mime != img.MimeType || tag != `"`+img.ID.String()+`"` {
		t.Fatal("legacy image lost its original representation")
	}
}

func TestPostgresCreationPipeline(t *testing.T) {
	db, user := newIntegrationDatabase(t)
	repo := NewRepository(db)
	store := &testImageStore{files: map[string][]byte{}}
	h := NewHandler(NewService(repo, store), nil, nil, nil, nil, config.Config{}, nil)
	var source bytes.Buffer
	if err := png.Encode(&source, image.NewRGBA(image.Rect(0, 0, 1200, 600))); err != nil {
		t.Fatal(err)
	}
	downloads := 0
	h.imageClient = &http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
		downloads++
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(source.Bytes()))}, nil
	})}
	ctx := t.Context()
	runs := NewRunManager(ctx, nil, nil, nil, nil)
	engine := gin.New()
	h.RegisterCreationImageRoutes(engine, engine.Group("/api"), func(c *gin.Context) { c.Set("eterion.auth.identity", &auth.Identity{UserID: user}) }, runs, repo, store)
	request := func(method, path string, status int, tag string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(`{"url":"https://image.volces.com/test","prompt":"test","referenceImageIndexes":[]}`))
		req.Header.Set("Authorization", "Bearer test")
		req.Header.Set("If-None-Match", tag)
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s %s: %d expected %d %s", method, path, w.Code, status, w.Body.String())
		}
		return w
	}
	for _, fail := range []string{"", "_640.jpg", ".png"} {
		typ := "creation"
		id := uuid.New()
		record, err := repo.StartChat(ctx, user, uuid.New(), id, id.String(), "test-model", "creation", "draw", TextFormatPlainText, time.Now().UTC(), &typ, nil)
		if err != nil {
			t.Fatal(err)
		}
		run := record.Run
		runs.active[run.ID] = activeRun{run: run, historyToken: "test"}
		path := "/internal/agent/runs/" + run.ID.String() + "/images"
		store.fail = fail
		if fail == ".png" {
			request("POST", path, 502, "")
			if len(store.files) != 0 {
				t.Fatal("orphaned objects")
			}
			continue
		}
		saved := request("POST", path, 201, "")
		var out struct{ URL string }
		if err := json.Unmarshal(saved.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		count := downloads
		request("POST", path, 200, "")
		if downloads != count {
			t.Fatal("duplicate download")
		}
		original := request("GET", out.URL, 200, "")
		if !bytes.Equal(original.Body.Bytes(), source.Bytes()) {
			t.Fatal("changed original")
		}
		for _, width := range []string{"320", "640", "960"} {
			url := out.URL + "?width=" + width
			thumb := request("GET", url, 200, original.Header().Get("ETag"))
			cfg, err := jpeg.DecodeConfig(thumb.Body)
			expected := map[string]int{"320": 320, "640": 640, "960": 960}[width]
			if fail != "" && width == "640" {
				expected = 960
			}
			if err != nil || cfg.Width != expected || thumb.Header().Get("Content-Type") != "image/jpeg" {
				t.Fatal("bad thumbnail", width, err)
			}
			request("GET", url, 304, thumb.Header().Get("ETag"))
		}
		request("GET", out.URL+"?width=99", 400, "")
		request("GET", "/api/creation/images", 200, "")
		if _, err := repo.EndRun(ctx, run.ID, run.OutputMessageID, RunStatusCancelled, "TEST_DONE", "", false, time.Now().UTC()); err != nil {
			t.Fatal(err)
		}
		if fail == "" {
			request("DELETE", out.URL, 204, "")
		} else if err := h.service.DeleteChat(ctx, user, run.ChatID); err != nil {
			t.Fatal(err)
		}
		if len(store.files) != 0 {
			t.Fatal("not all objects removed")
		}
	}
}
