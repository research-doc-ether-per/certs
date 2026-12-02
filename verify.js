/**
 * VP Token生成用の選択開示情報を生成する
 *
 * @param {Object[]} selectedCredentialOptions 選択されたCredential情報
 * @param {Object[]} selectedDisclosureOptions 選択されたDisclosure情報
 * @returns {Object[]} VP Token生成用の選択開示情報
 */
const createBuildVpDisclosureOptions = (
  selectedCredentialOptions = [],
  selectedDisclosureOptions = []
) => {
  return selectedDisclosureOptions
    .filter((disclosure) =>
      selectedCredentialOptions.some(
        (credential) =>
          credential.queryId === disclosure.queryId &&
          credential.credentialId === disclosure.credentialId
      )
    )
    .map(({ queryId, credentialId, path }) => ({
      queryId,
      credentialId,
      path: convertDisclosurePath(path),
    }))
}


/**
 * 選択開示パスを文字列形式に変換する
 *
 * @param {Array<string|number>|string} path 選択開示パス
 * @returns {string} 文字列形式の選択開示パス
 */
const convertDisclosurePath = (path) => {
  if (typeof path === 'string' && path.length > 0) {
    return path
  }

  if (!Array.isArray(path) || path.length === 0) {
    throw new Error('Invalid disclosure path.')
  }

  return path
    .map((item) => {
      if (typeof item === 'string') {
        return JSON.stringify(item)
      }

      if (Number.isInteger(item) && item >= 0) {
        return `[${item}]`
      }

      throw new Error('Invalid disclosure path.')
    })
    .join('.')
}


/**
 * 証明書提示サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} 証明書提示結果
 */
const presentCredential = async (params) => {
  logger.debug('**** presentCredential start ****')

  const {
    requestUrl,
    selectedCredentialOptions,
    selectedDisclosureOptions = [],
    holderDid,
  } = params

  try {
    // Realm名に応じてリクエスト用ユーザ情報を取得
    const { userId } = getRequestUserInfoByRealmName(params)

    // 個人ウォレット存在かどうかのチェック
    const { wallet } = await hasPersonalWallet(userId, true)
    const walletId = wallet.waltidWallet

    // 提示対象のDisclosure情報を生成
    const disclosureOptions = createBuildVpDisclosureOptions(
      selectedCredentialOptions,
      selectedDisclosureOptions
    )

    // VP Tokenを生成
    const vpTokenResult = await wallet2Service.buildVpToken(
      walletId,
      {
        requestUrl,
        selectedCredentialOptions,
        selectedDisclosureOptions: disclosureOptions,
        did: holderDid,
      }
    )

    if (!vpTokenResult?.vpToken) {
      throw new Error('vpToken が生成されませんでした。')
    }

    // Presentation Response送信用パラメータを生成
    const responseParams = {
      requestUrl,
      vpToken: vpTokenResult.vpToken,
    }

    if (vpTokenResult.idToken) {
      responseParams.idToken = vpTokenResult.idToken
    }

    // Presentation Responseを送信
    const responseResult =
      await wallet2Service.sendPresentationResponse(
        walletId,
        responseParams
      )

    // Presentation Responseの送信結果を確認
    if (responseResult?.transmission_success === false) {
      throw new Error('Presentation Response の送信に失敗しました。')
    }

    return {}
  } catch (error) {
    throw handleServiceError(error)
  } finally {
    logger.debug('**** presentCredential end ****')
  }
}
