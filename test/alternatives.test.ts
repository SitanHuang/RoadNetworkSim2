import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { innerBeijing } from '../src/city/beijing-inner.ts'
import { roadTime } from '../src/core/travel-time.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { alternatives } from '../src/transit/alternatives.ts'
import { planJourney } from '../src/transit/planner.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

const start = 7 * 3600 + 4

function line(mode: Mode = 'metro', parking = 0) {
  const city = corridor()
  const stops = [parking ? 400 : 0, 1200].map((x, i) => ({
    id: city.next++,
    x,
    y: 0,
    name: i ? 'Terminal' : 'Market',
    parking: i ? 0 : parking,
  }))
  const route = service(
    city.next++,
    'Express',
    mode,
    stops.map((s) => s.id),
  )
  city.transit = { stops, lines: [route] }
  return { game: new Game(city, start), route, stops }
}

test('junction alternatives preserve the trip state and use distinct elapsed and generalised times', () => {
  const { game, route } = line()
  const { sim } = game
  const before = structuredClone(game.save())
  const result = alternatives(sim, 1, 4)
  assert.equal(result.time, start)
  assert.deepEqual(result.car!.path, [5, 6, 7])
  assert.equal(result.car!.seconds, roadTime(sim.graph, [5, 6, 7]))
  assert.equal(result.car!.cost, result.car!.seconds)
  assert.ok(result.walk!.seconds > 1200 / 1.35)
  assert.equal(result.walk!.cost, result.walk!.seconds * 1.7)
  assert.equal(result.park, undefined)
  const transit = result.transit!
  assert.deepEqual(
    transit.steps.map((s) => s.mode),
    ['wait', 'metro'],
  )
  assert.equal(transit.steps[0].seconds, route.headway - 4)
  assert.equal(transit.steps[1].line, route.id)
  const { network, state } = sim.transit
  const normal = planJourney(
    network,
    state,
    {},
    { source: -1, destination: -4, origin: 1, target: 4, start, purpose: 'Work' },
  )!
  assert.equal(transit.cost, normal.cost)
  assert.equal(
    transit.seconds,
    transit.steps.reduce((sum, s) => sum + s.seconds, 0),
  )
  assert.notEqual(transit.cost, transit.seconds)
  assert.deepEqual(game.save(), before)
})

test('parking access and walking access can be compared separately and a full lot removes only the drive option', () => {
  const { game, stops } = line('metro', 1)
  const result = alternatives(game.sim, 1, 4)
  assert.equal(result.transit!.steps[0].mode, 'walk')
  assert.deepEqual(
    result.park!.steps.map((s) => s.mode),
    ['car', 'park', 'wait', 'metro'],
  )
  assert.deepEqual(result.park!.path, [5])
  assert.equal(result.park!.steps[1].seconds, 90)
  const display = Game.load(structuredClone(game.save()))
  const { transit } = game.sim
  transit.state.parked[stops[0].id] = [start + 3600]
  transit.restore(transit.state)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.equal(alternatives(display.sim, 1, 4).park, undefined)
  assert.deepEqual(alternatives(display.sim, 1, 4).transit, result.transit)
})

test('bus directions follow legal road paths and current travel delays without updating scheduled runs', () => {
  const { game, route } = line('bus')
  const { sim } = game
  const normal = alternatives(sim, 4, 1).transit!
  const bus = normal.steps.find((s) => s.mode === 'bus')!
  assert.deepEqual(bus.path, [-7, -6, -5])
  assert.equal(bus.points[0].x, 1200)
  assert.equal(bus.points.at(-1)!.x, 0)
  sim.graph.edges.get(-6)!.delay = 60
  sim.graph.refresh()
  assert.ok(alternatives(sim, 4, 1).transit!.seconds > normal.seconds + 59)
  route.enabled = false
  assert.equal(alternatives(sim, 4, 1).transit, undefined)
})

