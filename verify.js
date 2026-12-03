'use strict'

/**
 * PostgreSQL共通サービス
 * Migrationはconfigに定義された対象列を更新する。
 * 通常列、JSON/TEXT列及び複数列の更新に対応する。
 */
const { Client } = require('pg')
const config = require('../config/config.json')
const dbConfig = require('../config/db.json')

let logger

/**
 * ロガーの設定
 *
 * @param {Object} log - log4jsなどのロガーインスタンス
 */
const setLogger = (log) => {
  logger = log
}

/**
 * SQL識別子を検証し、ダブルクォートで囲む。
 *
 * @param {string} name SQL識別子
 * @returns {string} 変換後のSQL識別子
 */
const quoteIdent = (name) => {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`)
  }

  return `"${name}"`
}

// NULL、空文字、allは変換対象外とする。
// formatは完全一致、authTypeは大文字小文字を区別せずに変換する。
const convertValue = (value, mapping, kind) => {
  if (
    typeof value !== 'string' ||
    value.trim() === '' ||
    value.toLowerCase() === 'all'
  ) {
    return value
  }

  if (kind === 'format') {
    return Object.prototype.hasOwnProperty.call(mapping, value)
      ? mapping[value]
      : value
  }

  if (kind === 'authType') {
    const normalized = value.toLowerCase()

    const match = Object.entries(mapping).find(
      ([oldValue]) => oldValue.toLowerCase() === normalized
    )

    if (match) return match[1]

    // 変換後の認証方式が小文字で保存されている場合も大文字に統一する。
    const target = Object.values(mapping).find(
      (item) => item.toLowerCase() === normalized
    )

    return target || value
  }

  throw new Error(`Unsupported migration kind: ${kind}`)
}

/**
 * 実行時オプションを解析する。
 *
 * @param {string[]} args 実行時引数
 * @returns {Object} 実行時オプション
 */
const parseOptions = (args = []) => {
  const options = { apply: false, help: false }

  for (const arg of args) {
    if (arg === '--apply') options.apply = true
    else if (arg === '--dry-run') options.apply = false
    else if (arg === '--help' || arg === '-h') options.help = true
    else throw new Error(`Unknown option: ${arg}`)
  }

  return options
}

/** PostgreSQLに接続する。 */
const connectPostgres = async () => {
  logger.debug('*** connectPostgres start ***')

  try {
    const connection = process.env.DATABASE_URL
      ? {
          connectionString: process.env.DATABASE_URL
        }
      : {
          host: process.env.PGHOST || dbConfig.cloudWallet.host,
          port: Number(
            process.env.PGPORT || dbConfig.cloudWallet.port || 5432
          ),
          database: process.env.PGDATABASE || dbConfig.cloudWallet.database,
          user: process.env.PGUSER || dbConfig.cloudWallet.user,
          password: process.env.PGPASSWORD || dbConfig.cloudWallet.password,
          ssl: dbConfig.cloudWallet.ssl
        }

    const client = new Client({
      ...connection,
      application_name: 'cloud-wallet-migration'
    })

    await client.connect()

    logger.debug('result : ', 'connected')
    return client
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** connectPostgres end ***')
  }
}

/**
 * 指定されたテーブルの全データを取得する。
 *
 * @param {Object} client PostgreSQLクライアント
 * @param {string} tableName テーブル名
 * @returns {Promise<Object[]>} 取得データ
 */
const getAllRows = async (client, tableName) => {
  logger.debug('*** getAllRows start ***')

  try {
    const response = await executeSql(
      client,
      `SELECT * FROM ${quoteIdent(tableName)}`
    )

    const result = response.rows

    logger.debug('result : ', {
      table: tableName,
      count: result.length
    })

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** getAllRows end ***')
  }
}

/** SQLを実行する。 */
const executeSql = async (client, sql, params = []) => {
  logger.debug('*** executeSql start ***')

  try {
    const response = await client.query(sql, params)
    const result = response

    logger.debug('result : ', {
      rowCount: result.rowCount
    })

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** executeSql end ***')
  }
}

/** 対象テーブルの列を確認する。 */
const checkColumns = async (client, table, columnNames) => {
  logger.debug('*** checkColumns start ***')

  try {
    const response = await executeSql(
      client,
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = $1
      `,
      [table]
    )

    const found = new Set(
      response.rows.map((row) => row.column_name)
    )

    for (const column of columnNames) {
      if (!found.has(column)) {
        throw new Error(`Missing table/column: ${table}.${column}`)
      }
    }

    const result = true

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** checkColumns end ***')
  }
}

