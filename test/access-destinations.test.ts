import assert from 'node:assert/strict'
import test from 'node:test'
import { roadAccess } from '../src/city/road-access.ts'
import { transitTimes, type ReachPlan } from '../src/city/transit-access.ts'
import { walkAccess } from '../src/city/walk-access.ts'
import { Simulation } from '../src/core/simulation.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

test('parking and site penalties decide between a district and a gateway at the same junction', () => {
  const city = corridor()
  const [home, work] = city.zones
  work.id = 2 ** 32 + 9
  const roads = roadAccess(city, new Simulation(city))
  const penalties = new Map([
    [work.id, 10],
    [-4, 20],
  ])
  const free = new Map<number, number>()
  const paid = new Map<number, number>()
  const driveFree = roads.to(penalties, () => 0, free)
  const drivePaid = roads.to(penalties, () => 10, paid)
  assert.equal(drivePaid(home.id), 108 + 7.5 + 20)
  assert.equal(paid.get(home.id), -4)
  assert.equal(driveFree(home.id), 108 + 15 + 10)
  assert.equal(free.get(home.id), work.id)
})

test('a banned movement changes the destination upstream but leaves the junction choice intact', () => {
  const city = corridor()
  city.nodes[1].banned = [[5, 6]]
  const [home, work] = city.zones
  const near = {
    ...home,
    id: city.next++,
    polygon: home.polygon.map(({ x, y }) => ({ x: x + 400, y })),
  }
  city.zones.push(near)
  const roads = roadAccess(city, new Simulation(city))
  const winners = new Map<number, number>()
  const drive = roads.to(
    new Map([
      [-2, 300],
      [work.id, 0],
    ]),
    () => 0,
    winners,
  )
  assert.equal(drive(near.id), 72 + 15)
  assert.equal(drive(home.id), 36 + 7.5 + 300)
  assert.deepEqual(
    winners,
    new Map([
      [near.id, work.id],
      [home.id, -2],
    ]),
  )
  const unreachable = new Map<number, number>()
  assert.equal(roads.to(new Map([[work.id, 0]]), () => 0, unreachable)(home.id), Infinity)
  assert.equal(unreachable.size, 0)
})

test('a transfer keeps the final district with or without a detailed itinerary', () => {
  const city = corridor()
  const [home, near] = city.zones
  const far = {
    ...near,
    id: city.next++,
    polygon: near.polygon.map(({ x, y }) => ({ x: x + 2000, y })),
  }
  city.zones.push(far)
  const stops = [0, 1200, 3200].map((x, i) => ({
    id: 20 + i,
    x,
    y: 30,
    parking: 0,
    name: String(i),
  }))
  const lines = [0, 1].map((i) => service(30 + i, String(i), 'metro', [20 + i, 21 + i]))
  city.transit = { stops, lines }
  const sim = new Simulation(city, 8 * 3600)
  const patterns = sim.transit.network.inspectionPatterns()
  const penalties = new Map([
    [near.id, 2000],
    [far.id, 10],
  ])
  const plans = new Map<number, ReachPlan>()
  const winners = new Map<number, number>()
  const costs = transitTimes(sim, penalties, [home], patterns, plans, winners)
  assert.equal(plans.get(home.id)?.legs.length, 2)
  assert.equal(winners.get(home.id), far.id)
  winners.clear()
  assert.deepEqual(transitTimes(sim, penalties, [home], patterns, undefined, winners), costs)
  assert.equal(winners.get(home.id), far.id)
  penalties.set(near.id, 0)
  transitTimes(sim, penalties, [home], patterns, undefined, winners)
  assert.equal(winners.get(home.id), near.id)
})

test('walking replaces a previous destination only when it improves the supplied cost', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [] }
  const [home, work] = city.zones
  const sim = new Simulation(city)
  const { centres } = roadAccess(city, sim)
  const sites = new Map([
    [-4, 0],
    [work.id, 10],
  ])
  const winners = new Map([[home.id, -4]])
  const foot = sim.transit.network.foot
  const cost = walkAccess(city.walk, foot, centres, sites)!(home.id, Infinity)
  assert.ok(Number.isFinite(cost))
  const walk = walkAccess(city.walk, foot, centres, sites, winners)!
  assert.equal(walk(home.id, cost), cost)
  assert.equal(winners.get(home.id), -4)
  assert.equal(walk(home.id, cost + 1), cost)
  assert.equal(winners.get(home.id), work.id)
})
