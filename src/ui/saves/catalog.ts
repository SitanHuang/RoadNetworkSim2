import type { describe } from '../../runtime/save-file.ts'

export const checkpointLimit = 6
export const intervals = {
  0: 'Off',
  5: '5 min',
  10: '10 min',
  15: '15 min',
  30: '30 min',
  60: '1 hour',
}

// The city and revision IDs are local to the browser. An exported city can
// be opened twice and the two copies can then develop independently.
export type Entry = {
  id: string
  name: string
  when: number
  time: number
  temporary?: boolean
  cityId?: string
  latest?: boolean
  label?: string
  timed?: boolean
  interval?: number
  checkpointAt?: number
  bytes?: number
  stats?: ReturnType<typeof describe>
}
export type Revision = Entry & {
  cityId: string
  interval: number
  previous?: string
  restore?: boolean
}
export type Changes = { put: Entry[]; remove: string[] }
export type Edit = (rows: Entry[]) => Changes

export function planSave(rows: Entry[], revision: Revision): Changes {
  const { previous, restore, ...next } = revision
  const family = rows.filter((s) => s.cityId === next.cityId)
  const prior = family.find((e) => e.latest)
  const remove: string[] = []
  const put: Entry[] = [next]
  next.latest = true
  if (prior?.id !== previous) {
    // Another tab has saved since we opened this city. Fork this session
    // in the same transaction so both players can resume their own game.
    next.cityId = next.id
    next.label ??= 'Concurrent copy'
  }
  const same = prior && prior.id === previous
  const last = same ? (prior.checkpointAt ?? prior.when) : next.when
  const due = next.interval > 0 && next.when - last >= next.interval * 60_000
  next.checkpointAt = due || !next.interval ? next.when : last
  if (same) {
    if (prior.label || restore)
      put.push({ ...prior, latest: false, timed: false, label: prior.label ?? 'Before restore' })
    else if (prior.timed) put.push({ ...prior, latest: false })
    else remove.push(prior.id)
    if (due && !next.label) {
      next.timed = true
      const older = family
        .filter((s) => s.timed && !(restore && s.latest))
        .sort((a, b) => b.when - a.when)
      for (const expired of older.slice(checkpointLimit - 1)) remove.push(expired.id)
    }
  }
  return { put, remove }
}

// Deleting a bookmark must leave the resumable city intact.
export function forgetRevision(rows: Entry[], id: string): Changes {
  const current = rows.find((e) => e.id === id)
  if (current?.latest) return { put: [{ ...current, label: undefined, timed: false }], remove: [] }
  return { put: [], remove: [id] }
}

export function removeFamily(rows: Entry[], cityId: string, expectedHead: string): Changes {
  const family = rows.filter((row) => row.cityId === cityId)
  const current = family.find((row) => row.latest)
  return { put: [], remove: current?.id === expectedHead ? family.map((row) => row.id) : [] }
}
