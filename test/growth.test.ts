import test from 'node:test'
import assert from 'node:assert/strict'
import type { City, Kind, Point, Road, Use, Zone } from '../src/core/model.ts'
import { classes, emptyCity } from '../src/core/model.ts'
import { center, inside } from '../src/core/geometry.ts'
import { defaults, develop, district, finances, frontage, grow, value } from '../src/city/growth.ts'

const day = 86400
const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

function road(id: number, points: Point[], kind: Kind = 'street', bridge = false): Road {
  const c = classes[kind]
  return {
    id,
    name: `Road ${id}`,
    a: 0,
    b: 0,
    points,
    kind,
    lanes: c.lanes,
    oneWay: c.oneWay,
    speed: c.speed,
    bridge,
    closed: false,
  }
}

function zone(city: City, use: Use, capacity: number, occupied: number): Zone {
  const z: Zone = { id: city.next++, name: use, use, polygon: square, capacity, occupied }
  city.zones.push(z)
  return z
}

test('defaults give an access policy with a starting balance', () => {
  const p = defaults()
  assert.equal(p.mode, 'access')
  assert.equal(p.pace, 8)
  assert.equal(p.densify, true)
  assert.equal(p.auto, true)
  assert.ok(p.balance > 0)
})

test('district estimates capacity from area and density', () => {
  const city = emptyCity()
  const low = district(city, square, 'housing', 1)
  const mid = district(city, square, 'housing', 2)
  const high = district(city, square, 'housing', 3)
  const big = district(
    city,
    square.map((p) => ({ x: p.x * 2, y: p.y * 2 })),
    'housing',
    1,
  )
  assert.equal(city.zones.length, 4)
  assert.deepEqual(
    city.zones.map((z) => z.id),
    [1, 2, 3, 4],
  )
  assert.equal(city.next, 5)
  assert.ok(low.capacity > 0)
  assert.ok(mid.capacity > low.capacity && high.capacity > mid.capacity)
  assert.ok(Math.abs(big.capacity - 4 * low.capacity) <= 2)
  assert.ok(Math.abs(high.occupied / high.capacity - 0.4) < 0.05)
})

test('special destinations start full', () => {
  const city = emptyCity()
  const s = district(city, square, 'stadium', 2)
  assert.equal(s.occupied, s.capacity)
})

test('frontage lies on the requested side of the road', () => {
  const city = emptyCity()
  const r = road(7, [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 200, y: 0 },
  ])
  const left = frontage(city, r, 'retail', 1, 1)
  const right = frontage(city, r, 'housing', 2, -1)
  assert.ok(center(left.polygon).y > 0)
  assert.ok(center(right.polygon).y < 0)
  assert.equal(inside(left.polygon, { x: 100, y: 0 }), false)
  assert.equal(inside(right.polygon, { x: 100, y: 0 }), false)
  assert.ok(inside(left.polygon, { x: 100, y: 20 }))
  assert.equal(left.frontage, 7)
  assert.equal(left.use, 'retail')
  assert.ok(left.capacity > 0)
  assert.equal(city.zones.length, 2)
})

test('develop mixes homes and jobs along a new street', () => {
  const city = emptyCity()
  const r = road(1, [
    { x: 0, y: 0 },
    { x: 300, y: 0 },
  ])
  develop(city, [r])
  assert.equal(city.zones.length, 2)
  assert.ok(city.zones.every((z) => z.automatic && z.frontage === 1))
  const used = city.zones.map((z) => z.use)
  assert.ok(used.includes('housing'))
  assert.ok(used.some((u) => u === 'retail' || u === 'office'))
})

test('develop avoids existing zones and repeated roads', () => {
  const city = emptyCity()
  district(
    city,
    [
      { x: 0, y: 5 },
      { x: 300, y: 5 },
      { x: 300, y: 100 },
      { x: 0, y: 100 },
    ],
    'industry',
    1,
  )
  const r = road(
    1,
    [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ],
    'avenue',
  )
  develop(city, [r])
  assert.equal(city.zones.length, 2)
  assert.ok(center(city.zones[1].polygon).y < 0)
  develop(city, [r])
  assert.equal(city.zones.length, 2)
})

test('develop skips highways, ramps and bridges', () => {
  const city = emptyCity()
  develop(city, [
    road(
      1,
      [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
      ],
      'highway',
    ),
    road(
      2,
      [
        { x: 0, y: 500 },
        { x: 300, y: 500 },
      ],
      'ramp',
    ),
    road(
      3,
      [
        { x: 0, y: 1000 },
        { x: 300, y: 1000 },
      ],
      'street',
      true,
    ),
  ])
  assert.equal(city.zones.length, 0)
})

