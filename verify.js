-- * Presentation Request URLテーブルのカラム追加
ALTER TABLE presentation_request_url
    ADD COLUMN IF NOT EXISTS credential_types JSONB DEFAULT NULL;
