package storage

import (
	"errors"
	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"io"
	"io/fs"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/iotest"
)

func newLocal(t *testing.T) *Local {
	t.Helper()
	store, err := New(config.Config{FileDir: t.TempDir(), FileOrigin: "https://example.org", JWTAccessSecret: "test-secret"})
	if err != nil {
		t.Fatal(err)
	}
	return store.(*Local)
}

func TestLocalMigration(t *testing.T) {
	ctx := t.Context()
	source, dest := newLocal(t), newLocal(t)
	dest.legacy = source
	key := "creation/user/chat/image.png"
	if err := source.Put(ctx, key, "image/png", []byte("original")); err != nil {
		t.Fatal(err)
	}
	check := func(s *Local) {
		r, err := s.Get(ctx, key)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Close()
		b, err := io.ReadAll(r)
		if err != nil || string(b) != "original" {
			t.Fatal(string(b), err)
		}
	}
	check(dest)
	if missing, err := dest.Migrate(ctx, key, true); !missing || err != nil {
		t.Fatal(missing, err)
	}
	if _, err := dest.OpenLocal(key); !errors.Is(err, fs.ErrNotExist) {
		t.Fatal(err)
	}
	if missing, err := dest.Migrate(ctx, key, false); !missing || err != nil {
		t.Fatal(missing, err)
	}
	dest.legacy = nil
	if missing, err := dest.Migrate(ctx, key, false); missing || err != nil {
		t.Fatal(missing, err)
	}
	broken := io.MultiReader(strings.NewReader("partial"), iotest.ErrReader(io.ErrUnexpectedEOF))
	if err := dest.write(ctx, key, broken, false); err == nil {
		t.Fatal("partial write succeeded")
	}
	check(dest)
	if err := dest.Delete(ctx, key); err != nil {
		t.Fatal(err)
	}
	if _, err := dest.Get(ctx, key); !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	check(source)
}

func TestLocalReference(t *testing.T) {
	s := newLocal(t)
	ctx := t.Context()
	for _, key := range []string{"creation/../secret", "/templates/a", "creation/..\\secret", "other/file"} {
		if err := s.Put(ctx, key, "", []byte("bad")); err == nil {
			t.Fatal(key)
		}
	}
	if _, err := s.SignedURL(ctx, "knowledge/private.txt"); err == nil {
		t.Fatal("signed knowledge file")
	}
	key := "templates/test.png"
	if err := s.Put(ctx, key, "image/png", []byte("test")); err != nil {
		t.Fatal(err)
	}
	raw, err := s.SignedURL(ctx, key)
	if err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"valid", "expired", "tampered"} {
		r := httptest.NewRequest("GET", raw, nil)
		q := r.URL.Query()
		switch mode {
		case "expired":
			q.Set("expires", "1")
			q.Set("sig", s.signature(key, "1"))
		case "tampered":
			q.Set("sig", "wrong")
		}
		r.URL.RawQuery = q.Encode()
		w := httptest.NewRecorder()
		s.ServeReference(w, r)
		if mode == "valid" {
			if w.Code != 200 || w.Body.String() != "test" {
				t.Fatal(w.Code, w.Body)
			}
		} else if w.Code != 404 {
			t.Fatal(mode, w.Code)
		}
	}
}
