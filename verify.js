/**
 * 指定されたURLからバイナリデータを取得する
 *
 * @param {string} url 取得対象URL
 * @returns {Promise<Object>} 取得結果
 */
const handleGetBinary = async (url) => {
  logger.debug("*** handleGetBinary ***");

  const config = {
    url: url,
    method: "GET",
    responseType: "arraybuffer",
  };

  return await fetchRetry(config);
};



module.exports = {
  handleGet,
  handlePost,
  handlePatch,
  handleGetBinary,
};


const crypto = require('crypto')
const { handleGetBinary } = require('../fetchService')

/**
 * SD-JWTのType MetadataのIntegrityを取得する
 *
 * @param {string} vct Type Metadata URL
 * @returns {Promise<string>} Type MetadataのIntegrity
 */
const getVctIntegrity = async (vct) => {
  logger.debug('**** getVctIntegrity start ****')

  try {
    // Type Metadata URLを確認する
    if (typeof vct !== 'string' || !vct.trim()) {
      throw new Error('Type Metadata URL is missing.')
    }

    const url = new URL(vct)

    if (url.protocol !== 'https:') {
      throw new Error('Invalid Type Metadata URL.')
    }

    // Type Metadataを取得する
    const response = await handleGetBinary(vct)

    // レスポンスを確認する
    if (
      response?.status < 200 ||
      response?.status >= 300 ||
      !response?.data ||
      response.data.byteLength === 0
    ) {
      throw new Error('Failed to fetch Type Metadata.')
    }

    // Type MetadataのSHA-256ハッシュを生成する
    const hash = crypto
      .createHash('sha256')
      .update(Buffer.from(response.data))
      .digest('base64url')

    return `sha256-${hash}`
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)

    error.code = 'TypeMetadataFetchError'
    throw error
  } finally {
    logger.debug('**** getVctIntegrity end ****')
  }
}

const {
  getFormatByDate,
  getCurrentISODate,
  isDateSameOrBefore,
  convertToEndOfDayUnix,
} = require('../dateService')

/**
 * Credential Offer用のPayloadを準備する
 *
 * @param {Object} params パラメータ
 * @returns {Promise<Object>} Credential Offer用Payload
 */
