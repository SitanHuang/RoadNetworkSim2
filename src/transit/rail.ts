import { roadLevel } from '../core/model.ts'
import { at, distance, mix, project } from '../core/geometry.ts'
import type { City, Point } from '../core/model.ts'
import type { Mode, RunFrame, Stop } from './model.ts'
import type { Pattern } from './network.ts'

import { trainDistance } from './signals.ts'
import { offset, platform } from './alignment.ts'
import { acceleration, bogie, limit, stock, timing } from './running.ts'
export { alignment, platform } from './alignment.ts'
export { timing, trackAxis } from './running.ts'

// The peak speed is limited by the distance required to brake to rest.
export function motion(mode: Mode, metres: number) {
  const a = acceleration[mode],
    v = Math.min(limit[mode], Math.sqrt(a * metres))
  return v ? v / a + metres / v : 0
}

export function progress(mode: Mode, metres: number, elapsed: number) {
  if (elapsed <= 0) return 0
  const duration = motion(mode, metres)
  if (elapsed >= duration) return 1
  const t = Math.min(elapsed, duration - elapsed)
  const a = acceleration[mode],
    v = Math.min(limit[mode], Math.sqrt(a * metres))
  const d = (t < v / a ? 0.5 * a * t * t : v * (t - (0.5 * v) / a)) / metres
  return elapsed < duration / 2 ? d : 1 - d
}

export const tightRadius = (mode: Mode) => (mode === 'rail' ? 150 : 120)

// A radius just under the limit must read below it on both displays.
export const railMetres = (metres: number) => Math.floor(metres * 10) / 10 + ' m'

// A collinear guide inside the platform need not shorten the straight.
function straight(track: Point[], end: boolean) {
  const p = end ? track.at(-1)! : track[0],
    q = end ? track.at(-2)! : track[1]
  const d = distance(p, q)
  let span = d
  for (let i = 2; i < track.length; i++) {
    const r = end ? track[track.length - i - 1] : track[i]
    const along = ((r.x - p.x) * (q.x - p.x) + (r.y - p.y) * (q.y - p.y)) / d
    const across = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d
    if (Math.abs(across) > 0.001 || along < span) break
    span = along
  }
  return span
}

export function railProblem(mode: Mode, a: Stop, b: Stop, track: Point[]) {
  const stockSize = stock(mode)
  const train = stockSize.pitch * stockSize.count
  const platformSize = (s: Stop) => platform(s, mode).length
  const need = (label: string, actual: number, min: number) =>
    label + ' ' + railMetres(actual) + ', need ' + min + ' m'
  const metres = distance(a, b)
  const span = (platformSize(a) + platformSize(b)) / 2
  if (metres < span - 1e-6)
    return need('Platform spacing', metres, span) + '. Move stops farther apart.'
  for (const stop of [a, b]) {
    const size = platformSize(stop)
    if (size < train)
      return need(stop.name + ' platform', size, train) + '. Choose a regional platform.'
    const available = straight(track, stop === b)
    if (available < size / 2 - 1e-6)
      return need(stop.name + ' straight', available, size / 2) + '. Start the bend farther away.'
  }
  const { radius } = timing(mode, track)
  if (radius < tightRadius(mode))
    return need('Curve radius', radius, tightRadius(mode)) + '. Spread points or turn the platform.'
}

export type RailIssue = { index: number; message: string; track: Point[] }

export function unchangedSection(a: RailIssue, b: RailIssue) {
  return (
    a.index === b.index &&
    a.track.length === b.track.length &&
    a.track.every((p, i) => p.x === b.track[i].x && p.y === b.track[i].y)
  )
}

export function railIssues(mode: Mode, stops: Stop[], tracks: Point[][]) {
  const issues: RailIssue[] = []
  for (const [i, track] of tracks.entries()) {
    const a = stops[i],
      b = stops[(i + 1) % stops.length]
    const issue = railProblem(mode, a, b, track)
    if (issue) issues.push({ index: i, track, message: a.name + ' → ' + b.name + ' · ' + issue })
  }
  return issues
}

export function stopAngle(s: Stop, patterns: Pattern[] = []) {
  if (s.angle !== undefined) return s.angle
  const pattern = patterns.find((p) => p.line.mode !== 'bus')
  if (!pattern) return 0
  const path = pattern.tracks[pattern.stops.indexOf(s.id)]
  return (Math.atan2(path[1].y - s.y, path[1].x - s.x) * 180) / Math.PI
}

export function platformHit(s: Stop, p: Point, patterns?: Pattern[]) {
  if (!s.platform) return false
  const a = (stopAngle(s, patterns) * Math.PI) / 180,
    dx = p.x - s.x,
    dy = p.y - s.y
  const size = platform(s)
  return (
    Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < size.length / 2 &&
    Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) < size.width / 2
  )
}

export function roadside(city: City, p: Point, mode: Mode) {
  let best = 100,
    placement: Pick<Stop, 'x' | 'y' | 'angle' | 'entrance'> = { x: p.x, y: p.y }
  for (const road of city.roads) {
    if (road.closed || roadLevel(road) !== 0 || road.kind === 'ramp' || road.kind === 'highway')
      continue
    const snap = project(road.points, p)
    if (snap.distance >= best) continue
    best = snap.distance
    const a = at(road.points, snap.along - 3),
      b = at(road.points, snap.along + 3)
    const heading = Math.atan2(b.y - a.y, b.x - a.x)
    const side = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0 ? 1 : -1
    const normal = heading + (side * Math.PI) / 2
    const curb = road.lanes * (road.oneWay ? 1.75 : 3.5) + 3
    const centre = offset(snap.point, normal, curb + (mode === 'rail' ? 18 : 15))
    placement = {
      ...centre,
      angle: Math.round((heading * 180) / Math.PI),
      entrance: offset(snap.point, normal, curb),
    }
  }
  return placement
}

// At a station a train straddles two legs. Each bogie follows the track
// on its own side of the boundary, even when the loop wraps to stop one.
export function trainCars(pattern: Pattern, run: RunFrame, time: number) {
  const { tracks, line } = pattern,
    { mode } = line
  const current = timing(mode, tracks[run.index])
  const centre = trainDistance(pattern, run, time)
  const loop = pattern.stops[0] === pattern.stops.at(-1)
  const pose = (d: number) => {
    let i = run.index,
      metres = current.metres
    for (let j = 0; j < tracks.length; j++) {
      if (d < 0 && (i > 0 || loop)) {
        i = (i + tracks.length - 1) % tracks.length
        metres = timing(mode, tracks[i]).metres
        d += metres
      } else if (d > metres && (i < tracks.length - 1 || loop)) {
        d -= metres
        i = (i + 1) % tracks.length
        metres = timing(mode, tracks[i]).metres
      } else break
    }
    return bogie(tracks[i], d)
  }
  const { count, pitch, bogies } = stock(mode)
  return Array.from({ length: count }, (_, i) => {
    const d = centre + ((count - 1) / 2 - i) * pitch
    const front = pose(d + bogies / 2),
      rear = pose(d - bogies / 2)
    const angle = Math.atan2(front.y - rear.y, front.x - rear.x)
    return { point: mix(front, rear, 0.5), angle, length: pitch - 1 }
  })
}
