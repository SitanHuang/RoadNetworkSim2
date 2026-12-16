import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { marketStudy } from '../src/economy/markets.ts'
import { direct, workplaces, purchases, reference } from '../src/economy/accounts.ts'
import { households, advanceHouseholds } from '../src/economy/households.ts'
import { locationShare } from '../src/economy/investment.ts'
import { corridor } from './fixture.ts'

test('domestic purchases plus autonomous demand reproduce the benchmark employment accounts', () => {
  for (const use of workplaces) {
    const { population, jobs } = reference
    const row = direct[use]
    const final = (row.households + row.exports + row.other) * population
    assert.ok(Math.abs(final + purchases(use, jobs) - jobs[use]) < 0.001)
    assert.ok(row.households * population < jobs[use])
  }
  assert.ok(direct.office.office > 0.3)
  assert.ok(direct.industry.retail < 0.04)
})

test('without outside demand the household and supplier loop contracts', () => {
  let jobs = { ...reference.jobs }
  for (let i = 0; i < 100; i++) {
    const residents = (jobs.retail + jobs.office + jobs.industry) / reference.employmentRate
    const next = { ...jobs }
    for (const use of workplaces)
      next[use] = purchases(use, jobs) + residents * direct[use].households
    jobs = next
  }
  assert.ok(Math.max(...Object.values(jobs)) < 0.1)
})

test('investment has a finite outside option that responds to access, costs and productivity', () => {
  const base = locationShare(0.7, 1, 100)
  assert.ok(base > 0 && base < 1)
  assert.ok(locationShare(0.9, 1, 100) > base)
  assert.ok(locationShare(0.7, 1.15, 100) > base)
  assert.ok(locationShare(0.7, 1, 160) < base)
  assert.ok(locationShare(1, 4, 1) < 1)
  assert.equal(locationShare(0, 1, 100), 0)
})

test('rent, job opportunities and access change household formation and migration separately', () => {
  const town = { residents: 10000, capacity: 11000, jobs: 5000, access: 0.8, cost: 31 }
  const base = households(town)
  const costly = households({ ...town, cost: 47 })
  assert.ok(costly.target < base.target)
  assert.ok(costly.headshipTarget < base.headshipTarget)
  assert.ok(households({ ...town, jobs: 4000 }).target < base.target)
  assert.ok(households({ ...town, access: 0.3 }).target < base.target)
  assert.ok(households({ ...town, capacity: 10000 }).burden > base.burden)
  const next = advanceHouseholds(costly, 10000, 10000, 86400)
  assert.ok(next.headship < costly.headship && next.headship > costly.headshipTarget)
  assert.ok(next.formed < 0)
  assert.ok(households({ ...town, cost: 47 }, next).burden < costly.burden)
  assert.equal(next.migration, 0)
})

test('increasing capacity at one existing site preserves its investment share and the opening base survives saves', () => {
  const game = new Game(corridor())
  game.measureLand()
  const before = marketStudy(game)
  game.city.zones[1].capacity *= 10
  assert.ok(before.rows.office.investment > 0)
  assert.equal(marketStudy(game).rows.office.investment, before.rows.office.investment)
  game.scale = 0
  for (let i = 0; i < 1500; i++) game.step()
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(restored.marketBase, game.marketBase)
  assert.deepEqual(restored.households, game.households)
  assert.deepEqual(marketStudy(restored).rows, marketStudy(game).rows)
})

test('regional investment responds to access while local household spending is unchanged', () => {
  const game = new Game(corridor())
  game.measureLand()
  const before = marketStudy(game)
  game.access.set(game.city.zones[1].id, 0.1)
  const after = marketStudy(game)
  assert.ok(before.rows.office.investment > after.rows.office.investment)
  assert.equal(before.rows.office.households, after.rows.office.households)
})

test('empty inaccessible housing does not attract investment or ease housing costs', () => {
  const game = new Game(corridor())
  game.measureLand()
  const before = marketStudy(game)
  const zone = {
    ...game.city.zones[0],
    id: game.city.next++,
    occupied: 0,
    capacity: 3000,
    polygon: [
      { x: 5000, y: 5000 },
      { x: 5000, y: 6000 },
      { x: 6000, y: 6000 },
      { x: 6000, y: 5000 },
    ],
  }
  game.city.zones.push(zone)
  game.access.set(zone.id, 0)
  const after = marketStudy(game)
  assert.equal(after.otherJobs, before.otherJobs)
  assert.equal(after.rows.office.pool, before.rows.office.pool)
  assert.equal(after.homes.burden, before.homes.burden)
  game.access.set(zone.id, 0.9)
  const connected = marketStudy(game)
  assert.ok(connected.otherJobs > before.otherJobs)
  assert.ok(connected.homes.burden < before.homes.burden)
})

test('factory orders for local buyers cannot also be committed to outside customers', () => {
  const city = corridor()
  city.zones[1].use = 'industry'
  city.zones[1].occupied = 60
  const game = new Game(city)
  game.measureLand()
  game.policy.investmentScale = 0
  const local = marketStudy(game).goods
  game.policy.investmentScale = 200
  const busy = marketStudy(game).goods
  assert.ok(local.local > busy.local)
  assert.ok(Math.abs(busy.local + busy.imported + busy.unfilled - busy.orders) < 1e-6)
})
