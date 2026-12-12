import assert from 'node:assert/strict'
import test from 'node:test'
import { DrivewayForecast } from '../src/core/driveway-forecast.ts'
import { Random, type Trip } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { service } from '../src/transit/model.ts'
import { modeChoice, planJourney } from '../src/transit/planner.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { periodSurvey } from '../src/transit/survey.ts'
import { corridor } from './fixture.ts'

const trip: Trip = {
  source: 8,
  destination: 9,
  origin: 1,
  target: 4,
  purpose: 'Event',
  start: 3600,
  entry: { edge: 5, x: 60 },
}
function waiting(start: number): Trip {
  return { ...trip, start, entryWait: { lane: 0, reason: 'both' } }
}
function serviceWithLot(parking = false) {
  const city = corridor()
  const end = parking ? 4200 : 1200
  if (parking) {
    city.nodes.push({ ...city.nodes[3], id: 22, x: end })
    for (const p of city.zones[1].polygon) p.x += 3000
  }
  city.transit = {
    stops: [
      { id: 10, x: parking ? 1200 : 0, y: 0, name: 'West', parking: parking ? 1 : 0 },
      { id: 11, x: end, y: 0, name: 'East', parking: 0 },
    ],
    lines: [{ ...service(20, 'A', 'metro', [10, 11]), first: 0, headway: 120 }],
  }
  return new TransitSystem(city, new Graph(city))
}

test('a driveway wait uses the oldest unresolved request and the minimum time to admit the line', () => {
  const queue = new DrivewayForecast([
    waiting(3599),
    waiting(3598),
    waiting(3599),
    { ...trip, start: 0 },
  ])
  assert.equal(queue.estimate(trip.entry!, 3600), 6)
  assert.equal(queue.estimate({ edge: 5, x: 60.0002 }, 3610), 12)
  assert.equal(queue.estimate({ edge: -5, x: 60 }, 3610), 0)
  assert.equal(queue.estimate({ edge: 5, x: 62 }, 3610), 0)
  assert.equal(queue.estimate(trip.entry!, 5000), 900)
})

test('a queue affects the direct car alternative only when that driveway can be used', () => {
  const { network } = serviceWithLot()
  const waits = new DrivewayForecast([waiting(3000)])
  const journey = { legs: [], cost: 440, egress: 0 }
  const clear = modeChoice(network, trip, journey)
  const slow = modeChoice(network, trip, journey, waits)
  assert.equal(slow.driving, clear.driving + 600)
  assert.ok(slow.probability > clear.probability)
  const sameLink = { ...trip, exit: { edge: 5, x: 280 } }
  assert.equal(modeChoice(network, sameLink, journey, waits).entryDelay, 600)
  network.graph.edges.get(5)!.forbidden = 1
  assert.equal(modeChoice(network, trip, journey, waits).entryDelay, 0)
})

test('parking at a station carries the same driveway delay and can miss the last train', () => {
  const { network, state } = serviceWithLot(true)
  const request = { ...trip, target: 22 }
  const waits = new DrivewayForecast([waiting(3000)])
  const plan = () => planJourney(network, state, {}, request, undefined, undefined, waits)
  const direct = planJourney(network, state, {}, request)!
  assert.equal(direct.parkingNode, 4)
  assert.equal(plan()!.cost, direct.cost + 600)
  network.lines.get(20)!.last = 4100
  assert.ok(planJourney(network, state, {}, request))
  assert.equal(plan(), undefined)
})

test('the same draw can switch to transit but a driver collecting a parked car cannot switch', () => {
  const { network, state } = serviceWithLot()
  const plan = planJourney(network, state, {}, trip)!
  const p = modeChoice(network, trip, plan).probability
  const delayed = modeChoice(network, trip, plan, new DrivewayForecast([waiting(3000)])).probability
  const draw = { state: 0, draw: () => (p + delayed) / 2 }
  const system = serviceWithLot()
  const road = system.assign([trip, { ...trip, commute: { mode: 'car' } }], draw, [waiting(3000)])
  assert.equal(road.length, 1)
  assert.equal(road[0].vehicle, 'car')
  assert.equal(system.state.totals.chosen, 1)
  const line = periodSurvey(system.state, 20, 3600, 15).lines[20]
  assert.equal(line.entryDelayed, 1)
  assert.equal(line.entrySeconds, 600)
  const saved = JSON.parse(JSON.stringify(system.state))
  system.restore(saved)
  assert.deepEqual(periodSurvey(system.state, 20, 3600, 15).lines[20], line)
  assert.equal(system.assign([trip], draw).length, 1)
})
