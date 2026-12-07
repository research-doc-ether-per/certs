-- * Presentation Request状態管理テーブル
CREATE TABLE presentation_request_status (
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
    polling_token UUID DEFAULT NULL,
    polling_locked_until TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);

-- * ポーリング対象検索用インデックス
CREATE INDEX idx_prs_polling
    ON presentation_request_status (status, last_checked_at)
    WHERE status IN ('UNPRESENTED', 'PRESENTING');

-- * リクエスト検索用インデックス
CREATE INDEX idx_prs_request
    ON presentation_request_status (flow, request_id);


-- * VP管理テーブル
CREATE TABLE vp (
    session_id VARCHAR(128) NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    state VARCHAR(128) DEFAULT NULL,
    vp_token TEXT NOT NULL,
    verify_result TEXT NOT NULL,
    user_id VARCHAR(128) DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);


-- * VP管理テーブル変更

-- Session ID追加
ALTER TABLE vp
    ADD COLUMN session_id VARCHAR(128);

-- 既存主キー制約削除
ALTER TABLE vp
    DROP CONSTRAINT vp_pkey;

-- NOT NULL制約解除
ALTER TABLE vp
    ALTER COLUMN state DROP NOT NULL,
    ALTER COLUMN user_id DROP NOT NULL;

-- Session IDのNOT NULL制約追加
ALTER TABLE vp
    ALTER COLUMN session_id SET NOT NULL;

-- 主キー制約追加
ALTER TABLE vp
    ADD PRIMARY KEY (session_id);