test('the station queue estimate distinguishes directions in the display frame', () => {
  const { game, route, stops } = line()
  route.capacity = 1
  const display = Game.load(structuredClone(game.save()))
  const base = alternatives(display.sim, 1, 4).transit!
  const { transit } = game.sim
  transit.state.now = start
  const [from, to] = stops
  const rider = {
    id: 1,
    source: -1,
    destination: -4,
    start,
    leg: 0,
    ready: start,
    wait: 0,
    drive: 0,
    purpose: 'Work',
    egress: 0,
    cost: 1,
    legs: [{ line: route.id, from: from.id, to: to.id, direction: 1 as const, walk: 0 }],
  }
  transit.state.queues[from.id] = [
    rider,
    { ...rider, id: 2, legs: [{ ...rider.legs[0], direction: -1 }] },
  ]
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  const result = alternatives(display.sim, 1, 4).transit!
  assert.equal(result.steps[0].seconds, base.steps[0].seconds + route.headway)
})

test('the Beijing transfer follows the Dongdan platform paths with access and egress on foot', () => {
  const sim = new Game(innerBeijing(), 8 * 3600).sim
  const { network } = sim.transit
  const junction = (name: string) =>
    network.nodes.get([...network.stops.values()].find((s) => s.name === name)!.id)!
  const plan = alternatives(sim, junction('北新桥'), junction('天安门西')).transit!
  const rides = plan.steps.filter((s) => s.mode === 'metro')
  assert.equal(rides.length, 2)
  assert.match(rides[0].label, /东单 · 5/)
  assert.match(rides[1].label, /东单 · 1/)
  assert.equal(plan.steps[0].mode, 'walk')
  assert.equal(plan.steps.at(-1)!.mode, 'walk')
  assert.ok(plan.steps.some((s) => s.mode === 'wait' && s.seconds === 45))
  assert.ok(plan.steps.filter((s) => s.mode === 'walk').length >= 3)
  for (let i = 1; i < plan.steps.length; i++)
    assert.deepEqual(plan.steps[i].points[0], plan.steps[i - 1].points.at(-1))
})

test('a walk over 4 km and a train outside its service window are omitted', () => {
  const { game } = line()
  const sim = new Game(game.city, 2 * 3600).sim
  assert.equal(alternatives(sim, 1, 4).transit, undefined)
  const city = corridor()
  city.nodes.at(-1)!.x = 5000
  assert.equal(alternatives(new Game(city).sim, 1, 4).walk, undefined)
})

test('a ride across the first stop of a loop keeps the closing track and intermediate dwell', () => {
  const city = corridor()
  const xy = [
    [0, 0],
    [1200, 0],
    [1800, 1040],
    [1200, 2080],
    [0, 2080],
    [-600, 1040],
  ]
  const stops = xy.map(([x, y], i) => ({ x, y, id: city.next++, name: String(i), parking: 0 }))
  const loop = service(
    city.next++,
    'Circle',
    'metro',
    stops.map((s) => s.id),
  )
  loop.loop = true
  city.transit = { stops, lines: [loop] }
  const last = { ...city.nodes[0], ...stops[5], id: city.next++ }
  city.nodes.push(last)
  const sim = new Game(city, start).sim
  const pattern = sim.transit.network.patterns.get(loop.id)!
  const trip = alternatives(sim, last.id, 4).transit!
  const rides = trip.steps.filter((s) => s.mode === 'metro')
  assert.equal(rides.length, 1)
  assert.ok(rides[0].points.some((p) => p.x === 0 && p.y === 0))
  const duration = pattern.offsets[6] - pattern.offsets[5] + pattern.duration[0]
  assert.ok(Math.abs(rides[0].seconds - duration) < 1e-6)
})

test('a full final departure cannot be followed by another train after closing time', () => {
  const { game, route, stops } = line()
  route.last = 7 * 3600 + route.headway + 1
  route.capacity = 1
  const { transit } = game.sim
  const frame = transit.frame()
  transit.display({ ...frame, directionQueues: { [route.id]: { [stops[0].id]: 1 } } })
  assert.equal(alternatives(game.sim, 1, 4).transit, undefined)
})
