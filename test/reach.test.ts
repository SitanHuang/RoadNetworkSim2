import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { reach, type Reach } from '../src/city/reach.ts'
import { Simulation } from '../src/core/simulation.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { planJourney } from '../src/transit/planner.ts'
import { accessCost } from '../src/transit/walk-cost.ts'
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
  const [entry] = sim.demand.driveways.get(home.id)!
  const [exit] = sim.demand.driveways.get(work.id)!
  const path = network.foot.route(network.foot.doorway(entry)!, network.foot.doorway(exit)!, 4000)!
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
      entry,
      exit,
      purpose: 'Work',
    },
  )!
  const costs = reach(city, sim, work).get(home.id)!
  assert.ok(costs.car! < costs.transit! && costs.car! < costs.walk!)
  assert.ok(Math.abs(costs.walk! - 1.7 * path.seconds) < 1e-8)
  assert.ok(Math.abs(costs.transit! - journey.cost) < 1e-8)
  city.walk.enabled = false
  assert.deepEqual(reach(city, sim, work).get(home.id), {
    car: costs.car,
    transit: costs.transit,
    transitPlan: costs.transitPlan,
  })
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
  const trip = (time: number) => reach(city, new Simulation(city, time), work).get(home.id)!
  assert.ok(trip(8 * 3600).transit)
  assert.equal(trip(2 * 3600).transit, undefined)
  assert.equal(trip(2 * 3600).transitGap, 'unavailable')
  city.transit!.stops[1].entrance = { x: 1200, y: 2600 }
  assert.equal(trip(8 * 3600).transit, undefined)
})

