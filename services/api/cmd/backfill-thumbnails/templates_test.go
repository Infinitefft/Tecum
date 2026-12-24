package main

import (
	"bytes"
	"image"
	"image/png"
	"testing"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/templates"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
)

func TestTemplateBackfill(t *testing.T) {
	store, err := storage.New(config.Config{FileDir: t.TempDir(), AppEnv: "development", FileOrigin: "http://localhost:8080", JWTAccessSecret: "test"})
	if err != nil {
		t.Fatal(err)
	}
	local := store.(*storage.Local)
	row := templates.CreationTemplate{ID: "test", Width: 800}
	var data bytes.Buffer
	if err := png.Encode(&data, image.NewGray(image.Rect(0, 0, 800, 400))); err != nil {
		t.Fatal(err)
	}
	if err := local.Put(t.Context(), row.ObjectKey(), "image/png", data.Bytes()); err != nil {
		t.Fatal(err)
	}
	var s stats
	for _, dry := range []bool{true, false, false} {
		if err := fillTemplate(t.Context(), local, row, dry, &s); err != nil {
			t.Fatal(err)
		}
		if dry && s.written != 0 {
			t.Fatal("dry run wrote files")
		}
	}
	if s.written != 2 || s.updated != 1 || s.skipped != 1 {
		t.Fatalf("unexpected stats %+v", s)
	}
}
