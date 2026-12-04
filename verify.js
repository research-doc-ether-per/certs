case 'presentCredential': // 証明書提示
  checkInfo = [
    validateString('userId', 'param', { required: true }),
    validateString('holderDid', 'body', { required: true }),
    validateString('requestUrl', 'body', { required: true }),
    ...validateArrayObject('selectedCredentialOptions', {
      required: true,
      requiredFields: ['queryId', 'credentialId'],
    }),
  ]
  break



/**
 * オブジェクト配列のバリデータを生成
 * @param {string} name - 検証するパラメータ名
 * @param {Object} options - オプション
 * @param {boolean} options.required - 必須フラグ
 * @param {string[]} options.requiredFields - 必須文字列項目名の配列
 * @returns {import('express-validator').ValidationChain[]} express-validator のチェーン配列
 */
const validateArrayObject = (name, options = {}) => {
  let validator = body(name)

  if (options.required) {
    validator = validator
      .exists({ checkNull: true })
      .custom((value) => Array.isArray(value) && value.length > 0)
  } else {
    validator = validator.optional({ nullable: true })
  }

  validator = validator.isArray()

  const elementValidator = body(`${name}.*`).isObject({
    strict: true,
  })

  const fieldValidators = (options.requiredFields || []).map(
    (field) =>
      body(`${name}.*.${field}`)
        .exists({ checkNull: true })
        .isString()
        .notEmpty({ ignore_whitespace: true })
  )

  return [validator, elementValidator, ...fieldValidators]
}
