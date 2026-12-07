walt.id Verifier2からVerification Session情報を定期的に取得し、Presentation Requestの状態及び検証結果をWallet DBに保存する。
ポーリング処理はCloud Verifier APIの起動時に開始し、設定された実行間隔で実行する。
複数のCloud Verifier APIインスタンスで実行される場合、排他制御により同一Sessionに対する結果の重複更新を防止する。



"【ポーリング起動処理】

Cloud Verifier API起動時、ポーリング設定情報を取得し、設定値の妥当性を検証する。

ポーリング設定情報の詳細については、設定ファイル仕様書を参照すること。

設定情報が不正な場合、エラーログを出力し、HTTPサーバを起動せずにCloud Verifier APIを異常終了する。

■エラー情報
・ログレベル：ERROR
・エラーメッセージ：Invalid Presentation Request polling configuration: {key}
・終了コード：1"
"ポーリングが無効に設定されている場合、ポーリング処理を開始しない。

ポーリングが有効に設定されている場合、HTTPサーバの起動完了後にポーリング処理を開始する。

■ログ情報
・ログレベル：INFO
・ログメッセージ：Presentation Request polling started.
・出力情報：ポーリング設定情報"
"【ポーリング実行処理】

設定されたポーリング実行間隔ごとに、以下の処理を実行する。

前回のポーリング処理が終了していない場合、今回のポーリング処理を実行しない。

ポーリング対象取得処理を行い、取得したポーリング対象ごとに以下の処理を実行する。

・Verification Session情報取得処理
・Presentation Request状態判定処理
・検証結果判定処理（提示完了時のみ）
・Presentation Request状態及びVP検証結果保存処理

設定された同時処理件数を上限として、ポーリング対象を並列処理する。

ポーリング対象が存在しない場合、または1回の最大処理件数に達した場合、今回のポーリング処理を終了する。

同一回のポーリング処理内では、処理済みのSessionを再取得しない。"
"ポーリング処理終了時、処理結果をログに出力する。

■ログ情報
・ログレベル：INFO
・ログメッセージ：Presentation Request polling completed.
・出力情報：取得件数、状態別件数、失敗件数、処理時間"
"【ポーリング対象取得処理】

ポーリング対象となるPresentation Request状態管理情報を取得する。

■検索対象テーブル
・presentation_request_status

■検索条件
・statusがUNPRESENTEDまたはPRESENTINGであること。
・last_checked_atがNULL、またはDBの現在日時からポーリング実行間隔を減算した日時以前であること。
・polling_locked_untilがNULL、またはDBの現在日時以前であること。
・今回のポーリング処理で未処理のSessionであること。

■ソート条件
・last_checked_at：昇順（NULLを優先）
・create_date：昇順
・session_id：昇順

■取得件数
・設定された同時処理件数を上限とする。
・1回の最大処理件数の残件数を超えないこと。

■取得情報
・session_id：Verification Session ID
・flow：発行種別
・request_id：Presentation Request ID
・group_id：グループID
・status：Presentation Request状態
・waltid_status：walt.id Verifier2のSession状態
・expires_at：有効期限
・last_checked_at：前回確認日時
・processing_since：検証処理開始確認日時
・error_count：連続エラー回数

複数のCloud Verifier APIインスタンスによる同時取得を防止するため、FOR UPDATE SKIP LOCKEDを使用する。"
"取得したPresentation Request状態管理情報のポーリング対象確保情報を更新する。

■更新対象テーブル
・presentation_request_status

■更新条件
・session_id：取得したVerification Session ID

■更新情報
・polling_token：新規生成したUUID
・polling_locked_until：DBの現在日時＋ポーリング対象確保時間
・last_checked_at：DBの現在日時
・update_date：DBの現在日時

※ポーリング対象確保時間は設定値を使用する。デフォルト値は120秒とする。
※更新前のlast_checked_atは、後続の有効期限切れ判定で使用するため保持する。

ポーリング対象の取得及び確保情報の更新は、同一トランザクション内で行う。

更新完了後、トランザクションをコミットし、DBのレコードロックを解放する。

walt.id Verifier2へのHTTP通信中は、DBのレコードロックを保持しない。"
"【Verification Session情報取得処理】

取得したVerification Session IDを使用し、walt.id Verifier2からVerification Session情報を取得する。

