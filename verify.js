論理名,物理名,データ型,桁数,PK,NOT NULL,デフォルト値,説明
Verification Session ID,session_id,VARCHAR,128,○,○,,"Presentation Request発行時に取得したVerification Session IDを設定する。"
グループID,group_id,VARCHAR,128,,○,,"Presentation Requestを発行したVerifierのグループIDを設定する。"
State,state,VARCHAR,128,,,NULL,"旧方式との互換性を維持するための項目。新方式では使用しないため、nullを設定する。"
VPトークン,vp_token,TEXT,,,,NULL,"Verification Session情報から取得したVPトークン情報をJSON文字列として設定する。VPトークン情報が取得できない場合は、nullを設定する。"
VP検証結果情報,verify_result,TEXT,,,○,,"Verification Session情報から取得した提示情報、証明書情報及び検証ルールごとの検証結果情報をJSON文字列として設定する。検証ルールに含まれる認証情報等の機密情報は保存対象外とする。"
ユーザID,user_id,VARCHAR,128,,,NULL,"旧方式との互換性を維持するための項目。新方式では使用しないため、nullを設定する。"
作成日時,create_date,TIMESTAMP WITH TIME ZONE,,,,CURRENT_TIMESTAMP,"レコードの作成日時を設定する。"
更新日時,update_date,TIMESTAMP WITH TIME ZONE,,,,CURRENT_TIMESTAMP,"レコードの最終更新日時を設定する。"


制約名,制約種別,対象カラム,説明
vp_pkey,PRIMARY KEY,session_id,Verification Session IDの一意性を保証する。


論理名,物理名,データ型,桁数,PK,NOT NULL,デフォルト値,説明
Verification Session ID,session_id,VARCHAR,128,○,○,,"Presentation Request発行時に取得したVerification Session IDを設定する。"
提示フロー,flow,VARCHAR,16,,○,,"Presentation Requestの提示フローを設定する。
・individual：個別
・org：組織"
Presentation Request ID,request_id,UUID,,,○,,"Presentation Request発行元のPresentation Request IDを設定する。提示フローがindividualの場合はpresentation_request_urlのidを設定し、orgの場合はorg_presentation_request_urlのidを設定する。"
グループID,group_id,VARCHAR,128,,○,,"Presentation Requestを発行したVerifierのグループIDを設定する。"
提示者DID,presenter_did,TEXT,,,,NULL,"証明書を提示した提示者のDIDを設定する。複数の異なるDIDが取得された場合は、重複を除いたカンマ区切りのDIDを設定する。提示者DIDが取得できない場合は、nullを設定する。"
Presentation Request状態,status,VARCHAR,16,,○,'UNPRESENTED',"Presentation Requestの状態を設定する。
・UNPRESENTED：未提示
・PRESENTING：提示中
・PRESENTED：提示済み
・EXPIRED：期限切れ
・LOST：確認不能"
Verification Session状態,waltid_status,VARCHAR,32,,,NULL,"walt.id Verifier2から正常に取得した最新のVerification Session状態を設定する。Verification Session状態が取得されていない場合は、nullを設定する。"
検証結果,result,VARCHAR,16,,,NULL,"Presentation Requestに対する検証結果を設定する。
・SUCCESS：成功
・FAILURE：失敗
検証結果が確定していない場合、または検証結果を取得できなかった場合は、nullを設定する。"
検証結果理由,result_reason,VARCHAR,32,,,NULL,"Presentation Requestの検証結果または状態に応じた理由を設定する。
・VP_COUNT_EXCEEDED：同一Query IDに対するVP提示数の超過
・LEGACY_VCT_INTEGRITY：旧形式SD-JWTのvct#integrity未設定
・POLICY_FAILED：検証ルールによる検証失敗
・SESSION_NOT_FOUND：Verification Session未存在
・PROCESSING_TIMEOUT：検証処理タイムアウト
検証結果理由が存在しない場合は、nullを設定する。"
Presentation Request有効期限,expires_at,BIGINT,,,○,,"Presentation Request発行時に設定した有効期限をUnixエポックミリ秒で設定する。"
最終確認日時,last_checked_at,TIMESTAMP WITH TIME ZONE,,,,NULL,"ポーリング処理において、対象のVerification Sessionを確認対象として取得した最新の日時を設定する。ポーリング処理による確認が行われていない場合は、nullを設定する。"
最終正常確認日時,last_successful_checked_at,TIMESTAMP WITH TIME ZONE,,,,NULL,"ポーリング処理において、walt.id Verifier2から有効なVerification Session状態を正常に取得した最新の日時を設定する。正常に取得されたことがない場合は、nullを設定する。"
検証処理開始確認日時,processing_since,TIMESTAMP WITH TIME ZONE,,,,NULL,"ポーリング処理において、Verification Session状態がVALIDATING_RECEIVED_REQUESTまたはPROCESSING_FLOWであることを最初に確認した日時を設定する。検証処理中であることが確認されていない場合は、nullを設定する。検証処理のタイムアウト判定に使用する。"
連続エラー回数,error_count,INTEGER,,,○,0,"ポーリング処理におけるVerification Session情報の連続取得エラー回数を設定する。Verification Session状態を正常に取得した場合は、0に初期化する。"
処理完了日時,finished_at,TIMESTAMP WITH TIME ZONE,,,,NULL,"Presentation Request状態がPRESENTED、EXPIREDまたはLOSTに確定した日時を設定する。Presentation Request状態が確定していない場合は、nullを設定する。"
ポーリング処理トークン,polling_token,UUID,,,,NULL,"ポーリング処理の実行権を識別するためのUUIDを設定する。ポーリング処理結果の更新時に使用する。ポーリング処理の実行権が確保されていない場合は、nullを設定する。"
ポーリングロック有効期限,polling_locked_until,TIMESTAMP WITH TIME ZONE,,,,NULL,"ポーリング処理の実行権の有効期限を設定する。ポーリング処理の重複実行を防止するために使用する。ポーリング処理の実行権が確保されていない場合は、nullを設定する。"
作成日時,create_date,TIMESTAMP WITH TIME ZONE,,,○,CURRENT_TIMESTAMP,"レコードの作成日時を設定する。Presentation Request発行日時として使用する。"
更新日時,update_date,TIMESTAMP WITH TIME ZONE,,,○,CURRENT_TIMESTAMP,"レコードの最終更新日時を設定する。"


  
制約名,制約種別,対象カラム,説明
presentation_request_status_pkey,PRIMARY KEY,session_id,Verification Session IDの一意性を保証する。


インデックス名,インデックス種別,対象カラム,ソート順,抽出条件,説明
idx_prs_polling,BTREE,"status,last_checked_at","ASC,ASC","status IN ('UNPRESENTED','PRESENTING')","ポーリング処理の対象となる未提示及び提示中のPresentation Request情報の検索を効率化する。"
idx_prs_request,BTREE,"flow,request_id","ASC,ASC",,"提示フロー及びPresentation Request IDに対応するVerification Session情報の検索を効率化する。"
idx_prs_group,BTREE,"group_id,create_date","ASC,DESC",,"指定されたグループIDに対応するPresentation Request情報の検索及びPresentation Request発行日時の降順での取得を効率化する。" 
