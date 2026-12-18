/**
 * 文字列のバリデータを生成
 *
 * @param {string} name - 検証するパラメータ名
 * @param {'body' | 'param'} source - パラメータのソース
 * @param {Object} options - オプション
 * @returns {import('express-validator').ValidationChain}
 */
const validateString = (name, source = 'body', options = {}) => {
  let validator = source === 'body' ? body(name) : param(name)

  if (options.required) {
    validator = validator
      .exists({ checkNull: true })
      .notEmpty()
      .custom((value) => value !== 'null' && value !== 'undefined')
  } else {
    validator = validator.optional({
      checkFalsy: true,
      nullable: true,
    })
  }

  validator = validator.isString()

  if (options.min) {
    validator = validator.isLength({ min: options.min })
  }

  if (options.max) {
    validator = validator.isLength({ max: options.max })
  }

  return validator
}

/**
 * 持ち主のDIDの検証メソッドIDを検証する
 *
 * holderKidがholderDid#xxxの形式であることを確認する。
 *
 * @returns {import('express-validator').ValidationChain}
 */
const validateHolderKid = () => {
  return validateString('holderKid', 'body', { required: true })
    .bail()
    .custom((value, { req }) => {
      const holderDid = req.body?.holderDid

      if (typeof holderDid !== 'string' || !holderDid.trim()) {
        return false
      }

      // holderDid#xxxの形式であることを確認する
      const prefix = `${holderDid}#`

      if (!value.startsWith(prefix)) {
        return false
      }

      // フラグメントが空でなく、不正な文字を含まないことを確認する
      const fragment = value.slice(prefix.length)

      return fragment.length > 0 && !/[\s#]/.test(fragment)
    })
}

/**
 * 持ち主のDIDの公開鍵を検証する
 *
 * 公開鍵の形式および必須項目を確認する。
 * 秘密鍵の項目が含まれている場合はエラーとする。
 * holderDid、holderKidおよびholderJwk.kidの整合性を確認する。
 *
 * @returns {import('express-validator').ValidationChain}
 */
const validateHolderJwk = () => {
  return body('holderJwk')
    .isObject({ strict: true })
    .bail()
    .custom((value, { req }) => {
      // 秘密鍵の項目が含まれていないことを確認する
      const privateKeyFields = [
        'd', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k',
      ]

      if (privateKeyFields.some((key) =>
        Object.prototype.hasOwnProperty.call(value, key)
      )) {
        return false
      }

      // 鍵種別ごとの必須項目を取得する
      let requiredFields

      switch (value.kty) {
        case 'EC':
          requiredFields = ['kid', 'crv', 'x', 'y']
          break

        case 'RSA':
          requiredFields = ['kid', 'n', 'e']
          break

        case 'OKP':
          requiredFields = ['kid', 'crv', 'x']
          break

        default:
          return false
      }

      // 必須項目が有効な文字列であることを確認する
      if (!requiredFields.every((key) =>
        typeof value[key] === 'string' &&
        value[key].trim().length > 0
      )) {
        return false
      }

      // holderDid、holderKidおよびholderJwk.kidの整合性を確認する
      const { holderDid, holderKid } = req.body || {}

      return typeof holderDid === 'string' &&
        typeof holderKid === 'string' &&
        holderKid === `${holderDid}#${value.kid}`
    })
}