/**
 * 指定された列のデータ型を取得する。
 *
 * @param {Object} client PostgreSQLクライアント
 * @param {string} table テーブル名
 * @param {string[]} columns 対象列名一覧
 * @returns {Promise<Object>} 列名とデータ型のマッピング
 */
const getColumnTypes = async (client, table, columns) => {
  logger.debug('*** getColumnTypes start ***')

  try {
    const response = await executeSql(
      client,
      `
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = $1
          AND column_name = ANY($2::text[])
      `,
      [table, columns]
    )

    const result = Object.fromEntries(
      response.rows.map((row) => [
        row.column_name,
        row.data_type
      ])
    )

    // 指定された列がすべて存在することを確認する。
    for (const column of columns) {
      if (!Object.prototype.hasOwnProperty.call(result, column)) {
        throw new Error(`Missing table/column: ${table}.${column}`)
      }
    }

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** getColumnTypes end ***')
  }
}

/** 列の値ごとの件数を取得する。 */
const getValueCounts = async (client, table, column) => {
  logger.debug('*** getValueCounts start ***')

  try {
    const t = quoteIdent(table)
    const c = quoteIdent(column)

    const response = await executeSql(
      client,
      `
        SELECT ${c} AS value, COUNT(*)::bigint::text AS count
        FROM ${t}
        GROUP BY ${c}
        ORDER BY ${c} NULLS FIRST
      `
    )

    const result = response.rows.map((row) => ({
      value: row.value,
      count: Number(row.count)
    }))

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** getValueCounts end ***')
  }
}

/** 更新後の集計を表示する。 */
const printSummary = async (client, target, kind) => {
  logger.debug('*** printSummary start ***')

  try {
    const rows = await getValueCounts(
      client,
      target.name,
      target.column
    )

    const summary =
      kind === 'format'
        ? {
            jwt_vc_json: 0,
            'dc+sd-jwt': 0,
            empty: 0,
            other: 0
          }
        : {
            PRE_AUTHORIZED: 0,
            AUTHORIZED: 0,
            empty: 0,
            all: 0,
            other: 0
          }

    const otherValues = []

    for (const { value, count } of rows) {
      const key =
        value === null || value.trim() === ''
          ? 'empty'
          : value

      if (Object.prototype.hasOwnProperty.call(summary, key)) {
        summary[key] += count
      } else if (
        kind === 'authType' &&
        key.toLowerCase() === 'all'
      ) {
        summary.all += count
      } else {
        summary.other += count
        otherValues.push({ value, count })
      }
    }

    logger.log(`\nTABLE ${target.name} / ${target.column}`)

    for (const [key, count] of Object.entries(summary)) {
      logger.log(`  ${key}: ${count}`)
    }

    for (const item of otherValues) {
      logger.log(
        `  OTHER ${JSON.stringify(item.value)}: ${item.count}`
      )
    }

    logger.debug('result : ', summary)
    return summary
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** printSummary end ***')
  }
}

/** 通常列の値を更新する。 */
const migrateColumn = async (client, target, values, kind) => {
  logger.debug('*** migrateColumn start ***')

  try {
    const { name, column } = target

    if (!['format', 'auth_type'].includes(column)) {
      throw new Error(`Unsupported column: ${column}`)
    }

    await checkColumns(client, name, [column])

    const found = await getValueCounts(client, name, column)

    let result = 0

    for (const { value, count } of found) {
      const mapped = convertValue(value, values, kind)

      if (mapped === value) continue

      logger.log(
        `${name}.${column}: ${JSON.stringify(value)} -> ${JSON.stringify(mapped)} (${count} rows)`
      )

      const response = await executeSql(
        client,
        `
          UPDATE ${quoteIdent(name)}
          SET ${quoteIdent(column)} = $1
          WHERE ${quoteIdent(column)} = $2
        `,
        [mapped, value]
      )

      result += response.rowCount
    }

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** migrateColumn end ***')
  }
}

