const { getPool, close } = require('../../database/walletDB')
const {
  query,
  select,
  insert,
  update,
  remove,
  count,
  exists,
  getLatestByGroup,
  withTransaction,
} = require('./postgresService')

const walletDBPool = getPool()

module.exports = {
  // 通常操作：walletDBPoolを自動使用し、キーをキャメルケースで返却
  query: (sql, values) => query(walletDBPool, sql, values),
  select: (table, cond, orderBy, limit, offset) =>
    select(walletDBPool, table, cond, orderBy, limit, offset),
  insert: (table, data) => insert(walletDBPool, table, data),
  update: (table, data, cond) => update(walletDBPool, table, data, cond),
  remove: (table, cond) => remove(walletDBPool, table, cond),
  count: (table, cond) => count(walletDBPool, table, cond),
  exists: (table, cond) => exists(walletDBPool, table, cond),
  getLatestByGroup: (table, groups, date, cond) =>
    getLatestByGroup(walletDBPool, table, groups, date, cond),

  // トランザクション操作
  withTransaction: (fn) => withTransaction(walletDBPool, fn),

  // トランザクション内部で直接使用
  _query: query,
  _select: select,
  _insert: insert,
  _update: update,
  _remove: remove,
  _count: count,
  _exists: exists,
  _getLatestByGroup: getLatestByGroup,
  walletDBPool: walletDBPool,

  // shutdown用
  close,
}


/**
 * SQLを実行する
 *
 * @param {Pool|Client} client - Poolまたはトランザクション用Client
 * @param {string} sql - 実行するSQL
 * @param {Array} [values=[]] - バインドパラメータ配列
 * @returns {Promise<Object>} SQL実行結果
 */
const query = async (client, sql, values = []) => {
  logger.debug('*** query start ***')

  try {
    const res = await client.query(sql, values)

    return {
      rows: res.rows.map(mapRow),
      rowCount: res.rowCount,
    }
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** query end ***')
  }
}


/**
 * WHERE句を構築するユーティリティ
 *
 * @param {Object} conditions - 検索条件オブジェクト
 * @param {number} offset - バインドパラメータの開始インデックス
 * @returns {{ clause: string, values: any[] }}
 */
const buildWhere = (conditions = {}, offset = 0) => {
  logger.debug('*** buildWhere start ***')

  let result

  try {
    const keys = Object.keys(conditions)

    if (!keys.length) {
      result = { clause: '', values: [] }
      return result
    }

    const parts = []
    const values = []

    keys.forEach((col) => {
      const val = conditions[col]

      if (val === null) {
        parts.push(`"${col}" IS NULL`)
      } else {
        parts.push(`"${col}" = $${offset + values.length + 1}`)
        values.push(val)
      }
    })

    result = {
      clause: `WHERE ${parts.join(' AND ')}`,
      values: values,
    }

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    throw error
  } finally {
    logger.debug('*** buildWhere end ***')
  }
}


module.exports = {
  toNullIfEmpty,
  convertResponseData,
  mapRow,
  query,
  select,
  insert,
  update,
  remove,
  count,
  exists,
  getLatestByGroup,
  withTransaction,
}


