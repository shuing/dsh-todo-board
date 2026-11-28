/**
 * HTTP routes (`/api`, `/image`, `/events` SSE) and browser-trust fence.
 *
 * The fallback trust fence mirrors `@deepseek-ai/dsh-client-connection@0.2.2-rc.5`
 * (`isTrustedApiRequest` + `isBindAddressAuthority` + `isSameAuthorityOrigin`).
 * Whenever the harness `connection` service is present, its `requestRejection`
 * wins unconditionally (including browser-session cookie authentication).
 */

import { EVENTS_ROUTE, IMAGE_ROUTE, ROUTE, errText, serviceNamed } from './constants.js'

// ------------------------------------------------------------- request trust

export function isLoopbackHostname(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true
  const parts = hostname.split('.')
  return (
    parts.length === 4 &&
    parts[0] === '127' &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  )
}

export function parseAuthority(authority, scheme = 'http:') {
  try {
    return new URL(scheme + '//' + authority)
  } catch (err) {
    return undefined
  }
}

export function canonicalAuthority(entry, entryUrl) {
  const otherScheme = entryUrl.protocol === 'http:' ? 'https:' : 'http:'
  const port = entryUrl.port !== '' ? entryUrl.port : new URL(otherScheme + '//' + entry).port
  return port === '' ? entryUrl.hostname : entryUrl.hostname + ':' + port
}

export function isTrustedAuthority(hostUrl, trustedHosts, protocol = 'http:') {
  return trustedHosts.some((entry) => {
    const entryUrl = parseAuthority(entry, protocol)
    if (entryUrl === undefined) return false
    return canonicalAuthority(entry, entryUrl) === entryUrl.hostname
      ? entryUrl.hostname === hostUrl.hostname
      : entryUrl.host === hostUrl.host
  })
}

export function isBindAddressAuthority(hostUrl, bindHost) {
  if (bindHost === undefined || bindHost === null || bindHost === '') return false
  const zoneAt = bindHost.indexOf('%')
  const address = zoneAt === -1 ? bindHost : bindHost.slice(0, zoneAt)
  const bindUrl = parseAuthority(address.includes(':') ? '[' + address + ']' : address)
  return bindUrl !== undefined && bindUrl.hostname === hostUrl.hostname
}

export function isSameAuthorityOrigin(origin, host) {
  let originUrl
  try {
    originUrl = new URL(origin)
  } catch (err) {
    return false
  }
  const scheme =
    originUrl.protocol === 'https:' ? 'https:' : originUrl.protocol === 'http:' ? 'http:' : undefined
  if (scheme === undefined) return false
  const hostUrl = parseAuthority(host, scheme)
  return hostUrl !== undefined && originUrl.host === hostUrl.host
}

export function headerValue(headers, wanted) {
  if (headers === undefined || headers === null) return undefined
  if (typeof headers.get === 'function') {
    const got = headers.get(wanted)
    return typeof got === 'string' ? got : undefined
  }
  const found = headers[wanted]
  return typeof found === 'string' ? found : undefined
}

/**
 * Decide whether one request may reach a plugin route (fallback when the
 * harness `connection` service is absent).
 *
 * @returns HTTP refusal status, or `undefined` to allow.
 */
export function requestRejection(request, trustedHosts = [], bindHost = undefined, protocol = 'http:') {
  const headers = request === undefined || request === null ? undefined : request.headers
  const host = headerValue(headers, 'host')
  if (host === undefined) return 403
  const hostUrl = parseAuthority(host, protocol)
  if (hostUrl === undefined) return 403
  if (
    !isLoopbackHostname(hostUrl.hostname) &&
    !isTrustedAuthority(hostUrl, trustedHosts, protocol) &&
    !isBindAddressAuthority(hostUrl, bindHost)
  ) {
    return 403
  }
  if (headerValue(headers, 'sec-fetch-site') === 'cross-site') return 403
  const origin = headerValue(headers, 'origin')
  if (origin === undefined) return undefined
  return isSameAuthorityOrigin(origin, host) ? undefined : 403
}

// ------------------------------------------------------------ JSON helpers

function sendJson(response, status, payload, extraHeaders) {
  try {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(extraHeaders ?? {}),
    })
    response.end(JSON.stringify(payload))
  } catch (err) {
    /* the browser navigated away mid-request */
  }
}

async function readJsonBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  const parsed = JSON.parse(text)
  return parsed !== null && typeof parsed === 'object' ? parsed : {}
}

// --------------------------------------------------------------- SSE hub

