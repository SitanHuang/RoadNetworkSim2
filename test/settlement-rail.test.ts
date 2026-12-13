import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults } from '../src/city/growth.ts'
import { emptyCity, type Point } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { project, inside } from '../src/core/geometry.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { alignment } from '../src/transit/alignment.ts'
import { construct } from '../src/settlement/build.ts'
import { propose } from '../src/settlement/plan.ts'
import { RailReserve } from '../src/settlement/rail.ts'

const policy = { ...defaults(), settlement: 'organic' as const }
const p = (x: number, y: number) => ({ x, y })
function branch(points: Point[], mode: Mode = 'rail') {
  const city = emptyCity()
  const stops = points.map((point) => ({
    ...point,
    id: city.next++,
    name: 'Park',
    parking: 0,
    platform: mode,
  }))
  const line = service(
    city.next++,
    'Branch',
    mode,
    stops.map((s) => s.id),
  )
  city.transit = { stops, lines: [line] }
  return { city, stops, line }
}

test('both ends of a regional line keep a station forecourt as their towns expand', () => {
  const { city, stops } = branch([p(500, 0), p(4000, 0)])
  for (let n = 0; n < 12; n++) {
    const plan = propose(city, policy, new Map(), 84 + 6 * n)
    assert.ok(plan)
    construct(city, plan, n)
  }
  assert.ok(city.zones.length >= 24)
  for (const station of stops) {
    assert.ok(city.roads.some((r) => project(r.points, station).distance < 100))
    assert.ok(!city.zones.some((z) => inside(z.polygon, station)))
  }
  for (const r of city.roads) {
    assert.ok(r.points.every((a) => a.x < 415 || a.x > 4085 || Math.abs(a.y) > 10))
    assert.ok(
      !r.points.some((a, i) => i && a.y * r.points[i - 1].y < 0 && a.x >= 423 && a.x <= 4077),
    )
  }
})

test('station towns follow a vertical railway, including the terminal platform', () => {
  const { city, stops } = branch([p(0, 0), p(0, 1800)])
  for (let n = 0; n < 2; n++) {
    const plan = propose(city, policy, new Map(), n)
    assert.ok(plan)
    construct(city, plan, n)
  }
  for (const station of stops) {
    const approach = city.roads.find((r) => project(r.points, station).distance < 100)
    assert.ok(approach)
    assert.ok(Math.abs(approach.points[0].x - approach.points[1].x) < 1e-6)
    assert.ok(!city.zones.some((z) => inside(z.polygon, station)))
  }
})

test('automatic lots avoid a platform and leave clear land for the other street side', () => {
  const { city } = branch([p(0, 0), p(2500, 0)])
  const start = p(-72, 36),
    end = p(72, 36)
  construct(city, { points: [start, end], anchor: 'Park', policy: 'organic' }, 0)
  assert.ok(city.zones.length)
  assert.ok(city.zones.every((z) => z.polygon.every((p) => p.y > 36)))
})

test('a guided district cannot override a curved rail alignment, even between trains', () => {
  const { city, line, stops } = branch([p(-1600, 0), p(1600, 0)])
  line.guides = [[p(0, 600)]]
  line.enabled = false
  const [track] = alignment(stops, line.mode, line.guides)
  assert.equal(project(track, p(0, 600)).distance, 0)
  addRoad(city, [p(-105, 520), p(105, 520)], 'street')
  city.districts = [
    {
      id: city.next++,
      name: 'Village',
      polygon: [p(-130, 500), p(130, 500), p(130, 760), p(-130, 760)],
    },
  ]
  assert.equal(propose(city, { ...policy, settlement: 'guided' }, new Map(), 1), undefined)
  line.mode = 'metro'
  assert.ok(propose(city, { ...policy, settlement: 'guided' }, new Map(), 1))
})

test('the return track on a loop reserves land for streets and lots', () => {
  const { city, line, stops } = branch([p(0, 0), p(2800, 0), p(2800, 2200), p(0, 2200)])
  line.loop = true
  const track = alignment(stops, 'rail', [], true).at(-1)!
  const middle = track[Math.floor(track.length / 2)]
  const { x, y } = middle
  const reserve = new RailReserve(city)
  assert.ok(!reserve.streetFits(p(x - 60, y), p(x + 60, y)))
  assert.ok(
    !reserve.lotFits([p(x - 10, y - 24), p(x + 10, y - 24), p(x + 10, y + 24), p(x - 10, y + 24)]),
  )
  line.loop = false
  assert.ok(new RailReserve(city).streetFits(p(x - 60, y), p(x + 60, y)))
})

test('a new station block faces the existing entrance and leaves the approach clear', () => {
  const { city, stops } = branch([p(0, 0), p(2000, 0)])
  for (const stop of stops) Object.assign(stop, { entrance: p(stop.x, -48) })
  const plan = propose(city, policy, new Map(), 2)!
  assert.ok(plan.points.every((v) => v.y < 0))
  construct(city, plan, 0)
  const entrance = city.transit!.stops.find((s) => s.id === plan.station)!.entrance!
  assert.ok(city.zones.every((z) => !inside(z.polygon, entrance)))
})
