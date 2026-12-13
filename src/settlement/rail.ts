import { inside, project } from '../core/geometry.ts'
import { roadLevel, type City, type Point } from '../core/model.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { alignment, offset, platform } from '../transit/alignment.ts'
import type { Mode, Stop } from '../transit/model.ts'

// Automatic streets have a 7 m carriageway and two 4 m verges.
// The 6 m strip on either side of regional track is a planning allowance.
const halfStreet = 7.5
const halfTrack = 6
type Strip = { axis: Point[]; halfWidth: number }

function turn(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

export function crosses(a: Point, b: Point, c: Point, d: Point) {
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0
}

function tooClose(edge: Point[], strip: Strip, extra: number) {
  const [a, b] = edge
  const [c, d] = strip.axis
  const limit = strip.halfWidth + extra
  return (
    crosses(a, b, c, d) ||
    project(strip.axis, a).distance < limit ||
    project(strip.axis, b).distance < limit ||
    project(edge, c).distance < limit ||
    project(edge, d).distance < limit
  )
}

// One index per site search. Service suspension leaves the physical
// railway in place. Only the stations occupy land along a metro line.
export class RailReserve {
  private strips = new SpatialIndex<Strip>(180)
  private angles = new Map<number, number>()

  constructor(city: City) {
    if (!city.transit) return
    const { lines, stops } = city.transit
    const byId = new Map(stops.map((s) => [s.id, s]))
    const modes = new Map<number, Mode>()
    for (const line of lines) {
      if (line.mode === 'bus') continue
      const stations = line.stops.map((id) => byId.get(id)!)
      const tracks = alignment(stations, line.mode, line.guides, line.loop)
      for (const [i, path] of tracks.entries()) {
        if (line.mode === 'rail') {
          for (let j = 1; j < path.length; j++) this.add(path[j - 1], path[j], halfTrack)
        }
        const first = stations[i],
          last = stations[(i + 1) % stations.length]
        for (const [stop, near] of [
          [first, path[1]],
          [last, path.at(-2)!],
        ] as const) {
          if (modes.has(stop.id)) continue
          modes.set(stop.id, line.mode)
          this.angles.set(stop.id, Math.atan2(near.y - stop.y, near.x - stop.x))
        }
      }
    }
    for (const stop of stops) {
      const mode = stop.platform ?? modes.get(stop.id)
      if (!mode || mode === 'bus') continue
      const { width, length } = platform(stop, mode)
      const angle = this.heading(stop)
      this.add(offset(stop, angle, -length / 2), offset(stop, angle, length / 2), width / 2)
      if (stop.entrance) this.add(stop, stop.entrance, 2)
    }
  }

  protectRoads(city: City) {
    for (const road of city.roads) {
      if (roadLevel(road) < 0) continue
      const lanes = road.oneWay ? road.lanes : 2 * road.lanes
      const margin = 1.75 * lanes + 2
      for (let i = 1; i < road.points.length; i++)
        this.add(road.points[i - 1], road.points[i], margin)
    }
  }

  private add(a: Point, b: Point, halfWidth: number) {
    const axis = [a, b]
    this.strips.insert({ axis, halfWidth }, bounds(axis, halfWidth))
  }

  heading(stop: Stop) {
    return stop.angle === undefined ? (this.angles.get(stop.id) ?? 0) : (stop.angle * Math.PI) / 180
  }

  streetFits(a: Point, b: Point) {
    const edge = [a, b]
    for (const strip of this.strips.within(bounds(edge, halfStreet))) {
      if (tooClose(edge, strip, halfStreet)) return false
    }
    return true
  }

  lotFits(ring: Point[]) {
    for (const strip of this.strips.within(bounds(ring))) {
      if (inside(ring, strip.axis[0])) return false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        if (tooClose([ring[j], ring[i]], strip, 0)) return false
      }
    }
    return true
  }
}
