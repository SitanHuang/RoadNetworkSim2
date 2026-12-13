import type { City, Point, Road, Zone } from './model.ts'
import { roadLevel } from './model.ts'
import { bounds, SpatialIndex } from './space.ts'

export function sameLine(a: Point[], b: Point[]) {
  return a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y)
}

export function sameTerrain(a: City['terrain'], b: City['terrain']) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.x === b.x &&
      a.y === b.y &&
      a.cols === b.cols &&
      a.rows === b.rows &&
      a.cell === b.cell &&
      a.elevation === b.elevation &&
      a.water === b.water)
  )
}

function sameStreet(a: Road, b: Road) {
  return (
    a.id === b.id &&
    a.a === b.a &&
    a.b === b.b &&
    a.kind === b.kind &&
    a.oneWay === b.oneWay &&
    a.lanes === b.lanes &&
    a.roundabout === b.roundabout &&
    a.closed === b.closed &&
    roadLevel(a) === roadLevel(b) &&
    sameLine(a.points, b.points)
  )
}

// Invalidate both the old and new footprints. Use the same grid and margins
// as streetLots so that a change across the street also clears affected lots.
export const lotCell = 200,
  roadMargin = 80,
  zoneMargin = 75
export function reusableLots(before: City, after: City) {
  if (before === after || !sameTerrain(before.terrain, after.terrain)) return
  const dirty = new SpatialIndex<number>(lotCell)
  const attached = new Set<number>()
  const markRoad = (r: Road) => {
    attached.add(r.id)
    dirty.insert(r.id, bounds(r.points, roadMargin))
  }
  const markZone = (z: Zone) => {
    if (z.frontage) attached.add(z.frontage)
    else dirty.insert(z.id, bounds(z.polygon, zoneMargin))
  }
  const roads = new Map(before.roads.map((r) => [r.id, r]))
  for (const r of after.roads) {
    const old = roads.get(r.id)
    if (!old || !sameStreet(old, r)) {
      markRoad(r)
      if (old) markRoad(old)
    }
    roads.delete(r.id)
  }
  for (const r of roads.values()) markRoad(r)
  const zones = new Map(before.zones.map((z) => [z.id, z]))
  for (const z of after.zones) {
    const old = zones.get(z.id)
    if (
      !old ||
      old.frontage !== z.frontage ||
      old.use !== z.use ||
      !sameLine(old.polygon, z.polygon)
    ) {
      markZone(z)
      if (old) markZone(old)
    }
    zones.delete(z.id)
  }
  for (const z of zones.values()) markZone(z)
  return (road: Road) => !attached.has(road.id) && !dirty.within(bounds(road.points)).size
}
