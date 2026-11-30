/**
 * Verification Session作成用リクエストデータを生成する
 * @param {Object} params パラメータ
 * @param {Object} params.vpDefinitions VP定義情報
 * @param {string} [params.expirationDate] 有効期限日時
 * @returns {Object} Verification Session作成用リクエストデータ
 */
const createVerificationSessionParams = ({
  vpDefinitions = {},
  expirationDate,
}) => {
  logger.debug('*** createVerificationSessionParams start ***')

  const { dcqlQuery, policies } = vpDefinitions

  const result = {
    flow_type: VERIFICATION_FLOW_TYPES.CROSS_DEVICE,
    core_flow: {
      dcql_query: dcqlQuery,
      policies,
    },
  }

  // 有効期限日時が指定されている場合のみ設定する
  if (expirationDate) {
    result.core_flow.expiration_date = expirationDate
  }

  logger.debug('result: ', JSON.stringify(result, null, 2))
  logger.debug('*** createVerificationSessionParams end ***')

  return result
}
