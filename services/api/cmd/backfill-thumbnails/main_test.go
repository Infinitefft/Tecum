package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"io"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

type memoryStore struct {
	original  []byte
	files     map[string][]byte
	fail640   bool
	beforePut func()
}

func (s *memoryStore) Get(_ context.Context, key string) (io.ReadCloser, error) {
	if key != "templates/shared.png" {
		return nil, errors.New("unexpected object")
	}
	return io.NopCloser(bytes.NewReader(s.original)), nil
}
func (s *memoryStore) Put(_ context.Context, key, mime string, data []byte) error {
	if s.beforePut != nil {
		s.beforePut()
		s.beforePut = nil
	}
	if s.fail640 && strings.HasSuffix(key, "_640.jpg") {
		return errors.New("unavailable")
	}
	if mime != "image/jpeg" || !strings.HasPrefix(key, "creation/") {
		return errors.New("bad object")
	}
	s.files[key] = data
	return nil
}
func (s *memoryStore) Delete(_ context.Context, key string) error { delete(s.files, key); return nil }

func TestNeedsWork(t *testing.T) {
	existing := map[string]string{"320": "small"}
	if needsWork(new(320), nil) || needsWork(new(640), existing) || !needsWork(new(641), existing) || !needsWork(nil, existing) {
		t.Fatal("width selection must match the encoder")
	}
}

func TestPostgresBackfill(t *testing.T) {
	dsn := os.Getenv("ETERION_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set ETERION_TEST_DATABASE_URL")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	pool, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	pool.SetMaxOpenConns(1)
	exec := func(query string, args ...any) {
		t.Helper()
		if err := db.Exec(query, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE TEMP TABLE chats(id uuid primary key,user_id uuid)")
	exec("CREATE TEMP TABLE users(id uuid primary key,image_version bigint)")
	exec("CREATE TEMP TABLE creation_images(id uuid primary key, chat_id uuid,object_key text,width int,height int,thumbnails jsonb,deleted_at timestamptz)")
	chatID, id := uuid.New(), uuid.New()
	exec("INSERT INTO chats VALUES (?,?)", chatID, uuid.New())
	exec("INSERT INTO users SELECT user_id, 0 FROM chats")
	exec(`INSERT INTO creation_images SELECT gen_random_uuid(),?,'small',320,200,'{}',NULL FROM generate_series(1,101)`, chatID)
	exec(`INSERT INTO creation_images VALUES (?,?,'templates/shared.png',NULL,NULL,'{"320":"prior"}',NULL),(?,?,'deleted',1200,600,'{}',now())`, id, chatID, uuid.New(), chatID)
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 1200, 600))); err != nil {
		t.Fatal(err)
	}
	store := &memoryStore{original: buf.Bytes(), files: map[string][]byte{}, fail640: true}
	dry, err := run(t.Context(), db, nil, true)
	if err != nil || dry.scanned != 102 || dry.pending != 1 || dry.skipped != 101 {
		t.Fatal(dry, err)
	}
	first, err := run(t.Context(), db, store, false)
	if err != nil || first.failed != 1 || first.written != 1 {
		t.Fatal(first, err)
	}
	store.fail640 = false
	second, err := run(t.Context(), db, store, false)
	if err != nil || second.written != 1 || second.failed != 0 || len(store.files) != 2 {
		t.Fatal(second, err)
	}
	var prior string
	var version int
	if err := db.Raw("SELECT image_version FROM users").Scan(&version).Error; err != nil || version != 1 {
		t.Fatal("expected one gallery update for missing dimensions", err)
	}
	if err := db.Raw("SELECT thumbnails->>'320' FROM creation_images WHERE id=?", id).Scan(&prior).Error; err != nil || prior != "prior" {
		t.Fatal("overwrote prior key", err)
	}
	repeat, err := run(t.Context(), db, nil, false)
	if err != nil || repeat.pending != 0 {
		t.Fatal(repeat, err)
	}
	another := uuid.New()
	exec(`INSERT INTO creation_images VALUES (?,?,'templates/shared.png',1200,600,'{}',NULL)`, another, chatID)
	store.beforePut = func() { exec("UPDATE creation_images SET deleted_at=now() WHERE id=?", another) }
	race, err := run(t.Context(), db, store, false)
	if err != nil || race.failed != 1 || len(store.files) != 2 {
		t.Fatal(race, err)
	}
}
