import { emptyIntent } from './intent.ts'
import type { Intent, Rider } from './model.ts'

import type { Period } from './activity.ts'
export type BoardingWindow = Period
export type Scope = 'line' | 'stop'

// Each nonempty departure shares its timestamp, line and stop. Each following
// group of five numbers records one trip's endpoints, planned alighting stop
// and adjacent services at boarding. A transfer adds another boarding.
type Batch = [time: number, line: number, stop: number, ...riders: number[]]
export type BoardingHistory = {
  since: number
  total: number
  batches: Batch[]
}

export function recordBoardings(
  history: BoardingHistory,
  time: number,
  line: number,
  stop: number,
  riders: Rider[],
  first: number,
) {
  const batch: Batch = [time, line, stop]
  for (let i = first; i < riders.length; i++) {
    const { source, destination, legs, leg } = riders[i]
    batch.push(
      source,
      destination,
      legs[leg].to,
      legs[leg - 1]?.line ?? 0,
      legs[leg + 1]?.line ?? 0,
    )
  }
  history.batches.push(batch)
  history.total++
}

function firstAfter(history: BoardingHistory, time: number) {
  const cutoff = Math.round(time * 1000)
  let lo = 0,
    hi = history.batches.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (Math.round(history.batches[mid][0] * 1000) <= cutoff) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function expireBoardings(history: BoardingHistory, time: number) {
  const n = firstAfter(history, time - 86400)
  if (!n) return
  const cursor = cursors.get(history)
  const base = history.total - history.batches.length
  if (cursor) removeExpired(cursor, history, base + n, base)
  history.batches.splice(0, n)
}

// The UI and worker start with the same save. After an edit the worker
// sends the retained day again, since an outstanding frame may be dropped.
export function boardingDelta(history: BoardingHistory | undefined, sent: number) {
  if (!history || sent === history.total) return
  const { since, total, batches } = history
  const n = total - sent
  return { since, total, batches: batches.slice(-n) }
}
export function mergeBoardings(
  history: BoardingHistory | undefined,
  delta: BoardingHistory | undefined,
  time: number,
  reset: boolean,
) {
  if (reset) return delta
  if (delta) {
    if (!history) return delta
    for (const batch of delta.batches) history.batches.push(batch)
    history.total = delta.total
  }
  if (history) expireBoardings(history, Math.floor(time / 60) * 60)
  return history
}

function count(map: Record<number, number>, id: number, n: number) {
  const total = (map[id] ?? 0) + n
  if (total) map[id] = total
  else delete map[id]
}
function applyBatch(intent: Intent, batch: Batch, n: number) {
  count(intent.board, batch[2], (n * (batch.length - 3)) / 5)
  for (let k = 3; k < batch.length; k += 5) {
    count(intent.origins, batch[k], n)
    count(intent.destinations, batch[k + 1], n)
    count(intent.alight, batch[k + 2], n)
    if (batch[k + 3]) count(intent.previousLines, batch[k + 3], n)
    if (batch[k + 4]) {
      count(intent.nextLines, batch[k + 4], n)
      intent.transfer += n
    }
  }
}

// The panel and map share one rolling total. Absolute departure indices
// remain valid when old batches are pruned from the front of the log.
type Cursor = { scope: Scope; id: number; first: number; end: number; intent: Intent }
const cursors = new WeakMap<BoardingHistory, Cursor>()
function removeExpired(cursor: Cursor, history: BoardingHistory, first: number, base: number) {
  const column = cursor.scope === 'line' ? 1 : 2
  while (cursor.first < first && cursor.first < cursor.end) {
    const batch = history.batches[cursor.first++ - base]
    if (batch[column] === cursor.id) applyBatch(cursor.intent, batch, -1)
  }
}
export function boardingIntent(
  history: BoardingHistory | undefined,
  time: number,
  scope: Scope,
  id: number,
  minutes: BoardingWindow,
) {
  if (!history) return
  const base = history.total - history.batches.length
  const first = base + firstAfter(history, time - minutes * 60)
  const column = scope === 'line' ? 1 : 2
  let cursor = cursors.get(history)
  if (
    !cursor ||
    cursor.scope !== scope ||
    cursor.id !== id ||
    cursor.first < base ||
    cursor.first > first ||
    cursor.end < first
  ) {
    cursor = { scope, id, first, end: first, intent: emptyIntent() }
    cursors.set(history, cursor)
  }
  removeExpired(cursor, history, first, base)
  while (cursor.end < history.total) {
    const batch = history.batches[cursor.end++ - base]
    if (batch[column] === id) applyBatch(cursor.intent, batch, 1)
  }
  return cursor.intent
}
