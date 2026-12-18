/**
 * 持ち主のDIDの検証メソッドIDを検証する
 *
 * @returns {import('express-validator').ValidationChain}
 */
const validateHolderKid = () => {
  return validateString('holderKid', 'body', { required: true })
    .bail()
    .custom((value, { req }) => {
      const holderDid = req.body.holderDid

      if (typeof holderDid !== 'string' || !holderDid.trim()) {
        return false
      }

      const prefix = `${holderDid}#`

      if (!value.startsWith(prefix)) {
        return false
      }

      const fragment = value.slice(prefix.length)

      return fragment.length > 0 && !/[\s#]/.test(fragment)
    })
}

/**
 * holderJwkのバリデータを生成
 *
 * 公開鍵の形式および必須項目を確認する。
 * 秘密鍵の項目が含まれている場合はエラーとする。
 *
 * @returns {import('express-validator').ValidationChain}
 */
const validateHolderJwk = () => {
  return body('holderJwk')
    .isObject({ strict: true })
    .bail()
    .custom((value) => {
      // 秘密鍵の項目が含まれていないことを確認する
      const privateKeyFields = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k']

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
      return requiredFields.every((key) =>
        typeof value[key] === 'string' &&
        value[key].trim().length > 0
      )
    })
}
