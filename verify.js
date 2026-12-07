// HTTPサーバ
let server = null

// 停止処理フラグ
let isShuttingDown = false

/**
 * HTTPサーバを停止する
 *
 * @returns {Promise<void>}
 */
const closeHttpServer = () => {
  return new Promise((resolve, reject) => {
    if (!server || !server.listening) {
      resolve()
      return
    }

    server.close((error) => {
      if (error) {
        reject(error)
        return
      }

      resolve()
    })
  })
}

/**
 * ログ出力処理を終了する
 *
 * @returns {Promise<void>}
 */
const shutdownLogger = () => {
  return new Promise((resolve, reject) => {
    log4js.shutdown((error) => {
      if (error) {
        reject(error)
        return
      }

      resolve()
    })
  })
}

/**
 * Cloud Verifier APIの停止処理を実行する
 *
 * @param {string} signal 停止シグナル
 * @param {number} exitCode 終了コード
 */
const shutdown = async (
  signal,
  exitCode = 0
) => {
  if (isShuttingDown) {
    return
  }

  isShuttingDown = true

  const startedAt = Date.now()

  let shutdownTimer = null

  try {
    const shutdownTimeout =
      presentationRequestPollingService.getShutdownTimeout()

    // 停止処理全体のタイムアウトを設定する
    shutdownTimer = setTimeout(() => {
      logger.error(
        'Presentation Request polling shutdown failed.',
        {
          signal,
          errorCode: 'SHUTDOWN_TIMEOUT'
        }
      )

      process.exit(1)
    }, shutdownTimeout)

    // 新規ポーリング処理及びHTTPリクエストの受付を停止する
    const results = await Promise.allSettled([
      presentationRequestPollingService.stopPolling(),
      closeHttpServer()
    ])

    const failedResult = results.find(
      (result) => result.status === 'rejected'
    )

    if (failedResult) {
      throw failedResult.reason
    }

    // 実行中の処理完了後にDBコネクションプールを閉じる
    await walletDBService.close()

    logger.info(
      'Presentation Request polling stopped.',
      {
        signal,
        processingTime: Date.now() - startedAt,
        exitCode
      }
    )

    // ログ出力処理を終了する
    await shutdownLogger()

    clearTimeout(shutdownTimer)

    process.exit(exitCode)
  } catch (error) {
    logger.error(
      'Presentation Request polling shutdown failed.',
      {
        signal,
        errorCode: error.code,
        errorType: error.name
      }
    )

    try {
      await shutdownLogger()
    } catch {
      // ログ出力処理の終了に失敗した場合も異常終了する
    }

    if (shutdownTimer) {
      clearTimeout(shutdownTimer)
    }

    process.exit(1)
  }
}

/**
 * Cloud Verifier APIを起動する
 */
const startServer = async () => {
  try {
    // HTTPサーバ起動前にポーリング設定値を検証する
    presentationRequestPollingService.validatePollingConfig()

    const host = '0.0.0.0'
    const port = process.env.PORT || 6003

    server = http.createServer(app)

    server.on('error', (error) => {
      logger.error(
        'Cloud Verifier API server error.',
        {
          errorCode: error.code,
          errorType: error.name
        }
      )

      void shutdown('SERVER_ERROR', 1)
    })

    server.listen(port, host, () => {
      if (isShuttingDown) {
        return
      }

      logger.info(
        `Cloud Verifier API started. ${host}:${port}`
      )

      try {
        // HTTPサーバ起動完了後にポーリング処理を開始する
        presentationRequestPollingService.startPolling()
      } catch (error) {
        logger.error(
          'Failed to start Presentation Request polling.',
          {
            errorType: error.name
          }
        )

        void shutdown('POLLING_START_ERROR', 1)
      }
    })
  } catch (error) {
    logger.error(error.message)

    try {
      await shutdownLogger()
    } finally {
      process.exit(1)
    }
  }
}

// 停止シグナルを受信する
process.on('SIGTERM', () => {
  void shutdown('SIGTERM')
})

process.on('SIGINT', () => {
  void shutdown('SIGINT')
})

// Cloud Verifier APIを起動する
void startServer()
