-- +goose Up
ALTER TABLE users
    DROP COLUMN password_hash,
    DROP COLUMN auth_provider,
    DROP COLUMN external_subject,
    DROP COLUMN nickname_normalized;

UPDATE auth_sessions SET revoked_at = NOW(), updated_at = NOW() WHERE revoked_at IS NULL;
UPDATE refresh_tokens SET revoked_at = NOW() WHERE revoked_at IS NULL;

-- +goose Down
-- Password hashes cannot be reconstructed. Restore the pre-migration backup.
-- +goose StatementBegin
DO $$ BEGIN
    RAISE EXCEPTION 'SMS migration is irreversible. Restore the pre-migration backup.';
END $$;
-- +goose StatementEnd
