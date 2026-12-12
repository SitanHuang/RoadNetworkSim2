import test from 'node:test'
import assert from 'node:assert/strict'
import { beijing } from '../src/city/beijing.ts'
import { Game } from '../src/city/game.ts'

test('the 2021 Beijing layout retains scale, ramps and one-way links', () => {
  const c = beijing()
  assert.equal(c.nodes.length, 821)
  assert.equal(c.roads.length, 1096)
  assert.equal(c.roads.filter((r) => r.kind === 'ramp').length, 102)
  assert.equal(c.roads.filter((r) => r.oneWay).length, 405)
  assert.equal(Math.max(...c.nodes.map((n) => n.x)) - Math.min(...c.nodes.map((n) => n.x)), 7875)
  const g = new Game(c, 8 * 3600)
  for (let i = 0; i < 300; i++) g.step()
  assert.ok(g.sim.cars.size > 20)
})

test('legacy highways allow frontage while segregated freeways remain expressways', () => {
  const city = beijing()
  const highways = city.roads.filter((r) => r.speed === 80)
  const freeways = city.roads.filter((r) => r.kind === 'highway')
  assert.equal(highways.length, 56)
  assert.ok(highways.every((r) => r.kind === 'avenue' && r.lanes === 3 && !r.bridge))
  assert.equal(freeways.length, 98)
  assert.ok(freeways.every((r) => r.speed === 120 && r.lanes === 3 && r.bridge))
})

test('each imported Beijing district has a street entrance or a nearby junction', () => {
  const city = beijing()
  const { driveways, gates } = new Game(city).sim.demand
  const isolated = city.zones.filter(
    (z) => !driveways.get(z.id)!.length && !gates.get(z.id)!.length,
  )
  assert.deepEqual(
    isolated.map((z) => z.name),
    [],
  )
})
