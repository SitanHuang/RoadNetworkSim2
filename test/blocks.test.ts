import test from 'node:test'
import assert from 'node:assert/strict'
import { develop, district, frontage } from '../src/city/growth.ts'
import { streetLots } from '../src/core/frontage.ts'
import { addRoad, moveNode, removeRoad } from '../src/core/network.ts'
import { emptyCity } from '../src/core/model.ts'
import { center, distance, project } from '../src/core/geometry.ts'

const p = (x: number, y: number) => ({ x, y })
const total = (items: number[]) => items.reduce((a, b) => a + b, 0)

test('intersecting a developed street retains usable frontage on both halves of the old block', () => {
  const c = emptyCity()
  const [r] = addRoad(c, [p(0, 0), p(700, 0)], 'street')
  r.policy = { exclude: ['truck'], from: 0, to: 0 }
  develop(c, [r])
  const residents = total(c.zones.map((z) => z.occupied))
  const capacity = total(c.zones.map((z) => z.capacity))
  c.zones[0].name = 'Lakeside'
  c.zones[0].policy = { exclude: ['truck'], from: 0, to: 0 }
  const crossing = addRoad(c, [p(300, -400), p(300, 400)], 'street')
  assert.equal(c.zones.length, 4)
  assert.equal(new Set(c.zones.map((z) => z.id)).size, 4)
  assert.equal(total(c.zones.map((z) => z.capacity)), capacity)
  assert.ok(Math.abs(total(c.zones.map((z) => z.occupied)) - residents) < 1e-6)
  const lakeside = c.zones.filter((z) => z.name === 'Lakeside')
  assert.equal(lakeside.length, 2)
  assert.ok(lakeside.every((z) => z.policy?.exclude[0] === 'truck'))
  lakeside[0].policy!.from = 7
  r.policy.from = 7
  assert.equal(lakeside[1].policy!.from, 0)
  assert.equal(c.roads[1].policy!.from, 0)
  assert.ok(c.zones.every((z) => z.polygon.every((p) => Math.abs(p.x - 300) >= 6)))
  develop(c, crossing)
  const { lots, access } = streetLots(c)
  assert.ok(c.zones.length > 4)
  for (const z of c.zones) {
    assert.ok(lots.get(z.id)!.length, z.name)
    assert.ok(access.get(z.id)!.every((d) => Math.abs(d.edge) === z.frontage))
  }
})

test('frontage follows a moved road while an independent district keeps its boundary', () => {
  const c = emptyCity()
  const [r] = addRoad(c, [p(0, 0), p(550, 0)], 'street')
  const attached = frontage(c, r, 'housing', 1, 1)
  const free = district(c, [p(0, -100), p(100, -100), p(50, -300)], 'office', 1)
  const before = structuredClone(free.polygon)
  moveNode(c, r.b, p(0, 550))
  assert.ok(distance(center(attached.polygon), p(-22.5, 275)) < 1e-6)
  assert.ok(project(r.points, center(attached.polygon)).distance > 10)
  assert.ok(streetLots(c).lots.get(attached.id)!.length)
  assert.deepEqual(free.polygon, before)
})

test('removing one road retires its automatic frontage but leaves hand-zoned land in place', () => {
  const c = emptyCity()
  const [road] = addRoad(c, [p(0, 0), p(500, 0)], 'street')
  const manual = frontage(c, road, 'housing', 1, 1)
  develop(c, [road])
  assert.equal(c.zones.length, 2)
  removeRoad(c, road.id)
  assert.equal(c.zones.length, 1)
  assert.equal(c.zones[0].id, manual.id)
  assert.equal(c.zones[0].frontage, undefined)
})

test('a pre-existing district leaves the rest of a long street open to automatic development', () => {
  const c = emptyCity()
  const [road] = addRoad(c, [p(0, 0), p(800, 0)], 'street')
  district(c, [p(190, 0), p(580, 0), p(580, 80), p(190, 80)], 'industry', 1)
  develop(c, [road])
  const side = c.zones.filter((z) => z.automatic && center(z.polygon).y > 0)
  assert.equal(side.length, 2)
  assert.ok(side.every((z) => z.polygon.every((p) => p.x <= 190 || p.x >= 580)))
})
