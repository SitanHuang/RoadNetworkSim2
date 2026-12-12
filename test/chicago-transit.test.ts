import test from 'node:test'
import assert from 'node:assert/strict'
import { Graph } from '../src/core/routes.ts'
import { Game } from '../src/city/game.ts'
import { preset } from '../src/presets/index.ts'
import { installChicagoTransit } from '../src/presets/chicago-transit.ts'
import { location, sample } from '../src/terrain/model.ts'
import { TransitNetwork } from '../src/transit/network.ts'
import { railIssues } from '../src/transit/rail.ts'
import { planJourney } from '../src/transit/planner.ts'

function chicago() {
  const city = preset('chicago', true)
  installChicagoTransit(city)
  return city
}

test('Chicago stations stay within the map and serve all seven services', () => {
  const city = chicago()
  const { lines, stops } = city.transit!
  assert.equal(lines.length, 7)
  assert.ok(stops.length >= 80)
  assert.equal(new Set(lines.map((l) => l.color)).size, 7)
  assert.equal(new Set(stops.map((s) => s.name)).size, stops.length)
  const network = new TransitNetwork(city, new Graph(city))
  assert.equal(network.patterns.size, 14)
  for (const stop of stops) {
    const here = sample(city.terrain, stop)
    assert.ok(here, stop.name)
    assert.ok(!here.water, stop.name + ' is in water')
    assert.ok(network.serves.has(stop.id), stop.name)
  }
  for (const p of network.patterns.values()) {
    const problems = railIssues(
      p.line.mode,
      p.stops.map((id) => network.stops.get(id)!),
      p.tracks,
    )
    assert.deepEqual(
      problems.map((p) => p.message),
      [],
      p.line.name,
    )
  }
  const lake = stops.find((s) => s.name === 'Clark/Lake')!
  const geo = location(city.terrain, lake)!
  assert.ok(Math.abs(geo.lat - 41.885737) < 0.00002)
  assert.ok(Math.abs(geo.lon + 87.630886) < 0.00002)
  assert.ok(new Set(network.serves.get(lake.id)!.map((p) => p.line.id)).size >= 3)
  assert.ok(lines.find((l) => l.loop)!.stops.includes(lake.id))
})

test('Chicago station entrances remain on land and every park-and-ride lot has a walking connection', () => {
  const city = preset('chicago')
  const net = new TransitNetwork(city, new Graph(city))
  for (const stop of net.stops.values()) {
    assert.ok(stop.entrance, stop.name)
    assert.equal(sample(city.terrain, stop.entrance)?.water, false, stop.name)
    if (stop.parking) assert.ok(net.parkingAccess.has(stop.id), stop.name)
  }
  assert.ok(net.lots.length >= 6)
})

test('Chicago transfers and loop service survive save and reload', () => {
  const city = chicago()
  for (const name of ['Addison/Red', '35th/Archer']) {
    const { x, y } = city.transit!.stops.find((s) => s.name === name)!
    city.nodes.push({
      id: city.next++,
      x,
      y,
      control: 'free',
      cycle: 90,
      offset: 0,
      split: 0.5,
      banned: [],
    })
  }
  const [a, b] = city.nodes
  const game = new Game(city, 8 * 3600)
  const sim = game.sim.transit
  const trip = {
    source: -a.id,
    destination: -b.id,
    origin: a.id,
    target: b.id,
    purpose: 'Work',
    start: game.sim.time,
  }
  const journey = planJourney(sim.network, sim.state, {}, trip)!
  assert.deepEqual(
    journey.legs.map((l) => sim.network.lines.get(l.line)!.name),
    ['Red Line', 'Orange Line'],
  )
  assert.deepEqual(sim.assign([trip], { state: 0, draw: () => 0 }), [])
  for (let i = 0; i < 1800; i++) sim.step(trip.start + i, [])
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  const restored = loaded.sim.transit
  for (let i = 1800; i <= 6300; i++) restored.step(trip.start + i, [])
  assert.equal(restored.state.totals.completed, 1)
  assert.equal(restored.state.totals.transfers, 1)
  assert.equal(restored.state.totals.lost, 0)
  assert.ok(restored.frame().runs.some((r) => restored.network.lines.get(r.line)?.loop))
})
