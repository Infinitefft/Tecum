-- +goose Up
ALTER TABLE users ADD COLUMN image_version BIGINT NOT NULL DEFAULT 0;

-- +goose Down
ALTER TABLE users DROP COLUMN image_version;
