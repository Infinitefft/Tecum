-- +goose Up
-- 旧会话保持 NULL，无需回填；第一版仅新增创作类型。
ALTER TABLE chats ADD COLUMN type TEXT CHECK (type IS NULL OR type = 'creation');

-- +goose Down
ALTER TABLE chats DROP COLUMN type;