test('long walks at both ends use the mode of the ride', () => {
  const walks = []
  for (const mode of ['bus', 'metro', 'rail'] as const) {
    const city = route(mode)
    const [home, work] = city.zones
    for (const p of work.polygon) p.x += 4000
    city.nodes[1].x = city.transit!.stops[0].x = 1100
    city.nodes[2].x = city.transit!.stops[1].x = 4100
    city.nodes[3].x = 5200
    const sim = new Simulation(city, 8 * 3600)
    const plan = breakdown(reach(city, sim, work).get(home.id)!)
    const { network } = sim.transit
    const access = network.walkRoutes(home.id, sim.demand.driveways.get(home.id)![0]).get(20)!
    const egress = network.walkRoutes(work.id, sim.demand.driveways.get(work.id)![0]).get(21)!
    assert.ok(access.metres > 1000 && egress.metres > 1000)
    const expected = accessCost(access.seconds, mode) + accessCost(egress.seconds, mode)
    assert.ok(Math.abs(plan.walk - expected) < 1e-8)
    walks.push(plan.walk)
  }
  assert.ok(walks[0] > walks[1] && walks[1] > walks[2])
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

function breakdown(costs: Reach) {
  const plan = costs.transitPlan
  assert.ok(plan)
  assert.equal(plan.walk + plan.wait + plan.ride + plan.transfers, costs.transit)
  return plan
}

test('the chosen bus and train legs account for all walking, waiting, riding and changing', () => {
  const city = corridor()
  const [home, work] = city.zones
  for (const p of work.polygon) p.x += 3000
  const stops = [40, 400, 1200, 1300, 4150].map((x, i) => ({
    id: 20 + i,
    x,
    y: 30,
    parking: 0,
    name: String(i),
  }))
  const local = service(25, 'Westbound', 'bus', [22, 21, 20])
  const express = service(26, 'Express', 'metro', [23, 24])
  city.transit = { stops, lines: [local, express] }
  const sim = new Simulation(city)
  const network = sim.transit.network
  const patterns = network.inspectionPatterns()
  const bus = patterns.find((p) => p.line.id === local.id && p.direction === -1)!
  const metro = patterns.find((p) => p.line.id === express.id && p.direction === 1)!
  const result = reach(city, sim, work, patterns).get(home.id)!
  const plan = breakdown(result)
  assert.deepEqual(plan.legs, [
    { line: 25, from: 20, to: 22, direction: -1 },
    { line: 26, from: 23, to: 24, direction: 1 },
  ])
  const access = network.walkRoutes(home.id, sim.demand.driveways.get(home.id)![0]).get(20)!.seconds
  const egress = network.walkRoutes(work.id, sim.demand.driveways.get(work.id)![0]).get(24)!.seconds
  const transfer = network.connections.get(22)!.get(23)!
  assert.ok(access > 0 && transfer > 45 && egress > 0)
  assert.ok(Math.abs(plan.walk - 1.7 * (access + transfer + egress)) < 1e-8)
  assert.equal(plan.wait, 0.9 * (local.headway + express.headway))
  assert.equal(plan.transfers, 120)
  const ride = 1.15 * (bus.duration[0] + bus.duration[1]) + local.dwell + metro.duration[0]
  assert.ok(Math.abs(plan.ride - ride) < 1e-8)
})

test('two transfers at shared stations add two 45-second walks and two change penalties', () => {
  const city = corridor()
  const [home, work] = city.zones
  for (const p of work.polygon) p.x += 4800
  const stops = [0, 2000, 4000, 6000].map((x, i) => ({
    id: 20 + i,
    x,
    y: 30,
    parking: 0,
    name: String(i),
  }))
  const lines = [0, 1, 2].map((i) => service(30 + i, String(i), 'metro', [20 + i, 21 + i]))
  city.transit = { stops, lines }
  const sim = new Simulation(city)
  const plan = breakdown(reach(city, sim, work).get(home.id)!)
  assert.deepEqual(
    plan.legs.map((l) => l.line),
    [30, 31, 32],
  )
  const access = sim.transit.network
    .walkRoutes(home.id, sim.demand.driveways.get(home.id)![0])
    .get(20)!.seconds
  assert.ok(Math.abs(plan.walk - (access + 2 * 45) * 1.7) < 1e-8)
  assert.equal(plan.transfers, 240)
  assert.equal(plan.wait, 3 * 0.9 * lines[0].headway)
})

test('riding through the first stop of a loop counts dwell without another boarding', () => {
  const city = corridor()
  const [home, work] = city.zones
  for (const p of home.polygon) p.y += 1200
  const stops = [
    [0, 30],
    [1200, 30],
    [3600, 1500],
    [0, 1230],
  ].map(([x, y], i) => ({ id: 20 + i, x, y, parking: 0, name: String(i) }))
  const loop = service(30, 'Loop', 'metro', [20, 21, 22, 23])
  loop.loop = true
  city.transit = { stops, lines: [loop] }
  const sim = new Simulation(city)
  const { offsets, duration } = sim.transit.network.patterns.get(loop.id)!
  const plan = breakdown(reach(city, sim, work).get(home.id)!)
  assert.deepEqual(plan.legs, [{ line: 30, from: 23, to: 21, direction: 1 }])
  assert.equal(plan.transfers, 0)
  assert.equal(plan.wait, 0.9 * loop.headway)
  assert.ok(Math.abs(plan.ride - (offsets[4] - offsets[3] + duration[0])) < 1e-8)
})

test('two districts beside the same station do not get a round trip as transit access', () => {
  const city = route('metro')
  const [home, work] = city.zones
  for (const p of work.polygon) p.x -= 1100
  const costs = reach(city, new Simulation(city), work).get(home.id)!
  assert.equal(costs.transit, undefined)
  assert.equal(costs.transitPlan, undefined)
})

test('a slower connection survives when the cheaper one would reuse the approach line', () => {
  const city = corridor()
  city.roads = []
  const [home, work] = city.zones
  const stops = [650, 3000, 1700].map((x, i) => ({
    id: 20 + i,
    x,
    y: 30,
    parking: 0,
    name: String(i),
  }))
  const approach = service(25, 'Approach', 'metro', [20, 21])
  const second = service(26, 'Connector', 'metro', [21, 22])
  second.headway = 480
  city.transit = { stops, lines: [approach, second] }
  const sim = new Simulation(city)
  const plan = breakdown(reach(city, sim, work).get(home.id)!)
  assert.deepEqual(plan.legs, [
    { line: 25, from: 20, to: 21, direction: 1 },
    { line: 26, from: 21, to: 22, direction: 1 },
  ])
})
