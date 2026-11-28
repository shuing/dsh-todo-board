/**
 * dsh-todo-board v1.0.0 — Host entry.
 *
 * Thin orchestrator wiring logger, durable store, dispatch engine, scheduler,
 * model surface (`todo_board` tool + skill + `/todo` + approval gate), and
 * HTTP/SSE routes. Zero external runtime imports; everything goes through `ctx`.
 */

import { PLUGIN_NAME } from './constants.js'
import { createLogger } from './logger.js'
import { createStore } from './store.js'
import { createDispatcher } from './dispatch.js'
import { createScheduler } from './scheduler.js'
import { registerModelSurface } from './tool.js'
import { createEventHub, registerHttpRoutes } from './http.js'

export const name = PLUGIN_NAME

// Re-export pure schemas/helpers for contract & parity test suites.
export { PLAN_TEMPLATE, TOOL_PARAMETERS, TOOL_OUTPUT_SCHEMA, VERSION } from './constants.js'
export { requestRejection } from './http.js'
export { redact, formatLogArgs } from './logger.js'

export function apply(ctx) {
  const events = createEventHub()
  let schedulerRef = null
  let storeRef = null

  const logger = createLogger(ctx, {
    onAlert(alert) {
      events.broadcast({ revision: storeRef === null ? 0 : storeRef.revision(), logAlert: alert })
    },
  })

  const store = createStore({
    ctx,
    logger,
    onMutate(rev) {
      if (schedulerRef !== null) schedulerRef.armTimer()
      events.broadcast({ revision: rev, logAlert: logger.getAlert() })
    },
  })
  storeRef = store

  const dispatcher = createDispatcher({ ctx, store, logger })
  schedulerRef = createScheduler({ ctx, store, dispatcher, logger })

  registerModelSurface({ ctx, store, dispatcher, logger })
  registerHttpRoutes({ ctx, store, dispatcher, logger, events })
}
