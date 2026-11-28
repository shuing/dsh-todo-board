/**
 * Diagnostic logger ring, NDJSON persistence, and credential redaction.
 *
 * Pure formatting and redaction helpers live at module scope for direct testing.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { homedir } from 'node:os'
import { PLUGIN_NAME, boardLogFile, errText } from './constants.js'

export const LOG_NAME = PLUGIN_NAME
export const LOG_LEVEL_NUMBER = { error: 0, info: 1, warn: 2, debug: 3 }
export const LOG_LEVEL_BY_NUMBER = ['error', 'info', 'warn', 'debug']
export const LOG_RING_MAX = 500
export const LOG_DETAIL_MAX = 4000
export const LOG_FILE_MAX_BYTES = 256 * 1024

export function safeJson(value) {
  const seen = new WeakSet()
  try {
    return (
      JSON.stringify(value, (_key, entry) => {
        if (typeof entry === 'bigint') return String(entry)
        if (entry !== null && typeof entry === 'object') {
          if (seen.has(entry)) return '[circular]'
          seen.add(entry)
        }
        return entry
      }) ?? String(value)
    )
  } catch (err) {
    return String(value)
  }
}

export function describeValue(value) {
  if (value instanceof Error) return errorDetail(value)
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return String(value)
  if (typeof value === 'object') return safeJson(value)
  return String(value)
}

export function errorDetail(err) {
  const head = typeof err.stack === 'string' && err.stack !== '' ? err.stack : String(err.message ?? err)
  const extra = []
  if (err.cause !== undefined && err.cause !== null) extra.push('cause=' + describeValue(err.cause))
  for (const key of Object.keys(err)) extra.push(key + '=' + describeValue(err[key]))
  return extra.length === 0 ? head : head + '\n  (' + extra.join(', ') + ')'
}

export function formatLogArgs(args) {
  const list = Array.isArray(args) ? args.slice() : []
  if (list.length === 0) return ''
  if (list[0] instanceof Error) {
    list[0] = errorDetail(list[0])
    list.unshift('%s')
  } else if (typeof list[0] !== 'string') {
    list.unshift('%o')
  }
  let format = String(list.shift())
  format = format.replace(/%([a-zA-Z%])/g, (match, char) => {
    if (match === '%%') return '%'
    if (list.length === 0) return match
    const value = list.shift()
    if (char === 's') return String(value)
    if (char === 'd' || char === 'i') return String(Math.trunc(Number(value)))
    if (char === 'f') return String(Number(value))
    if (char === 'o' || char === 'O') return safeJson(value)
    if (char === 'c' || char === 'C') return ''
    return match
  })
  for (const value of list) format += ' ' + describeValue(value)
  return format
}

/**
 * Mask credentials before a line is stored or shown (load-bearing, not hardening).
 */
