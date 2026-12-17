const { AsyncLocalStorage } = require('node:async_hooks')
const log4js = require('log4js')

// リクエスト単位でヘルスチェック情報を保持する
const scope = new AsyncLocalStorage()

// ヘルスチェックログ出力フラグ（デフォルト：false）
const enabled =
  process.env.HEALTHCHECK_LOG_ENABLED?.trim().toLowerCase() === 'true'

/**
 * ヘルスチェック用ログフィルター
 * ヘルスチェックログ出力無効時はERROR未満のログを抑止する
 */
const configureFilter = ({ appender }, _layouts, findAppender, levels) => {
  const write = findAppender(appender)

  return (event) => {
    const state = scope.getStore()

    if (state) {
      // ERROR以上のログは常に出力する
      if (event.level.isGreaterThanOrEqualTo(levels.ERROR)) {
        state.hasError = true
      } else if (!enabled) {
        return
      }
    }

    write(event)
  }
}

/**
 * log4js初期設定
 * 環境変数LOG_LEVELを各カテゴリーに適用する
 * ヘルスチェック用ログフィルターを追加する
 *
 * @param {Object} config - log4js設定情報
 */
const configureLogging = (config) => {
  // LOG_LEVEL が未設定の場合は info
  const level = process.env.LOG_LEVEL?.trim().toLowerCase() || 'info'

  // ログレベルチェック
  if (!['debug', 'info', 'warn', 'error'].includes(level)) {
    throw new Error('Invalid LOG_LEVEL')
  }

  const appenders = { ...config.appenders }
  const categories = {}

  // 各カテゴリーの出力先にフィルターを追加する
  for (const [name, category] of Object.entries(config.categories)) {
    const targets = category.appenders.map((appender) => {
      const key = `__health_${appender}`

      appenders[key] = {
        type: { configure: configureFilter },
        appender,
      }

      return key
    })

    categories[name] = {
      ...category,
      level,
      appenders: targets,
    }
  }

  // log4js初期化
  log4js.configure({
    ...config,
    appenders,
    categories,
  })
}

/**
 * ヘルスチェックログ制御用ミドルウェア
 *
 * @param {Object} logger - log4js logger
 * @returns {Express.RequestHandler} Express Middleware
 */
const healthCheckLog = (logger) => (req, res, next) => {
  // ヘルスチェック以外は通常処理を行う
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    !/^\/health\/?$/i.test(req.path)
  ) {
    return next()
  }

  const state = {
    hasError: false,
  }

  // ヘルスチェック失敗時はログ設定に関係なくERRORを出力する
  // 既にERRORが出力されている場合は重複出力を防止する
  res.once('finish', () => {
    if (res.statusCode >= 400 && !state.hasError) {
      logger.error(`Health check failed: HTTP ${res.statusCode}`)
    }
  })

  return scope.run(state, next)
}

/**
 * ヘルスチェック時のミドルウェア実行制御
 *
 * @param {Function} normal - 通常API用ミドルウェア
 * @param {Function} health - ヘルスチェック用ミドルウェア
 * @returns {Express.RequestHandler} Express Middleware
 */
const withHealthCheck = (normal, health = normal) => (req, res, next) => {
  // 通常API
  if (!scope.getStore()) {
    return normal(req, res, next)
  }

  // ヘルスチェック
  return enabled ? health(req, res, next) : next()
}

module.exports = {
  configureLogging,
  healthCheckLog,
  withHealthCheck,
}


// ヘルスチェックログ制御
const {
  configureLogging,
  healthCheckLog,
  withHealthCheck,
} = require('./src/utils/healthCheckLog')
// --------------------------------------------------
// ログ設定
// --------------------------------------------------
// ログレベル設定およびヘルスチェックログ制御
configureLogging(log4jsConfig)
logger = log4js.getLogger('server')
// --------------------------------------------------
// 基本ミドルウェア
// --------------------------------------------------

// ヘルスチェックログ制御
app.use(healthCheckLog(logger))

// アクセスログ出力制御
app.use(
  withHealthCheck(
    log4js.connectLogger(log4js.getLogger('express'), {
      level: 'info',
    })
  )
)

// ヘルスチェック用の監視処理
// ログ出力設定に関係なく、料金算出情報の登録対象外とする
const healthMonitor = monitoringMiddleware({ logger })

// ヘルスチェックログ出力制御
app.use(withHealthCheck(monitor, healthMonitor))
