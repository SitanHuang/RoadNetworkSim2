import { mix } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import type { Mode, ServiceRun } from './model.ts'
import type { Pattern } from './network.ts'
import { stock, timing, trackAxis } from './running.ts'

type Position = Pick<ServiceRun, 'index' | 'status' | 'signal' | 'since'>
const clearance = (mode: Mode) => {
  const { count, pitch } = stock(mode)
  return count * pitch + 8
}

// A separate stop plan is needed only if the next platform remains
// occupied at the braking point. Keep room for a train on either side.
function split(mode: Mode, track: Point[]) {
  const full = timing(mode, track),
    gap = clearance(mode)
  const at = full.metres - gap
  if (at < gap) return
  const { chain } = trackAxis(track)
  const i = chain.findIndex((x) => x >= at)
  const cut = mix(track[i - 1], track[i], (at - chain[i - 1]) / (chain[i] - chain[i - 1]))
  const before = track.slice(0, i),
    after = track.slice(i)
  if (at - chain[i - 1] > 0.001) before.push(cut)
  if (chain[i] - at > 0.001) after.unshift(cut)
  const approach = timing(mode, before),
    release = timing(mode, after)
  let lo = 0,
    hi = approach.seconds
  while (hi - lo > 0.01) {
    const t = (lo + hi) / 2
    if (full.along(t) - approach.along(t) > 0.001) hi = t
    else lo = t
  }
  return { approach, release, brake: lo }
}

const plans = new WeakMap<Point[], ReturnType<typeof split>>()
function plan(p: Pattern, i: number) {
  const track = p.tracks[i]
  if (!plans.has(track)) plans.set(track, split(p.line.mode, track))
  return plans.get(track)
}

export function movementTime(p: Pattern, run: ServiceRun) {
  if (run.signal) {
    const split = plan(p, run.index)
    if (split) return split[run.signal].seconds
    delete run.signal
  }
  return p.duration[run.index]
}

export function trainDistance(p: Pattern, r: Position, t: number) {
  if (r.status === 'boarding') return 0
  const split = r.signal && plan(p, r.index)
  const elapsed = t - r.since
  if (!split) return timing(p.line.mode, p.tracks[r.index]).along(elapsed)
  if (r.signal === 'approach') return split.approach.along(elapsed)
  return split.approach.metres + split.release.along(elapsed)
}

function occupied(p: Pattern, runs: ServiceRun[], i: number, t: number) {
  if (p.line.loop) i %= p.tracks.length
  return runs.some(
    (r) =>
      r.line === p.line.id &&
      r.direction === p.direction &&
      r.index === i &&
      trainDistance(p, r, t) < clearance(p.line.mode) - 0.01,
  )
}

export function platformFree(p: Pattern, runs: ServiceRun[], t: number) {
  if (occupied(p, runs, 0, t)) return false
  if (!p.line.loop) return true
  // Leave one unoccupied block on a ring so a waiting train can move.
  const fleet = runs.filter((r) => r.line === p.line.id && r.direction === p.direction)
  const n = p.tracks.length
  if (fleet.length >= n - 1 + p.tracks.filter((_, i) => plan(p, i)).length) return false
  return !fleet.some(
    (r) =>
      r.index === n - 1 &&
      r.status === 'moving' &&
      (r.signal || t - r.since >= (plan(p, r.index)?.brake ?? 0)),
  )
}

export function holdDeparture(p: Pattern, runs: ServiceRun[], index: number, t: number) {
  return !plan(p, index) && occupied(p, runs, index + 1, t)
}

export function holdApproach(p: Pattern, runs: ServiceRun[], r: ServiceRun, t: number) {
  if (r.signal === 'release') return false
  const split = plan(p, r.index)
  if (!split || t - r.since < split.brake - 1) return false
  if (occupied(p, runs, r.index + 1, t)) {
    r.signal = 'approach'
    r.until = r.since + split.approach.seconds
    return true
  }
  if (r.signal !== 'approach') return false
  if (t >= r.until) {
    r.signal = 'release'
    r.since = t
    r.until = t + split.release.seconds
  }
  return true
}
