import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { defaults, district, grow, growthBalance, growthTarget } from '../src/city/growth.ts'

const hour = 3600
function neighbourhood() {
  const city = emptyCity()
  const block = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ]
  const home = district(city, block, 'housing', 1)
  const work = district(
    city,
    block.map((p) => ({ ...p, x: p.x + 200 })),
    'office',
    1,
  )
  // The original access tiers apply where no density has been assigned.
  delete home.density
  delete work.density
  home.capacity = 100
  home.occupied = 90
  work.capacity = 55
  work.occupied = 49.5
  const policy = defaults()
  const access = new Map([
    [home.id, 1],
    [work.id, 1],
  ])
  function advance(hours: number) {
    for (let i = 0; i < hours * 12; i++) grow(city, policy, 300, access)
  }
  return { city, policy, home, work, access, advance }
}

test('housing follows the working share of residents and partitions unused capacity by cause', () => {
  const { city, policy, home, work } = neighbourhood()
  assert.equal(growthTarget(home, policy, growthBalance(city), 0.9)!.target, 90)
  home.capacity = 10000
  home.occupied = 9000
  work.occupied = 0
  const impact = growthTarget(home, policy, growthBalance(city), 0.9)!
  assert.equal(impact.accessLoss, 1000)
  assert.ok(impact.balanceLoss > 8700)
  assert.ok(Math.abs(impact.target + impact.accessLoss + impact.balanceLoss - home.capacity) < 1e-6)
  assert.equal(impact.budgetLoss, 0)
  policy.mode = 'budget'
  policy.balance = -100
  home.occupied = 0
  const debt = growthTarget(home, policy, growthBalance(city), 0.9)!
  assert.equal(debt.target, 0)
  assert.equal(debt.budgetLoss, 9000)
})

test('new capacity opens only after a full phase and cannot add occupants on the same tick', () => {
  const { home, work, advance, policy } = neighbourhood()
  home.occupied = 100
  work.occupied = 55
  advance(3 - 1 / 12)
  assert.equal(home.capacity, 100)
  assert.equal(home.construction, 23 * hour + 1200)
  advance(1 / 12)
  assert.equal(home.capacity, 120)
  assert.equal(home.occupied, 100)
  assert.equal((home.occupied * home.floorRatio!) / home.capacity, 1)
  assert.equal(work.capacity, 66)
  policy.pace = 1
  advance(23)
  assert.equal(home.capacity, 120)
  assert.ok(home.occupied > 100)
  advance(1)
  assert.equal(home.capacity, 144)
  assert.equal(home.floorRatio, 1.44)
})

test('poor access and weak local demand pause a project and preserve progress on reload', () => {
  const { city, policy, home, access, advance } = neighbourhood()
  advance(1)
  const progress = home.construction
  access.set(home.id, 0.79)
  advance(1)
  assert.equal(home.construction, progress)
  access.set(home.id, 1)
  const resumed = structuredClone(city)
  for (let i = 0; i < 24; i++) grow(resumed, policy, 300, access)
  assert.equal(resumed.zones[0].capacity, 120)
  home.occupied = 79
  grow(city, policy, 300, access)
  assert.equal(home.construction, progress)
  home.capacity = 10000
  home.occupied = 9000
  grow(city, policy, 300, access)
  assert.equal(home.construction, progress)
})

test('density tiers use district area and never remove existing capacity', () => {
  const { city, policy, home, work, advance, access } = neighbourhood()
  const cap = (score: number) => growthTarget(home, policy, growthBalance(city), score)!.limit
  assert.equal(cap(0.8), 118)
  assert.equal(cap(0.9), 237)
  assert.equal(cap(0.96), 356)
  assert.equal(growthTarget(work, policy, growthBalance(city), 1)!.limit, 800)
  access.set(home.id, 0.8)
  advance(3)
  assert.equal(home.capacity, 118)
  home.capacity = 900
  home.occupied = 900
  advance(6)
  assert.equal(home.capacity, 900)
})

test('fixed and planned growth, debt, locks, legacy policies and special destinations preserve their capacities', () => {
  for (const reason of ['fixed', 'planned', 'budget', 'locked', 'legacy', 'special', 'paused']) {
    const { home, policy, advance } = neighbourhood()
    if (reason === 'legacy') delete policy.densify
    else if (reason === 'locked') home.capacityLocked = true
    else if (reason === 'paused') policy.pace = 0
    else if (reason === 'special') home.use = 'stadium'
    else if (reason === 'budget') {
      policy.mode = 'budget'
      policy.balance = -1e9
    } else policy.mode = reason as 'fixed' | 'planned'
    advance(6)
    assert.equal(home.capacity, 100, reason)
    assert.equal(home.construction, undefined, reason)
    if (['fixed', 'paused', 'special', 'budget'].includes(reason))
      assert.equal(home.occupied, 90, reason)
  }
})
