// state：ポーリング対象のsession_id（Verification Session ID）

/**
 * VP検証結果登録情報を生成する
 *
 * @param {Object} target ポーリング対象
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object} VP検証結果登録情報
 */
const createVpVerificationResultData = (
  target,
  sessionInfo
) => {
  const vpToken = sessionInfo.presented_raw_data?.vpToken

  return {
    group_id: target.groupId,

    // stateにはVerification Session IDを設定する
    state: target.sessionId,

    // VP Tokenが存在しない場合はSQLのNULLを設定する
    vp_token: vpToken === undefined || vpToken === null
      ? null
      : JSON.stringify(vpToken),

    verify_result: JSON.stringify(
      createVerificationResultData(sessionInfo)
    )
  }
}


/**
 * VP検証結果を保存する
 *
 * @param {Object} client DBクライアント
 * @param {Object} vpData VP検証結果登録情報
 */
const saveVpVerificationResult = async (
  client,
  vpData
) => {
  const sql = `
    INSERT INTO vp (
      group_id,
      state,
      vp_token,
      verify_result,
      user_id,
      create_date,
      update_date
    )
    VALUES (
      $1,
      $2,
      $3,
      $4,
      NULL,
      clock_timestamp(),
      clock_timestamp()
    )
    ON CONFLICT (state)
    DO UPDATE SET
      vp_token = EXCLUDED.vp_token,
      verify_result = EXCLUDED.verify_result,
      user_id = NULL,
      update_date = clock_timestamp()
    WHERE
      vp.group_id = EXCLUDED.group_id
    RETURNING state
  `

  const values = [
    vpData.group_id,
    vpData.state,
    vpData.vp_token,
    vpData.verify_result
  ]

  const result = await walletDBService._query(
    client,
    sql,
    values
  )

  if (result.rowCount !== 1) {
    throw new Error('Failed to save VP verification result.')
  }
}