const prepareCredentialOfferPayload = async ({
  profile,
  credentialMetadata,
  authMethod,
  expiresInSeconds = null,
  offerData,
  issuanceDate = null,
  expirationDate = null,
  expirationDatePath = null,
  certName = null,
  docId = null,
  type = null,
  imageData = null,
  issuerDid = null,
  issuerKey = null,
  credentialStatusEnabled = true,
}) => {
  logger.debug('**** prepareCredentialOfferPayload start ****')

  try {
    // Credential MetadataからClaimsを取得する
    const claims = credentialMetadata?.claims || []

    // Claimsから各項目のPathを取得する
    const certNamePath = getClaimPathByKey(claims, 'certName')
    const typePath = getClaimPathByKey(claims, 'type')
    const docIdPath = getClaimPathByKey(claims, 'docId')
    const issuanceDatePath = getClaimPathByKey(claims, 'issuanceDate')
    const imagePath = getClaimPathByKey(claims, 'image')

    // Profileと入力データを結合する
    const credentialData = mergeCredentialData(
      profile.credentialData || {},
      offerData.credentialData || {}
    )

    // SD-JWTの場合、vct#integrityを設定する
    if (profile.format === WALTID_FORMAT_TYPES.SD_JWT_VC) {
      credentialData['vct#integrity'] = await getVctIntegrity(
        credentialData.vct
      )
    }

    // ProfileのMappingを取得する
    let mapping = cloneJson(profile.mapping || {})

    // 発行日時を設定する
    if (Array.isArray(issuanceDatePath) && issuanceDatePath.length > 0) {
      setValueByPath(credentialData, issuanceDatePath, issuanceDate)

      // 発行日時の動的Mappingを削除する
      delete mapping.issuanceDate
    }

    // 有効期限を設定・削除する
    if (Array.isArray(expirationDatePath) && expirationDatePath.length > 0) {
      if (expirationDate != null && expirationDate !== '') {
        // 指定された有効期限を設定する
        setValueByPath(credentialData, expirationDatePath, expirationDate)
      } else {
        // 有効期限が未指定の場合は削除する
        deleteValueByPath(credentialData, expirationDatePath)
      }

      // Profileの有効期限Mappingを削除する
      delete mapping.expirationDate
    }

    // SD-JWTの場合、Credential Dataの最上位に有効期限を設定する
    if (profile.format === WALTID_FORMAT_TYPES.SD_JWT_VC) {
      if (expirationDate != null && expirationDate !== '') {
        // 指定された有効期限を設定する
        credentialData.expirationDate = expirationDate

        // 有効期限の日付の日本時間23:59:59をUNIX時刻に変換する
        const exp = convertToEndOfDayUnix(expirationDate, 540)

        if (exp === null) {
          let error = new Error(
            `Invalid expirationDate: ${expirationDate}`
          )
          error.code = 'InvalidParamsError'
          error.params = [expirationDate]
          throw error
        }

        credentialData.exp = exp
      } else {
        // 有効期限が未指定の場合は削除する
        delete credentialData.expirationDate
        delete credentialData.exp
      }

      // Profileの有効期限Mappingを削除する
      delete mapping.expirationDate
      delete mapping.exp
    }

    // certNameを設定する
    if (Array.isArray(certNamePath) && certNamePath.length > 0) {
      setValueByPath(credentialData, certNamePath, certName)
    }

    // docIdを設定する
    if (Array.isArray(docIdPath) && docIdPath.length > 0) {
      setValueByPath(credentialData, docIdPath, docId)
    }

    // 証明書種別を設定する
    if (Array.isArray(typePath) && typePath.length > 0) {
      const profileType = getValueByPath(
        profile.credentialData || {},
        typePath
      )
      setValueByPath(credentialData, typePath, profileType || type)
    }

    // 証明書画像を設定する
    if (Array.isArray(imagePath) && imagePath.length > 0) {
      const requestImage = getValueByPath(
        offerData.credentialData || {},
        imagePath
      )

      const profileImage = getValueByPath(
        profile.credentialData || {},
        imagePath
      )

      // 管理者が指定した画像を優先する
      const targetImage =
        imageData || requestImage || profileImage || images?.default || null

      if (targetImage) {
        setValueByPath(credentialData, imagePath, targetImage)
      }
    }

    // Credential Offer発行ときのみにCredential Statusを設定する
    if (credentialStatusEnabled === true) {
      // Credential Status WebhookをMappingに設定する
      mapping = prepareCredentialStatusMapping({
        type,
        mapping,
        issuerDid: issuerDid || profile.issuerDid,
      })
    }

    // Credential Offer用のPayloadを生成する
    let payload = {
      profileId: profile.profileId,
      authMethod,
      valueMode: CREDENTIAL_OFFER_VALUE_MODES.BY_REFERENCE,
      credentialData,
      mapping,
    }

    // Credential Offer URLの有効期間（秒）を設定する
    if (expiresInSeconds != null) {
      payload.expiresInSeconds = expiresInSeconds
    }

    // Selective Disclosureを設定する
    if (
      offerData.selectiveDisclosure != null &&
      profile.format === WALTID_FORMAT_TYPES.SD_JWT_VC
    ) {
      // Profileと入力データを結合する
      payload.selectiveDisclosure = mergeCredentialData(
        profile.selectiveDisclosure || {},
        offerData.selectiveDisclosure || {}
      )
    }

    // Issuer DIDが指定された場合は上書きする
    if (issuerDid != null) {
      payload.issuerDid = issuerDid
    }

    // Issuer Keyが指定された場合は上書きする
    if (issuerKey != null) {
      payload.issuerKey = issuerKey
    }

    logger.debug('credential_offer payload: ', JSON.stringify(payload, null, 2))

    return payload
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('**** prepareCredentialOfferPayload end ****')
  }
}

const log4js = require('log4js')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
dayjs.extend(utc)

const logger = log4js.getLogger('dateService')

const FORMAT_1 = 'YYYY-MM-DDTHH:mm:ss.SSS[Z]'
const FORMAT_2 = 'YYYY-MM-DDTHH:mm:ss[Z]'
const FORMAT_3 = 'YYYY-MM-DDTHH:mm:ss.SSSZ'
const FORMAT_4 = 'YYYY-MM-DDTHH:mm:ssZ'

/**
 * 指定された日時を、UTC形式のunixtimeに変換して返す
 * @param {string|Date} date 指定された日時
 * @returns {integer|null} 変換されたUTC形式のunixtime。無効な日時の場合nullを返す
 */
const convertToUtcUnix = (inputDate) => {
  logger.debug('**** convertToUtcUnix start ****')
  try {
    const utc = dayjs.utc(inputDate)
    return utc.isValid() ? utc.unix() : null
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    return null
  } finally {
    logger.debug('**** convertToUtcUnix end ****')
  }
}

/**
 * 指定された日時のタイムゾーンより、フォーマットとタイムゾーンを取得する
 * @param {string} targetDate 日時
 * @returns {Object} フォーマットとタイムゾーン
 */