■エンドポイント
GET /verification-session/{sessionId}/info

■パスパラメータ
・sessionId：Verification Session ID

■取得情報
・Verification Session情報

※アクセストークンの指定は不要とする。
※HTTP通信タイムアウトは設定値を使用する。デフォルト値は10秒とする。"
"HTTPステータスが200または404の場合、Presentation Request状態判定処理を行う。"
"タイムアウト、接続エラー、またはHTTPステータスが5xxの場合、連続エラー回数を1加算し、警告ログを出力する。

■更新情報
・error_count：現在のerror_count＋1

■ログ情報
・ログレベル：WARN
・ログメッセージ：Failed to get Verification Session information.
・出力情報：Session ID、HTTP StatusまたはError Code、error_count

連続エラー回数が設定された閾値以上の場合、エラーログを出力する。

■エラー情報
・ログレベル：ERROR
・エラーメッセージ：Verification Session information retrieval error threshold reached.
・出力情報：Session ID、error_count、直近のエラー情報

Presentation Requestの状態は変更せず、次回以降のポーリング処理で再取得する。"
"HTTPステータスが404以外の4xxの場合、連続エラー回数を1加算し、エラーログを出力する。

■更新情報
・error_count：現在のerror_count＋1

■エラー情報
・ログレベル：ERROR
・エラーメッセージ：Verification Session information request failed.
・出力情報：Session ID、HTTP Status、error_count

Presentation Requestの状態は変更せず、次回以降のポーリング処理で再取得する。"
"【Presentation Request状態判定処理】

Verification Session情報の取得結果をもとに、Presentation Requestの状態を判定する。

HTTPステータスが200で、取得したstatusが定義済みの状態である場合、以下の共通更新情報を設定する。

■共通更新情報
・waltid_status：取得したstatus
・error_count：0

終端状態（PRESENTED、EXPIRED、LOST）に遷移する場合、以下の情報を設定する。

・finished_at：DBの現在日時"
"【HTTPステータスが200の場合】

statusがACTIVEまたはUNUSEDの場合、Presentation Requestの状態を未提示とする。

■更新情報
・status：UNPRESENTED
・processing_since：NULL"
"statusがIN_USEの場合、Presentation Requestの状態を提示中とする。

■更新情報
・status：PRESENTING

※processing_sinceの設定及び検証処理タイムアウトの判定は行わない。"
"statusがVALIDATING_RECEIVED_REQUESTまたはPROCESSING_FLOWの場合、Presentation Requestの状態を提示中とする。

processing_sinceがNULLの場合、検証処理開始確認日時を設定する。

■更新情報
・status：PRESENTING
・processing_since：DBの現在日時（未設定の場合のみ）"
"processing_sinceが設定済みであり、DBの現在日時がprocessing_sinceに検証処理タイムアウトを加算した日時以降の場合、Presentation Requestの状態を確認不能とする。

■更新情報
・status：LOST
・result_reason：PROCESSING_TIMEOUT

■ログ情報
・ログレベル：WARN
・ログメッセージ：Verification Session processing timeout.
・出力情報：Session ID、result_reason、変更前のstatus、expires_at、更新前のlast_checked_at、processing_since

※検証処理タイムアウトは設定値を使用する。デフォルト値は600秒とする。"
"statusがSUCCESSFULまたはFAILEDの場合、検証結果判定処理を行い、検証結果及び検証結果理由を取得する。

Verification Session情報から提示者DIDを取得する。

提示者DIDを取得できない場合はNULLとし、複数の異なるDIDを取得した場合は、重複を除外してカンマ区切りで保持する。

■更新情報
・status：PRESENTED
・presenter_did：提示者DID
・result：検証結果
・result_reason：検証結果理由"
"statusがEXPIREDの場合、Presentation Requestの状態を有効期限切れとする。

■更新情報
・status：EXPIRED"
"上記以外のstatusの場合、Presentation Requestの状態は変更せず、警告ログを出力する。

■ログ情報
・ログレベル：WARN
・ログメッセージ：Unexpected Verification Session status.
・出力情報：Session ID、取得したstatus

次回以降のポーリング処理で再取得する。"
"【HTTPステータスが404の場合】

以下の条件をすべて満たす場合、Presentation Requestの状態を有効期限切れとする。

