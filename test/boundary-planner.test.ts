import assert from 'node:assert/strict'
import test from 'node:test'
import type { Trip } from '../src/core/demand.ts'
import { DrivewayForecast } from '../src/core/driveway-forecast.ts'
import { Graph } from '../src/core/routes.ts'
import { roadTime } from '../src/core/travel-time.ts'
import { service, type Rider } from '../src/transit/model.ts'
import { drivingCost, planJourney } from '../src/transit/planner.ts'
import { beginSurvey, observeChoice } from '../src/transit/survey.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { beginWalk, walkingPath } from '../src/transit/walking.ts'
import { corridor } from './fixture.ts'

function layout() {
  const city = corridor()
  const stops = [0, 3000, 3100, 6200].map((x, i) => {
    city.nodes[i].x = i === 3 ? x + 150 : x
    return { id: 10 + i, x, y: 0, name: String(i), parking: 0 }
  })
  city.transit = {
    stops,
    lines: [
      service(20, 'Regional', 'rail', [11, 10]),
      service(21, 'Local', 'metro', [12, 13]),
      service(22, 'Express', 'metro', [10, 13]),
    ],
  }
  return city
}

function request(inbound: boolean): Trip {
  return {
    source: inbound ? -99 : -4,
    destination: inbound ? -4 : -99,
    origin: inbound ? -99 : 4,
    target: inbound ? 4 : -99,
    purpose: 'Regional',
    start: 8 * 3600,
    boundary: { line: 20, stop: 10, inbound },
  }
}

function plan(system: TransitSystem, trip: Trip, occupied = {}) {
  return planJourney(system.network, system.state, occupied, trip)
}

for (const inbound of [true, false]) {
  const direction = inbound ? 'inbound' : 'outbound'
  test(direction + ' passengers use the specified line at the shared terminal', () => {
    const city = layout()
    const system = new TransitSystem(city, new Graph(city))
    const trip = request(inbound)
    const journey = plan(system, trip)!
    assert.deepEqual(
      journey.legs.map((leg) => leg.line),
      inbound ? [20, 21] : [21, 20],
    )
    assert.equal(journey.parkingNode, undefined)
    assert.ok(journey.legs[1].walk > 45)
    const rider: Rider = {
      ...trip,
      ...journey,
      id: 1,
      leg: 0,
      ready: trip.start,
      wait: 0,
      drive: 0,
    }
    const terminal = inbound ? 0 : journey.legs.length
    const local = inbound ? journey.legs.length : 0
    assert.equal(inbound ? journey.legs[0].walk : journey.egress, 0)
    assert.ok((inbound ? journey.egress : journey.legs[0].walk) > 100)
    assert.ok(walkingPath(system.network, rider, local)!.length > 1)
    assert.ok(walkingPath(system.network, rider, 1)!.length > 1)
    assert.deepEqual(walkingPath(system.network, rider, terminal), [city.transit!.stops[0]])
    rider.leg = terminal
    assert.ok(beginWalk(system.network, rider, 100))
    assert.equal(rider.ready, 100)

    const survey = beginSurvey(trip.start)
    observeChoice(survey, new Set([20, 21]), journey, Infinity, true, 0, inbound)
    assert.equal(survey.lines[20].accessWalks, undefined)
    assert.equal(survey.lines[21].accessWalks?.[1], inbound ? undefined : 1)
  })
}

test('a boundary on the first metro stop excludes a parallel regional service', () => {
  const city = layout()
  const system = new TransitSystem(city, new Graph(city))
  const trip = request(true)
  trip.boundary!.line = 22
  const journey = plan(system, trip)!
  assert.deepEqual(
    journey.legs.map((leg) => leg.line),
    [22],
  )
  assert.equal(journey.legs[0].from, 10)
  assert.equal(journey.legs[0].direction, 1)
})

test('extending a line beyond the terminal or suspending service invalidates the link', () => {
  const city = layout()
  const system = new TransitSystem(city, new Graph(city))
  for (const edit of ['extend', 'suspend', 'remove', 'loop']) {
    const changed = structuredClone(city)
    const line = changed.transit!.lines[0]
    if (edit === 'extend') line.stops.push(13)
    if (edit === 'suspend') line.enabled = false
    if (edit === 'remove') changed.transit!.lines.shift()
    if (edit === 'loop') line.loop = true
    system.replace(changed, new Graph(changed))
    for (const inbound of [true, false]) assert.equal(plan(system, request(inbound)), undefined)
  }
})

test('outbound riders can drive to the line when the station is beyond walking range', () => {
  const city = layout()
  city.transit!.lines.length = 1
  city.transit!.stops[1].parking = 1
  const system = new TransitSystem(city, new Graph(city))
  const journey = plan(system, request(false))!
  assert.equal(journey.parkingNode, 2)
  assert.equal(journey.egress, 0)
  assert.equal(plan(system, request(false), { 11: 1 }), undefined)
  assert.equal(plan(system, request(true)), undefined)
})

test('driving cost includes the destination parking allowance', () => {
  const city = layout()
  const graph = new Graph(city)
  const { network } = new TransitSystem(city, graph)
  const trip = { source: -1, destination: -4, origin: 1, target: 4, start: 0, purpose: 'Regional' }
  assert.equal(drivingCost(network, trip), roadTime(graph, [5, 6, 7]) + 90)
  assert.equal(drivingCost(network, request(true)), Infinity)
  const entry = { edge: 5, x: 75 }
  const waits = new DrivewayForecast([{ ...trip, entry, entryWait: { lane: 0, reason: 'both' } }])
  const later = { ...trip, entry, start: 25 }
  assert.equal(drivingCost(network, later, waits), drivingCost(network, later) + 25)
})
