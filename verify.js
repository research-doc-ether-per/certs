require('dotenv').config()

const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const http = require('http')
const log4js = require('log4js')
const swaggerUi = require('swagger-ui-express')
const YAML = require('yaml')
const path = require('path')
const fs = require('fs')

const { monitoringMiddleware } = require('./src/middleware/monitoring')
const apiRouters = require('./src/routes')
const walletDBService = require('./src/services/postgres/walletDBService')
const presentationRequestPollingService = require('./src/services/verifier/presentationRequestPollingService')
const log4jsConfig = require('./config/log4js.json')

const app = express()
let logger
let server = null
let isShuttingDown = false

try {
  // --------------------------------------------------
  // ログ設定
  // --------------------------------------------------
  log4js.configure(log4jsConfig)
  logger = log4js.getLogger('server')

  // --------------------------------------------------
  // Presentation Requestポーリング設定値検証
  // --------------------------------------------------
  presentationRequestPollingService.validatePollingConfig()

  // --------------------------------------------------
  // 基本ミドルウェア
  // --------------------------------------------------
  app.use(log4js.connectLogger(log4js.getLogger('express'), { level: 'info' }))
  app.use(cors())
  app.use(helmet())
  app.use(express.urlencoded({ extended: false }))
  app.use(express.json({ limit: '10mb' }))

  // --------------------------------------------------
  // Swaggerドキュメント
  // docs/openapi.yaml が存在する場合のみ公開
  // --------------------------------------------------
  const swaggerPath = path.join(__dirname, 'docs/openapi.yaml')
  if (fs.existsSync(swaggerPath)) {
    const swaggerDoc = YAML.parse(fs.readFileSync(swaggerPath, 'utf-8'))
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc))
  } else {
    logger.warn('openapi.yaml not found.')
  }

  // --------------------------------------------------
  // ログ監視処理
  // ここではアクセスログをDBへ保存する
  // --------------------------------------------------
  app.use(
    monitoringMiddleware({
      logger,
      registerAccessInfo: async ({
        url,
        apiId,
        apiName,
        method,
        userId,
        service,
        reqbody,
        reqDatetime,
        status,
        resDetail,
        resDatetime,
      }) => {
        await walletDBService.insert('access', {
          url: url,
          api_id: apiId,
          api_name: apiName,
          method: method,
          user_id: userId,
          service: service,
          request_body: reqbody,
          request_datetime: reqDatetime,
          response_status: status,
          response_detail: resDetail,
          response_datetime: resDatetime,
        })
      },
    })
  )

  // --------------------------------------------------
  // APIルート設定
  // --------------------------------------------------
  app.use(apiRouters)

  // --------------------------------------------------
  // 終了処理
  // SIGINT / SIGTERM 受信時にHTTPサーバ及び
  // ポーリング処理を停止し、DBプールを閉じる
  // --------------------------------------------------
  const shutdown = async (signal, exitCode = 0) => {
    if (isShuttingDown) return
    isShuttingDown = true

    const startedAt = Date.now()
    let shutdownTimer = null

    try {
      logger.info(`Received ${signal}. Shutting down...`)

      // 停止処理タイムアウトを取得する
      const shutdownTimeout =
        presentationRequestPollingService.getShutdownTimeout()

      // 停止処理全体のタイムアウトを設定する
      shutdownTimer = setTimeout(() => {
        logger.error(
          'Presentation Request polling shutdown failed.',
          {
            signal,
            errorCode: 'SHUTDOWN_TIMEOUT',
            processingTime: Date.now() - startedAt,
          }
        )

        process.exit(1)
      }, shutdownTimeout)

      // Presentation Requestポーリング停止
      const pollingStopPromise =
        presentationRequestPollingService.stopPolling()

      // HTTPサーバ停止
      const serverClosePromise = server?.listening
        ? new Promise((resolve, reject) => {
            server.close((error) => {
              if (error) {
                reject(error)
                return
              }

              logger.info('HTTP server closed.')
              resolve()
            })

            // アイドル状態のHTTP接続を終了する
            server.closeIdleConnections?.()
          })
        : Promise.resolve()

      // HTTPリクエスト及びポーリング処理の完了を待機する
      const results = await Promise.allSettled([
        pollingStopPromise,
        serverClosePromise,
      ])

      // 終了処理結果を確認する
      results.forEach((result) => {
        if (result.status === 'rejected') {
          logger.error(
            'Presentation Request polling shutdown failed.',
            {
              signal,
              errorCode: result.reason?.code,
              errorType: result.reason?.name,
            }
          )

          exitCode = 1
        }
      })

      // DBプール終了
      await walletDBService.close()
      logger.info('DB pools closed.')

      // 停止処理結果をログに出力する
      if (exitCode === 0) {
        logger.info(
          'Presentation Request polling stopped.',
          {
            signal,
            processingTime: Date.now() - startedAt,
          }
        )
      }

      // ログ出力終了
      await new Promise((resolve, reject) => {
        log4js.shutdown((error) => {
          if (error) {
            reject(error)
            return
          }

          resolve()
        })
      })

      // 停止処理タイマーを解除する
      if (shutdownTimer) {
        clearTimeout(shutdownTimer)
      }

      process.exit(exitCode)
    } catch (error) {
      logger.error(
        'Presentation Request polling shutdown failed.',
        {
          signal,
          errorCode: error.code,
          errorType: error.name,
        }
      )

      // ログ出力終了
      await new Promise((resolve) => {
        log4js.shutdown(() => resolve())
      })

      // 停止処理タイマーを解除する
      if (shutdownTimer) {
        clearTimeout(shutdownTimer)
      }

      process.exit(1)
    }
  }

  // --------------------------------------------------
  // シグナル設定
  // --------------------------------------------------

  // 手動で止めた場合
  process.on('SIGINT', () => shutdown('SIGINT'))

  // システムが止めた場合
  process.on('SIGTERM', () => shutdown('SIGTERM'))

  // --------------------------------------------------
  // サーバ起動
  // --------------------------------------------------
  const host = '0.0.0.0'
  const port = process.env.PORT || 6003

  server = http.createServer(app)

  // HTTPサーバエラー処理
  server.on('error', (error) => {
    logger.error(`HTTP server error: ${error.stack || error.message}`)

    void shutdown('HTTP_SERVER_ERROR', 1)
  })

  server.listen(port, host, () => {
    logger.info(`Server listening on ${host}:${port}`)

    if (isShuttingDown) return

    try {
      // Presentation Requestポーリング開始
      presentationRequestPollingService.startPolling()
    } catch (error) {
      logger.error(
        `Polling start error: ${error.stack || error.message}`
      )

      void shutdown('POLLING_START_ERROR', 1)
    }
  })
} catch (error) {
  if (logger) {
    logger.error(`APIServer Error: [${error.stack || error.message}]`)
    logger.info('API Server Stopping...')
  } else {
    console.error(error)
  }

  log4js.shutdown(() => process.exit(1))
}

module.exports = app
