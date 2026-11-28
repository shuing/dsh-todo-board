// HTTP transport, SSE live push subscription, clipboard/file helpers, and log utilities.

function failureText(status) {
  if (status === 401) {
    return 'HTTP 401 —— 浏览器没有 DSH 会话凭据。请用 `dsh web` 打印的那条带 token 的地址重开页面'
  }
  return 'HTTP ' + status
}

async function request(method, body) {
  const response =
    body === undefined
      ? await fetch(ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' })
      : await fetch(ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify(body),
        })
  if (!response.ok) throw new Error(failureText(response.status))
  return response.json()
}

const transport = {
  snapshot: () => request('GET'),
  call: (method, args) => request('POST', Object.assign({ action: method }, args)),
  logs: (since) =>
    fetch(ROUTE + '?logs=1&since=' + encodeURIComponent(String(since)), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    }).then((response) => {
      if (!response.ok) throw new Error(failureText(response.status))
      return response.json()
    }),
}

function describe(failure) {
  if (failure === null || failure === undefined) return 'unknown error'
  if (typeof failure === 'string') return failure
  if (typeof failure.message === 'string') return failure.message
  return String(failure)
}

function imageUrl(attachmentId) {
  return ROUTE.replace(/\/api$/, '/image') + '?id=' + encodeURIComponent(String(attachmentId))
}

function formatLocalDatetime(ms) {
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return (
    d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  )
}

function logClock(ts) {
  if (typeof ts !== 'number' || !isFinite(ts)) return '--:--:--'
  const date = new Date(ts)
  const pad = (n, width) => String(n).padStart(width === undefined ? 2 : width, '0')
  return (
    pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()) +
    '.' + pad(date.getMilliseconds(), 3)
  )
}

function logHaystack(line) {
  return (String(line.detail) + ' ' + String(line.logger) + ' ' + String(line.source)).toLowerCase()
}

function logSourceOf(line) {
  return line.source === 'dsh-todo-board' ? 'self' : 'other'
}

function logAsText(info) {
  const lines = info === undefined || info === null ? [] : info.render
  const head = [
    '# dsh-todo-board 日志',
    '# 导出时间：' + new Date().toISOString(),
    '# 面板构建：v' + BUILD,
    '# 记录数：' + (Array.isArray(lines) ? lines.length : 0),
    '# 说明：本文件可能包含本机路径与其他插件的错误上下文，贴出去前请自行确认。',
    '',
  ]
  const body = (Array.isArray(lines) ? lines : []).map(
    (line) =>
      logClock(line.ts) + ' ' + String(line.level).toUpperCase().padEnd(5) +
      ' [' + (line.source || line.logger || '?') + '] ' + line.detail,
  )
  return head.concat(body).join('\n')
}

function downloadText(filename, text) {
  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10000)
    return true
  } catch (err) {
    return false
  }
}

function copyText(text) {
  try {
    if (navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => false,
      )
    }
  } catch (err) {
    /* fallback below */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return Promise.resolve(ok)
  } catch (err) {
    return Promise.resolve(false)
  }
}

function imageMediaType(file) {
  if (typeof file.type === 'string' && file.type !== '') return file.type
  const name = typeof file.name === 'string' ? file.name : ''
  const dot = name.lastIndexOf('.')
  if (dot < 0) return ''
  return MEDIA_TYPE_BY_EXTENSION[name.slice(dot + 1).toLowerCase()] || ''
}

function isImageFile(file) {
  if (file === null || file === undefined) return false
  if (typeof file.type === 'string' && file.type.indexOf('image/') === 0) return true
  return typeof file.type === 'string' && file.type === '' && imageMediaType(file) !== ''
}

function clipboardImages(clipboard) {
  if (clipboard === null || clipboard === undefined) return []
  const out = []
  const files = clipboard.files
  if (files !== undefined && files !== null && files.length > 0) {
    for (const file of Array.from(files)) if (isImageFile(file)) out.push(file)
    if (out.length > 0) return out
  }
  const items = clipboard.items
  if (items === undefined || items === null) return out
  for (const item of Array.from(items)) {
    if (item.kind !== 'file') continue
    const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null
    if (isImageFile(file)) out.push(file)
  }
  return out
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取失败：' + (file.name || '剪贴板图片')))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      if (comma < 0) {
        reject(new Error('无法编码：' + (file.name || '剪贴板图片')))
        return
      }
      resolve({
        data: result.slice(comma + 1),
        mediaType: imageMediaType(file),
        name: file.name || 'clipboard.png',
      })
    }
    reader.readAsDataURL(file)
  })
}
