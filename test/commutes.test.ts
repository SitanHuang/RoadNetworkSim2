import test from 'node:test'
import assert from 'node:assert/strict'
import { Commutes } from '../src/core/commutes.ts'
import { Random, type Trip } from '../src/core/demand.ts'
import { corridor } from './fixture.ts'

const day = 86400
const outward = { source: 8, destination: 9, purpose: 'Work' }
const homeward: Trip = {
  source: 9,
  destination: 8,
  purpose: 'Work',
  start: 17 * 3600,
  origin: 4,
  target: 1,
}

test('only a completed trip from housing to an office can supply the reverse work trip', () => {
  const city = corridor()
  city.zones.push(
    { ...city.zones[0], id: 10 },
    { ...city.zones[1], id: 11 },
    { ...city.zones[1], id: 12, use: 'school' },
  )
  const pool = new Commutes(city)
  const rng = new Random(12)
  for (const trip of [
    { ...outward, purpose: 'Shopping' },
    { ...outward, source: -8 },
    { ...outward, destination: 0 },
    { ...outward, destination: 120 },
    { ...outward, destination: 12 },
    homeward,
  ])
    pool.arrive(trip, 'car', 8 * 3600)
  for (const mode of ['bus', 'truck', 'service'] as const) pool.arrive(outward, mode, 8 * 3600)
  assert.equal(pool.counts.available, 0)
  pool.arrive(outward, 'car', 8 * 3600)
  for (const trip of [
    { ...homeward, purpose: 'Shopping' },
    { ...homeward, destination: -8 },
    { ...homeward, source: 12 },
    { ...homeward, ...outward },
  ])
    assert.equal(pool.take(trip, rng), undefined)
  assert.equal(pool.counts.unmatched, 0)
  assert.equal(pool.take({ ...homeward, destination: 10 }, rng), undefined)
  assert.equal(pool.take({ ...homeward, source: 11 }, rng), undefined)
  assert.equal(rng.state, 12)
  assert.deepEqual(pool.take(homeward, rng), { mode: 'car' })
  assert.equal(pool.take(homeward, rng), undefined)
  assert.equal(pool.counts.unmatched, 3)
  assert.equal(pool.counts.available, 0)
  assert.equal(pool.counts.matched.car, 1)
})

test('a draw samples arrivals without replacement and retains station parking details', () => {
  const pool = new Commutes(corridor())
  const rng = new Random(23)
  for (const mode of ['car', 'taxi', 'walk', 'scheduledBus', 'metro', 'rail', 'mixed'] as const)
    pool.arrive(outward, mode, 8 * 3600)
  pool.arrive(outward, 'mixed', 8 * 3600, { stop: 17, until: 16 * 3600 })
  pool.arrive(outward, 'mixed', 9 * 3600, { stop: 17, until: 18 * 3600 + 0.4 })
  pool.arrive(outward, 'mixed', 9 * 3600, { stop: 20, until: 18 * 3600 })
  assert.equal(pool.counts.available, 10)
  const results = Array.from({ length: 10 }, () => pool.take(homeward, rng)!)
  const parked = results.filter((r) => r.mode === 'park').sort((a, b) => a.until - b.until)
  assert.deepEqual(parked, [
    { mode: 'park', stop: 17, until: 16 * 3600 },
    { mode: 'park', stop: 20, until: 18 * 3600 },
    { mode: 'park', stop: 17, until: 18 * 3600 + 0.4 },
  ])
  assert.deepEqual(pool.counts, {
    matched: { car: 1, taxi: 1, walk: 1, transit: 4, park: 3 },
    unmatched: 0,
    available: 0,
  })
  assert.equal(pool.take(homeward, rng), undefined)
})

