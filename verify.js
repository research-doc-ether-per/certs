/**
 * 指定されたパスから値を取得する
 *
 * @param {Object} data 対象データ
 * @param {Array<string|number>} path パス
 * @returns {*} 取得値
 */
const getValueByPath = (data, path) => {
  if (!Array.isArray(path) || path.length === 0) {
    return undefined
  }

  return path.reduce((value, key) => {
    if (value === null || value === undefined) {
      return undefined
    }

    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      return undefined
    }

    return value[key]
  }, data)
}


/**
 * 選択開示項目が必須かどうかを判定する
 *
 * @param {Object} credentialQuery Credential Query
 * @param {Object} claim Claim情報
 * @param {Object} credentialData Credentialデータ
 * @returns {boolean} 必須の場合はtrue
 */
const isRequiredDisclosure = (
  credentialQuery,
  claim,
  credentialData
) => {
  const claims = credentialQuery.claims || []
  const claimSets = credentialQuery.claim_sets

  // claim_setsが指定されていない場合、
  // claimsに定義された項目はすべて必須
  if (!claimSets || claimSets.length === 0) {
    return true
  }

  // Credentialが満たすことのできるclaim_setsを取得
  const matchedClaimSets = claimSets.filter((claimSet) =>
    claimSet.every((claimId) => {
      const targetClaim = claims.find(
        (item) => item.id === claimId
      )

      if (!targetClaim) {
        return false
      }

      const value = getValueByPath(
        credentialData,
        targetClaim.path
      )

      if (value === undefined) {
        return false
      }

      // valuesが指定されている場合、値の一致を確認
      if (Array.isArray(targetClaim.values)) {
        return targetClaim.values.some(
          (targetValue) => targetValue === value
        )
      }

      return true
    })
  )

  if (matchedClaimSets.length === 0) {
    throw new Error('条件に一致するClaim Setが存在しません。')
  }

  // すべてのClaim Setに含まれる項目を必須とする
  return matchedClaimSets.every(
    (claimSet) => claimSet.includes(claim.id)
  )
}

/**
 * 選択開示情報一覧を生成する
 *
 * @param {string} queryId Credential Query ID
 * @param {string} credentialId Credential ID
 * @param {Object} credentialQuery Credential Query
 * @param {Object} credentialData Credentialデータ
 * @returns {Object[]} 選択開示情報一覧
 */
const createSelectedDisclosureOptions = (
  queryId,
  credentialId,
  credentialQuery,
  credentialData
) => {
  const claims = credentialQuery.claims || []

  const selectedDisclosureOptions = []

  for (const claim of claims) {
    const { path } = claim

    if (!Array.isArray(path) || path.length === 0) {
      continue
    }

    // 対象Claimの値を取得
    const value = getValueByPath(
      credentialData,
      path
    )

    // 対象Claimが存在しない場合は対象外とする
    if (value === undefined) {
      continue
    }

    // valuesが指定されている場合、値の一致を確認
    if (
      Array.isArray(claim.values) &&
      !claim.values.some(
        (targetValue) => targetValue === value
      )
    ) {
      continue
    }

    // 必須項目かどうかを判定
    const required = isRequiredDisclosure(
      credentialQuery,
      claim,
      credentialData
    )

    selectedDisclosureOptions.push({
      queryId,
      credentialId,
      path,
      required,
    })
  }

  return selectedDisclosureOptions
}

/**
 * プレゼンテーションリクエスト解決サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} プレゼンテーションリクエスト解決結果
 */
