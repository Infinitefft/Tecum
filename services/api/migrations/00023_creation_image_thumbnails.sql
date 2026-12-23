-- +goose Up
ALTER TABLE creation_images ADD COLUMN thumbnails JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(thumbnails) = 'object');

-- +goose Down
ALTER TABLE creation_images DROP COLUMN thumbnails;