・DBの現在日時がexpires_at以降であること。
・statusがUNPRESENTED、またはstatusがPRESENTINGかつwaltid_statusがIN_USEであること。
・更新前のlast_checked_atがNULLではなく、expires_atより前であること。

■更新情報
・status：EXPIRED
・error_count：0"
"上記の条件を満たさない場合、Presentation Requestの状態を確認不能とする。

■更新情報
・status：LOST
・result_reason：SESSION_NOT_FOUND
・error_count：0

■ログ情報
・ログレベル：WARN
・ログメッセージ：Verification Session not found.
・出力情報：Session ID、result_reason、変更前のstatus、expires_at、更新前のlast_checked_at、processing_since"
"Verification Session情報の解析に失敗した場合、Presentation Requestの状態は変更せず、警告ログを出力する。

■ログ情報
・ログレベル：WARN
・ログメッセージ：Failed to parse Verification Session information.
・出力情報：Session ID、エラー情報

次回以降のポーリング処理で再取得する。"
"【検証結果判定処理】

Verification Session情報をもとに、以下の順序で検証結果を判定する。

いずれかの判定条件に該当した場合、以降の判定は行わない。

■VP提示件数上限超過の場合

presented_raw_data.vpTokenから、クエリごとのVP提示件数を取得する。

いずれかのクエリにおいてVP提示件数が2件以上の場合、検証失敗とする。

■判定結果
・result：FAILURE
・result_reason：VP_COUNT_EXCEEDED

※VP提示件数はクエリ単位で判定する。複数クエリのVP提示件数の合計では判定しない。"
"■statusがSUCCESSFULの場合

検証成功とする。

■判定結果
・result：SUCCESS
・result_reason：NULL"
"■旧形式SD-JWTのvct#integrity未設定の場合

statusがFAILEDであり、以下の条件をすべて満たす場合、旧形式SD-JWTとして検証成功とする。

・failure.typeがvc_policy_violationsであること。
・VPの検証ルールがすべて成功していること。
・失敗したVCの検証ルールが1件以上存在し、すべてvct-integrityであること。
・失敗したvct-integrityのerrorが「vct#integrity claim is missing」で始まること。

※VCの検証ルールは、vc_policies及びspecific_vc_policiesを対象とする。
※successがtrueではない検証ルールを失敗として扱う。

■判定結果
・result：SUCCESS
・result_reason：LEGACY_VCT_INTEGRITY"
"■上記以外のFAILEDの場合

検証失敗とする。

■判定結果
・result：FAILURE
・result_reason：POLICY_FAILED"
"【Presentation Request状態及びVP検証結果保存処理】

Presentation Request状態判定処理及び検証結果判定処理で設定した更新情報をもとに、Presentation Request状態管理情報を更新する。

Verification Session情報取得時にエラーが発生した場合は、当該処理で設定した更新情報を使用する。

■更新対象テーブル
・presentation_request_status

■更新条件
・session_id：取得したVerification Session ID
・group_id：取得したグループID
・statusがUNPRESENTEDまたはPRESENTINGであること。
・polling_tokenがポーリング対象確保時に設定した値と一致すること。
・polling_locked_untilがDBの現在日時より後であること。

■更新情報
・各処理で設定した更新情報
・polling_token：NULL
・polling_locked_until：NULL
・update_date：DBの現在日時

※状態及び検証結果の更新情報が存在しない場合も、ポーリング対象確保情報の解除を行う。"
"更新件数が0件の場合、ポーリング対象の確保権限が失われたものとして、VP検証結果の保存を行わず、対象Sessionの処理を終了する。

■ログ情報
・ログレベル：WARN
・ログメッセージ：Presentation Request polling lock is no longer valid.
・出力情報：Session ID"
"更新後のstatusがPRESENTEDの場合、VP検証結果を保存する。

■登録対象テーブル
・vp

■登録情報
・session_id：Verification Session ID
・group_id：グループID
・vp_token：取得したVP Token情報
・verify_result：取得した検証結果情報
・create_date：DBの現在日時
・update_date：DBの現在日時

※VP Token情報が存在しない場合はNULLとする。
※検証結果に含まれる検証ルールの認証情報等は除外して保存する。
※state及びuser_idは使用せず、NULLとする。"
"同一session_idのVP検証結果が登録済みの場合、既存情報を更新する。

■更新対象テーブル
・vp

