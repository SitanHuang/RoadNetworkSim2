import type { Density } from '../city/density.ts'
import { area, center, inside } from '../core/geometry.ts'
import type { City, Point, Zone } from '../core/model.ts'
import { bounds } from '../core/space.ts'

export interface District {
  id: number
  name: string
  polygon: Point[]
  development?: 'inherit' | 'hold' | Density
}

function cross(a: Point, b: Point, p: Point) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
}

// Weight each triangle by its signed area so that adding vertices along
// one side of a parcel leaves its district assignment unchanged.
export function centroid(polygon: Point[]): Point {
  const origin = polygon[0]
  let sum = 0,
    x = 0,
    y = 0
  for (let i = 2; i < polygon.length; i++) {
    const a = polygon[i - 1],
      b = polygon[i]
    const weight = cross(origin, a, b)
    sum += weight
    x += (a.x + b.x - 2 * origin.x) * weight
    y += (a.y + b.y - 2 * origin.y) * weight
  }
  return sum ? { x: origin.x + x / (3 * sum), y: origin.y + y / (3 * sum) } : center(polygon)
}

const epsilon = 1e-7

function onEdge(a: Point, b: Point, p: Point) {
  if (
    p.x < Math.min(a.x, b.x) - epsilon ||
    p.x > Math.max(a.x, b.x) + epsilon ||
    p.y < Math.min(a.y, b.y) - epsilon ||
    p.y > Math.max(a.y, b.y) + epsilon
  )
    return false
  return Math.abs(cross(a, b, p)) <= epsilon * Math.hypot(b.x - a.x, b.y - a.y)
}

function contains(ring: Point[], p: Point) {
  if (inside(ring, p)) return true
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    if (onEdge(ring[j], ring[i], p)) return true
  return false
}

// A point on a shared boundary belongs to the older district.
export function districtAt(city: City, point: Point) {
  let found: District | undefined
  for (const district of city.districts ?? [])
    if ((!found || district.id < found.id) && contains(district.polygon, point)) found = district
  return found
}

export function districtOf(city: City, zone: Zone) {
  if (city.districts?.length) return districtAt(city, centroid(zone.polygon))
}

function crosses(a: Point, b: Point, c: Point, d: Point) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0
}

function simple(ring: Point[]) {
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n]
    if (a.x === b.x && a.y === b.y) return false
    for (let j = 0; j < n; j++) {
      if (j === i || j === (i + 1) % n) continue
      if (onEdge(a, b, ring[j])) return false
      if (j > i && crosses(a, b, ring[j], ring[(j + 1) % n])) return false
    }
  }
  return true
}

function spans(ring: Point[], y: number) {
  const ends: number[] = []
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j],
      b = ring[i]
    if (a.y > y !== b.y > y) ends.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y))
  }
  return ends.sort((a, b) => a - b)
}

function overlaps(a: Point[], b: Point[]) {
  const left = bounds(a),
    right = bounds(b)
  if (
    left.right <= right.left ||
    right.right <= left.left ||
    left.bottom <= right.top ||
    right.bottom <= left.top
  )
    return false
  for (let i = 0, j = a.length - 1; i < a.length; j = i++)
    for (let k = 0, l = b.length - 1; k < b.length; l = k++)
      if (crosses(a[j], a[i], b[l], b[k])) return true

  // Without a crossing, the order of the edges can change only at vertex
  // heights. Intersect open spans between those heights to distinguish a
  // shared border from coincident interiors, even for concave polygons.
  const heights = [...a, ...b].map((p) => p.y).sort((a, b) => a - b)
  for (let k = 1; k < heights.length; k++) {
    if (heights[k] === heights[k - 1]) continue
    const y = (heights[k] + heights[k - 1]) / 2
    const first = spans(a, y),
      second = spans(b, y)
    let i = 0,
      j = 0
    while (i < first.length && j < second.length) {
      if (Math.min(first[i + 1], second[j + 1]) - Math.max(first[i], second[j]) > epsilon)
        return true
      if (first[i + 1] < second[j + 1]) i += 2
      else j += 2
    }
  }
  return false
}

export function validateDistrict(city: City, polygon: Point[], exceptId?: number) {
  if (polygon.length < 3) return 'Place at least three corners for the district.'
  if (!simple(polygon) || !area(polygon))
    return 'Draw a boundary without crossings or repeated corners.'
  for (const district of city.districts ?? [])
    if (district.id !== exceptId && overlaps(district.polygon, polygon))
      return 'The new boundary overlaps ' + district.name + '. Districts can share a border.'
}

function defaultName(city: City) {
  const used = new Set(city.districts?.map((d) => d.name))
  for (let n = 1; ; n++) {
    const label = city.naming === 'zh' ? '第' + n + '区' : 'District ' + n
    if (!used.has(label)) return label
  }
}

export function addDistrict(city: City, polygon: Point[], name?: string): District {
  const invalid = validateDistrict(city, polygon)
  if (invalid) throw new Error(invalid)
  const district = {
    id: city.next++,
    name: name?.trim() || defaultName(city),
    polygon: polygon.map(({ x, y }) => ({ x, y })),
  }
  ;(city.districts ??= []).push(district)
  return district
}
