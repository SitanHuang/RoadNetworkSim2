import test from 'node:test'
import assert from 'node:assert/strict'
import type { City, Point, Road, Zone } from '../src/core/model.ts'
import { starter, metropolis } from '../src/city/scenarios.ts'
import { area, distance, inside, length, project } from '../src/core/geometry.ts'

function uniqueIds(city: City) {
  const all = [...city.nodes, ...city.roads, ...city.zones].map((o) => o.id)
  assert.equal(new Set(all).size, all.length)
  assert.ok(Math.max(...all) < city.next)
}

function stronglyConnected(city: City) {
  const out = new Map<number, number[]>(),
    back = new Map<number, number[]>()
  for (const n of city.nodes) {
    out.set(n.id, [])
    back.set(n.id, [])
  }
  for (const r of city.roads) {
    out.get(r.a)!.push(r.b)
    back.get(r.b)!.push(r.a)
    if (!r.oneWay) {
      out.get(r.b)!.push(r.a)
      back.get(r.a)!.push(r.b)
    }
  }
  const reach = (g: Map<number, number[]>) => {
    const seen = new Set([city.nodes[0].id]),
      stack = [city.nodes[0].id]
    while (stack.length)
      for (const m of g.get(stack.pop()!)!)
        if (!seen.has(m)) {
          seen.add(m)
          stack.push(m)
        }
    return seen.size
  }
  return reach(out) === city.nodes.length && reach(back) === city.nodes.length
}

function box(points: Point[]) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

function crossings(city: City) {
  const side = (a: Point, b: Point, c: Point) =>
    Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  const hit = (p: Point, q: Point, r: Point, s: Point) =>
    side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0
  const roads = city.roads.filter((r) => !r.bridge && r.kind !== 'ramp')
  const boxes = roads.map((r) => box(r.points))
  const found: string[] = []
  for (let i = 0; i < roads.length; i++)
    for (let j = i + 1; j < roads.length; j++) {
      const [a, b] = [boxes[i], boxes[j]]
      if (a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3]) continue
      const A = roads[i].points,
        B = roads[j].points
      for (let p = 1; p < A.length; p++)
        for (let q = 1; q < B.length; q++)
          if (hit(A[p - 1], A[p], B[q - 1], B[q]))
            found.push(`${roads[i].name} ${roads[i].id} / ${roads[j].name} ${roads[j].id}`)
    }
  return found
}

function sharpest(r: Road) {
  let max = 0
  for (let i = 1; i < r.points.length - 1; i++) {
    const [a, b, c] = [r.points[i - 1], r.points[i], r.points[i + 1]]
    const t = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x))
    max = Math.max(max, Math.min(t, 2 * Math.PI - t))
  }
  return (max * 180) / Math.PI
}

function nearStreetNode(city: City, z: Zone, metres: number) {
  const ok = new Set(
    city.roads.filter((r) => r.kind === 'street' || r.kind === 'avenue').flatMap((r) => [r.a, r.b]),
  )
  const ring = [...z.polygon, z.polygon[0]]
  return city.nodes.some((n) => ok.has(n.id) && project(ring, n).distance <= metres)
}

function checkGeometry(city: City, w: number, h: number) {
  const byId = new Map(city.nodes.map((n) => [n.id, n]))
  for (const r of city.roads) {
    assert.ok(r.name.length > 0)
    assert.ok(r.points.length >= 2)
    assert.notEqual(r.a, r.b, `${r.name} has the same junction at both ends`)
    assert.ok(length(r.points) > 0, `${r.name} has zero length`)
    assert.ok(distance(r.points[0], byId.get(r.a)!) < 1e-6, `${r.name} start`)
    assert.ok(distance(r.points.at(-1)!, byId.get(r.b)!) < 1e-6, `${r.name} end`)
    assert.ok(sharpest(r) < 15, `${r.name} has a sharp bend`)
    for (const p of r.points)
      assert.ok(p.x > -1 && p.y > -1 && p.x < w + 1 && p.y < h + 1, `${r.name} out of bounds`)
  }
  assert.deepEqual(crossings(city), [])
  for (const z of city.zones) {
    assert.ok(z.occupied >= 0 && z.occupied <= z.capacity, z.name)
    assert.ok(area(z.polygon) > 10000, `${z.name} too small`)
    assert.ok(nearStreetNode(city, z, 300), `${z.name} far from streets`)
    for (const r of city.roads)
      for (const p of r.points) assert.ok(!inside(z.polygon, p), `${r.name} enters ${z.name}`)
  }
}

test('starter town size, ids and connectivity', () => {
  const city = starter()
  assert.ok(city.roads.length >= 60 && city.roads.length <= 90, `${city.roads.length} roads`)
  assert.ok(city.zones.length >= 12 && city.zones.length <= 18)
  assert.ok(new Set(city.roads.map((r) => r.name)).size >= 15)
  assert.ok(city.roads.filter((r) => r.bridge).length >= 2)
  uniqueIds(city)
  assert.ok(stronglyConnected(city))
})

test('starter geometry and zones', () => {
  const city = starter()
  checkGeometry(city, 2600, 1700)
  const housing = city.zones.filter((z) => z.use === 'housing')
  assert.equal(
    housing.reduce((s, z) => s + z.occupied, 0),
    8500,
  )
  assert.ok(housing.reduce((s, z) => s + z.capacity, 0) > 8500)
  for (const use of ['office', 'school', 'retail', 'industry', 'leisure', 'stadium'])
    assert.ok(
      city.zones.some((z) => z.use === use),
      use,
    )
  const covered = city.zones.reduce((s, z) => s + area(z.polygon), 0) / (2600 * 1700)
  assert.ok(covered > 0.35 && covered < 0.6, `coverage ${covered}`)
})

test('metropolis has a ring road, ramps and an airport', () => {
  const city = metropolis()
  uniqueIds(city)
  assert.ok(stronglyConnected(city))
  checkGeometry(city, 9600, 6400)
  assert.ok(city.zones.some((z) => z.use === 'airport'))
  const ramps = city.roads.filter((r) => r.kind === 'ramp')
  assert.ok(ramps.length >= 8 && ramps.every((r) => r.oneWay))
  const ring = city.roads.filter((r) => r.kind === 'highway')
  assert.ok(ring.length >= 6)
  const degree = new Map<number, number>()
  for (const r of ring) for (const n of [r.a, r.b]) degree.set(n, (degree.get(n) ?? 0) + 1)
  assert.ok([...degree.values()].every((d) => d === 2))
  const seen = new Set([ring[0].a]),
    stack = [ring[0].a]
  while (stack.length) {
    const n = stack.pop()!
    for (const r of ring)
      for (const [p, q] of [
        [r.a, r.b],
        [r.b, r.a],
      ])
        if (p === n && !seen.has(q)) {
          seen.add(q)
          stack.push(q)
        }
  }
  assert.equal(seen.size, degree.size)
})
