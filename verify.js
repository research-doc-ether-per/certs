-- * VP管理テーブル変更

-- 既存の主キー制約を削除する
ALTER TABLE vp DROP CONSTRAINT vp_pkey;

-- vp_tokenのNOT NULL制約を解除する
ALTER TABLE vp ALTER COLUMN vp_token DROP NOT NULL;
ALTER TABLE vp ALTER COLUMN vp_token SET DEFAULT NULL;

-- user_idのNOT NULL制約を解除する
ALTER TABLE vp ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE vp ALTER COLUMN user_id SET DEFAULT NULL;

-- stateを主キーとして設定する
ALTER TABLE vp ADD PRIMARY KEY (state);
