 "reference": {
    "name": "vp_definitions"
  }



// 参照テーブルのデータを取得する
let referenceRows = []

if (settings.reference) {
  referenceRows = await postgresService.getAllRows(
    client,
    settings.reference.name
  )
}


/**
 * 指定されたテーブルの全データを取得する
 *
 * @param {Object} client PostgreSQLクライアント
 * @param {string} tableName テーブル名
 * @returns {Promise<Object[]>} 取得データ
 */
const getAllRows = async (client, tableName) => {
  const identifier = `"${tableName.replace(/"/g, '""')}"`
  const result = await client.query(`SELECT * FROM ${identifier}`)

  return result.rows
}


const modified = await transform(
  parsed.value,
  {
    table: target.name,
    column: target.column,
    primaryKey: identifier,
    referenceRows
  },
  // 既存的其他参数保持不变
)
