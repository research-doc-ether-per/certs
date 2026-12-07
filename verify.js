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


スキーマ名,wallet
論理テーブル名,Presentation Request状態管理テーブル
物理テーブル名,presentation_request_status
更新日,2026/12/07
RDBMS,PostgreSQL


Presentation Request URLの発行に伴い作成された検証セッションごとの状態及び検証結果を管理する。
個人・組織のPresentation Requestに対応し、種別及びリクエストIDにより対象のリクエスト情報を識別する。
Verifier2への定期ポーリングにより、提示状態及び検証結果を更新する。
提示時に選択されたDIDを保持し、管理者向けのリクエスト一覧・詳細画面での表示及び検索に使用する。


No.,物理名,論理名,データ型,Primary,Not Null,デフォルト,ユニーク制約,その他制約,備考
1,session_id,検証セッションID,varchar(128),Yes,Yes,,,,Verifier2の検証セッションID
2,flow,種別,varchar(16),,Yes,,,,個人：individual／組織：org
3,request_id,リクエストID,uuid,,Yes,,,,種別に応じたPresentation Request URLテーブルのID
4,group_id,グループID,varchar(128),,Yes,,,,リクエストを発行したVerifierのグループID
5,presenter_did,提出者のDID,text,,,null,,,提示時に選択されたDID。リクエスト一覧・詳細画面での表示及び検索に使用する。
6,status,状態,varchar(16),,Yes,UNPRESENTED,,,未提示：UNPRESENTED／提示中：PRESENTING／提示済み：PRESENTED／期限切れ：EXPIRED／確認不能：LOST
7,waltid_status,Verifier2の状態,varchar(32),,,null,,,Verifier2から最後に取得した検証セッションの状態
8,result,検証結果,varchar(16),,,null,,,成功：SUCCESS／失敗：FAILURE。提示済みの場合に設定する。
9,result_reason,検証結果理由,varchar(32),,,null,,,"検証結果又は確認不能となった理由。
VP_COUNT_EXCEEDED：1つの要求に対して複数のVPが提示された。
LEGACY_VCT_INTEGRITY：旧形式のSD-JWTにvct#integrityが存在しない。
POLICY_FAILED：検証ポリシーによる検証に失敗した。
SESSION_NOT_FOUND：Verifier2に検証セッションが存在しないため確認できなかった。
PROCESSING_TIMEOUT：検証処理が打ち切り時間を超過した。"
10,expires_at,有効期限,bigint,,Yes,,,,検証セッションの有効期限（Unix時刻・ミリ秒）
11,last_checked_at,最終確認日時,timestamp,,,null,,,Verifier2への最終ポーリング実行日時。ポーリング対象の取得制御にも使用する。
12,processing_since,検証中の確認日時,timestamp,,,null,,,Verifier2の状態が検証中であることを初めて確認した日時。検証処理の打ち切り判定に使用する。
13,error_count,連続失敗回数,integer,,Yes,0,,,Verifier2からの情報取得に連続して失敗した回数。正常に取得できた場合は0に戻す。
14,finished_at,終端日時,timestamp,,,null,,,提示済み・期限切れ・確認不能のいずれかの終端状態に遷移した日時
15,create_date,作成日時,timestamp,,Yes,CURRENT_TIMESTAMP,,,登録日時。レコード登録時以降は更新不要。
16,update_date,更新日時,timestamp,,Yes,CURRENT_TIMESTAMP,,,最終更新日時。レコード更新の都度更新する。


No.,インデックス名,対象カラム,ユニーク,条件,備考
1,idx_prs_polling,"status, last_checked_at",No,"status IN ('UNPRESENTED', 'PRESENTING')",ポーリング対象の検索に使用する。
2,idx_prs_request,"flow, request_id",No,,リクエストIDに対応する検証セッションの検索に使用する。
3,idx_prs_group,"group_id, create_date DESC",No,,管理者向けのリクエスト一覧の検索及び並び替えに使用する。