export function redact(text) {
  let out = typeof text === 'string' ? text : String(text)
  try {
    out = out.split(homedir()).join('~')
  } catch (err) {
    /* no home directory to collapse */
  }
  return (
    out
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, 'sk-***')
      .replace(/\bgh[pousr]_[A-Za-z0-9]{16,}/g, 'gh*_***')
      .replace(/\bnpm_[A-Za-z0-9]{16,}/g, 'npm_***')
      .replace(/\bbearer\s+[^\s"']+/gi, 'Bearer ***')
      .replace(/(credential ref\s+)"[^"]*"/gi, '$1"***"')
      .replace(
        /("(?:[A-Za-z0-9_-]*(?:token|secret|key|password|authorization|credential)[A-Za-z0-9_-]*)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi,
        '$1"***"',
      )
      .replace(
        /((?:authorization|token|apikey|api-key|password|secret|credential)\b["']?\s*[:=]\s*)("(?:[^"]*)"|'(?:[^']*)'|[^\s,;)}\]]+)/gi,
        (_match, prefix, value) =>
          prefix + (value.startsWith('"') ? '"***"' : value.startsWith("'") ? "'***'" : '***'),
      )
      .replace(
        /\bbut got\s+(?![\[{"'])(?!\[object Object\]|undefined|null|true\b|false\b|-?\d)[^\s,;)}\]]+/gi,
        'but got ***',
      )
  )
}

export function clampDetail(text) {
  return text.length > LOG_DETAIL_MAX ? text.slice(0, LOG_DETAIL_MAX) + '…(截断)' : text
}

export function logRecord(message, detail) {
  const type = typeof message.type === 'string' ? message.type : LOG_LEVEL_BY_NUMBER[message.level] ?? 'info'
  let source = ''
  try {
    const fiber = message.fiber === undefined || message.fiber === null ? undefined : message.fiber.deref()
    const runtimeName = fiber === undefined || fiber === null ? undefined : fiber.runtime?.name
    if (typeof runtimeName === 'string') source = runtimeName
  } catch (err) {
    /* dead fiber reference */
  }
  return {
    sn: message.sn,
    ts: message.ts,
    level: type,
    source,
    logger: typeof message.name === 'string' ? message.name : '',
    detail: clampDetail(redact(detail)),
  }
}

export function createLogger(ctx, { onAlert } = {}) {
  const logRing = []
  let logDropped = 0
  let logSeq = 0
  let logAlertSn = 0
  let logAlertAt = 0
  let logFileOff = false
  let logFileBytes = 0
  let logWriteError = ''

  function logLine(record) {
    return (
      JSON.stringify({
        ts: record.ts,
        level: record.level,
        source: record.source,
        logger: record.logger,
        detail: record.detail,
      }) + '\n'
    )
  }

  function trimLogFile(file) {
    const lines = readFileSync(file, 'utf8').split('\n').filter((line) => line !== '')
    const kept = []
    let bytes = 0
    for (let i = lines.length - 1; i >= 0 && bytes <= LOG_FILE_MAX_BYTES / 2; i--) {
      kept.unshift(lines[i] + '\n')
      bytes += lines[i].length + 1
    }
    writeFileSync(file, kept.join(''), { encoding: 'utf8', mode: 0o600 })
    logFileBytes = bytes
  }

  function persistLog(record) {
    if (logFileOff) return
    try {
      const file = boardLogFile()
      mkdirSync(dirname(file), { recursive: true })
      const line = logLine(record)
      appendFileSync(file, line, { encoding: 'utf8', mode: 0o600 })
      logFileBytes += Buffer.byteLength(line)
      if (logFileBytes > LOG_FILE_MAX_BYTES) trimLogFile(file)
      logWriteError = ''
    } catch (err) {
      logFileOff = true
      logWriteError = errText(err)
    }
  }

  function captureLog(message, detail) {
    const record = logRecord(message, detail)
    logRing.push(record)
    if (logRing.length > LOG_RING_MAX) {
      logRing.splice(0, logRing.length - LOG_RING_MAX)
      logDropped += 1
    }
    if (typeof record.sn === 'number' && record.sn > logSeq) logSeq = record.sn
    if (record.level === 'error' || record.level === 'warn') {
      logAlertSn = record.sn
      logAlertAt = record.ts
      if (typeof onAlert === 'function') {
        try {
          onAlert({ sn: logAlertSn, at: logAlertAt })
        } catch (err) {
          /* notification listener must not break logger */
        }
      }
    }
    persistLog(record)
  }

  function log(level, text, err) {
    try {
      const logger = ctx.logger
      if (logger === undefined || typeof logger[level] !== 'function') return
      if (err === undefined) logger[level](text)
      else logger[level](text + '：' + errText(err))
    } catch (failure) {
      /* logging must never break the caller */
    }
  }

  ctx.logger?.exporter?.({
    levels: { [LOG_NAME]: LOG_LEVEL_NUMBER.debug, default: LOG_LEVEL_NUMBER.error },
    export: (message) => {
      try {
        captureLog(message, formatLogArgs(message.args))
      } catch (err) {
        /* a broken record must not break the logger */
      }
    },
  })

  try {
    const file = boardLogFile()
    if (existsSync(file)) {
      logFileBytes = statSync(file).size
      if (logFileBytes > LOG_FILE_MAX_BYTES) trimLogFile(file)
    }
  } catch (err) {
    logFileOff = true
    logWriteError = errText(err)
  }

  return {
    log,
    getAlert() {
      return { sn: logAlertSn, at: logAlertAt }
    },
    getLogsSince(sinceRaw) {
      const since = typeof sinceRaw === 'number' && Number.isFinite(sinceRaw) ? sinceRaw : 0
      const lines = []
      for (const record of logRing) if (record.sn > since) lines.push(record)
      const oldest = logRing.length === 0 ? 0 : logRing[0].sn
      return {
        cursor: logSeq,
        since,
        truncated: since > 0 && oldest > since,
        dropped: logDropped,
        lines,
        file: boardLogFile(),
        fileOff: logFileOff,
        fileError: logWriteError,
        fileBytes: logFileBytes,
      }
    },
  }
}
