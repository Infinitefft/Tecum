-- +goose Up
CREATE TABLE creation_templates (
    id TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{64}$'),
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL,
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    UNIQUE (category, title)
);

-- +goose Down
DROP TABLE creation_templates;
