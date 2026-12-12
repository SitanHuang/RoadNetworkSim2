import { Game } from '../src/city/game.ts'
import { results } from '../src/experiment/results.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'
import { compare } from '../src/experiment/compare.ts'
import { report } from '../src/experiment/outcomes.ts'

const p = (x: number, y = 0) => ({ x, y })

function regional() {
  const before = emptyCity()
  const [a] = addRoad(before, [p(0), p(900)], 'avenue', { speed: 60 })
  const [b] = addRoad(before, [p(900), p(1350)], 'avenue')
  before.regional = { pairs: [a.a, b.b, b.b, a.a], hourly: 240 }
  return {
    before,
    after: structuredClone(before),
    start: 8 * 3600,
    minutes: 5,
    scale: 1,
    seed: 135,
    warmup: 1,
    limit: 6,
  }
}

test('a replay against itself retains paired times, immutable inputs and bounded progress', () => {
  const trial = regional()
  const original = structuredClone(trial)
  const progress: number[] = []
  const result = compare(trial, (n) => progress.push(n))
  assert.ok(result.trips > 0)
  assert.equal(result.matched, result.trips)
  assert.equal(result.pairedDelta, 0)
  assert.equal(result.gained + result.lost, 0)
  assert.deepEqual(result.before, result.after)
  assert.equal(result.before.capped, result.before.mean)
  assert.equal(result.before.failed + result.before.unfinished, 0)
  assert.deepEqual(trial, original)
  assert.deepEqual(result, compare(trial))
  assert.equal(progress[0], 0)
  assert.equal(progress.at(-1), 1)
  assert.ok(progress.every((n, i) => i === 0 || n > progress[i - 1]))
  assert.ok(progress.length > 2 && progress.length < 150)
})

test('an added speed restriction increases travel time on the same trips', () => {
  const trial = regional()
  trial.after.roads[0].speed = 30
  const base = compare(regional())
  const result = compare(trial)
  assert.equal(result.trips, base.trips)
  assert.deepEqual(result.before, base.before)
  assert.equal(result.matched, result.trips)
  assert.ok(result.pairedDelta! > 30)
  assert.ok(result.after.capped! > result.before.capped!)
})

test('disconnected, restored and late arrivals are included in the all-trip metric', () => {
  const spec = regional()
  spec.after.roads[0].closed = true
  const closed = compare(spec)
  assert.equal(closed.after.failed, closed.trips)
  assert.equal(closed.lost, closed.trips)
  assert.equal(closed.after.mean, null)
  assert.equal(closed.after.p90, null)
  assert.equal(closed.after.capped, 360)
  assert.equal(closed.pairedDelta, null)
  const restored = compare({ ...spec, before: spec.after, after: spec.before })
  assert.equal(restored.gained, closed.trips)
  assert.deepEqual(restored.after, closed.before)
  const late = compare({ ...spec, limit: 1 })
  assert.equal(late.before.unfinished, late.trips)
  assert.equal(late.before.failed, 0)
  assert.equal(late.before.capped, 60)
  assert.equal(late.after.failed, late.trips)
  assert.equal(late.matched, 0)
})

test('a one-way edit identifies the worse-off origin and keeps unaffected trips paired', () => {
  const spec = regional()
  spec.after.roads[0].oneWay = true
  const result = compare(spec)
  assert.equal(result.origins.length, 2)
  const [lost, unchanged] = result.origins
  assert.equal(lost.id, -spec.before.roads[1].b)
  assert.equal(lost.after.failed, lost.trips)
  assert.equal(lost.trips, result.lost)
  assert.equal(unchanged.trips, result.matched)
  assert.equal(result.pairedDelta, 0)
})

test('zero demand produces empty counts and undefined estimates as null', () => {
  const result = compare({ ...regional(), scale: 0 })
  assert.equal(result.trips, 0)
  assert.equal(result.matched, 0)
  assert.equal(result.before.mean, null)
  assert.equal(result.after.capped, null)
  assert.deepEqual(result.origins, [])
})

