case 'issuePresentationRequestURL': // Presentation Request URL発行
  checkInfo = [
    validateString('groupId', 'param', { required: true }),
    validateArrayString('credentialTypes', { required: true }),
    validateVPDefinitions('vpDefinitions'),
    validateExpirationDate('expirationDate', { required: true }),
    validateArrayString('targets', { required: true }),
  ]
  break


/**
 * 有効期限日時のバリデータを生成
 * @param {string} name - 検証するパラメータ名
 * @param {Object} options - オプション
 * @returns {import('express-validator').ValidationChain} express-validator のチェーン
 */
const validateExpirationDate = (name, options = {}) => {
  return validateString(name, 'body', options)
    .bail()
    .custom((value) => dateService.isValidExpirationDate(value))
}


/**
 * VP定義情報のバリデータを生成
 * @param {string} name - 検証するパラメータ名
 * @returns {import('express-validator').ValidationChain[]} express-validator のチェーン
 */
const validateVPDefinitions = (name) => {
  return [
    // VP定義情報
    validateObject(name, {
      required: true,
      notEmpty: true,
    }),

    // DCQLクエリ
    validateObject(`${name}.dcqlQuery`, {
      required: true,
      notEmpty: true,
    }),

    // 証明書クエリ一覧
    ...validateArrayObject(`${name}.dcqlQuery.credentials`, {
      required: true,
      min: 1,
    }),

    // 証明書の組み合わせ条件
    ...validateArrayObject(`${name}.dcqlQuery.credential_sets`, {
      required: false,
    }),

    // Policy情報
    validateObject(`${name}.policies`, {
      required: true,
      notEmpty: true,
    }),

    // VC共通Policy一覧
    ...validateArrayObject(`${name}.policies.vc_policies`, {
      required: true,
    }),

    // VP検証Policy情報
    validateObject(`${name}.policies.vp_policies`, {
      required: true,
    }),

    // VC個別Policy情報
    validateObject(`${name}.policies.specific_vc_policies`, {
      required: false,
    }),
  ]
}


/**
 * オブジェクトのバリデータを生成
 * @param {string} name - 検証するパラメータ名
 * @param {Object} options - オプション
 * @returns {import('express-validator').ValidationChain} express-validator のチェーン
 */
const validateObject = (name, options = {}) => {
  let validator = body(name)

  if (options.required) {
    validator = validator.exists({ checkNull: true })
  } else {
    validator = validator.optional()
  }

  validator = validator.isObject({ strict: true })

  if (options.notEmpty) {
    validator = validator
      .bail()
      .custom((value) => Object.keys(value).length > 0)
  }

  return validator
}

/**
 * オブジェクト配列のバリデータを生成
 * @param {string} name - 検証するパラメータ名
 * @param {Object} options - オプション
 * @returns {import('express-validator').ValidationChain[]} express-validator のチェーン
 */
const validateArrayObject = (name, options = {}) => {
  let validator = body(name)

  if (options.required) {
    validator = validator.exists({ checkNull: true })
  } else {
    validator = validator.optional()
  }

  validator = validator.isArray({
    min: options.min ?? 0,
  })

  const elementValidator = body(`${name}.*`)
    .isObject({ strict: true })

  return [validator, elementValidator]
}