■更新条件
・session_id：Verification Session ID
・group_id：グループID

■更新情報
・vp_token：取得したVP Token情報
・verify_result：取得した検証結果情報
・update_date：DBの現在日時

Presentation Request状態管理情報の更新及びVP検証結果の保存は、同一トランザクション内で行う。"
"トランザクションのコミット完了後、Presentation Requestの状態が変更された場合、状態変更情報をログに出力する。

■ログ情報
・ログレベル：INFO
・ログメッセージ：Presentation Request status changed.
・出力情報：Session ID、flow、request_id、変更前後のstatus、result、result_reason"
"保存したPresentation Request状態管理情報及びVP検証結果は、今回の対応では保持期間を設けず、自動削除を行わない。

保存した情報は、対象Presentation Requestを発行したVerifier（group_id）の管理者のみ参照可能とする。

VP Token、VC Token、証明書の詳細情報、提示者DID、Verification Session Response全体及び検証ルールに含まれる認証情報は、ログに出力しない。"
"【DBエラー処理】

DB処理中にエラーが発生した場合、実行中のトランザクションをロールバックし、エラーログを出力する。

■エラー情報
・ログレベル：ERROR
・エラーメッセージ：Presentation Request polling DB error.
・出力情報：Session ID（取得済みの場合）、Error Code、エラー内容

新規ポーリング対象の取得及び処理を中止し、実行中の処理の完了後、今回のポーリング処理を終了する。

確保済みのポーリング対象のうち、処理が完了していないレコードについては、ポーリング実行間隔及び確保期限の経過後に再取得可能とする。

Cloud Verifier APIは停止せず、次回のポーリング処理を設定された実行間隔に従って実行する。"
"【ポーリング停止処理】

Cloud Verifier API停止時（SIGTERMまたはSIGINT受信時）、新規ポーリング処理及びHTTPリクエストの受付を停止する。

実行中の処理の完了を待ち、DBコネクションプールをクローズする。

※停止処理タイムアウトは設定値を使用する。デフォルト値は30秒とする。

停止処理が正常に完了した場合、ログを出力し、Cloud Verifier APIを正常終了する。

■ログ情報
・ログレベル：INFO
・ログメッセージ：Presentation Request polling stopped.
・終了コード：0"
"停止処理中にエラーが発生した場合、または設定された停止処理タイムアウトを超過した場合、エラーログを出力し、Cloud Verifier APIを異常終了する。

■エラー情報
・ログレベル：ERROR
・エラーメッセージ：Presentation Request polling shutdown failed.
・出力情報：エラー情報
・終了コード：1"




処理内容
ポーリング起動処理
Cloud Verifier API起動時、ポーリング設定情報を取得し、設定値の妥当性を検証する。

ポーリング設定情報の詳細については、設定ファイル仕様書を参照すること。

設定情報が不正な場合、エラーログを出力し、HTTPサーバを起動せずにCloud Verifier APIを異常終了する。

■エラー情報

・ログレベル：ERROR

・エラーメッセージ：Invalid Presentation Request polling configuration: {key}

・終了コード：1

—————————————————

ポーリングが無効に設定されている場合、ポーリング処理を開始しない。

ポーリングが有効に設定されている場合、HTTPサーバの起動完了後にポーリング処理を開始する。

■ログ情報

・ログレベル：INFO

・ログメッセージ：Presentation Request polling started.

・出力情報：ポーリング設定情報

—————————————————
ポーリング実行処理
設定されたポーリング実行間隔ごとに、以下の処理を実行する。

前回のポーリング処理が終了していない場合、今回のポーリング処理を実行しない。

ポーリング対象取得処理を行い、取得したポーリング対象ごとに以下の処理を実行する。

・Verification Session情報取得処理

・Presentation Request状態判定処理

・検証結果判定処理（提示完了時のみ）

・Presentation Request状態及びVP検証結果保存処理

設定された同時処理件数を上限として、ポーリング対象を並列処理する。

ポーリング対象が存在しない場合、または1回の最大処理件数に達した場合、今回のポーリング処理を終了する。

同一回のポーリング処理内では、処理済みのSessionを再取得しない。

—————————————————

ポーリング処理終了時、処理結果をログに出力する。

■ログ情報

・ログレベル：INFO

・ログメッセージ：Presentation Request polling completed.

