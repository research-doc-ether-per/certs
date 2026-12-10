-- * VP管理テーブル
CREATE TABLE vp (
    group_id VARCHAR(128) NOT NULL,
    state VARCHAR(128) DEFAULT NULL,
    vp_token TEXT DEFAULT NULL,
    verify_result TEXT NOT NULL,
    user_id VARCHAR(128) DEFAULT NULL,
    -- TODO: 既存データのsession_idがNULLとなるため、
    -- データ移行時の主キー制約及びNOT NULL制約の対応方針について確認中
    session_id VARCHAR(128) NOT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);

-- * VP管理テーブル

-- TODO: 既存データのsession_idがNULLとなるため、
-- データ移行時の主キー制約及びNOT NULL制約の対応方針について確認中

-- 既存の主キー制約を削除する
ALTER TABLE vp DROP CONSTRAINT vp_pkey;

-- stateのNOT NULL制約を解除する
ALTER TABLE vp ALTER COLUMN state DROP NOT NULL;
ALTER TABLE vp ALTER COLUMN state SET DEFAULT NULL;

-- vp_tokenのNOT NULL制約を解除する
ALTER TABLE vp ALTER COLUMN vp_token DROP NOT NULL;
ALTER TABLE vp ALTER COLUMN vp_token SET DEFAULT NULL;

-- user_idのNOT NULL制約を解除する
ALTER TABLE vp ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE vp ALTER COLUMN user_id SET DEFAULT NULL;

-- 検証セッションIDを追加する
ALTER TABLE vp ADD COLUMN session_id VARCHAR(128) NOT NULL;

-- 主キー制約を設定する
ALTER TABLE vp ADD PRIMARY KEY (session_id);

既存データにはsession_idが存在しないため、データ移行時はNULLになると認識しています。
session_idに主キー制約及びNOT NULL制約を設定するとエラーが発生しますが、どのように対応する想定でしょうか。



-- * Presentation Request URLテーブル
CREATE TABLE presentation_request_url (
    id UUID NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    -- TODO: vp_infoに保存するJSONデータの構造及び既存データの移行対応について確認中
    vp_info TEXT,
    presentation_request_session_id VARCHAR(128) DEFAULT NULL,
    presentation_request_expires_at BIGINT DEFAULT NULL,
    presentation_request_url TEXT,
    credential_types JSONB DEFAULT NULL,
    vp_definition_name VARCHAR(256) DEFAULT NULL,
    state VARCHAR(128) UNIQUE DEFAULT NULL,
    type VARCHAR(32) DEFAULT NULL,
    format VARCHAR(32) DEFAULT NULL,
    template_id VARCHAR(128) DEFAULT NULL,
    -- TODO: issued_by_user_idに設定する値について確認中
    issued_by_user_id VARCHAR(64) DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
);

-- * 組織Presentation Request URLテーブル
CREATE TABLE org_presentation_request_url (
    id UUID NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    -- TODO: vp_infoに保存するJSONデータの構造及び既存データの移行対応について確認中
    vp_info TEXT,
    presentation_request_session_id VARCHAR(128) DEFAULT NULL,
    presentation_request_expires_at BIGINT DEFAULT NULL,
    presentation_request_url TEXT,
    credential_types JSONB DEFAULT NULL,
    vp_definition_name VARCHAR(256) DEFAULT NULL,
    state VARCHAR(128) UNIQUE DEFAULT NULL,
    type VARCHAR(32) DEFAULT NULL,
    format VARCHAR(32) DEFAULT NULL,
    -- TODO: issued_by_user_idの変更に伴う既存データの移行対応について確認中
    issued_by_user_id VARCHAR(64) DEFAULT NULL,
    template_id VARCHAR(128) DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
);

-- * Presentation Request URLテーブル

-- TODO: vp_infoに保存するJSONデータの構造及び既存データの移行対応について確認中

ALTER TABLE presentation_request_url
    ADD COLUMN presentation_request_session_id VARCHAR(128) DEFAULT NULL,
    ADD COLUMN presentation_request_expires_at BIGINT DEFAULT NULL,
    ADD COLUMN credential_types JSONB DEFAULT NULL,
    ADD COLUMN vp_definition_name VARCHAR(256) DEFAULT NULL,
    ADD COLUMN template_id VARCHAR(128) DEFAULT NULL,
    ADD COLUMN issued_by_user_id VARCHAR(64) DEFAULT NULL;

-- デフォルト値を変更する
ALTER TABLE presentation_request_url
    ALTER COLUMN state SET DEFAULT NULL,
    ALTER COLUMN type SET DEFAULT NULL,
    ALTER COLUMN format SET DEFAULT NULL;

-- TODO: issued_by_user_idに設定する値について確認中


-- * 組織Presentation Request URLテーブル

-- TODO: vp_infoに保存するJSONデータの構造及び既存データの移行対応について確認中

ALTER TABLE org_presentation_request_url
    ADD COLUMN presentation_request_session_id VARCHAR(128) DEFAULT NULL,
    ADD COLUMN presentation_request_expires_at BIGINT DEFAULT NULL,
    ADD COLUMN credential_types JSONB DEFAULT NULL,
    ADD COLUMN vp_definition_name VARCHAR(256) DEFAULT NULL,
    ADD COLUMN template_id VARCHAR(128) DEFAULT NULL;

-- デフォルト値を変更する
ALTER TABLE org_presentation_request_url
    ALTER COLUMN state SET DEFAULT NULL,
    ALTER COLUMN type SET DEFAULT NULL,
    ALTER COLUMN format SET DEFAULT NULL,
    ALTER COLUMN issued_by_user_id SET DEFAULT NULL;

-- TODO: issued_by_user_idの変更に伴う既存データの移行対応について確認中