const getFormatByDate = (targetDate) => {
  logger.debug('**** getFormatByDate start ****')
  logger.debug('targetDate: ', targetDate)

  // ミニ秒あるかどうか
  const hasMilliseconds = /\.\d{3}/.test(targetDate)
  logger.debug('hasMilliseconds: ', hasMilliseconds)

  let timezonePart
  timezonePart = targetDate.slice(-1) === 'Z' ? 'Z' : targetDate.slice(-6)

  if (targetDate.endsWith('Z')) {
    timezonePart = targetDate.slice(-1)
  } else {
    timezonePart = targetDate.slice(-6)

    const offsetRegex = /^[+-](0[0-9]|1[0-4]):[0-5][0-9]/
    if (!offsetRegex.test(timezonePart)) {
      timezonePart = 'Invalid'
    }
  }

  logger.debug('timezonePart: ', timezonePart)

  let formatStr
  // UTC、または、無効なタイムゾーンの場合、UTC形式に設定
  if (timezonePart === 'Z' || timezonePart === 'Invalid') {
    // ミニ秒ある場合、ミニ秒まで
    formatStr = hasMilliseconds ? FORMAT_1 : FORMAT_2
  } else {
    // ミニ秒ある場合、ミニ秒まで
    formatStr = hasMilliseconds ? FORMAT_3 : FORMAT_4
  }

  const result = { format: formatStr, timezone: timezonePart }
  logger.debug('result: ', result)

  logger.debug('**** getFormatByDate end ****')

  return result
}

/**
 * 現在日時を取得する
 * ・フォーマットとタイムゾーン指定された場合、指定されたフォーマットとタイムゾーンより取得
 * ・指定されてない場合、YYYY-MM-DDTHH:mm:ss.SSSZで返す
 * @param {Object} params フォーマットとタイムゾーン
 * @returns {string} 現在日時（YYYY-MM-DDTHH:mm:ss.SSSZ / YYYY-MM-DDTHH:mm:ssZ）
 */
const getCurrentISODate = (params = {}) => {
  logger.debug('**** getCurrentISODate start ****')
  logger.debug('params: ', params)

  const { timezone, format } = params

  let date
  if (timezone && format) {
    date =
      timezone === 'Z' || timezone === 'Invalid'
        ? dayjs().utc().format(format)
        : dayjs().utcOffset(timezone).format(format)
  } else {
    date = dayjs().utc().format(FORMAT_1)
  }

  logger.debug('date: ', date)
  logger.debug('**** getCurrentISODate end ****')

  return date
}

/**
 * 一年後の日時を取得する
 * ・フォーマットとタイムゾーン指定された場合、指定されたフォーマットとタイムゾーンより取得
 * ・指定されてない場合、YYYY-MM-DDTHH:mm:ss.SSSZで返す
 * @param {Object} params フォーマットとタイムゾーン
 * @returns {string} 一年後の日時（YYYY-MM-DDTHH:mm:ss.SSSZ / YYYY-MM-DDTHH:mm:ssZ）
 */
const get1YearLaterISODate = (params = {}) => {
  logger.debug('**** get1YearLaterISODate start ****')
  logger.debug('params: ', params)

  const { timezone, format } = params

  let date
  if (timezone && format) {
    date =
      timezone === 'Z' || timezone === 'Invalid'
        ? dayjs().utc().add(1, 'year').format(format)
        : dayjs().utcOffset(timezone).add(1, 'year').format(format)
  } else {
    date = dayjs().utc().add(1, 'year').format(FORMAT_1)
  }

  logger.debug('date: ', date)
  logger.debug('**** get1YearLaterISODate end ****')

  return date
}

/**
 * 日時として扱えるかどうか
 * @param {string|Date|number} datetime 日時
 * @param {string} format フォーマット
 * @returns {boolean} true:日時型／false:日時型ではない
 */
const validateDatetime = (datetime, format) => {
  try {
    return !format
      ? dayjs(datetime).isValid()
      : dayjs(datetime, format, true).isValid()
  } catch (error) {
    logger.error('error.message: ', error.message)
    return false
  }
}

/**
 * 指定された日時の比較
 * ・date1 <= date2 かどうかの確認
 * @param {string|Date|number} date1 日時
 * @param {string|Date|number} date2 日時
 * @returns {boolean} true:無効／false:有効
 */
const isDateSameOrBefore = (date1, date2) => {
  try {
    return dayjs(date1).valueOf() <= dayjs(date2).valueOf()
  } catch (error) {
    logger.error('error.message: ', error.message)
    return true
  }
}

/**
 * 指定された日時の日付の終了時刻をUNIX時刻に変換して返す
 * @param {string|Date} inputDate 指定された日時
 * @param {number} offset UTCオフセット（分）
 * @returns {number|null} UNIX時刻（秒）。無効な日時の場合nullを返す
 */
const convertToEndOfDayUnix = (inputDate, offset = 0) => {
  logger.debug('**** convertToEndOfDayUnix start ****')

  try {
    if (!inputDate) {
      return null
    }

    const date = dayjs.utc(inputDate).utcOffset(offset)

    if (!date.isValid()) {
      return null
    }

    return date.endOf('day').unix()
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    return null
  } finally {
    logger.debug('**** convertToEndOfDayUnix end ****')
  }
}

module.exports = {
  convertToUtcUnix,
  getFormatByDate,
  getCurrentISODate,
  get1YearLaterISODate,
  validateDatetime,
  isDateSameOrBefore,
  convertToEndOfDayUnix,
}
