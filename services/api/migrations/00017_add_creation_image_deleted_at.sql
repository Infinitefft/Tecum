-- +goose Up
ALTER TABLE creation_images ADD COLUMN deleted_at TIMESTAMPTZ;

-- +goose Down
ALTER TABLE creation_images DROP COLUMN deleted_at;
