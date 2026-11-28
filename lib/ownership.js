/**
 * Session ownership resolution, cycle detection, state derivation, and orphan reparenting.
 *
 * Fixes Issue #3 at the data-model root: deleting or clearing a container todo
 * cleanly reparents its surviving children to the container's own target/ancestor
 * instead of leaving dangling `runIn.kind === 'after'` references.
 */

import { MAX_OWNER_DEPTH } from './constants.js'

export function normalizeRunIn(raw, sourceSessionId) {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    const id = typeof raw.id === 'string' ? raw.id : ''
    if (raw.kind === 'after' && id !== '') return { kind: 'after', id }
    if (raw.kind === 'session') return { kind: 'session', id }
  }
  return { kind: 'session', id: typeof sourceSessionId === 'string' ? sourceSessionId : '' }
}

export function findTodo(todos, id) {
  for (const todo of todos) if (todo.id === id) return todo
  return undefined
}

export function wouldCycle(todos, todo, parentId) {
  const guard = new Set([todo.id])
  let cursor = parentId
  for (let depth = 0; depth <= MAX_OWNER_DEPTH; depth++) {
    if (cursor === todo.id) return true
    if (guard.has(cursor)) return false
    guard.add(cursor)
    const parent = findTodo(todos, cursor)
    if (parent === undefined || parent.runIn.kind !== 'after') return false
    cursor = parent.runIn.id
  }
  return true
}

export function effectiveTarget(todos, todo, seen, depth) {
  const guard = seen === undefined ? new Set() : seen
  const level = depth === undefined ? 0 : depth
  if (guard.has(todo.id) || level > MAX_OWNER_DEPTH) return ''
  guard.add(todo.id)
  if (todo.runIn.kind === 'session') return todo.runIn.id
  const parent = findTodo(todos, todo.runIn.id)
  if (parent === undefined) return ''
  if (parent.mode === 'newSession') {
    return parent.runSessionId !== ''
      ? parent.runSessionId
      : effectiveTarget(todos, parent, guard, level + 1)
  }
  return effectiveTarget(todos, parent, guard, level + 1)
}

export function targetSessionId(todos, todo) {
  if (todo.mode === 'newSession') return todo.runSessionId
  if (todo.runSessionId !== '') return todo.runSessionId
  return effectiveTarget(todos, todo)
}

export function todoState(todos, todo, live) {
  if (todo.verified || todo.aiDone) return 'done'
  if (todo.lostAt > 0) return 'lost'
  if (todo.dispatchedAt > 0) {
    const target = targetSessionId(todos, todo)
    if (target !== '' && live.get(target) === 'running') return 'running'
    return 'dispatched'
  }
  return 'pending'
}

/**
 * Resolve the replacement `runIn` for a surviving child whose parent container is
 * in `removedIds`.
 *
 * Walk upward through the container chain until we either:
 *   1. encounter a removed `newSession` container that already spawned its own
 *      session (`runSessionId`), in which case children stay in that spawned
 *      session;
 *   2. reach a surviving ancestor container (not in `removedIds`), in which case
 *      the child is promoted one level up to that ancestor;
 *   3. reach a removed root container, inheriting its session (`runSessionId`,
 *      `runIn.id`, or `sourceSessionId`), falling back to the child's own
 *      `runSessionId` / `sourceSessionId`.
 */
function fallbackRunInForRemovedParent(todos, child, removedIds) {
  const seen = new Set([child.id])
  let parentId = child.runIn.id
  for (let depth = 0; depth <= MAX_OWNER_DEPTH; depth++) {
    if (seen.has(parentId)) break
    seen.add(parentId)
    const parent = findTodo(todos, parentId)
    if (parent === undefined) break
    if (!removedIds.has(parent.id)) {
      return { kind: 'after', id: parent.id }
    }
    if (parent.mode === 'newSession' && parent.runSessionId !== '') {
      return { kind: 'session', id: parent.runSessionId }
    }
    if (parent.runIn.kind === 'after' && parent.runIn.id !== '') {
      parentId = parent.runIn.id
      continue
    }
    const session = parent.runIn.id || parent.runSessionId || parent.sourceSessionId || child.runSessionId || child.sourceSessionId || ''
    return { kind: 'session', id: session }
  }
  return { kind: 'session', id: child.runSessionId || child.sourceSessionId || '' }
}

/**
 * Reparent every surviving todo whose `runIn.id` is in `removedIds`.
 *
 * Returns an array of `{ id, previousRunIn }` records so an undo action can
 * restore the exact parent links if the user clicks "撤销".
 */
export function reparentChildrenOfRemoved(todos, removedIds, clearLostFn) {
  if (!(removedIds instanceof Set) || removedIds.size === 0) return []
  const changes = []
  const now = Date.now()
  for (const todo of todos) {
    if (removedIds.has(todo.id)) continue
    if (todo.runIn.kind !== 'after' || !removedIds.has(todo.runIn.id)) continue
    const previousRunIn = { kind: todo.runIn.kind, id: todo.runIn.id }
    const nextRunIn = fallbackRunInForRemovedParent(todos, todo, removedIds)
    todo.runIn = nextRunIn
    if (typeof clearLostFn === 'function') clearLostFn(todo)
    todo.updatedAt = now
    changes.push({ id: todo.id, previousRunIn })
  }
  return changes
}

/**
 * One-time load migration: heal any dangling or cyclic `runIn.kind === 'after'`
 * references left behind by older builds (Issue #3 dirty board.json recovery).
 */
export function repairOrphans(todos, clearLostFn) {
  const existing = new Set()
  for (const todo of todos) existing.add(todo.id)
  let repaired = 0
  const now = Date.now()
  for (const todo of todos) {
    if (todo.runIn.kind !== 'after') continue
    if (existing.has(todo.runIn.id) && !wouldCycle(todos, todo, todo.runIn.id)) continue
    todo.runIn = { kind: 'session', id: todo.runSessionId || todo.sourceSessionId || '' }
    if (typeof clearLostFn === 'function') clearLostFn(todo)
    todo.updatedAt = now
    repaired += 1
  }
  return repaired
}