test('draws weight arrivals rather than giving each available mode the same chance', () => {
  const pool = new Commutes(corridor())
  const rng = new Random(1000)
  for (let i = 0; i < 9000; i++) pool.arrive(outward, 'walk', 8 * 3600)
  for (let i = 0; i < 1000; i++) pool.arrive(outward, 'taxi', 8 * 3600)
  for (let i = 0; i < 1000; i++) pool.take(homeward, rng)
  assert.ok(pool.counts.matched.walk > 850 && pool.counts.matched.walk < 950)
})

test('a save preserves future draws and can be restored without sharing mutable state', () => {
  const city = corridor()
  const original = new Commutes(city)
  const rng = new Random(72)
  original.take({ ...homeward, start: 0 }, rng)
  for (let i = 0; i < 40; i++) {
    original.arrive(outward, 'mixed', 8 * 3600, { stop: 10 + i, until: 60000 + i * 0.4 })
    original.arrive(outward, 'car', 8 * 3600)
    original.arrive(outward, 'scheduledBus', 8 * 3600)
  }
  for (let i = 0; i < 40; i++) original.take(homeward, rng)
  const state = original.save()
  const restored = new Commutes(city)
  restored.restore(JSON.parse(JSON.stringify(state)))
  const replay = new Random(rng.state)
  for (let i = 0; i < 81; i++)
    assert.deepEqual(restored.take(homeward, replay), original.take(homeward, rng))
  assert.deepEqual(restored.counts, original.counts)
  restored.restore(state)
  assert.equal(restored.counts.available, 80)
  assert.equal(restored.counts.unmatched, 1)
  restored.restore()
  assert.equal(restored.counts.available, 0)
  assert.equal(restored.counts.unmatched, 0)
})

test('midnight and jumps across skipped days clear outstanding arrivals and preserve totals', () => {
  const city = corridor()
  const pool = new Commutes(city)
  const rng = new Random(10)
  pool.arrive(outward, 'walk', day - 1)
  pool.arrive(outward, 'taxi', day - 1)
  pool.take({ ...homeward, start: day - 0.4 }, rng)
  pool.advance(day)
  assert.equal(pool.counts.available, 0)
  assert.equal(pool.counts.matched.walk + pool.counts.matched.taxi, 1)
  pool.arrive(outward, 'car', day)
  const restored = new Commutes(city)
  restored.restore(pool.save())
  assert.equal(restored.take({ ...homeward, start: day * 4 }, rng), undefined)
  assert.equal(restored.counts.unmatched, 1)
  restored.arrive(outward, 'walk', day * 4 + 1)
  restored.arrive(outward, 'taxi', day * 6)
  assert.deepEqual(restored.take({ ...homeward, start: day * 6 + 1 }, rng), { mode: 'taxi' })
  assert.equal(restored.counts.available, 0)
})

test('rezoning and removal invalidate affected pairs on edit or load', () => {
  const city = corridor()
  city.zones.push({ ...city.zones[0], id: 10 }, { ...city.zones[1], id: 11 })
  const pool = new Commutes(city)
  pool.arrive(outward, 'walk', 30000)
  pool.arrive({ ...outward, source: 10 }, 'taxi', 30000)
  pool.arrive({ ...outward, destination: 11 }, 'metro', 30000)
  const before = pool.save()
  city.zones[0].name = 'New name'
  city.zones[2].use = 'office'
  city.zones.pop()
  pool.replace(city)
  const restored = new Commutes(city)
  restored.restore(before)
  for (const p of [pool, restored]) {
    assert.equal(p.counts.available, 1)
    assert.deepEqual(p.take(homeward, new Random(0)), { mode: 'walk' })
  }
})

test('ordinary commuters occupy one counter per mode and district pair', () => {
  const pool = new Commutes(corridor())
  for (let i = 0; i < 100000; i++) pool.arrive(outward, 'car', 28800)
  assert.equal(pool.counts.available, 100000)
  assert.ok(JSON.stringify(pool.save()).length < 250)
  const rng = new Random(5)
  for (let i = 0; i < 100000; i++) pool.take(homeward, rng)
  assert.equal(pool.counts.matched.car, 100000)
  assert.equal(pool.counts.available, 0)
})