/** Migrationを実行する。デフォルトはROLLBACKする。 */
const runMigration = async (
  kind,
  args = process.argv.slice(2)
) => {
  logger.debug('*** runMigration start ***')

  let client
  let inTransaction = false

  try {
    const opts = parseOptions(args)

    if (opts.help) {
      logger.log(
        'Usage: node migrate_format.js|migrate_authType.js [--dry-run] [--apply]'
      )
      return
    }

    const settings = config[kind]

    if (!settings) {
      throw new Error(`Unknown migration: ${kind}`)
    }

    client = await connectPostgres()

    await executeSql(client, 'BEGIN')
    inTransaction = true

    await executeSql(
      client,
      `SET LOCAL lock_timeout = '5s'`
    )

    await executeSql(
      client,
      `SET LOCAL statement_timeout = '60s'`
    )

    logger.log(
      `MODE: ${opts.apply ? 'APPLY' : 'DRY RUN (ROLLBACK)'}`
    )

    let total = 0

    for (const target of settings.tables) {
      total += await migrateColumn(
        client,
        target,
        settings.values,
        kind
      )

      await printSummary(client, target, kind)
    }

    if (opts.apply) {
      await executeSql(client, 'COMMIT')
      inTransaction = false

      logger.log(`COMMITTED: ${total} updated rows`)
    } else {
      await executeSql(client, 'ROLLBACK')
      inTransaction = false

      logger.log(
        `DRY RUN: ${total} would-be updated rows; rolled back`
      )
    }

    const result = total

    logger.debug('result : ', result)
    return result
  } catch (error) {
    if (client && inTransaction) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        logger.error('rollback error: ', rollbackError.message)
      }
    }

    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    if (client) await client.end()

    logger.debug('*** runMigration end ***')
  }
}

/** 対象テーブルの主キー列を取得する。 */
const getPrimaryKeys = async (client, table) => {
  logger.debug('*** getPrimaryKeys start ***')

  try {
    const response = await executeSql(
      client,
      `
        SELECT a.attname AS column_name
        FROM pg_index i
        JOIN pg_class t
          ON t.oid = i.indrelid
        JOIN pg_namespace n
          ON n.oid = t.relnamespace
        JOIN unnest(i.indkey)
          WITH ORDINALITY AS k(attnum, position)
          ON TRUE
        JOIN pg_attribute a
          ON a.attrelid = t.oid
          AND a.attnum = k.attnum
        WHERE n.nspname = current_schema()
          AND t.relname = $1
          AND i.indisprimary
        ORDER BY k.position
      `,
      [table]
    )

    const result = response.rows.map(
      (row) => row.column_name
    )

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** getPrimaryKeys end ***')
  }
}

