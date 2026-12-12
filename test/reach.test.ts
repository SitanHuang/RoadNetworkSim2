import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { reach } from '../src/city/reach.ts'
import { center } from '../src/core/geometry.ts'
import { Simulation } from '../src/core/simulation.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { planJourney } from '../src/transit/planner.ts'
import { corridor } from './fixture.ts'

function route(mode: Mode) {
  const city = corridor()
  const stops = [0, 1200].map((x, i) => ({ id: 20 + i, name: String(i), x, y: 30, parking: 0 }))
  const line = service(22, 'Cross-town', mode, [20, 21])
  city.transit = { stops, lines: [line] }
  return city
}

test('catchment runs toward the selected district and keeps unreachable origins', () => {
  const city = corridor()
  city.roads[1].oneWay = true
  const [west, east] = city.zones
  const sim = new Simulation(city)
  assert.deepEqual([...reach(city, sim, west)], [[east.id, {}]])
  // Three 400 m links at 40 km/h, 30 m at each end and ordinary parking.
  assert.deepEqual([...reach(city, sim, east)], [[west.id, { car: 108 + 15 + 210 }]])
  east.use = 'airport'
  assert.equal(reach(city, sim, east).get(west.id)!.car, 108 + 15 + 420)
  east.parkingSeconds = 0
  east.occupied = 0
  west.occupied = 0
  assert.equal(reach(city, sim, east).get(west.id)!.car, 108 + 15)
})

test('turn bans and district access rules can prevent a trip by car', () => {
  const city = corridor()
  const [west, east] = city.zones
  const costs = () => reach(city, new Simulation(city, 8 * 3600), east).get(west.id)
  city.nodes[1].banned = [[5, 6]]
  assert.deepEqual(costs(), {})
  city.nodes[1].banned = []
  east.policy = { from: 7, to: 10, exclude: ['car'] }
  assert.deepEqual(costs(), {})
  east.policy.to = 8
  assert.ok(costs()?.car)
  west.policy = { from: 0, to: 0, exclude: ['car'] }
  assert.deepEqual(costs(), {})
})

test('the walk and the train are reported even when driving is faster', () => {
  const city = route('metro')
  city.walk = { enabled: true, paths: [] }
  const [home, work] = city.zones
  work.parkingSeconds = 0
  const sim = new Simulation(city)
  const { network, state } = sim.transit
  const path = network.foot.route(center(home.polygon), center(work.polygon), 4000)!
  const journey = planJourney(
    network,
    state,
    {},
    {
      start: sim.time,
      source: home.id,
      destination: work.id,
      origin: 1,
      target: 4,
      purpose: 'Work',
    },
  )!
  const costs = reach(city, sim, work).get(home.id)!
  assert.ok(costs.car! < costs.transit! && costs.car! < costs.walk!)
  assert.ok(Math.abs(costs.walk! - 1.7 * path.seconds) < 1e-8)
  assert.ok(Math.abs(costs.transit! - journey.cost) < 1e-8)
  city.walk.enabled = false
  assert.deepEqual(reach(city, sim, work).get(home.id), { car: costs.car, transit: costs.transit })
  city.walk.enabled = true
  city.walk.share = 0
  assert.equal(reach(city, sim, work).get(home.id)?.walk, undefined)
})

test('a walking trip longer than four kilometres is unavailable', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [] }
  for (const p of city.zones[1].polygon) p.x += 3000
  assert.deepEqual(reach(city, new Simulation(city), city.zones[1]).get(8), {})
})

test('a transit ride needs both an accessible entrance and a timely departure', () => {
  const city = route('metro')
  const [home, work] = city.zones
  const cost = (time: number) => reach(city, new Simulation(city, time), work).get(home.id)?.transit
  assert.ok(cost(8 * 3600))
  assert.equal(cost(2 * 3600), undefined)
  city.transit!.stops[1].entrance = { x: 1200, y: 900 }
  assert.equal(cost(8 * 3600), undefined)
})

test('a bus follows current delays without changing the running timetable, RNG or saved state', () => {
  const city = route('bus')
  const game = new Game(city)
  const { sim } = game
  const costs = () => reach(city, sim, city.zones[1]).get(8)!
  const baseline = costs()
  sim.graph.edges.get(6)!.delay = 80
  const patterns = sim.transit.network.patterns
  const before = structuredClone({ patterns, save: game.save() })
  const delayed = costs()
  assert.equal(delayed.car! - baseline.car!, 80)
  assert.ok(Math.abs(delayed.transit! - baseline.transit! - 1.15 * 80) < 1e-8)
  assert.deepEqual({ patterns, save: game.save() }, before)
})

test('a worker display and a reloaded city use current hourly rules for both car and bus', () => {
  const city = route('bus')
  city.roads[1].policy = { from: 8, to: 10, exclude: ['bus', 'car'] }
  const game = new Game(city, 8 * 3600 - 1)
  const display = Game.load(JSON.parse(JSON.stringify(game.save())))
  const costs = (g: Game) => reach(g.city, g.sim, g.city.zones[1]).get(8)!
  assert.ok(costs(display).transit)
  for (let i = 0; i < 10; i++) game.step()
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(costs(game), {})
  assert.deepEqual(costs(display), {})
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(costs(loaded), {})
})

test('a worker display and a JSON save keep the same inbound costs under current delays', () => {
  const game = new Game(route('bus'))
  const display = Game.load(JSON.parse(JSON.stringify(game.save())))
  const modeCosts = (g: Game) => reach(g.city, g.sim, g.city.zones[1])
  const baseline = modeCosts(display).get(8)!
  game.sim.graph.edges.get(6)!.delay = 140
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  const data = modeCosts(display)
  assert.ok(data.get(8)!.car! > baseline.car!)
  assert.ok(data.get(8)!.transit! > baseline.transit!)
  assert.deepEqual(data, modeCosts(game))
  assert.deepEqual(data, modeCosts(loaded))
})

test('a street edit can sever walking access to a district while leaving the car route open', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [] }
  const game = new Game(city)
  const costs = () => reach(game.city, game.sim, game.city.zones[1]).get(8)!
  const before = costs()
  assert.ok(before.walk)
  game.edit((c) => {
    const a = { ...c.nodes[0], id: c.next++, x: 600, y: -200 }
    const b = { ...a, id: c.next++, y: 200 }
    c.nodes.push(a, b)
    c.roads.push({ ...c.roads[0], kind: 'highway', id: c.next++, a: a.id, b: b.id, points: [a, b] })
  })
  assert.deepEqual(costs(), { car: before.car })
})
