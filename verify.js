リクエストパラメータから情報を取得する。

認証情報（Access Token）からユーザ情報（ユーザID、ユーザ名）を取得する。

・ユーザID：sub
・ユーザ名：preferred_username

—————————————————

ユーザIDを使用して、ユーザが保有する個人ウォレット情報を取得する。

個人ウォレットが存在しない場合、エラーを返却する。

取得した個人ウォレット情報から、walt.idウォレットIDを取得する。

—————————————————

リクエストパラメータの証明書（certJwt）を検証及び解析し、証明書のフォーマットとペイロードを取得する。

■取得情報
・証明書フォーマット（format）
・証明書ペイロード（payload）

—————————————————

追加対象の証明書がSD-JWT形式の場合、証明書の持ち主を確認する。

証明書のペイロードから、持ち主の鍵情報（cnf）を取得する。

walt.id Wallet2 APIを呼び出し、個人ウォレットが保有するDID一覧を取得する。

■エンドポイント
GET /wallet/{walletId}/dids

■リクエスト情報
・walletId：取得した個人ウォレットのwalt.idウォレットID

取得したDIDの公開鍵と、証明書のcnfに設定されている公開鍵（jwk）を比較する。

■比較対象項目
・kty：鍵種別
・crv：楕円曲線の種類
・x：公開鍵のX座標
・y：公開鍵のY座標

個人ウォレットが保有するDIDの公開鍵のうち、証明書の持ち主の公開鍵と一致するものが1件以上存在する場合、後続処理を行う。

以下のいずれかの条件に該当する場合、エラーを返却する。

■チェック内容
・証明書のcnfに持ち主の公開鍵（jwk）が設定されていない場合。
・個人ウォレットが保有するDIDが存在しない場合。
・証明書の持ち主の公開鍵と一致するDIDの公開鍵が存在しない場合。

■エラー情報
・エラーコード：CredentialHolderMismatchError

※ JWT VC形式の証明書の場合、本チェックは実施しない。

—————————————————

リクエストパラメータにリソースID（rsId）が指定されていない場合、UUID（Version 4）を生成し、リソースIDとして設定する。

—————————————————

証明書のペイロードから証明書情報を取得する。

ペイロードにvcが存在する場合はvcから、存在しない場合はペイロードから証明書情報を取得する。

■取得情報
・証明書主体情報（credentialSubject）
・証明書タイプ（vct）
・発行日時（issuanceDate）
・有効期限（expirationDate）
・発行者（issuer）
・証明書主体（credentialSubject.id）

発行日時、有効期限、発行者及び証明書主体が存在しない場合は、それぞれnullを設定する。

証明書主体情報（credentialSubject）をJSON文字列に変換し、SHA-256のハッシュ値を生成する。

—————————————————

証明書タイプ（vct）を使用して、追加対象の証明書が基本4情報であるかを判定する。

—————————————————

Cloud Wallet DBのトランザクションを開始する。

ドキュメントID（docId）にリクエストパラメータのドキュメントIDを設定する。

—————————————————

追加対象の証明書が基本4情報の場合、ドキュメントID（docId）に基本4情報用の固定値（0）を設定する。

既存の基本4情報を取得する。

■検索対象テーブル
・vc_wallets

■検索条件
・owner_id：認証情報から取得したユーザID
・doc_id：基本4情報用のドキュメントID（0）

■取得情報
・リソースID（rs_id）
・発行日時（issuance_date）
・walt.id証明書ID（waltid_credential_id）

—————————————————

既存の基本4情報が存在する場合、追加対象の証明書の発行日時と既存証明書の発行日時を比較する。

追加対象の証明書の発行日時が既存証明書の発行日時と同じ、又はそれより古い場合、エラーを返却する。

■エラー情報
・エラーコード：Basic4InfoOldIssueDateError

—————————————————

追加対象の証明書の発行日時が既存証明書の発行日時より新しい場合、Cloud Wallet DBから既存の基本4情報を削除する。

■削除対象テーブル
・vc_wallets

■削除条件
・owner_id：認証情報から取得したユーザID
・rs_id：取得した既存証明書のリソースID

walt.id Wallet2 APIを呼び出し、個人ウォレットから既存の基本4情報を削除する。

■エンドポイント
DELETE /wallet/{walletId}/credentials/{credentialId}

■リクエスト情報
・walletId：取得した個人ウォレットのwalt.idウォレットID
・credentialId：取得した既存証明書のwalt.id証明書ID

—————————————————

walt.id Wallet2 APIを呼び出し、個人ウォレットへ証明書をインポートする。

■エンドポイント
POST /wallet/{walletId}/credentials/import

■リクエスト情報
・walletId：取得した個人ウォレットのwalt.idウォレットID
・rawCredential：リクエストパラメータの証明書（certJwt）

■取得情報
・walt.id証明書ID（id）

—————————————————

インポートした証明書の情報をCloud Wallet DBに登録する。

■登録対象テーブル
・vc_wallets

■登録情報
・rs_id：リソースID
・owner_id：認証情報から取得したユーザID
・owner_name：認証情報から取得したユーザ名
・cert_name：リクエストパラメータの証明書名（certName）
・cert_explanation：リクエストパラメータの証明書説明（certExplanation）
・doc_id：設定したドキュメントID
・issuance_date：証明書の発行日時
・expiration_date：証明書の有効期限
・issuer：証明書の発行者
・subject：証明書主体
・waltid_credential_id：インポートした証明書のwalt.id証明書ID
・hash：生成した証明書主体情報のSHA-256ハッシュ値の先頭に「0x」を付与した値

※ ドキュメントIDがundefined、null又は空文字の場合、doc_idは登録項目に含めない。

—————————————————

Cloud Wallet DBのトランザクションをコミットする。

—————————————————

追加した証明書のリソースIDをレスポンスとして返却する。

■返却情報
・リソースID（rsId）

—————————————————

処理中にエラーが発生した場合、開始済みのCloud Wallet DBのトランザクションをロールバックする。

walt.idへの証明書のインポートが完了している場合、walt.id Wallet2 APIを呼び出し、インポートした証明書を個人ウォレットから削除する。

■エンドポイント
DELETE /wallet/{walletId}/credentials/{credentialId}

■リクエスト情報
・walletId：取得した個人ウォレットのwalt.idウォレットID
・credentialId：インポートした証明書のwalt.id証明書ID

証明書の削除処理中にエラーが発生した場合、エラーログを出力する。

発生元のエラーを返却する。
