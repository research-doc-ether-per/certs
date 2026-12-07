No.,物理名,論理名,データ型,Primary,Not Null,デフォルト,ユニーク制約,その他制約,備考
1,state,State,varchar(128),Yes,Yes,,,,"VP提示情報及び検証結果情報を一意に識別するためのID。"
2,vp_token,VPトークン,text,,,null,,,"Verifier2から取得したVPトークン情報をJSON文字列として保存する。取得できない場合はnullを設定する。"
3,verify_result,検証結果情報,text,,Yes,,,,"Verifier2から取得した提示情報、証明書情報及び検証結果情報をJSON文字列として保存する。"
4,user_id,ユーザID,varchar(128),,,null,,,"提示者のユーザID。新方式では使用しないため、nullを設定する。"
5,create_date,作成日時,timestamp with time zone,,,CURRENT_TIMESTAMP,,,"登録日時。レコード登録時以降は更新不要。"
6,update_date,更新日時,timestamp with time zone,,,CURRENT_TIMESTAMP,,,"最終更新日時。レコード更新の都度更新する。"


No.,物理名,論理名,データ型,Primary,Not Null,デフォルト,ユニーク制約,その他制約,備考
1,session_id,検証セッションID,varchar(128),Yes,Yes,,,,"Verifier2の検証セッションID。"
2,flow,種別,varchar(16),,Yes,,,,"個人：individual
組織：org"
3,request_id,Presentation Request ID,uuid,,Yes,,,,"種別に応じたPresentation Request URLテーブルのID。"
4,group_id,グループID,varchar(128),,Yes,,,,"Presentation Requestを発行したVerifierのグループID。"
5,presenter_did,提示者のDID,text,,,null,,,"提示時に取得されたDID。Presentation Request一覧・詳細画面での表示及び検索に使用する。複数の異なるDIDが取得された場合は、重複を除いたカンマ区切りのDIDを設定する。取得できない場合はnullを設定する。"
6,status,状態,varchar(16),,Yes,UNPRESENTED,,,"Presentation Requestの状態。
未提示：UNPRESENTED
提示中：PRESENTING
提示済み：PRESENTED
期限切れ：EXPIRED
確認不能：LOST"
7,waltid_status,Verifier2の状態,varchar(32),,,null,,,"Verifier2から最後に正常取得した検証セッションの状態。"
8,result,検証結果,varchar(16),,,null,,,"成功：SUCCESS
失敗：FAILURE
提示済みの場合に設定する。"
9,result_reason,検証結果理由,varchar(32),,,null,,,"検証結果または確認不能となった理由。
VP_COUNT_EXCEEDED：同一Query IDに対して複数のVPが提示された。
LEGACY_VCT_INTEGRITY：旧形式のSD-JWTにvct#integrityが存在しないことに起因する検証エラーのみが発生し、検証成功として扱った。
POLICY_FAILED：検証ポリシーによる検証に失敗した。
SESSION_NOT_FOUND：Verifier2に検証セッションが存在せず、最終的な検証結果を確認できなかった。
PROCESSING_TIMEOUT：検証処理が所定のタイムアウト時間を超過した。"
10,expires_at,有効期限,bigint,,Yes,,,,"検証セッションの有効期限（Unixエポックミリ秒）。"
11,last_checked_at,最終確認日時,timestamp with time zone,,,null,,,"ポーリング処理において、対象の検証セッションを確認対象として取得した最新の日時。ポーリング対象の取得制御に使用する。"
12,last_successful_checked_at,最終正常確認日時,timestamp with time zone,,,null,,,"Verifier2から検証セッションの有効な状態を最後に正常取得した日時。検証セッションが取得できなくなった場合の期限切れ及び確認不能の判定に使用する。"
13,processing_since,検証中の確認日時,timestamp with time zone,,,null,,,"Verifier2の状態がVALIDATING_RECEIVED_REQUESTまたはPROCESSING_FLOWであることを最初に確認した日時。検証処理のタイムアウト判定に使用する。"
14,error_count,連続失敗回数,integer,,Yes,0,,,"Verifier2からの情報取得に連続して失敗した回数。正常に取得できた場合は0に戻す。"
15,finished_at,終了日時,timestamp with time zone,,,null,,,"提示済み・期限切れ・確認不能のいずれかの最終状態に遷移した日時。"
16,polling_token,ポーリング処理トークン,uuid,,,null,,,"ポーリング処理の実行権を識別するためのUUID。ポーリング処理結果の更新時に実行権を確認するために使用する。"
17,polling_locked_until,ポーリングロック有効期限,timestamp with time zone,,,null,,,"ポーリング処理の実行権の有効期限。複数のAPIインスタンスによるポーリング処理の重複実行防止及び実行権の再取得判定に使用する。"
18,create_date,作成日時,timestamp with time zone,,Yes,CURRENT_TIMESTAMP,,,"登録日時。Presentation Request発行日時として使用する。レコード登録時以降は更新不要。"
19,update_date,更新日時,timestamp with time zone,,Yes,CURRENT_TIMESTAMP,,,"最終更新日時。レコード更新の都度更新する。"


No.,インデックス名,対象カラム,ユニーク,条件,備考
1,idx_prs_polling,"status, last_checked_at",No,"status IN ('UNPRESENTED', 'PRESENTING')","ポーリング対象の検索に使用する。"
2,idx_prs_request,"flow, request_id",No,,"種別及びPresentation Request IDに対応する検証セッションの検索に使用する。"
3,idx_prs_group,"group_id, create_date DESC",No,,"管理者向けのPresentation Request一覧の検索及び並べ替えに使用する。"
