import test from 'node:test'
import assert from 'node:assert/strict'
import { growthBalance, growthTarget, marketAccess } from '../src/city/development.ts'
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { Game } from '../src/city/game.ts'
import { developmentReport } from '../src/city/growth-report.ts'
import { corridor } from './fixture.ts'

test('market settings preserve zero, full and ordered access and put the construction threshold at the selected trip cost', () => {
  for (const [market, minutes] of [
    ['local', -20 * Math.log(0.8)],
    ['city', 10],
    ['regional', 15],
  ] as const) {
    assert.equal(marketAccess(0, market), 0)
    assert.equal(marketAccess(1, market), 1)
    assert.equal(marketAccess(Math.exp(-minutes / 20), market), 0.8)
    assert.ok(marketAccess(0.7, market) < marketAccess(0.8, market))
  }
  assert.equal(marketAccess(0.63, undefined), 0.63)
})

test('the market changes occupancy and building eligibility together without changing the route or its cost', () => {
  const game = new Game(corridor())
  const [home, office] = game.city.zones
  Object.assign(home, {
    capacity: 100,
    occupied: 84,
    polygon: [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 200 },
      { x: 0, y: 200 },
    ],
  })
  Object.assign(office, { capacity: 55, occupied: 46 })
  const raw = Math.exp(-9 / 20)
  game.access.set(home.id, raw)
  const plan = () =>
    growthTarget(home, game.policy, growthBalance(game.city), game.access.get(home.id))!
  assert.equal(plan().status, 'access')
  game.policy.market = 'city'
  assert.equal(plan().status, 'building')
  assert.equal(plan().target, 100 * marketAccess(raw, 'city'))
  assert.equal(developmentReport(game).districts[0].access, marketAccess(raw, 'city'))
  assert.equal(game.access.get(home.id), raw)
  game.policy.mode = 'planned'
  assert.equal(plan().target, 100)
  game.policy.mode = 'access'
  game.access.set(home.id, 0)
  assert.equal(plan().target, 0)
})

test('both urban starters support growth at opening and a saved local market keeps its historical settings', () => {
  for (const key of ['chicago-urban', 'beijing-urban']) {
    const game = prepare({ ...scenario(key), minutes: 0 })
    assert.equal(game.policy.market, 'city')
    const city = developmentReport(game)
    assert.ok(city.residents.change > 0)
    assert.ok(
      city.districts.filter((d) => d.zone.use === 'housing' && d.plan.status === 'building')
        .length > 20,
    )
    const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
    assert.equal(loaded.policy.market, 'city')
    assert.equal(developmentReport(loaded).residents.change, city.residents.change)
  }
  const town = prepare({ ...scenario('millbrook'), minutes: 0 })
  const data = town.save()
  delete data.policy.market
  const loaded = Game.load(data)
  assert.equal(developmentReport(loaded).residents.change, developmentReport(town).residents.change)
})

test('ongoing projects in the urban starters open in different hours and leave new towns alone', () => {
  const projects = (name: string) => {
    const game = prepare({ ...scenario(name), minutes: 0 })
    const report = developmentReport(game)
    const starts = report.districts.filter((d) => d.zone.construction)
    for (const d of starts) assert.equal(d.plan.status, 'building')
    return starts.map((d) => d.zone.construction!)
  }
  for (const key of ['beijing-urban', 'chicago-urban']) {
    const initial = projects(key)
    const hours = new Set(initial.map((t) => Math.floor(t / (8 * 3600))))
    assert.equal(hours.size, 3)
    assert.deepEqual(projects(key), initial)
  }
  assert.deepEqual(projects('millbrook'), [])
})