test('value scales with length, class and structure', () => {
  const at = (r: Road) => value({ ...emptyCity(), roads: [r] })
  const street = at(
    road(1, [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]),
  )
  assert.ok(street > 0)
  assert.ok(
    Math.abs(
      at(
        road(1, [
          { x: 0, y: 0 },
          { x: 200, y: 0 },
        ]),
      ) -
        2 * street,
    ) < 1e-6,
  )
  assert.ok(
    at(
      road(
        1,
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        'avenue',
      ),
    ) > street,
  )
  assert.ok(
    at(
      road(
        1,
        [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        'street',
        true,
      ),
    ) > street,
  )
  const city = {
    ...emptyCity(),
    roads: [
      road(1, [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ]),
    ],
  }
  city.nodes.push({
    id: 1,
    x: 0,
    y: 0,
    control: 'signal',
    cycle: 60,
    split: 0.5,
    offset: 0,
    banned: [],
  })
  assert.ok(value(city) > street)
})

test('finances charge maintenance on roads and tax occupants', () => {
  const city = emptyCity()
  assert.deepEqual(finances(city), { income: 0, maintenance: 0 })
  city.roads.push(
    road(1, [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]),
  )
  const h = zone(city, 'housing', 100, 0)
  const before = finances(city)
  assert.ok(before.maintenance > 0)
  assert.equal(before.income, 0)
  h.occupied = 50
  assert.ok(finances(city).income > 0)
})

test('access mode grows well connected zones toward capacity with jobs for the resident workforce', () => {
  const city = emptyCity()
  const h = zone(city, 'housing', 1000, 400)
  const o = zone(city, 'office', 1000, 220)
  const policy = defaults()
  const balance = policy.balance
  grow(
    city,
    policy,
    10 * day,
    new Map([
      [h.id, 1],
      [o.id, 1],
    ]),
  )
  assert.ok(h.occupied > 900 && h.occupied <= 1000)
  assert.ok(o.occupied > 900 && o.occupied <= 1000)
  assert.equal(policy.balance, balance)
})

test('poorly connected zones decline more slowly than others grow', () => {
  const city = emptyCity()
  const h = zone(city, 'housing', 1000, 500)
  const o = zone(city, 'office', 1000, 500)
  grow(
    city,
    defaults(),
    day,
    new Map([
      [h.id, 1],
      [o.id, 0],
    ]),
  )
  assert.ok(h.occupied > 500)
  assert.ok(o.occupied < 500 && o.occupied > 0)
  assert.ok(h.occupied - 500 > 500 - o.occupied)
})

test('pace scales growth and zero pace stops it', () => {
  const run = (pace: number) => {
    const city = emptyCity()
    const h = zone(city, 'housing', 1000, 400)
    const o = zone(city, 'office', 1000, 400)
    grow(
      city,
      { ...defaults(), pace },
      day,
      new Map([
        [h.id, 1],
        [o.id, 1],
      ]),
    )
    return h.occupied
  }
  assert.equal(run(0), 400)
  assert.ok(run(2) > run(1))
  assert.ok(run(1) > 400)
})

test('zones without access data, special zones and fixed mode are left alone', () => {
  const city = emptyCity()
  const h = zone(city, 'housing', 1000, 400)
  const s = zone(city, 'hospital', 300, 300)
  grow(city, defaults(), day, new Map([[s.id, 0]]))
  assert.equal(h.occupied, 400)
  assert.equal(s.occupied, 300)
  const fixed = { ...defaults(), mode: 'fixed' as const }
  const balance = fixed.balance
  grow(city, fixed, day, new Map([[h.id, 1]]))
  assert.equal(h.occupied, 400)
  assert.equal(fixed.balance, balance)
})

test('budget mode pays tax and maintenance gradually', () => {
  const city = emptyCity()
  city.roads.push(
    road(
      1,
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
      ],
      'avenue',
    ),
  )
  zone(city, 'housing', 1000, 600)
  zone(city, 'retail', 500, 300)
  const policy = { ...defaults(), mode: 'budget' as const, pace: 0 }
  const start = policy.balance
  const { income, maintenance } = finances(city)
  grow(city, policy, day / 2, new Map())
  assert.ok(Math.abs(policy.balance - (start + (income - maintenance) / 2)) < 1e-6)
})

test('budget mode stops growth while in debt', () => {
  const city = emptyCity()
  const h = zone(city, 'housing', 1000, 100)
  const policy = { ...defaults(), mode: 'budget' as const, balance: -1e9 }
  grow(city, policy, day, new Map([[h.id, 1]]))
  assert.equal(h.occupied, 100)
})

import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'
import { accessibility } from '../src/city/access.ts'

test('accessibility declines with congestion and disappears after disconnection', () => {
  const city = corridor(),
    sim = new Simulation(city)
  const good = accessibility(city, sim).get(8)!
  assert.ok(good > 0.8)
  for (const t of sim.traffic.values()) t.edge.delay = 200
  sim.graph.refresh()
  assert.ok(accessibility(city, sim).get(8)! < good)
  city.roads[1].closed = true
  sim.replace(city)
  assert.equal(accessibility(city, sim).get(8), 0)
})
test('planned growth follows the selected pace even where access is poor', () => {
  const city = corridor()
  grow(city, { ...defaults(), mode: 'planned' }, day, new Map([[8, 0]]))
  assert.ok(city.zones[0].occupied > 5000)
})
