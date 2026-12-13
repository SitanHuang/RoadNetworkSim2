import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { transitTimes, type ReachPlan } from '../src/city/transit-access.ts'
import type { Trip } from '../src/core/demand.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { alternatives } from '../src/transit/alternatives.ts'
import { demand } from '../src/transit/line-panel.ts'
import { service } from '../src/transit/model.ts'
import { ServiceOperations } from '../src/transit/operations.ts'
import { drivingEstimate, planJourney, preferences } from '../src/transit/planner.ts'
import { RouteComparison, routePanel } from '../src/ui/route-panel.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

const start = 7 * 3600
const trip = { source: -1, destination: -4, origin: 1, target: 4, start, purpose: 'Work' }

function route(weight = 1, ids = [10, 11], parking = 0) {
  const city = corridor()
  city.mobility = { reliability: weight }
  const stops = ids.map((id, i) => ({
    id,
    x: i ? (1200 * i) / (ids.length - 1) : parking ? 400 : 0,
    y: 0,
    name: String(i),
    parking: i ? 0 : parking,
  }))
  city.transit = { stops, lines: [service(20, 'Blue', 'metro', ids)] }
  return new Game(city, start)
}

function observe(game: Game, errors: number[], index = 0, line = 20) {
  const { state, network } = game.sim.transit
  const operations = new ServiceOperations(state, network)
  for (const [id, error] of errors.entries()) {
    const expectedArrival = start + id * 240
    const time = expectedArrival + error
    operations.arrive(
      {
        id,
        line,
        index,
        direction: 1,
        status: 'moving',
        signal: 'release',
        since: time - 10,
        until: time,
        expectedArrival,
        riders: [],
        alighted: 0,
      },
      time,
    )
  }
}

test('four completed runs in one direction affect weighted time only and survive a save and a worker frame', () => {
  const game = route(2)
  const display = Game.load(structuredClone(game.save()))
  const before = alternatives(game.sim, 1, 4).transit!
  observe(game, [0, 60, 0])
  assert.equal(alternatives(game.sim, 1, 4).transit!.cost, before.cost)
  observe(game, [60])
  const after = alternatives(game.sim, 1, 4).transit!
  assert.equal(after.reliability, 60)
  assert.equal(after.cost, before.cost + 60)
  assert.deepEqual(after.steps, before.steps)
  assert.equal(alternatives(game.sim, 4, 1).transit!.cost, before.cost)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(alternatives(display.sim, 1, 4).transit, after)
  const restored = Game.load(structuredClone(game.save()))
  assert.deepEqual(alternatives(restored.sim, 1, 4).transit, after)
  observe(restored, Array(12).fill(60))
  assert.equal(alternatives(restored.sim, 1, 4).transit!.cost, before.cost)
})

test('the same section variances are combined in route choice, A–B and destination reach', () => {
  const game = route(1, [10, 11, 12])
  const { sim } = game
  const { network, state } = sim.transit
  const [home, work] = game.city.zones
  const plans = new Map<number, ReachPlan>()
  const reach = () =>
    transitTimes(sim, new Map([[work.id, 0]]), [home], network.inspectionPatterns(), plans).get(
      home.id,
    )!
  const initial = reach()
  observe(game, [0, 60, 0, 60])
  observe(game, [0, 80, 0, 80], 1)
  const journey = planJourney(network, state, {}, trip)!
  assert.equal(journey.reliability, 50)
  assert.equal(alternatives(sim, 1, 4).transit!.cost, journey.cost)
  assert.ok(Math.abs(reach() - initial - 50) < 1e-6)
  assert.equal(plans.get(home.id)?.reliability, 50)
  const changed = structuredClone(game.city)
  changed.transit!.lines[0].stops = [10, 12]
  sim.replace(changed)
  assert.equal(alternatives(sim, 1, 4).transit!.reliability, undefined)
})

test('the line report links the most variable section and A–B separates its cost from the arrival time', () => {
  const game = route(2, [10, 11, 12])
  observe(game, [0, 60, 0, 60])
  observe(game, [0, 80, 0, 80], 1)
  const report = demand(game, game.city.transit!.lines[0], game.sim.transit.frame())
  assert.match(report, /2 \/ 2.*50.0 s.*100.0 s/)
  assert.match(report, /tx\/stop\/11.*tx\/stop\/12.*40.0 s/)
  const view = new View()
  view.routeStart = 1
  view.routeEnd = 4
  view.comparison = new RouteComparison(game, 1, 4, 'transit')
  assert.match(routePanel(game, view), /Reliability<\/span><span>\+100.0 s/)
})