・出力情報：取得件数、状態別件数、失敗件数、処理時間

—————————————————
ポーリング対象取得処理
ポーリング対象となるPresentation Request状態管理情報を取得する。

■検索対象テーブル

・presentation_request_status

■検索条件

・statusがUNPRESENTEDまたはPRESENTINGであること。

・last_checked_atがNULL、またはDBの現在日時からポーリング実行間隔を減算した日時以前であること。

・polling_locked_untilがNULL、またはDBの現在日時以前であること。

・今回のポーリング処理で未処理のSessionであること。

■ソート条件

・last_checked_at：昇順（NULLを優先）

・create_date：昇順

・session_id：昇順

■取得件数

・設定された同時処理件数を上限とする。

・1回の最大処理件数の残件数を超えないこと。

■取得情報

・session_id：Verification Session ID

・flow：発行種別

・request_id：Presentation Request ID

・group_id：グループID

・status：Presentation Request状態

・waltid_status：walt.id Verifier2のSession状態

・expires_at：有効期限

・last_checked_at：前回確認日時

・processing_since：検証処理開始確認日時

・error_count：連続エラー回数

複数のCloud Verifier APIインスタンスによる同時取得を防止するため、FOR UPDATE SKIP LOCKEDを使用する。

—————————————————

取得したPresentation Request状態管理情報のポーリング対象確保情報を更新する。

■更新対象テーブル

・presentation_request_status

■更新条件

・session_id：取得したVerification Session ID

■更新情報

・polling_token：新規生成したUUID

・polling_locked_until：DBの現在日時＋ポーリング対象確保時間

・last_checked_at：DBの現在日時

・update_date：DBの現在日時

※更新前のlast_checked_atは、後続の有効期限切れ判定で使用するため保持する。

ポーリング対象の取得及び確保情報の更新は、同一トランザクション内で行う。

更新完了後、トランザクションをコミットし、DBのレコードロックを解放する。

walt.id Verifier2へのHTTP通信中は、DBのレコードロックを保持しない。

—————————————————
Verification Session情報取得処理
取得したVerification Session IDを使用し、walt.id Verifier2からVerification Session情報を取得する。

■エンドポイント

GET /verification-session/{sessionId}/info

■パスパラメータ

・sessionId：Verification Session ID

■取得情報

・Verification Session情報

※アクセストークンの指定は不要とする。

※HTTP通信タイムアウトは設定値を使用する。

—————————————————

HTTPステータスが200または404の場合、Presentation Request状態判定処理を行う。

—————————————————

タイムアウト、接続エラー、またはHTTPステータスが5xxの場合、連続エラー回数を1加算し、警告ログを出力する。

■更新情報

・error_count：現在のerror_count＋1

■ログ情報

・ログレベル：WARN

・ログメッセージ：Failed to get Verification Session information.

・出力情報：Session ID、HTTP StatusまたはError Code、error_count

連続エラー回数が設定された閾値以上の場合、エラーログを出力する。

■エラー情報

・ログレベル：ERROR

・エラーメッセージ：Verification Session information retrieval error threshold exceeded.

・出力情報：Session ID、error_count、直近のエラー情報

Presentation Requestの状態は変更せず、次回以降のポーリング処理で再取得する。

—————————————————

HTTPステータスが404以外の4xxの場合、連続エラー回数を1加算し、エラーログを出力する。

■更新情報

・error_count：現在のerror_count＋1

■エラー情報

・ログレベル：ERROR

・エラーメッセージ：Verification Session information request failed.

・出力情報：Session ID、HTTP Status、error_count

Presentation Requestの状態は変更せず、次回以降のポーリング処理で再取得する。

—————————————————
Presentation Request状態判定処理
Verification Session情報の取得結果をもとに、Presentation Requestの状態を判定する。

HTTPステータスが200で、取得したstatusが定義済みの状態である場合、以下の共通更新情報を設定する。

■共通更新情報

・waltid_status：取得したstatus

・error_count：0

終端状態（PRESENTED、EXPIRED、LOST）に遷移する場合、以下の情報を設定する。

・finished_at：DBの現在日時

—————————————————

【HTTPステータスが200の場合】
statusがACTIVEまたはUNUSEDの場合
Presentation Requestの状態を未提示とする。

■更新情報

・status：UNPRESENTED

・processing_since：NULL

