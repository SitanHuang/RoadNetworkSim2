import { crosses, RailReserve } from './rail.ts'
import { distance, inside, mix, project } from '../core/geometry.ts'
import { roadLevel, type City, type Point, type Road } from '../core/model.ts'
import { districtAt } from '../districts/model.ts'
import { dryConnection, profile, sample } from '../terrain/model.ts'
import type { Policy } from '../city/growth.ts'
import type { LandReading } from '../land/valuation.ts'
import { Random } from '../core/demand.ts'

export type Control = 'manual' | 'guided' | 'organic'
export type Proposal = { points: Point[]; anchor: string; station?: number; policy: Control }
type Site = {
  score: number
  anchor: string
  station?: number
  a: Point
  b: Point
  starter: boolean
}
const bearing = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
function offset(a: Point, theta: number, metres: number) {
  return { x: a.x + Math.cos(theta) * metres, y: a.y + Math.sin(theta) * metres }
}

export function buildable(city: City, p: Point, mode: Control) {
  const district = districtAt(city, p)
  return (
    district?.development !== 'hold' && (mode === 'organic' || (mode === 'guided' && !!district))
  )
}

// Only approach existing streets at their ends. Keep the corridor clear
// of occupied sites, including narrow polygons between samples.
function available(city: City, a: Point, b: Point, mode: Control, rail: RailReserve) {
  if (!rail.streetFits(a, b)) return false
  if (!dryConnection(city.terrain, a, b)) return false
  if (
    city.terrain &&
    (!sample(city.terrain, b) ||
      !sample(city.terrain, a) ||
      profile(city.terrain, [a, b])!.maxGrade > 0.1)
  )
    return false
  const steps = Math.ceil(distance(a, b) / 12)
  for (let i = 0; i <= steps; i++) if (!buildable(city, mix(a, b, i / steps), mode)) return false
  const link = [a, b]
  for (const road of city.roads) {
    if (roadLevel(road) !== 0) continue
    const line = road.points
    const joint = [a, b].find(
      (p) => distance(line[0], p) < 0.01 || distance(line.at(-1)!, p) < 0.01,
    )
    if (joint) {
      if (road.kind === 'ramp' || road.kind === 'highway' || road.roundabout || road.closed)
        return false
      const next = distance(line[0], joint) < 0.01 ? line[1] : line.at(-2)!
      if (Math.cos(bearing(joint, next) - bearing(joint, joint === a ? b : a)) > 0.54) return false
    }
    if (
      (a !== joint && project(line, a).distance < 42) ||
      (b !== joint && project(line, b).distance < 42)
    )
      return false
    for (let i = 0; i < line.length; i++) {
      const p = line[i]
      if ((!joint || distance(p, joint) > 42) && project(link, p).distance < 28) return false
      if (i && crosses(a, b, line[i - 1], p)) return false
    }
  }
  for (const zone of city.zones) {
    const ring = zone.polygon
    if (inside(ring, a) || inside(ring, b)) return false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      if (crosses(a, b, ring[i], ring[j]) || project(link, ring[i]).distance < 7) return false
    }
  }
  return true
}

