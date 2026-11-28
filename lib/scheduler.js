/**
 * Scheduled execution timer with backoff and suspended-machine safety tick.
 */

import { SCHEDULE_TICK_MS, scheduleMs } from './constants.js'
import { effectiveTarget } from './ownership.js'
import { lostRetryReady } from './dispatch.js'

export function createScheduler({ ctx, store, dispatcher, logger }) {
  let scheduleTimer
  let scheduleTick
  const firing = new Set()

  function nextDue(now) {
    let best
    let bestMs = 0
    const autoOn = store.board.settings.autoContinue !== false
    for (const todo of store.board.todos) {
      if (todo.verified || todo.aiDone) continue
      if (!autoOn && todo.mode !== 'remind') continue
      if (firing.has(todo.id)) continue
      const ms = scheduleMs(todo.schedule)
      if (ms === 0 || ms > now) continue
      if (todo.dispatchedAt > 0 || todo.remindedAt > 0) continue
      if (!lostRetryReady(todo, now)) continue
      if (best === undefined || ms < bestMs) {
        best = todo
        bestMs = ms
      }
    }
    return best
  }

  function nextFuture(now) {
    let soonest = 0
    for (const todo of store.board.todos) {
      if (todo.verified || todo.aiDone) continue
      const ms = scheduleMs(todo.schedule)
      if (ms <= now) continue
      if (soonest === 0 || ms < soonest) soonest = ms
    }
    return soonest
  }

  function armTimer() {
    if (scheduleTimer !== undefined) {
      clearTimeout(scheduleTimer)
      scheduleTimer = undefined
    }
    const now = Date.now()
    if (nextDue(now) !== undefined) {
      fireDue()
      return
    }
    const soonest = nextFuture(now)
    scheduleTimer = setTimeout(
      () => {
        scheduleTimer = undefined
        fireDue()
      },
      soonest === 0 ? SCHEDULE_TICK_MS : Math.max(250, soonest - now),
    )
    if (typeof scheduleTimer.unref === 'function') scheduleTimer.unref()
  }

  function fireDue() {
    for (let todo = nextDue(Date.now()); todo !== undefined; todo = nextDue(Date.now())) {
      if (firing.has(todo.id)) break
      if (todo.mode === 'remind') {
        todo.remindedAt = Date.now()
        store.touch(todo)
        store.afterChange()
        continue
      }
      firing.add(todo.id)
      void dispatcher
        .dispatch(todo, effectiveTarget(store.board.todos, todo))
        .catch((err) => {
          logger.log('error', 'todo-board: 定时派发失败（id=' + todo.id + '）', err)
        })
        .finally(() => {
          firing.delete(todo.id)
          armTimer()
        })
    }
    armTimer()
  }

  ctx.effect(() => {
    armTimer()
    scheduleTick = setInterval(() => fireDue(), SCHEDULE_TICK_MS)
    if (typeof scheduleTick.unref === 'function') scheduleTick.unref()
    return () => {
      if (scheduleTimer !== undefined) clearTimeout(scheduleTimer)
      if (scheduleTick !== undefined) clearInterval(scheduleTick)
      scheduleTimer = undefined
      scheduleTick = undefined
    }
  }, 'dsh-todo-board: scheduled execution timer')

  return { armTimer, fireDue }
}