—————————————————
statusがIN_USEの場合
Presentation Requestの状態を提示中とする。

■更新情報

・status：PRESENTING

※processing_sinceの設定及び検証処理タイムアウトの判定は行わない。

—————————————————
statusがVALIDATING_RECEIVED_REQUESTまたはPROCESSING_FLOWの場合
Presentation Requestの状態を提示中とする。

processing_sinceがNULLの場合、検証処理開始確認日時を設定する。

■更新情報

・status：PRESENTING

・processing_since：DBの現在日時（未設定の場合のみ）

—————————————————

processing_sinceが設定済みであり、DBの現在日時がprocessing_sinceに検証処理タイムアウトを加算した日時以降の場合、Presentation Requestの状態を確認不能とする。

■更新情報

・status：LOST

・result_reason：PROCESSING_TIMEOUT

■ログ情報

・ログレベル：WARN

・ログメッセージ：Verification Session processing timeout.

・出力情報：Session ID、result_reason、変更前のstatus、expires_at、更新前のlast_checked_at、processing_since

—————————————————
statusがSUCCESSFULまたはFAILEDの場合
検証結果判定処理を行い、検証結果及び検証結果理由を取得する。

Verification Session情報から提示者DIDを取得する。

提示者DIDを取得できない場合はNULLとし、複数の異なるDIDを取得した場合は、重複を除外してカンマ区切りで保持する。

■更新情報

・status：PRESENTED

・presenter_did：提示者DID

・result：検証結果

・result_reason：検証結果理由

—————————————————
statusがEXPIREDの場合
Presentation Requestの状態を有効期限切れとする。

■更新情報

・status：EXPIRED

—————————————————
上記以外のstatusの場合
Presentation Requestの状態は変更せず、警告ログを出力する。

■ログ情報

・ログレベル：WARN

・ログメッセージ：Unexpected Verification Session status.

・出力情報：Session ID、取得したstatus

次回以降のポーリング処理で再取得する。

—————————————————

【HTTPステータスが404の場合】

以下の条件をすべて満たす場合、Presentation Requestの状態を有効期限切れとする。

・DBの現在日時がexpires_at以降であること。

・statusがUNPRESENTED、またはstatusがPRESENTINGかつwaltid_statusがIN_USEであること。

・更新前のlast_checked_atがNULLではなく、expires_atより前であること。

■更新情報

・status：EXPIRED

・error_count：0

—————————————————

上記の条件を満たさない場合、Presentation Requestの状態を確認不能とする。

■更新情報

・status：LOST

・result_reason：SESSION_NOT_FOUND

・error_count：0

■ログ情報

・ログレベル：WARN

・ログメッセージ：Verification Session not found.

・出力情報：Session ID、result_reason、変更前のstatus、expires_at、更新前のlast_checked_at、processing_since

—————————————————

Verification Session情報の解析に失敗した場合、Presentation Requestの状態は変更せず、警告ログを出力する。

■ログ情報

・ログレベル：WARN

・ログメッセージ：Failed to parse Verification Session information.

・出力情報：Session ID、エラー情報

次回以降のポーリング処理で再取得する。

—————————————————
検証結果判定処理
Verification Session情報をもとに、以下の順序で検証結果を判定する。
VP提示件数上限超過の場合
presented_raw_data.vpTokenから、クエリごとのVP提示件数を取得する。

いずれかのクエリにおいてVP提示件数が2件以上の場合、検証失敗とする。

■判定結果

・result：FAILURE

・result_reason：VP_COUNT_EXCEEDED

※VP提示件数はクエリ単位で判定する。複数クエリのVP提示件数の合計では判定しない。

—————————————————
statusがSUCCESSFULの場合
検証成功とする。

■判定結果

・result：SUCCESS

・result_reason：NULL

—————————————————
旧形式SD-JWTのvct#integrity未設定の場合
statusがFAILEDであり、以下の条件をすべて満たす場合、旧形式SD-JWTとして検証成功とする。

・failure.typeがvc_policy_violationsであること。

・VPの検証ルールがすべて成功していること。

・失敗したVCの検証ルールがvct-integrityのみであること。

・失敗したvct-integrityのerrorが「vct#integrity claim is missing」で始まること。

※VCの検証ルールは、vc_policies及びspecific_vc_policiesを対象とする。

