-- * VP管理テーブル変更
-- Session ID追加
ALTER TABLE vp ADD COLUMN session_id VARCHAR(128);

-- 既存主キー制約削除
ALTER TABLE vp DROP CONSTRAINT vp_pkey;

-- NOT NULL制約解除
ALTER TABLE vp
    ALTER COLUMN state DROP NOT NULL,
    ALTER COLUMN user_id DROP NOT NULL,
    ALTER COLUMN vp_token DROP NOT NULL;

-- Session IDのNOT NULL制約追加
ALTER TABLE vp ALTER COLUMN session_id SET NOT NULL;

-- 主キー制約追加
ALTER TABLE vp ADD PRIMARY KEY (session_id);

/**
 * GETリクエストを実行する
 *
 * @param {Object} apiInstance Axiosインスタンス
 * @param {string} url リクエストURL
 * @param {string|null} accessToken アクセストークン
 * @param {Object} extraHeaders 追加ヘッダー
 * @param {Object} options リクエストオプション
 * @returns {Promise<Object>} HTTPレスポンス
 */
const handleGet = async (
  apiInstance,
  url,
  accessToken = null,
  extraHeaders = {},
  options = {}
) => {
  const execute = async () => {
    const headers = {
      'Content-Type': 'application/json',
      ...(accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : {}),
      ...extraHeaders
    }

    const requestConfig = {
      headers
    }

    // HTTP通信タイムアウトが指定されている場合のみ設定する
    if (options.timeout !== undefined) {
      requestConfig.timeout = options.timeout
    }

    return apiInstance.get(url, requestConfig)
  }

  try {
    // ポーリング処理側で同時処理件数を制御する場合は、
    // 共通の同時実行制御を使用しない
    if (options.skipConcurrencyLimit === true) {
      return await execute()
    }

    return await getLimit(execute)
  } catch (error) {
    // ポーリング処理では呼び出し元でエラーログを出力する
    if (options.suppressErrorLog !== true) {
      logger.error('GET request failed.', {
        status: error.response?.status,
        code: error.code
      })
    }

    throw error
  }
}
