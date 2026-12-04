/**
 * EC公開鍵の一致チェック
 *
 * @param {Object} jwk1 比較元の公開鍵（JWK）
 * @param {Object} jwk2 比較先の公開鍵（JWK）
 * @returns {boolean} 公開鍵が一致する場合はtrue
 */
const isSamePublicKey = (jwk1, jwk2) => {
  if (!jwk1 || !jwk2) {
    return false
  }

  // EC公開鍵であることを確認
  if (jwk1.kty !== 'EC' || jwk2.kty !== 'EC') {
    return false
  }

  // 公開鍵の必須項目を確認
  if (
    !jwk1.crv ||
    !jwk1.x ||
    !jwk1.y ||
    !jwk2.crv ||
    !jwk2.x ||
    !jwk2.y
  ) {
    return false
  }

  // 公開鍵の一致チェック
  return (
    jwk1.kty === jwk2.kty &&
    jwk1.crv === jwk2.crv &&
    jwk1.x === jwk2.x &&
    jwk1.y === jwk2.y
  )
}


/**
 * SD-JWT証明書の持ち主を確認する
 *
 * 証明書のcnfに設定されている公開鍵と、
 * ウォレットが保有するDIDの公開鍵を比較する。
 *
 * @param {Object} cnf 証明書の持ち主の鍵情報
 * @param {Object[]} dids ウォレットのDID一覧
 * @returns {void}
 * @throws {Error} CredentialHolderMismatchError
 */
const validateCredentialHolder = (cnf, dids = []) => {
  // 証明書の持ち主の公開鍵を取得
  const holderPublicKey = cnf?.jwk

  // 持ち主の公開鍵が存在しない場合はエラー
  if (!holderPublicKey) {
    const error = new Error(
      'The credential does not contain a holder public key.'
    )
    error.code = 'CredentialHolderMismatchError'
    throw error
  }

  // ウォレットが保有するDIDの公開鍵と比較
  const matched = dids.some((didInfo) => {
    const verificationMethods =
      didInfo?.document?.verificationMethod || []

    return verificationMethods.some((verificationMethod) =>
      isSamePublicKey(
        holderPublicKey,
        verificationMethod?.publicKeyJwk
      )
    )
  })

  // 一致する公開鍵が存在しない場合はエラー
  if (!matched) {
    const error = new Error(
      'The credential does not belong to the holder.'
    )
    error.code = 'CredentialHolderMismatchError'
    throw error
  }
}


/**
 * 証明書追加サービス
 *
 * SD-JWT形式の場合は、証明書の持ち主を確認します。
 *
 * 基本4情報の場合は、既存の証明書と発行日時を比較し、
 * 新しい証明書であれば既存証明書を削除して置き換えます。
 *
 * @param {Object} params 証明書追加パラメータ
 * @returns {Promise<{rsId: string}>} 追加した証明書のリソースID
 */
