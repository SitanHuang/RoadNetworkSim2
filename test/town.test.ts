import test from 'node:test'
import assert from 'node:assert/strict'
import { linton } from '../src/city/linton.ts'
import { Game } from '../src/city/game.ts'
import { center, inside, project } from '../src/core/geometry.ts'

test('the hospital footprint stays clear of Wren Street', () => {
  const city = linton()
  const hospital = city.zones.find((z) => z.use === 'hospital')!
  const p = center(hospital.polygon)
  const roads = city.roads.filter((r) => r.name === 'Wren Street')
  assert.ok(roads.length)
  for (const road of roads) assert.ok(!inside(hospital.polygon, project(road.points, p).point))
})

test('the demonstration town has reachable districts and a working morning peak', () => {
  const g = new Game(linton(), 7.5 * 3600)
  for (const zone of g.city.zones) assert.ok(g.access.get(zone.id)! > 0, zone.name)
  for (let i = 0; i < 1500; i++) g.step()
  assert.ok(g.sim.completed > 100)
  assert.ok(g.sim.cars.size > 50)
  assert.equal(g.sim.failed, 0)
})
