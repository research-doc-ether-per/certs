パラメータ,,説明,型,必須
selectedCredentialOptions,,"提示対象証明書情報一覧
Presentation Requestの提示条件に一致する証明書情報の一覧が指定される。",array,○
,queryId,"クエリID
証明書に対応するCredential QueryのIDが指定される。",string,○
,credentialId,"証明書ID
提示条件に一致する証明書のIDが指定される。",string,○
selectedDisclosureOptions,,"選択開示情報一覧
SD-JWT形式の証明書における選択開示対象項目の情報一覧が指定される。
※ SD-JWT形式の証明書が存在しない場合は空配列が指定される。",array,
,queryId,"クエリID
選択開示対象項目に対応するCredential QueryのIDが指定される。",string,○
,credentialId,"証明書ID
選択開示対象項目を保持する証明書のIDが指定される。",string,○
,path,"開示対象項目パス
証明書データ内の開示対象項目を示すパスが配列形式で指定される。",array,○
,required,"必須開示フラグ
必須開示項目の場合はtrue、任意開示項目の場合はfalseが指定される。",boolean,○
selectCredentialDetails,,"提示対象証明書詳細情報一覧
Presentation Requestの提示条件に一致する証明書の詳細情報一覧が指定される。",array,○
,credentialId,"証明書ID
提示条件に一致する証明書のIDが指定される。",string,○
,format,"証明書フォーマット
証明書のフォーマット（jwt_vc_json又はdc+sd-jwt）が指定される。",string,○
,type,"証明書タイプ
証明書のフォーマットに応じて取得された証明書タイプが指定される。",string / null,○
,disclosures,"選択開示データ
証明書が保持するDisclosure情報が指定される。
※ Disclosure情報が存在しない場合はnullが指定される。",要確認 / null,○
,issuer,"証明書発行者情報
証明書の発行者情報が指定される。",要確認,
,credentialData,"証明書データ
証明書のデータが指定される。",object,○
groupId,,"グループID
Presentation Requestの発行元Verifierに対応するグループIDが指定される。
※ グループIDが存在しない場合はnullが指定される。",string / null,○
requestUrl,,"プレゼンテーションリクエストURL
証明書の提示に使用するPresentation Request URLが指定される。",string,○
orgWalletDidInfo,,"組織ウォレットDID情報
組織ウォレットのデフォルトDID情報が指定される。
※ 組織ユーザの場合のみ設定される。",object,
,alias,"DIDエイリアス
組織ウォレットのデフォルトDIDに設定されているエイリアスが指定される。
※ エイリアスが存在しない場合はnullが指定される。",string / null,○
,did,"DID
組織ウォレットのデフォルトDIDが指定される。",string,○
,default,"デフォルトDIDフラグ
デフォルトDIDであることを示すtrueが指定される。",boolean,○













パラメータ,,説明,型,必須
requestUrl,,"プレゼンテーションリクエストURL
証明書の提示に使用するPresentation Request URLを指定する。",string,○
selectedCredentialOptions,,"提示対象証明書情報一覧
Verifierに提示する証明書情報の一覧を指定する。",array,○
,queryId,"クエリID
提示対象証明書に対応するCredential QueryのIDを指定する。",string,○
,credentialId,"証明書ID
Verifierに提示する証明書のIDを指定する。",string,○
selectedDisclosureOptions,,"選択開示情報一覧
Verifierに開示する項目の情報一覧を指定する。
※ SD-JWT形式の証明書を提示する場合のみ指定が必要となる。",array,
,queryId,"クエリID
開示対象項目に対応するCredential QueryのIDを指定する。",string,○
,credentialId,"証明書ID
開示対象項目を保持する証明書のIDを指定する。",string,○
,path,"開示対象項目パス
証明書データ内の開示対象項目を示すパスを配列形式で指定する。",array,○
holderDid,,"証明書保有者DID
VP Tokenの生成に使用する証明書保有者のDIDを指定する。",string,○
