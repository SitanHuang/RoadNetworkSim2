import test from 'node:test'
import assert from 'node:assert/strict'
import { Demand, profile, Random } from '../src/core/demand.ts'
import { corridor } from './fixture.ts'
import { Graph } from '../src/core/routes.ts'

test('morning commute, afternoon dismissal and evening return have different directions', () => {
  assert.ok(profile('office', 8)[0] > 5 * profile('office', 8)[1])
  assert.ok(profile('school', 15)[1] > profile('school', 15)[0])
  assert.ok(profile('office', 18)[0] < profile('office', 18)[1])
})
test('trips are seeded for replay, use street access and respond to events', () => {
  const c = corridor(),
    d = new Demand(c, new Graph(c))
  const sample = (time: number) => {
    const rng = new Random(100)
    return Array.from({ length: 360 }, () => d.generate(time, 1, 1, rng)).flat()
  }
  const trips = sample(8 * 3600)
  assert.ok(trips.length > 25)
  assert.deepEqual(trips, sample(8 * 3600))
  assert.ok(trips.filter((t) => t.origin === 1 && t.target === 4).length > trips.length * 0.8)
  d.events.push({ zone: 9, start: 3600, duration: 600, volume: 800, outbound: true })
  assert.ok(sample(3900).filter((t) => t.origin === 4).length > 300)
  assert.equal(sample(4800).filter((t) => t.purpose === 'Event').length, 0)
})

test('large developments use bounded destination samples while retaining remote attractions', () => {
  const c = corridor()
  for (let i = 0; i < 500; i++) c.zones.push({ ...c.zones[1], id: c.next++, name: 'Office ' + i })
  const d = new Demand(c, new Graph(c))
  assert.ok(d.candidateCount <= 64)
  assert.ok(d.candidateCount >= 16)
  d.events.push({
    zone: c.zones.at(-1)!.id,
    start: 300,
    duration: 600,
    volume: 500,
    outbound: false,
  })
  const trips = d.generate(600, 20, 1, new Random(62))
  assert.ok(trips.some((t) => t.destination === c.zones.at(-1)!.id))
})

test('an imported sample of regional trips is drawn in proportion to its OD frequency', () => {
  const c = corridor()
  c.zones = []
  c.regional = { hourly: 3600, pairs: [1, 4, 1, 4, 3, 1] }
  const rng = new Random(1)
  const trips = new Demand(c, new Graph(c)).generate(100, 1000, 1, rng)
  const share = trips.filter((t) => t.origin === 1 && t.target === 4).length / trips.length
  assert.ok(share > 0.6 && share < 0.72)
})
