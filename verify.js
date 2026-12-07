-- * Presentation Request状態管理テーブルの追加
CREATE TABLE IF NOT EXISTS presentation_request_status (
    session_id VARCHAR(128) NOT NULL,
    flow VARCHAR(16) NOT NULL,
    request_id UUID NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    presenter_did TEXT DEFAULT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'UNPRESENTED',
    waltid_status VARCHAR(32) DEFAULT NULL,
    result VARCHAR(16) DEFAULT NULL,
    result_reason VARCHAR(32) DEFAULT NULL,
    expires_at BIGINT NOT NULL,
    last_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    processing_since TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    error_count INTEGER NOT NULL DEFAULT 0,
    finished_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);

-- * ポーリング対象検索用インデックスの追加
CREATE INDEX IF NOT EXISTS idx_prs_polling
    ON presentation_request_status (status, last_checked_at)
    WHERE status IN ('UNPRESENTED', 'PRESENTING');

-- * リクエスト検索用インデックスの追加
CREATE INDEX IF NOT EXISTS idx_prs_request
    ON presentation_request_status (flow, request_id);

-- * リクエスト一覧検索用インデックスの追加
CREATE INDEX IF NOT EXISTS idx_prs_group
    ON presentation_request_status (group_id, create_date DESC);
