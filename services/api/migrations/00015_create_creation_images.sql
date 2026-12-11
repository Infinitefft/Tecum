-- +goose Up
CREATE TABLE creation_images (
    id UUID PRIMARY KEY,
    chat_id UUID NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    run_id UUID NOT NULL UNIQUE REFERENCES runs(id) ON DELETE CASCADE,
    image_index INTEGER NOT NULL CHECK (image_index > 0),
    prompt TEXT NOT NULL,
    reference_indexes JSONB NOT NULL DEFAULT '[]'::jsonb,
    object_key TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE (chat_id, image_index)
);

-- +goose Down
DROP TABLE creation_images;