const addCredential = async (params) => {
  logger.debug('*** addCredential start ***')

  let result = {}
  let walletId
  let credentialId

  try {
    const {
      certJwt,
      certName,
      certExplanation,
      docId: requestedDocId,
    } = params

    let { rsId } = params

    // リクエスト用ユーザ情報を取得
    const { userId, userName } =
      getRequestUserInfoByRealmName(params)

    // 個人ウォレットを取得
    const { wallet } = await hasPersonalWallet(userId, true)
    walletId = wallet.waltidWallet

    // JWT / SD-JWTを検証して解析
    const { format, payload } =
      parseCredentialForAdd(certJwt)

    // SD-JWT形式の場合、証明書の持ち主を確認
    if (format === WALTID_FORMAT_TYPES.SD_JWT_VC) {
      // 証明書の持ち主の鍵情報を取得
      const cnf = payload?.cnf

      // walt.id DID一覧取得
      const dids = await wallet2Service.getDids(walletId)

      // 証明書の持ち主を確認
      validateCredentialHolder(cnf, dids)
    }

    // リクエストにrsIdが指定されていない場合は新規発行
    if (!rsId) {
      rsId = v4()
    }

    // 証明書情報を取得
    const credential = payload?.vc || payload
    const credentialSubject = credential?.credentialSubject
    const vct = credential?.vct

    const issuanceDate = credential?.issuanceDate || null
    const expirationDate = credential?.expirationDate || null
    const issuer = credential?.issuer || null
    const subject = credentialSubject?.id || null

    // credentialSubjectのハッシュ値
    const sha256CredentialSubject = sha256(
      JSON.stringify(credentialSubject)
    )

    // 基本4情報かどうかを判定
    const isB4d = isBase4InfoCredential({ vct })
    logger.debug('isB4d: ', isB4d)

    return await walletDBService.withTransaction(
      async (client) => {
        let docId = requestedDocId

        // 基本4情報の場合
        if (isB4d) {
          // 基本4情報はdocIdを固定
          docId = docIds.b4d

          // 既存の基本4情報を取得
          const existingCredentials =
            await walletDBService._select(
              client,
              'vc_wallets',
              {
                owner_id: userId,
                doc_id: docId,
              }
            )

          logger.debug(
            'existingB4dCredentials: ',
            JSON.stringify(existingCredentials, null, 2)
          )

          // 既存の基本4情報が存在する場合
          if (existingCredentials.length > 0) {
            const existingCredential = existingCredentials[0]

            const {
              issuanceDate: existingIssuanceDate,
              waltidCredentialId: existingCredentialId,
              rsId: existingRsId,
            } = existingCredential

            // 追加対象の発行日時が既存証明書と同じか、
            // それより古ければエラー
            if (
              isDateSameOrBefore(
                issuanceDate,
                existingIssuanceDate
              )
            ) {
              const error = new Error(
                'credential already exists.'
              )
              error.code = 'Basic4InfoOldIssueDateError'
              throw error
            }

            // 発行日時が新しい場合は既存レコードを削除
            await walletDBService._remove(
              client,
              'vc_wallets',
              {
                owner_id: userId,
                rs_id: existingRsId,
              }
            )

            // ウォレット上の既存証明書を削除
            await wallet2Service.deleteCredential(
              walletId,
              existingCredentialId
            )
          }
        }

        // walt.idのウォレットへ証明書をインポート
        const importResult =
          await wallet2Service.importCredential(walletId, {
            rawCredential: certJwt,
          })

        logger.debug(
          'importResult: ',
          JSON.stringify(importResult, null, 2)
        )

        // インポートした証明書のIDを取得
        credentialId = importResult.id

        // VCウォレットテーブルへ登録
        await walletDBService._insert(
          client,
          'vc_wallets',
          {
            rs_id: rsId,
            owner_id: userId,
            owner_name: userName,
            cert_name: certName,
            cert_explanation: certExplanation,
            ...(docId !== undefined &&
            docId !== null &&
            docId !== ''
              ? { doc_id: docId }
              : {}),
            issuance_date: issuanceDate,
            expiration_date: expirationDate,
            issuer,
            subject,
            waltid_credential_id: credentialId,
            hash: `0x${sha256CredentialSubject}`,
          }
        )

        result = { rsId }

        logger.debug(
          'result: ',
          JSON.stringify(result, null, 2)
        )

        return result
      }
    )
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)

    // インポート後にエラーが発生した場合、
    // インポートした証明書をwalt.idから削除
    if (walletId && credentialId) {
      try {
        await wallet2Service.deleteCredential(
          walletId,
          credentialId
        )
      } catch (deleteError) {
        logger.error(
          'Failed to delete :',
          deleteError.message
        )
      }
    }

    throw error
  } finally {
    logger.debug('*** addCredential end ***')
  }
}


CredentialHolderMismatchError: {
  status: 400,
  message: 'The credential does not belong to the holder.',
},
