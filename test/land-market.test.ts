import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { scoreLand } from '../src/land/valuation.ts'
import { advanceZone, growthBalance, phaseSeconds } from '../src/city/development.ts'
import { defaults } from '../src/city/growth.ts'
import type { LandAccess } from '../src/land/access.ts'

const sample: LandAccess = {
  jobs: 200,
  workers: 100,
  customers: 300,
  carFreeJobs: 150,
  carFreeWorkers: 50,
  carFreeCustomers: 100,
  jobs30: 180,
  workers45: 120,
  noise: 0,
  severance: 0,
  footfall: 0,
  carDependence: 0.25,
  services: 1,
  retail: 1,
  freight: 0,
}

function pair() {
  const city = corridor()
  const home = city.zones[0]
  const other = { ...home, id: city.next++ }
  city.zones.push(other)
  for (const z of city.zones) {
    z.capacity = 100
    z.occupied = 85
    z.polygon = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 200 },
      { x: 0, y: 200 },
    ]
  }
  const scores = new Map(city.zones.map((z) => [z.id, 0.85]))
  const access = new Map(city.zones.map((z) => [z.id, { ...sample }]))
  const run = () => scoreLand(city, access, scores)
  return { city, home, other, scores, access, run }
}

test('sites compete for the same pool by use and higher cumulative job access attracts residents', () => {
  const { home, other, access, run } = pair()
  const baseline = run()
  assert.equal(baseline.get(home.id)!.bid, 1)
  access.get(home.id)!.jobs = 4000
  const study = run()
  const a = study.get(home.id)!,
    b = study.get(other.id)!
  assert.ok(a.value > b.value)
  assert.ok(a.bid > 1 && b.bid < 1)
  assert.ok(Math.abs(a.bid + b.bid - 2) < 1e-9)
  assert.ok(a.pressure > b.pressure)
  assert.ok(Math.abs(Array.from(study.values()).reduce((s, d) => s + d.value, 0) - 300) < 1e-8)
})

test('noise and severance affect housing more than industry and foot traffic favours shops', () => {
  const { home, access, run } = pair()
  const before = run().get(home.id)!.suitability
  Object.assign(access.get(home.id)!, { noise: 0.75, severance: 0.6, footfall: 18, freight: 0.9 })
  const after = run().get(home.id)!.suitability
  assert.ok(after.housing < before.housing)
  assert.ok(after.industry > before.industry)
  assert.ok(after.retail > before.retail)
})

test('capacity locks, a district hold and lost network access prevent new supply', () => {
  const { home, other, city, scores, run } = pair()
  assert.ok(run().get(home.id)!.potential > 0)
  home.capacityLocked = true
  scores.set(other.id, 0)
  assert.equal(run().get(home.id)!.potential, 0)
  assert.equal(run().get(other.id)!.potential, 0)
  home.capacityLocked = false
  city.districts = [
    { id: city.next++, polygon: home.polygon, name: 'Central', development: 'hold' },
  ]
  assert.equal(run().get(home.id)!.potential, 0)
})

test('persistent vacancy can close a site and restoration requires a sustained recovery', () => {
  const { home, city } = pair()
  const policy = defaults()
  policy.pace = 1
  home.occupied = 0
  function day(access: number) {
    for (let i = 0; i < 288; i++) advanceZone(home, policy, 300, growthBalance(city), access)
  }
  for (let i = 0; i < 6; i++) day(0)
  assert.ok(!home.abandoned)
  day(0)
  assert.equal(home.abandoned, true)
  const snapshot = structuredClone(home)
  policy.mode = 'fixed'
  day(1)
  assert.deepEqual(home, snapshot)
  policy.mode = 'access'
  day(1)
  assert.ok(!home.abandoned)
  assert.equal(home.occupied, 0)
  day(1)
  assert.ok(home.occupied > 0)
  assert.equal(phaseSeconds, 86400)
})

test('holding a district suspends construction without concealing latent demand', () => {
  const { city, home, access, run } = pair()
  home.occupied = 5
  access.get(home.id)!.jobs = 4500
  const before = run().get(home.id)!
  city.districts = [
    { id: city.next++, polygon: home.polygon, name: 'Central', development: 'hold' },
  ]
  const held = run().get(home.id)!
  assert.ok(before.pressure > 0.8)
  assert.equal(held.pressure, before.pressure)
  assert.equal(held.potential, 0)
})

test('sustained low demand closes large buildings gradually and a lock protects them', () => {
  const { city, home, other } = pair()
  const policy = defaults()
  policy.pace = 1
  home.capacity = other.capacity = 10000
  home.occupied = other.occupied = 900
  other.capacityLocked = true
  for (let i = 0; i < 8 * 288; i++) {
    for (const z of [home, other]) advanceZone(z, policy, 300, growthBalance(city), 0.04)
    if (i === 7 * 288) assert.ok(home.occupied > 100)
  }
  assert.equal(home.abandoned, true)
  assert.equal(home.occupied, 0)
  assert.ok(!other.abandoned && other.occupied > 0)
})

test('candidate use determines whether losing job or customer access lowers suitability', () => {
  const { home, access, run } = pair()
  const a = access.get(home.id)!
  const initial = run().get(home.id)!.suitability
  a.carFreeCustomers = 0
  const change = run().get(home.id)!.suitability
  assert.equal(initial.housing, change.housing)
  assert.ok(change.office < initial.office)
  a.carFreeJobs = 0
  assert.ok(run().get(home.id)!.suitability.housing < initial.housing)
})