export function createEventHub() {
  const clients = new Set()

  function sendTo(response, eventName, payload) {
    try {
      response.write('event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n')
      return true
    } catch (err) {
      return false
    }
  }

  return {
    add(response, initialPayload) {
      clients.add(response)
      if (!sendTo(response, 'ready', initialPayload)) {
        clients.delete(response)
      }
    },
    remove(response) {
      clients.delete(response)
    },
    broadcast(payload) {
      if (clients.size === 0) return
      for (const response of [...clients]) {
        if (!sendTo(response, 'board', payload)) {
          clients.delete(response)
        }
      }
    },
    ping() {
      for (const response of [...clients]) {
        try {
          response.write(': ping\n\n')
        } catch (err) {
          clients.delete(response)
        }
      }
    },
    closeAll() {
      for (const response of [...clients]) {
        try {
          response.end()
        } catch (err) {
          /* ignore */
        }
      }
      clients.clear()
    },
    size() {
      return clients.size
    },
  }
}

// --------------------------------------------------------------- routes

export function registerHttpRoutes({ ctx, store, dispatcher, logger, events }) {
  const refusalCounts = new Map()

  function trustedHostConfig() {
    const runtime = serviceNamed(ctx, 'webRuntime')
    const hosts = runtime !== undefined && Array.isArray(runtime.trustedHosts) ? runtime.trustedHosts : []
    const ws = serviceNamed(ctx, 'webServer')
    const bindHost =
      ws !== undefined && typeof ws.host === 'string' && ws.host !== ''
        ? ws.host
        : runtime !== undefined && typeof runtime.bindHost === 'string'
          ? runtime.bindHost
          : undefined
    const protocol =
      ws !== undefined && (ws.protocol === 'https:' || ws.protocol === 'http:') ? ws.protocol : 'http:'
    return { hosts, bindHost, protocol }
  }

  function harnessConnection() {
    const connection = serviceNamed(ctx, 'connection')
    if (connection === undefined || typeof connection.requestRejection !== 'function') return undefined
    return connection
  }

  function refuseUntrusted(request, response, label) {
    const connection = harnessConnection()
    let status
    let fence = 'harness'
    if (connection === undefined) {
      fence = 'local'
      const cfg = trustedHostConfig()
      status = requestRejection(request, cfg.hosts, cfg.bindHost, cfg.protocol)
    } else {
      try {
        status = connection.requestRejection(request)
      } catch (err) {
        logger.log('error', 'todo-board: 信任校验抛错，按拒绝处理（' + label + '）', err)
        status = 403
      }
      if (status !== undefined && typeof status !== 'number') status = 403
    }
    if (status === undefined) return false

    const headers = request === undefined || request === null ? undefined : request.headers
    const host = String(headerValue(headers, 'host') ?? '(无)')
    const seenRefusal = refusalCounts.get(host)
    if (seenRefusal === undefined) {
      refusalCounts.set(host, 1)
      logger.log(
        'warn',
        'todo-board: 拒绝了未通过信任校验的请求（' + label + '，' + fence +
          '，status=' + status +
          (status === 401 ? '（缺少浏览器会话凭据：用 dsh web 打印的那条带 token 的地址重开页面）' : '') +
          '，host=' + host +
          '，origin=' + String(headerValue(headers, 'origin') ?? '(无)') +
          '，sec-fetch-site=' + String(headerValue(headers, 'sec-fetch-site') ?? '(无)') +
          '。同一来源的后续拒绝只累计，不再逐条记录）',
      )
    } else {
      refusalCounts.set(host, seenRefusal + 1)
    }
    response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(status === 401 ? 'unauthorized' : 'forbidden')
    return true
  }

  async function sendBoardImage(response, attachmentId) {
    const ref = store.findImageRef(attachmentId)
    if (ref === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('unknown attachment')
      return
    }
    const attachmentStore = ctx.get('attachments')
    if (attachmentStore === undefined) {
      response.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('attachments service unavailable')
      return
    }
    const stored = await attachmentStore.readImage(ref)
    const body = Buffer.from(stored.data)
    response.writeHead(200, {
      'content-type': stored.ref.mediaType,
      'content-length': String(body.length),
      'cache-control': 'private, max-age=3600',
    })
    response.end(body)
  }

  ctx.inject(['webServer'], (hostCtx) => {
    hostCtx.effect(() => {
      const heartbeat = setInterval(() => events.ping(), 25_000)
      if (typeof heartbeat.unref === 'function') heartbeat.unref()
      return () => {
        clearInterval(heartbeat)
        events.closeAll()
      }
    }, 'dsh-todo-board: sse heartbeat')

    hostCtx.effect(
      () =>
        hostCtx.webServer.register({
          kind: 'exact',
          path: EVENTS_ROUTE,
          handler: async (request, response) => {
            try {
              if (refuseUntrusted(request, response, 'events')) return
              if (request.method !== 'GET') {
                response.writeHead(405, { allow: 'GET' })
                response.end()
                return
              }
              response.writeHead(200, {
                'content-type': 'text/event-stream; charset=utf-8',
                'cache-control': 'no-cache, no-transform',
                connection: 'keep-alive',
                'x-accel-buffering': 'no',
              })
              if (typeof response.flushHeaders === 'function') response.flushHeaders()
              events.add(response, {
                revision: store.revision(),
                logAlert: logger.getAlert(),
              })
              const cleanup = () => events.remove(response)
              if (typeof request.on === 'function') request.on('close', cleanup)
              if (typeof response.on === 'function') response.on('close', cleanup)
            } catch (err) {
              logger.log('error', 'todo-board: SSE 路由处理失败', err)
              try {
                response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
                response.end(errText(err))
              } catch (_ignored) {
                /* already sent headers */
              }
            }
          },
        }),
      'dsh-todo-board: events route',
    )

    hostCtx.effect(
      () =>
        hostCtx.webServer.register({
          kind: 'prefix',
          path: IMAGE_ROUTE,
          handler: async (request, response) => {
            try {
              if (refuseUntrusted(request, response, 'image')) return
              if (request.method !== 'GET') {
                response.writeHead(405, { allow: 'GET' })
                response.end()
                return
              }
              const url = new URL(request.url === undefined ? '/' : request.url, 'http://localhost')
              const id = url.searchParams.get('id')
              await sendBoardImage(response, id === null ? '' : id)
            } catch (err) {
              response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
              response.end(errText(err))
            }
          },
        }),
      'dsh-todo-board: image route',
    )

    hostCtx.effect(
      () =>
        hostCtx.webServer.register({
          kind: 'exact',
          path: ROUTE,
          handler: async (request, response) => {
            try {
              if (refuseUntrusted(request, response, 'api')) return
              if (request.method === 'GET') {
                const url = new URL(request.url === undefined ? '/' : request.url, 'http://localhost')
                const wantsLogs = url.searchParams.get('logs') === '1'
                const sinceRaw = Number(url.searchParams.get('since'))
                sendJson(
                  response,
                  200,
                  store.snapshotPayload({
                    withLogs: wantsLogs,
                    since: Number.isFinite(sinceRaw) ? sinceRaw : 0,
                  }),
                )
                return
              }
              if (request.method !== 'POST') {
                response.writeHead(405, { allow: 'GET, POST' })
                response.end()
                return
              }
              const body = await readJsonBody(request)
              const action = typeof body.action === 'string' ? body.action : ''
              let result
              if (action === 'create') result = await store.createTodo(body)
              else if (action === 'patch') result = await store.patchTodo(body)
              else if (action === 'reorder') result = store.reorderTodos(body)
              else if (action === 'remove') result = store.removeTodo(body)
              else if (action === 'clearVerified') result = store.clearVerified()
              else if (action === 'undo') result = store.undoDelete(body)
              else if (action === 'startQueue') {
                result = store.startQueue(body)
                if (result.ok === true && body.dispatchFirst === true && result.firstTodoId) {
                  const dispatchRes = await dispatcher.runTodo({
                    id: result.firstTodoId,
                    sessionId: typeof body.sessionId === 'string' ? body.sessionId : '',
                  })
                  result = { ...result, dispatch: dispatchRes }
                }
              } else if (action === 'verifyAllDone') result = store.verifyAllDone(body)
              else if (action === 'settings') result = store.saveSettings(body)
              else if (action === 'layout') result = store.saveLayout(body)
              else if (action === 'run') result = await dispatcher.runTodo(body)
              else result = { ok: false, error: 'unknown action: ' + (action || '(empty)') }

              // Attach fresh snapshot on successful mutations so the panel updates
              // in one round-trip without a redundant follow-up GET.
              if (result !== null && typeof result === 'object' && result.ok === true) {
                result = { ...result, snapshot: store.snapshotPayload() }
              }
              sendJson(response, 200, result)
            } catch (err) {
              logger.log('error', 'todo-board: HTTP 路由处理失败（api）', err)
              sendJson(response, 500, { ok: false, error: errText(err) })
            }
          },
        }),
      'dsh-todo-board: api route',
    )
  })
}