※successがtrueではない検証ルールを失敗として扱う。

■判定結果

・result：SUCCESS

・result_reason：LEGACY_VCT_INTEGRITY

—————————————————
上記以外のFAILEDの場合
検証失敗とする。

■判定結果

・result：FAILURE

・result_reason：POLICY_FAILED

—————————————————
Presentation Request状態及びVP検証結果保存処理
Presentation Request状態判定処理及び検証結果判定処理で設定した更新情報をもとに、Presentation Request状態管理情報を更新する。

■更新対象テーブル

・presentation_request_status

■更新条件

・session_id：取得したVerification Session ID

・group_id：取得したグループID

・statusがUNPRESENTEDまたはPRESENTINGであること。

・polling_tokenがポーリング対象確保時に設定した値と一致すること。

・polling_locked_untilがDBの現在日時より後であること。

■更新情報

・状態判定処理及び検証結果判定処理で設定した更新情報

・polling_token：NULL

・polling_locked_until：NULL

・update_date：DBの現在日時

—————————————————

更新件数が0件の場合、ポーリング対象の確保権限が失われたものとして、VP検証結果の保存を行わず、対象Sessionの処理を終了する。

■ログ情報

・ログレベル：WARN

・ログメッセージ：Presentation Request polling lock is no longer valid.

・出力情報：Session ID

—————————————————

更新後のstatusがPRESENTEDの場合、VP検証結果を保存する。

■登録対象テーブル

・vp

■登録情報

・session_id：Verification Session ID

・group_id：グループID

・vp_token：取得したVP Token情報

・verify_result：取得した検証結果情報

・create_date：DBの現在日時

・update_date：DBの現在日時

※VP Token情報が存在しない場合はNULLとする。

※検証結果に含まれる検証ルールの認証情報等は除外して保存する。

※state及びuser_idは使用せず、NULLとする。

—————————————————

同一session_idのVP検証結果が登録済みの場合、既存情報を更新する。

■更新対象テーブル

・vp

■更新条件

・session_id：Verification Session ID

・group_id：グループID

■更新情報

・vp_token：取得したVP Token情報

・verify_result：取得した検証結果情報

・update_date：DBの現在日時

Presentation Request状態管理情報の更新及びVP検証結果の保存は、同一トランザクション内で行う。

—————————————————

Presentation Requestの状態が変更された場合、状態変更情報をログに出力する。

■ログ情報

・ログレベル：INFO

・ログメッセージ：Presentation Request status changed.

・出力情報：Session ID、flow、request_id、変更前後のstatus、result、result_reason

—————————————————

保存したPresentation Request状態管理情報及びVP検証結果は、今回の対応では保持期間を設けず、自動削除を行わない。

VP Token、証明書の詳細情報、Verification Session Response全体及び検証ルールに含まれる認証情報は、ログに出力しない。

—————————————————
DBエラー処理
DB処理中にエラーが発生した場合、実行中のトランザクションをロールバックし、エラーログを出力する。

■エラー情報

・ログレベル：ERROR

・エラーメッセージ：Presentation Request polling DB error.

・出力情報：Session ID（取得済みの場合）、Error Code、エラー内容

新規ポーリング対象の取得及び処理を中止し、実行中の処理の完了後、今回のポーリング処理を終了する。

確保済みのポーリング対象のうち、処理が完了していないレコードについては、ポーリング実行間隔及び確保期限の経過後に再取得可能とする。

Cloud Verifier APIは停止せず、次回のポーリング処理を設定された実行間隔に従って実行する。

—————————————————
ポーリング停止処理
Cloud Verifier API停止時（SIGTERMまたはSIGINT受信時）、新規ポーリング処理及びHTTPリクエストの受付を停止する。

実行中の処理の完了を待ち、DBコネクションプールをクローズする。

停止処理が正常に完了した場合、ログを出力し、Cloud Verifier APIを正常終了する。

■ログ情報

・ログレベル：INFO

・ログメッセージ：Presentation Request polling stopped.

・終了コード：0

—————————————————

停止処理中にエラーが発生した場合、または設定された停止処理タイムアウトを超過した場合、エラーログを出力し、Cloud Verifier APIを異常終了する。

■エラー情報

・ログレベル：ERROR

・エラーメッセージ：Presentation Request polling shutdown failed.

・出力情報：エラー情報

・終了コード：1