const parsePresentationRequest = async (params) => {
  logger.debug('**** parsePresentationRequest start ****')
  logger.debug('params: ', JSON.stringify(params, null, 2))

  const { realmName } = params

  let result = {}

  try {
    // Realm名に応じてリクエスト用ユーザ情報を取得
    const { userId, userName } =
      getRequestUserInfoByRealmName(params)

    // 個人ウォレット存在かどうかのチェック
    const { wallet } = await hasPersonalWallet(userId, true)
    const walletId = wallet.waltidWallet

    let orgWalletDid

    // 組織ユーザの場合
    if (realmName === keycloak.allowedRealms.organization) {
      // 組織WalletのデフォルトDIDを取得
      const walletInfo = await wallet2Service.getWallet(
        walletId
      )

      logger.debug(
        'walletInfo: ',
        JSON.stringify(walletInfo, null, 2)
      )

      orgWalletDid = walletInfo.defaultDidId || null
    }

    // Presentation Request情報を取得
    const presentationRequestInfo =
      await getPresentationRequestInfo({
        realmName,
        url: params?.url,
        id: params?.id,
        ...(realmName === keycloak.allowedRealms.organization
          ? { orgWalletDid } // 組織ユーザの場合
          : { userName }), // 個人ユーザの場合
      })

    const id = presentationRequestInfo.id
    const groupId = presentationRequestInfo.groupId || null

    let requestUrl =
      presentationRequestInfo.presentationRequestUrl

    let sessionId =
      presentationRequestInfo.presentationRequestSessionId

    const requestExists = requestUrl ? true : false

    if (!requestExists) {
      // Verifier APIを呼び出して
      // Presentation Request URLを発行
      requestUrl = await issuePresentationRequestUrl({
        realmName,
        groupId,
        postData: {
          ...(realmName === keycloak.allowedRealms.organization
            ? { id, walletDid: orgWalletDid } // 組織ユーザの場合
            : { id, userName }), // 個人ユーザの場合
        },
      })

      // 発行されたPresentation Request URLからsessionIdを取得
      sessionId = getSessionIdFromRequestUrl(requestUrl)
    }

    // Presentation Request URLからVerifierのエンドポイントを取得
    const verifierEndpoint =
      getVerifierEndpointFromRequestUrl(requestUrl)

    // 個人／組織で発行した場合、
    // Presentation Requestの有効性を確認
    if (requestExists) {
      await verifier2Service.validatePresentationRequest(
        sessionId,
        verifierEndpoint
      )
    }

    // Authorization Requestを確認
    await verifier2Service.getAuthorizationRequest(
      sessionId,
      verifierEndpoint
    )

    // Presentation Requestを解析
    const resolvedRequest =
      await wallet2Service.resolvePresentationRequest(
        walletId,
        requestUrl
      )

    const dcqlQuery = resolvedRequest.dcqlQuery

    if (!dcqlQuery) {
      throw new Error(
        'Authorization Request に DCQL Query が存在しません。'
      )
    }

    // 条件に一致するCredentialを検索
    const matchResult =
      await wallet2Service.matchPresentationCredentials(
        walletId,
        dcqlQuery
      )

    if (!matchResult.matchCount) {
      throw new Error(
        '条件に一致する Credential が存在しません。'
      )
    }

    const matchedCredentialIds =
      matchResult.matchedCredentialIds || {}

    const selectedCredentialOptions = []
    const selectCredentialDetails = []
    const selectedDisclosureOptions = []

    // 提示するCredentialを選択
    for (const [queryId, credentialIds] of Object.entries(
      matchedCredentialIds
    )) {
      if (!credentialIds || credentialIds.length === 0) {
        continue
      }

      // Query IDに対応するCredential Queryを取得
      const credentialQuery = (dcqlQuery.credentials || []).find(
        (item) => item.id === queryId
      )

      if (!credentialQuery) {
        throw new Error(
          'Credential Query is not found.'
        )
      }

      for (const credentialId of credentialIds) {
        // Credential詳細情報を取得
        const credentialDetail =
          await wallet2Service.getCredential(
            walletId,
            credentialId
          )

        const { credential } = credentialDetail
        const disclosures = credential?.disclosures || null

        const { credentialData } = credential

        const issuer = credentialData.issuer
        const format = credential.format
        const credentialDefinitionType = credentialData.type
        const vct = credentialData.vct

        // クレデンシャルのフォーマットに応じて、
        // クレデンシャルタイプを取得
        const type = extractCredentialType(
          credentialDefinitionType,
          vct,
          format
        )

        // 提示対象Credential情報を設定
        selectedCredentialOptions.push({
          queryId,
          credentialId,
        })

        // 提示対象Credential詳細情報を設定
        selectCredentialDetails.push({
          credentialId,
          format,
          type,
          disclosures,
          issuer,
          credentialData,
        })

        // SD-JWTの場合、選択開示情報を設定
        if (format === 'dc+sd-jwt') {
          selectedDisclosureOptions.push(
            ...createSelectedDisclosureOptions(
              queryId,
              credentialId,
              credentialQuery,
              credentialData
            )
          )
        }
      }
    }

    logger.debug(
      'selectedCredentialOptions count: ',
      selectedCredentialOptions.length
    )

    logger.debug(
      'selectCredentialDetails count: ',
      selectCredentialDetails.length
    )

    logger.debug(
      'selectedDisclosureOptions count: ',
      selectedDisclosureOptions.length
    )

    result = {
      selectedCredentialOptions,
      selectCredentialDetails,
      selectedDisclosureOptions,
      groupId,
      requestUrl,
    }

    return result
  } catch (error) {
    throw handleServiceError(error)
  } finally {
    logger.debug('**** parsePresentationRequest end ****')
  }
}
