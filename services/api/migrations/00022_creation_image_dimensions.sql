-- +goose Up
ALTER TABLE creation_images
    ADD COLUMN width INTEGER CHECK (width > 0),
    ADD COLUMN height INTEGER CHECK (height > 0);

-- +goose Down
ALTER TABLE creation_images DROP COLUMN width, DROP COLUMN height;
