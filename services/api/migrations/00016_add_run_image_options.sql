-- +goose Up
ALTER TABLE runs ADD COLUMN image_options JSONB;

-- +goose Down
ALTER TABLE runs DROP COLUMN image_options;
