import assert from 'node:assert/strict'
import test from 'node:test'
import { corridor } from './fixture.ts'
import { Game } from '../src/city/game.ts'
import { developmentReport, growthBand } from '../src/city/growth-report.ts'
import { developmentOverview } from '../src/ui/development-overview.ts'

test('city estimates sum district changes and keep residents separate from jobs', () => {
  const city = corridor()
  city.zones.push({ ...city.zones[0], id: city.next++, use: 'school' })
  const game = new Game(city)
  game.access.set(city.zones[0].id, 0.3)
  game.access.set(city.zones[1].id, 1)
  const report = developmentReport(game)
  const [home, work] = report.districts
  assert.equal(report.districts.length, 2)
  assert.ok(home.change < 0)
  assert.equal(report.residents.change, home.change)
  assert.equal(report.jobs.change, work.change)
  assert.equal(report.jobs.capacity, 6000)
  assert.equal(growthBand(home, 'access'), 0)
  assert.equal(growthBand(work, 'access'), 3)
  assert.equal(growthBand(home, 'forecast'), 0)
  game.policy.mode = 'fixed'
  assert.equal(developmentReport(game).residents.change, 0)
})

test('a growth map has interpretable readings on blank maps and no unescaped district names', () => {
  const city = corridor()
  city.zones[0].name = 'Homes <east>'
  const game = new Game(city)
  for (const metric of ['forecast', 'density', 'access', 'construction'] as const) {
    const html = developmentOverview(game, metric)
    assert.match(html, /Homes &lt;east&gt;/)
    assert.doesNotMatch(html, /NaN|Infinity/)
  }
  game.edit((c) => {
    c.zones = []
  })
  assert.match(developmentOverview(game, 'forecast'), /Build/)
})
