import test from 'node:test'
import assert from 'node:assert/strict'
import { preset } from '../src/presets/index.ts'
import { Game } from '../src/city/game.ts'
import { length } from '../src/core/geometry.ts'
import { dryConnection, pointAt, sample } from '../src/terrain/model.ts'

test('Chicago includes the Loop, Chicago River and Lake Michigan on both offline starts', () => {
  const c = preset('chicago', true)
  assert.equal(c.name, 'Chicago')
  assert.equal(c.roads.length + c.zones.length + c.nodes.length, 0)
  assert.equal(c.transit, undefined)
  const map = c.terrain!
  const water = (lat: number, lon: number) => sample(map, pointAt(map, { lat, lon }))?.water
  assert.equal(water(41.88, -87.57), true)
  assert.equal(water(41.878153, -87.627596), false)
  assert.equal(water(41.88835, -87.626), true)
})

test('the Chicago starter connects named expressway exits, stations and neighbourhoods', () => {
  const city = preset('chicago')
  assert.ok(city.roads.length > 2000)
  assert.ok(city.transit!.lines.length >= 7)
  assert.ok(city.roads.filter((r) => r.kind === 'ramp').length >= 30)
  for (const name of [
    'Kennedy',
    'Dan Ryan',
    'Lake Shore',
    'Stevenson',
    'Eisenhower',
    'Milwaukee',
    'Michigan',
    'Wabash',
  ])
    assert.ok(
      city.roads.some((r) => r.name.includes(name)),
      name,
    )
  const game = new Game(city)
  const parking = city.transit!.stops.filter((s) => s.parking)
  assert.ok(parking.length >= 7)
  assert.deepEqual(
    game.sim.transit.network.lots.map((s) => s.id),
    parking.map((s) => s.id),
  )
  const gateways = city.nodes.filter((n) => n.gateway)
  assert.ok(gateways.length >= 6)
  for (const gate of gateways) {
    assert.ok(!sample(city.terrain, gate)?.water)
    for (const other of gateways)
      if (gate !== other) assert.ok(game.sim.graph.route(gate.id, other.id))
  }
  for (const r of city.roads) {
    assert.ok(length(r.points) >= 30, r.name)
    if (!r.bridge)
      for (let i = 1; i < r.points.length; i++)
        assert.ok(dryConnection(city.terrain, r.points[i - 1], r.points[i]), r.name)
  }
  assert.ok(city.zones.length >= 55)
  for (const zone of city.zones) {
    assert.ok(game.sim.demand.gates.get(zone.id)!.length, zone.name + ' has no road')
    assert.ok(game.access.get(zone.id)! > 0, zone.name + ' has no access')
  }
  assert.equal(city.zones.find((z) => z.name === 'LaSalle Street')?.parkingSeconds, 2100)
  assert.equal(city.zones.find((z) => z.name === 'Soldier Field')?.parkingSeconds, 1500)
  assert.equal(city.zones.find((z) => z.name === 'River North')?.parkingSeconds, 1260)
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.equal(saved.city.roads.length, city.roads.length)
  assert.equal(saved.city.transit!.lines.length, city.transit!.lines.length)
})