function sites(
  city: City,
  mode: Control,
  readings: ReadonlyMap<number, LandReading>,
  rng: Random,
  rail: RailReserve,
) {
  const result: Site[] = []
  const used = new Set(
    city.transit?.lines.filter((l) => l.enabled && l.mode !== 'bus').flatMap((l) => l.stops),
  )
  const stops = city.transit?.stops.filter((s) => used.has(s.id)) ?? []
  function seed(p: Point, angle: number, anchor: string, station?: number, preference = 0) {
    const a = offset(p, angle, -82)
    result.push({
      a,
      b: offset(a, angle, 164),
      starter: true,
      anchor,
      station,
      score: 5 + rng.draw() + preference,
    })
  }
  for (const stop of stops) {
    if (city.nodes.some((n) => distance(n, stop) < 230)) continue
    const angle = rail.heading(stop)
    const normal = angle + Math.PI / 2
    // Allow 12 m from the platform centre to its edge, 50 m for a deep
    // lot and 7.5 m to the centre of the street. Prefer the entrance side.
    const gate = stop.entrance
    const side = gate
      ? Math.sign((gate.x - stop.x) * Math.cos(normal) + (gate.y - stop.y) * Math.sin(normal))
      : 0
    for (const direction of [1, -1]) {
      seed(
        offset(stop, normal, 72 * direction),
        angle,
        stop.name,
        stop.id,
        side === direction ? 1 : 0,
      )
    }
  }
  if (!city.roads.length && !result.length) {
    if (mode === 'guided' && city.districts?.length) {
      for (const d of city.districts)
        if (d.development !== 'hold') {
          const p = d.polygon.reduce(
            (p, q) => ({ x: p.x + q.x / d.polygon.length, y: p.y + q.y / d.polygon.length }),
            { x: 0, y: 0 },
          )
          seed(p, 0, d.name)
        }
    } else {
      const t = city.terrain
      seed(
        t ? { x: t.x + (t.cell * t.cols) / 2, y: t.y + (t.cell * t.rows) / 2 } : { x: 0, y: 0 },
        0,
        city.name,
      )
    }
  }
  const near = new Map<number, number>()
  for (const z of city.zones) {
    if (!z.frontage) continue
    const r = readings.get(z.id)
    const pull = (r?.pressure ?? 0) * 0.5 + (z.occupied / z.capacity) * 0.5
    near.set(z.frontage, Math.max(pull, near.get(z.frontage) ?? 0))
  }
  const excluded = new Set(city.nodes.filter((n) => n.gateway).map((n) => n.id))
  for (const road of city.roads)
    if (!local(road)) {
      excluded.add(road.a)
      excluded.add(road.b)
    }
  for (const road of city.roads) {
    if (!local(road)) continue
    for (const reverse of [true, false]) {
      const a = reverse ? road.points.at(-1)! : road.points[0]
      if (excluded.has(reverse ? road.b : road.a) || !buildable(city, a, mode)) continue
      const b = reverse ? road.points[0] : road.points.at(-1)!
      const station = stops.find((s) => distance(s, a) < 400)
      const score = (near.get(road.id) ?? 0.5) + rng.draw() * 0.75 + (station ? 0.7 : 0)
      result.push({
        a,
        b,
        score,
        starter: false,
        anchor: station?.name || road.name || city.name,
        station: station?.id,
      })
    }
  }
  return result.sort((a, b) => b.score - a.score)
}

function local(r: Road) {
  return !roadLevel(r) && !r.closed && !r.roundabout && (r.kind === 'street' || r.kind === 'avenue')
}

export function propose(
  city: City,
  policy: Policy,
  readings: ReadonlyMap<number, LandReading>,
  period: number,
): Proposal | undefined {
  const mode = policy.settlement ?? 'manual'
  if (mode === 'manual' || policy.mode === 'fixed' || !policy.pace) return
  const rng = new Random(Math.imul(city.next, 104729) ^ period)
  const rail = new RailReserve(city)
  const options = sites(city, mode, readings, rng, rail)
  let capacity = 0,
    occupied = 0
  for (const zone of city.zones) {
    if (zone.use !== 'housing') continue
    capacity += zone.capacity
    occupied += zone.occupied
  }
  // Vacancies slow outward growth, except at newly served stations.
  const demand = capacity ? occupied / capacity : 1
  let fallback: Proposal | undefined
  for (const { anchor, station, a, b, starter } of options.slice(0, 64)) {
    if (!starter && demand < 0.35 && mode !== 'guided') continue
    const theta = bearing(a, b)
    const spacing = station ? 126 : 146 + Math.floor(rng.draw() * 5) * 10
    const order = rng.draw() < 0.5 ? [1, -1] : [-1, 1]
    for (const side of order) {
      const angle = theta + (side * Math.PI) / 2
      const c = offset(a, angle, spacing)
      const d = offset(b, angle, spacing)
      if (!available(city, a, c, mode, rail)) continue
      if (
        distance(a, b) >= 96 &&
        distance(a, b) <= 300 &&
        available(city, c, d, mode, rail) &&
        available(city, d, b, mode, rail) &&
        (!starter || available(city, b, a, mode, rail))
      ) {
        return { points: starter ? [a, c, d, b, a] : [a, c, d, b], anchor, station, policy: mode }
      }
      if (!starter) fallback ??= { points: [a, c], anchor, station, policy: mode }
    }
    if (!starter && !fallback) {
      const end = offset(a, theta + Math.PI, spacing)
      if (available(city, a, end, mode, rail))
        fallback = { points: [a, end], anchor, station, policy: mode }
    }
  }
  return fallback
}