test('warmup and follow-up demand is excluded from the measured departure cohort', () => {
  const spec = regional()
  const site = {
    id: spec.before.next++,
    use: 'stadium' as const,
    name: 'Arena',
    occupied: 50,
    capacity: 500,
    polygon: [p(1280, 15), p(1420, 15), p(1420, 130), p(1280, 130)],
  }
  const home = {
    id: spec.before.next++,
    use: 'housing' as const,
    name: 'Oak Vale',
    occupied: 100,
    capacity: 100,
    polygon: [p(0, 15), p(120, 15), p(120, 120), p(0, 120)],
  }
  spec.before.zones.push(home, site)
  spec.after = structuredClone(spec.before)
  const surge = { zone: site.id, duration: 60, start: spec.start - 60, volume: 18, outbound: false }
  const onlyWarmup = compare({
    ...spec,
    scale: 0,
    events: [surge, { ...surge, start: spec.start + 300 }],
  })
  assert.equal(onlyWarmup.trips, 0)
  surge.start = spec.start
  const during = compare({ ...spec, scale: 0, events: [surge] })
  assert.ok(during.trips > 0)
  assert.equal(during.origins[0].name, home.name)
  assert.equal(during.pairedDelta, 0)
  spec.after.zones = []
  const removed = compare({ ...spec, scale: 0, events: [surge] })
  assert.equal(removed.trips, during.trips)
  assert.equal(removed.after.failed, removed.trips)
})

test('admission retries preserve the assigned driver identity, profile and car-following style', () => {
  const spec = regional()
  const [first, last] = spec.before.roads
  const sim = new Simulation(spec.before, spec.start, 48)
  const ids: number[] = []
  sim.observeTrip = (trip) => ids.push(trip.trial!.id)
  for (let i = 0; i < 5; i++)
    sim.request({
      source: -first.a,
      destination: -last.b,
      origin: first.a,
      target: last.b,
      vehicle: 'car',
      purpose: 'Regional',
      start: spec.start,
      trial: { id: 90 + i, profile: 2, style: 0.5 },
    })
  const seed = sim.rng.state
  sim.step(1, true)
  assert.ok(sim.pending.length > 0)
  for (let i = 0; i < 60; i++) sim.step(1, true)
  assert.equal(sim.cars.size, 5)
  assert.equal(sim.rng.state, seed, 'paired drivers must leave scheduled bus draws untouched')
  for (const car of sim.cars.values()) {
    assert.equal(car.profile, 2)
    assert.equal(car.id, car.trial!.id)
    assert.equal(car.gap, 1.35)
  }
  for (let i = 0; i < 450; i++) sim.step(1, true)
  assert.deepEqual(ids.sort(), [90, 91, 92, 93, 94])
})

test('completed means, paired change and capped means differ when access changes', () => {
  const samples = [
    { source: 3, before: 24, after: 30 },
    { source: 3, before: 36, after: null },
    { source: 3, before: null, after: 15 },
    { source: 4, before: 42, after: undefined },
  ]
  const city = emptyCity()
  const result = report(city, samples, 1)
  assert.equal(result.before.completed, 3)
  assert.equal(result.before.mean, 34)
  assert.equal(result.before.p90, 42)
  assert.equal(result.after.completed, 2)
  assert.equal(result.after.mean, 22.5)
  assert.equal(result.after.capped, (30 + 60 + 15 + 60) / 4)
  assert.equal(result.lost, 2)
  assert.equal(result.gained, 1)
  assert.equal(result.pairedDelta, 6)
  assert.equal(result.matched, 1)
  assert.equal(result.origins[0].id, 4)
})

function crossroads() {
  const city = emptyCity()
  const [east, south, west, north] = [p(350), p(0, 350), p(-350), p(0, -350)].map(
    (end) => addRoad(city, [p(0), end], 'street')[0],
  )
  const node = city.nodes.find((n) => n.id === east.a)!
  Object.assign(node, { control: 'signal', cycle: 60, split: 0.25, offset: 0, priority: east.id })
  city.regional = {
    pairs: [east.b, west.b, west.b, east.b, north.b, south.b, south.b, north.b],
    hourly: 2400,
  }
  const after = structuredClone(city)
  after.nodes.find((n) => n.id === node.id)!.split = 0.75
  const spec = {
    before: city,
    after,
    start: 8 * 3600,
    minutes: 10,
    seed: 119,
    scale: 1,
    warmup: 5,
    limit: 5,
  }
  return { spec, id: node.id, east, south }
}

