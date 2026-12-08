-- +goose Up
CREATE TABLE ui_block_states (
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    block_id TEXT NOT NULL CHECK (btrim(block_id) <> ''),
    state_values JSONB NOT NULL CHECK (jsonb_typeof(state_values) = 'object'),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (message_id, block_id)
);

-- +goose Down
DROP TABLE ui_block_states;
