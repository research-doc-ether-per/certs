/**
 * 基本4情報VC発行サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} 基本4情報VC発行結果
 */
const issueBasicInfoVC = async (params) => {
  logger.debug('**** issueBasicInfoVC start ****')

  const {
    userId,
    realmName,
    image,
    holderDid,
    holderKid,
    holderJwk,
  } = params

  let result = {}

  try {
    // PATトークンを取得する
    const access_token =
      await getSpecificIssuerApiPatToken({ realmName })

    // SmartLiTA APIから基本4情報を取得する
    let basic4Info = await fetchBasic4InfoFromSmartLiTA(
      userId,
      access_token
    )

    // 基本4情報に有効終了日のキーが存在するかチェックする
    if (
      !Object.prototype.hasOwnProperty.call(
        basic4Info,
        'expiration_datetime'
      )
    ) {
      basic4Info.expiration_datetime =
        getUtcDate1YearLater()
    }

    // 基本4情報の有効終了日がnullまたはundefinedの場合、
    // 現在日時から1年後の日付を設定する
    if (
      basic4Info.expiration_datetime === null ||
      basic4Info.expiration_datetime === undefined
    ) {
      basic4Info.expiration_datetime =
        getUtcDate1YearLater()
    }

    // 基本4情報の各プロパティの値にnullまたはundefinedが
    // 含まれている場合、空文字に変換する
    basic4Info =
      replaceNullsWithEmptyStrInObj(basic4Info)

    let {
      name,
      address,
      birthdate,
      gender,
      expiration_datetime,
    } = basic4Info

    // 有効終了日が空の場合、現在日時から1年後の日付を設定する
    if (!expiration_datetime) {
      expiration_datetime =
        getUtcDate1YearLater()
    }

    // Issuer設定情報を取得する
    const {
      issuerKey,
      issuerDid,
      verificationMethodId,
    } = issuer

    // 証明書IDを生成する
    const credentialId = `urn:uuid:${v4()}`

    // 有効終了日の日付フォーマットとタイムゾーンを取得する
    const dateFormat =
      getFormatByDate(expiration_datetime)

    // 有効終了日をUnix Time（秒）に変換する
    const expirationUnixTime = Math.floor(
      new Date(expiration_datetime).getTime() / 1000
    )

    if (!Number.isSafeInteger(expirationUnixTime)) {
      throw new Error(
        'Invalid expiration_datetime.'
      )
    }

    // 基本4情報及び画像情報からDisclosureとDigestを生成する
    const disclosures = []
    const digests = []

    const hidden = {
      name,
      address,
      birthdate,
      gender,
      image: image || '',
    }

    for (const [k, v] of Object.entries(hidden)) {
      const { disclosure, digest } =
        makeDisclosure(k, v)

      disclosures.push(disclosure)
      digests.push(digest)
    }

    // 現在日時をUnix Time（秒）で取得する
    const now = Math.floor(Date.now() / 1000)

    // 基本4情報VC定義から不要な項目を除外する
    const {
      format,
      sub,
      credentialStatus,
      ...credentialData
    } = basicInfoCredentialData

    // SD-JWT VC Payloadを生成する
    const payload = {
      ...credentialData,

      credentialSubject: {
        id: holderDid,
        expirationDate: expiration_datetime,
        _sd: digests,
      },

      id: credentialId,
      nbf: now,
      exp: expirationUnixTime,
      issuer: issuerDid,
      issuanceDate:
        getCurrentISODateByFormat(dateFormat),
      expirationDate: expiration_datetime,
      iss: issuerDid,

      cnf: {
        jwk: {
          ...holderJwk,
          kid: holderKid,
        },
      },

      display: [],
    }

    // Issuerの署名鍵を使用してJWSを生成する
    const jws = await new SignJWT(payload)
      .setProtectedHeader({
        alg: 'ES256',
        kid: verificationMethodId,
        typ: 'dc+sd-jwt',
      })
      .sign(
        await importJWK(
          issuerKey?.jwk,
          'ES256'
        )
      )

    // JWSの末尾にDisclosureを「~」区切りで付加し、
    // SD-JWTを生成する
    const presentation = [
      jws,
      ...disclosures,
      '',
    ].join('~')

    // レスポンス情報を設定する
    result = {
      jwt: presentation,
    }

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)

    throw error
  } finally {
    logger.debug('**** issueBasicInfoVC end ****')
  }
}