test('a signal split changes queue time on both axes within the comparison window', () => {
  const { spec, id, east, south } = crossroads()
  const result = compare(spec)
  const first = result.junctions[0]
  assert.equal(first.id, id)
  assert.equal(first.edited, true)
  assert.equal(first.arms.length, 4)
  const main = first.arms.find((r) => r.edge === -east.id)!
  const cross = first.arms.find((r) => r.edge === -south.id)!
  assert.ok(main.before!.missed > main.after!.missed)
  assert.ok(main.before!.queue > main.after!.queue)
  assert.ok(cross.before!.queue < cross.after!.queue)
  for (const arm of first.arms) {
    for (const data of [arm.before!, arm.after!]) {
      assert.ok(data.greens > 0 && data.greens <= spec.minutes)
      assert.ok(data.missed <= data.greens)
      assert.ok(data.queueAtGreen >= data.greens)
      assert.ok(data.stillWaiting <= data.queueAtGreen)
      assert.ok(data.stillWaiting >= data.missed)
    }
  }
  const longer = compare({ ...spec, limit: 10 })
  assert.deepEqual(longer.junctions, result.junctions)
  const equal = compare({ ...spec, after: spec.before })
  for (const junction of equal.junctions) {
    assert.equal(junction.edited, false)
    for (const arm of junction.arms) assert.deepEqual(arm.before, arm.after)
  }
})

test('a removed arm remains separate from a road rebuilt with the old ID and new endpoints', () => {
  const { spec, east, id } = crossroads()
  const road = spec.after.roads.find((r) => r.id === east.id)!
  const node = spec.after.nodes.find((n) => n.id === road.b)!
  const fresh = { ...node, id: spec.after.next++ }
  spec.after.nodes.push(fresh)
  road.b = fresh.id
  const intersection = compare(spec).junctions.find((j) => j.id === id)!
  const arms = intersection.arms.filter((r) => r.edge === -east.id)
  assert.equal(arms.length, 2)
  assert.ok(arms.some((r) => r.before && !r.after))
  assert.ok(arms.some((r) => r.after && !r.before))
})

test('a quiet departure window still reports the queue left by warm-up traffic', () => {
  const { spec, east } = crossroads()
  const west = spec.before.roads[2]
  spec.before.regional = { pairs: [east.b, west.b], hourly: 65 }
  const result = compare({ ...spec, minutes: 1, seed: 2, limit: 2 })
  assert.equal(result.trips, 0)
  const arm = result.junctions[0].arms.find((row) => row.edge === -east.id)!
  assert.equal(arm.before!.greens, 1)
  assert.ok(arm.before!.queue > 0)
  const html = results(new Game(spec.after), result, false)
  assert.match(html, /No trips/)
  assert.match(html, /Signal approaches/)
})

test('more green on a short approach reduces spillback at the previous junction', () => {
  const city = emptyCity()
  const [first] = addRoad(city, [p(0), p(350)], 'street')
  const [middle] = addRoad(city, [p(350), p(396)], 'street')
  const [last] = addRoad(city, [p(396), p(800)], 'street')
  const [cross] = addRoad(city, [p(396), p(396, 230)], 'street')
  const node = city.nodes.find((n) => n.id === middle.b)!
  Object.assign(node, { control: 'signal', cycle: 90, split: 0.6, offset: 0, priority: cross.id })
  city.regional = { pairs: [first.a, last.b], hourly: 660 }
  const after = structuredClone(city)
  after.nodes.find((n) => n.id === node.id)!.split = 0.25
  const spec = {
    before: city,
    after,
    start: 28800,
    scale: 1,
    minutes: 10,
    seed: 45,
    warmup: 3,
    limit: 6,
  }
  const result = compare(spec)
  const row = result.spillback!.rows.find((r) => r.id === middle.id)!
  assert.equal(result.spillback!.samples, 60)
  assert.equal(row.from, first.b)
  assert.ok(row.before! > row.after!)
  assert.deepEqual(compare({ ...spec, limit: 2 }).spillback, result.spillback)
  assert.match(results(new Game(after), result, false), /Spillback.*60 readings/s)
})
