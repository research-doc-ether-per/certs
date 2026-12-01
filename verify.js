-- * VP定義管理テーブル
CREATE TABLE IF NOT EXISTS vp_definitions (
    id VARCHAR(128) NOT NULL,
    group_id VARCHAR(128) NOT NULL DEFAULT 'all',
    name VARCHAR(256) NOT NULL,
    description TEXT DEFAULT NULL,
    credential_types JSONB NOT NULL,
    vc_policies JSONB NOT NULL DEFAULT '[]'::JSONB,
    vp_policies JSONB NOT NULL DEFAULT '{}'::JSONB,
    specific_vc_policies JSONB NOT NULL DEFAULT '{}'::JSONB,
    dcql JSONB NOT NULL,
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, id),
    UNIQUE (group_id, name)
);


No.,物理名,論理名,データ型,Primary,Not Null,デフォルト,ユニーク制約,その他制約,備考
1,id,VP定義ID,varchar(128),Yes,Yes,,,,
2,group_id,グループID,varchar(128),Yes,Yes,all,"UNIQUE(group_id, name)",,
3,name,VP定義名,varchar(256),,Yes,,"UNIQUE(group_id, name)",,
4,description,説明,text,,,null,,,
5,credential_types,証明書タイプ,jsonb,,Yes,,,,
6,vc_policies,VC基本ポリシー,jsonb,,Yes,"'[]'::jsonb",,,
7,specific_vc_policies,VCカスタムポリシー,jsonb,,Yes,"'{}'::jsonb",,,
8,vp_policies,VP管理ポリシー,jsonb,,Yes,"'{}'::jsonb",,,
9,dcql,DCQL定義,jsonb,,Yes,,,,
10,is_public,公開フラグ,boolean,,Yes,false,,,
11,create_date,作成日時,timestamp with time zone,,,CURRENT_TIMESTAMP,,,"登録日時
レコード登録時以降は更新不要"
12,update_date,更新日時,timestamp with time zone,,,CURRENT_TIMESTAMP,,,"最終更新日時
レコード更新の都度更新"


vp_definition_name VARCHAR(256) DEFAULT NULL,

ALTER TABLE presentation_request_url
    ADD COLUMN IF NOT EXISTS vp_definition_name VARCHAR(256) DEFAULT NULL;

ALTER TABLE org_presentation_request_url
    ADD COLUMN IF NOT EXISTS vp_definition_name VARCHAR(256) DEFAULT NULL;