test('a steadier line can win despite a longer headway and a zero weight restores the original choice', () => {
  const city = route().city
  city.transit!.lines.push({ ...service(21, 'Red', 'metro', [10, 11]), headway: 260 })
  const game = new Game(city, start)
  const { network, state } = game.sim.transit
  const winner = () => planJourney(network, state, {}, trip)!.legs[0].line
  assert.equal(winner(), 20)
  observe(game, [0, 60, 0, 60])
  assert.equal(winner(), 21)
  game.city.mobility!.reliability = 0
  assert.equal(winner(), 20)
})

test('walk and park access can be evaluated separately with the same preference draw', () => {
  const { network, state } = route(1, [10, 11], 2).sim.transit
  const pref = { ...preferences(), wait: 3 }
  const plan = (access: 'walk' | 'park') =>
    planJourney(network, state, {}, trip, undefined, undefined, undefined, access, pref)
  assert.equal(plan('walk')!.parkingNode, undefined)
  assert.equal(plan('park')!.parkingNode, 2)
  assert.ok(plan('walk')!.cost - planJourney(network, state, {}, trip)!.cost >= 144)
})

test('a transfer combines prediction errors without repricing platform waits', () => {
  const city = route(1, [10, 11, 12]).city
  const lines = city.transit!.lines
  lines[0].stops = [10, 11]
  lines.push(service(21, 'Red', 'metro', [11, 12]))
  city.nodes[3].x = 3600
  city.transit!.stops[1].x = 1200
  city.transit!.stops[2].x = 3600
  const game = new Game(city, start)
  const { network, state } = game.sim.transit
  Object.assign(state.counts[20], { gaps: 4, gapSum: 4, gapSquares: 6 })
  const before = planJourney(network, state, {}, trip)!
  assert.equal(before.legs.length, 2)
  observe(game, [0, 60, 0, 60])
  observe(game, [0, 80, 0, 80], 0, 21)
  const after = planJourney(network, state, {}, trip)!
  assert.equal(after.reliability, 50)
  assert.equal(after.cost, before.cost + 50)
})

test('bus arrivals use the forecast at dispatch and skip incomplete runs', () => {
  const city = route().city
  const line = city.transit!.lines[0]
  line.mode = 'bus'
  const { transit } = new Game(city, start).sim
  for (const [i, delay] of [0, 60, 0, 60, 90].entries()) {
    const time = start + i * line.headway
    const requests: Trip[] = []
    const knownDelay = 15 * i
    transit.network.graph.edges.get(5)!.delay = knownDelay
    transit.step(time, requests)
    for (const request of requests) {
      const roadTime = 108 + (request.origin === 1 ? knownDelay + delay : 0)
      transit.finish(request, time + roadTime, i !== 4)
    }
  }
  assert.equal(transit.state.counts[20].variance![1], 900)
  assert.equal(transit.state.counts[20].variance![-1], 0)
})

test('destination parking and fees apply on the outward trip while a return home uses the home allowance', () => {
  const { network } = route().sim.transit
  const [home, work] = network.city.zones
  work.parkingSeconds = 120
  work.parkingFee = 2
  home.parkingSeconds = 30
  home.parkingFee = 6
  const out = { ...trip, source: home.id, destination: work.id }
  const back = { ...trip, source: work.id, destination: home.id, origin: 4, target: 1 }
  assert.equal(drivingEstimate(network, out).driving, 108 + 120 + 360)
  assert.equal(drivingEstimate(network, back).driving, 108 + 30)
  delete network.city.mobility
  assert.equal(drivingEstimate(network, back).driving, 108 + 120)
})

test('a failed driveway route cannot fall back to a drive with zero edges', () => {
  const { network } = route().sim.transit
  const local = { ...trip, target: 1, destination: -1 }
  assert.equal(drivingEstimate(network, local).driving, 90)
  assert.equal(drivingEstimate(network, { ...local, entry: { edge: 5, x: 40 } }).driving, Infinity)
})
