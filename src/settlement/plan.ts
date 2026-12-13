import { crosses, RailReserve } from './rail.ts'
import { buildable, permitted, neighbourhood } from './land.ts'
import { distance, inside, project } from '../core/geometry.ts'
import { roadLevel, type City, type Point, type Road } from '../core/model.ts'
import { centroid, districtAt } from '../districts/model.ts'
import { dryConnection, profile, sample } from '../terrain/model.ts'
import { hasFrontage, type Policy } from '../city/growth.ts'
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
  const link = [a, b]
  if (!permitted(city, link, mode)) return false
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
  if (mode === 'guided') {
    for (const district of city.districts ?? []) {
      if (
        district.development === 'hold' ||
        city.nodes.some((n) => districtAt(city, n) === district)
      )
        continue
      const p = centroid(district.polygon)
      const axis = bearing(district.polygon[0], district.polygon[1])
      for (const angle of [axis, axis + Math.PI / 2]) {
        for (const shift of [-80, 80])
          seed(offset(p, angle + Math.PI / 2, shift), angle, district.name, undefined, -1)
      }
    }
  } else if (!city.roads.length) {
    const t = city.terrain
    if (!t) seed({ x: 0, y: 0 }, 0, city.name, undefined, -2)
    else {
      // Prefer the centre but allow a lake, river or ridge through it.
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) {
          const p = {
            x: t.x + t.cell * t.cols * (0.5 + i / 8),
            y: t.y + t.cell * t.rows * (0.5 + j / 8),
          }
          if (!sample(t, p)?.water) seed(p, 0, city.name, undefined, -2 - Math.hypot(i, j))
        }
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
  const alternatives: Proposal[] = []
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
      if (!starter) alternatives.push({ points: [a, c], anchor, station, policy: mode })
    }
    if (!starter) {
      const end = offset(a, theta + Math.PI, spacing)
      if (available(city, a, end, mode, rail))
        alternatives.push({ points: [a, end], anchor, station, policy: mode })
    }
  }
  // A dead end needs at least one usable parcel to justify a new street.
  if (!alternatives.length) return
  rail.protectRoads(city)
  return alternatives.find((plan) =>
    hasFrontage(city, plan.points, neighbourhood(city, plan, rail)),
  )
}