/** JSON/TEXT列から行と主キーを取得する。DBの値は変更しない。 */
const getJsonRows = async (client, target) => {
  logger.debug('*** getJsonRows start ***')

  try {
    const { name, column } = target

    const response = await executeSql(
      client,
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = $1
      `,
      [name]
    )

    const availableColumns = new Set(
      response.rows.map((row) => row.column_name)
    )

    if (!availableColumns.has(column)) {
      logger.log(
        `SKIP ${name}.${column}: table or column does not exist`
      )

      return {
        target,
        primaryKeys: [],
        rows: [],
        skipped: true
      }
    }

    const primaryKeys = await getPrimaryKeys(client, name)

    if (!primaryKeys.length) {
      throw new Error(
        `Primary key is required for safe UPDATE: ${name}`
      )
    }

    const orderBy = primaryKeys
      .map(quoteIdent)
      .join(', ')

    const query = await executeSql(
      client,
      `SELECT * FROM ${quoteIdent(name)} ORDER BY ${orderBy}`
    )

    const result = {
      target,
      primaryKeys,
      rows: query.rows,
      skipped: false
    }

    logger.debug('result : ', {
      table: name,
      column,
      count: result.rows.length,
      primaryKeys
    })

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** getJsonRows end ***')
  }
}

/**
 * JSON/TEXT列を更新する。
 * 主キー及び指定されたNULL条件を使用して更新する。
 *
 * @param {Object} client PostgreSQLクライアント
 * @param {Object} target 更新対象テーブル情報
 * @param {string[]} primaryKeys 主キー列名一覧
 * @param {Object} row DBから取得したレコード情報
 * @param {*} value 更新値
 * @param {string[]} whereNull NULL条件の対象列名一覧
 * @returns {Promise<number>} 更新件数
 */
const updateJsonRow = async (
  client,
  target,
  primaryKeys,
  row,
  value,
  whereNull = []
) => {
  logger.debug('*** updateJsonRow start ***')

  try {
    // 主キー条件を生成する。
    const conditions = primaryKeys.map(
      (key, index) =>
        `${quoteIdent(key)} = $${index + 2}`
    )

    // NULL条件を追加する。
    for (const column of whereNull) {
      conditions.push(
        `${quoteIdent(column)} IS NULL`
      )
    }

    // SQLパラメータを生成する。
    const params = [
      JSON.stringify(value),
      ...primaryKeys.map((key) => row[key])
    ]

    const response = await executeSql(
      client,
      `
        UPDATE ${quoteIdent(target.name)}
        SET ${quoteIdent(target.column)} = $1
        WHERE ${conditions.join(' AND ')}
      `,
      params
    )

    // NULL条件を満たさない場合はスキップする。
    if (response.rowCount === 0 && whereNull.length) {
      logger.warn(
        `Update skipped: ${target.name}, no matching row`
      )
      return 0
    }

    if (response.rowCount !== 1) {
      throw new Error(
        `Expected one row to update: ${target.name}, updated=${response.rowCount}`
      )
    }

    const result = response.rowCount

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** updateJsonRow end ***')
  }
}

/**
 * 主キーを条件に、指定された複数列を更新する。
 *
 * @param {Object} client PostgreSQLクライアント
 * @param {Object} target 更新対象テーブル情報
 * @param {string[]} primaryKeys 主キー列名一覧
 * @param {Object} row DBから取得したレコード情報
 * @param {Object} values 更新対象列と更新値
 * @param {Object} columnTypes 更新対象列のデータ型
 * @param {string[]} whereNull NULL条件の対象列名一覧
 * @returns {Promise<number>} 更新件数
 */
const updateRow = async (
  client,
  target,
  primaryKeys,
  row,
  values,
  columnTypes,
  whereNull = []
) => {
  logger.debug('*** updateRow start ***')

  try {
    const entries = Object.entries(values)

    // 更新対象が存在しない場合はスキップする。
    if (!entries.length) return 0

    // 主キーが存在しない場合はエラーとする。
    if (!primaryKeys.length) {
      throw new Error(
        `Primary key is required for safe UPDATE: ${target.name}`
      )
    }

    // 更新対象列及び更新値を確認する。
    for (const [column, value] of entries) {
      if (
        !Object.prototype.hasOwnProperty.call(columnTypes, column) ||
        primaryKeys.includes(column) ||
        value === undefined
      ) {
        throw new Error(
          `Invalid update column/value: ${target.name}.${column}`
        )
      }
    }

    // 主キーの値を確認する。
    for (const key of primaryKeys) {
      if (row[key] === null || row[key] === undefined) {
        throw new Error(
          `Invalid primary key value: ${target.name}.${key}`
        )
      }
    }

    // SET句を生成する。
    const setClause = entries
      .map(
        ([column], index) =>
          `${quoteIdent(column)} = $${index + 1}`
      )
      .join(', ')

    // 主キー条件を生成する。
    const conditions = primaryKeys.map(
      (key, index) =>
        `${quoteIdent(key)} = $${entries.length + index + 1}`
    )

    // NULL条件を追加する。
    for (const column of whereNull) {
      if (!Object.prototype.hasOwnProperty.call(columnTypes, column)) {
        throw new Error(
          `Invalid condition column: ${target.name}.${column}`
        )
      }

      conditions.push(
        `${quoteIdent(column)} IS NULL`
      )
    }

    // 更新対象列のデータ型に応じて値を変換する。
    const updateValues = entries.map(([column, value]) => {
      const type = columnTypes[column]

      // NULL値
      if (value === null) return null

      // JSON/JSONB型
      if (type === 'json' || type === 'jsonb') {
        return JSON.stringify(value)
      }

      // PostgreSQL配列型
      if (type === 'ARRAY') {
        if (!Array.isArray(value)) {
          throw new Error(
            `Invalid array value: ${target.name}.${column}`
          )
        }

        return value
      }

      // TEXT/VARCHAR型にJSONデータを保存する場合
      if (
        typeof value === 'object' &&
        !(value instanceof Date) &&
        (type === 'text' || type === 'character varying')
      ) {
        return JSON.stringify(value)
      }

      return value
    })

    // SQLパラメータを生成する。
    const params = [
      ...updateValues,
      ...primaryKeys.map((key) => row[key])
    ]

    const sql = `
      UPDATE ${quoteIdent(target.name)}
      SET ${setClause}
      WHERE ${conditions.join(' AND ')}
    `

    logger.debug('sql : ', sql)

    // 更新処理を実行する。
    const response = await executeSql(
      client,
      sql,
      params
    )

    // NULL条件付きの更新で対象行が存在しない場合はスキップする。
    if (response.rowCount === 0 && whereNull.length) {
      logger.warn(
        `Update skipped: ${target.name}, no matching row`
      )
      return 0
    }

    // 更新件数が1件であることを確認する。
    if (response.rowCount !== 1) {
      throw new Error(
        `Expected one row to update: ${target.name}, updated=${response.rowCount}`
      )
    }

    const result = response.rowCount

    logger.debug('result : ', result)
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** updateRow end ***')
  }
}

module.exports = {
  setLogger,
  quoteIdent,
  convertValue,
  parseOptions,
  connectPostgres,
  getAllRows,
  executeSql,
  runMigration,
  getJsonRows,
  updateJsonRow,
  getColumnTypes,
  updateRow
}


'use strict'

const { isDeepStrictEqual } = require('util')
const config = require('../config/config.json')
const postgresService = require('./postgres_service')

let logger

/**
 * ロガーの設定
 *
 * @param {Object} log log4jsなどのロガーインスタンス
 */
const setLogger = (log) => {
  logger = log
  postgresService.setLogger(log)
}

/**
 * JSON/TEXTを解析する。
 * 解析できない値は状態情報とともに返却する。
 *
 * @param {*} raw 解析対象データ
 * @returns {Object} 解析結果
 */
const parseJsonValue = (raw) => {
  if (raw === null || raw === undefined) {
    return { state: 'null', value: null }
  }

  if (raw === '') {
    return { state: 'empty', value: '' }
  }

  try {
    const result =
      typeof raw === 'string' ? JSON.parse(raw) : raw

    return {
      state: 'parsed',
      value: result
    }
  } catch (error) {
    return {
      state: 'invalid_json',
      value: raw
    }
  }
}

/**
 * 複数列の更新対象データを取得する。
 * 変更のない列は更新対象外とする。
 *
 * @param {Object} row DBから取得したレコード情報
 * @param {Object} values 変換後の更新対象データ
 * @param {string[]} updateColumns 更新対象列名一覧
 * @param {Object} columnTypes 更新対象列のデータ型
 * @returns {Object} 変更された列と更新値
 */
const getChangedValues = (
  row,
  values,
  updateColumns,
  columnTypes
) => {
  const result = {}

  if (
    typeof values !== 'object' ||
    values === null ||
    Array.isArray(values)
  ) {
    throw new Error('Invalid multiple column update values')
  }

  for (const [column, newValue] of Object.entries(values)) {
    // 設定されていない列は更新不可とする
    if (!updateColumns.includes(column)) {
      throw new Error(
        `Unsupported update column: ${column}`
      )
    }

    if (newValue === undefined) {
      throw new Error(
        `Undefined update value: ${column}`
      )
    }

    let oldValue = row[column]

    // JSON文字列として保存されている場合は解析する
    if (
      typeof oldValue === 'string' &&
      typeof newValue === 'object' &&
      newValue !== null &&
      [
        'json',
        'jsonb',
        'text',
        'character varying'
      ].includes(columnTypes[column])
    ) {
      const parsed = parseJsonValue(oldValue)

      if (parsed.state === 'parsed') {
        oldValue = parsed.value
      }
    }

    // 変更された列のみ更新対象とする
    if (!isDeepStrictEqual(oldValue, newValue)) {
      result[column] = newValue
    }
  }

  return result
}

/**
 * JSON/TEXTを検査し、変更があればDBを更新する。
 * 単一列及び複数列の更新に対応する。
 *
 * @param {string} kind Migration種別
 * @param {Function} transform データ変換処理
 * @param {string[]} args 実行時オプション
 * @returns {Promise<number>} 更新件数
 */
const runJsonMigration = async (
  kind,
  transform,
  args = process.argv.slice(2)
) => {
  logger.debug('*** runJsonMigration start ***')

  let client
  let inTransaction = false

  try {
    const options = postgresService.parseOptions(args)

    if (options.help) {
      logger.log(
        `Usage: node migrate_${kind}.js [--dry-run|--apply]`
      )
      return 0
    }

    const settings = config[kind]

    if (!settings || !Array.isArray(settings.tables)) {
      throw new Error(
        `Unknown migration config: ${kind}`
      )
    }

    // 複数列更新モードを確認する
    const isMultiUpdate =
      settings.updateColumns !== undefined

    if (
      isMultiUpdate &&
      (
        !Array.isArray(settings.updateColumns) ||
        !settings.updateColumns.length ||
        new Set(settings.updateColumns).size !==
          settings.updateColumns.length ||
        settings.updateColumns.some(
          (column) =>
            typeof column !== 'string' || !column.trim()
        )
      )
    ) {
      throw new Error(
        `Invalid updateColumns config: ${kind}`
      )
    }

    const updateColumns =
      isMultiUpdate ? settings.updateColumns : []

    const whereNull = settings.whereNull ?? []

    if (
      !Array.isArray(whereNull) ||
      whereNull.some(
        (column) =>
          typeof column !== 'string' || !column.trim()
      )
    ) {
      throw new Error(
        `Invalid whereNull config: ${kind}`
      )
    }

    client = await postgresService.connectPostgres()

    await postgresService.executeSql(client, 'BEGIN')
    inTransaction = true

    await postgresService.executeSql(
      client,
      `SET LOCAL lock_timeout = '5s'`
    )

    await postgresService.executeSql(
      client,
      `SET LOCAL statement_timeout = '60s'`
    )

    logger.log(
      `MODE: ${options.apply ? 'APPLY' : 'DRY RUN (ROLLBACK)'}`
    )

    // 参照テーブルのデータを取得する
    let referenceRows = []

    if (settings.reference) {
      referenceRows = await postgresService.getAllRows(
        client,
        settings.reference.name
      )
    }

    let total = 0

    for (const target of settings.tables) {
      const queried = await postgresService.getJsonRows(
        client,
        target
      )

      if (queried.skipped) continue

      logger.log(
        `TABLE ${target.name}.${target.column}: ${queried.rows.length} rows`
      )

      // 複数列更新時は対象列のデータ型を取得する
      let columnTypes = {}

      if (isMultiUpdate) {
        columnTypes = await postgresService.getColumnTypes(
          client,
          target.name,
          [...new Set([...updateColumns, ...whereNull])]
        )
      }

      for (const row of queried.rows) {
        // NULL条件を満たさないレコードはスキップする
        if (whereNull.some((column) => row[column] !== null)) {
          continue
        }

        const identifier = Object.fromEntries(
          queried.primaryKeys.map(
            (key) => [key, row[key]]
          )
        )

        const raw = row[target.column]
        const parsed = parseJsonValue(raw)

        logger.debug('primaryKey : ', identifier)
        logger.debug('state : ', parsed.state)
        logger.debug('value : ', parsed.value)

        // 単一列更新時は既存のJSON解析条件を維持する
        if (!isMultiUpdate && parsed.state !== 'parsed') {
          continue
        }

        const modified = await transform(
          parsed.value,
          {
            table: target.name,
            column: target.column,
            primaryKey: identifier,
            referenceRows
          },
          row
        )

        // 複数列更新処理
        if (isMultiUpdate) {
          // 更新対象外の場合はスキップする
          if (modified === null) continue

          // 変更された列のみ取得する
          const changedValues = getChangedValues(
            row,
            modified,
            updateColumns,
            columnTypes
          )

          if (!Object.keys(changedValues).length) {
            continue
          }

          logger.debug(
            'changedValues : ',
            JSON.stringify(changedValues, null, 2)
          )

          total += await postgresService.updateRow(
            client,
            target,
            queried.primaryKeys,
            row,
            changedValues,
            columnTypes,
            whereNull
          )

          continue
        }

        // 単一列更新処理（既存処理）
        // 変更のない値は更新しない。
        // TEXT/JSONBの型差は文字列化して比較する。
        if (
          JSON.stringify(modified) ===
          JSON.stringify(parsed.value)
        ) {
          continue
        }

       total += await postgresService.updateJsonRow(
            client,
            target,
            queried.primaryKeys,
            row,
            modified,
            whereNull
            )
      }
    }

    if (options.apply) {
      await postgresService.executeSql(
        client,
        'COMMIT'
      )

      inTransaction = false

      logger.log(
        `COMMITTED: ${total} rows updated`
      )
    } else {
      await postgresService.executeSql(
        client,
        'ROLLBACK'
      )

      inTransaction = false

      logger.log(
        `DRY RUN: ${total} rows would be updated`
      )
    }

    logger.debug('result : ', total)
    return total
  } catch (error) {
    if (client && inTransaction) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        logger.error(
          'rollback error: ',
          rollbackError.message
        )
      }
    }

    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    if (client) await client.end()

    logger.debug('*** runJsonMigration end ***')
  }
}

module.exports = {
  setLogger,
  parseJsonValue,
  runJsonMigration
}


