import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { analytics } from '../src/ui/stats.ts'
import { districtModesPanel } from '../src/ui/district-modes.ts'
import { roadDetail } from '../src/ui/roads/inspection.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

const request = {
  origin: 1,
  target: 4,
  source: 8,
  destination: 9,
  purpose: 'Work',
  start: 0,
  entry: { edge: 5, x: 30 },
}

function afterRush() {
  const game = new Game(corridor(), 0)
  game.city.zones[0].name = 'Old <Town>'
  const log = game.sim.entryHistory
  log.observe(0, [request, request])
  log.resolve(request, 2, 'admitted')
  log.resolve({ ...request, start: -902 }, 2, 'entry')
  log.resolve({ ...request, entry: undefined }, 2, 'route')
  log.sample(60)
  log.sample(960)
  game.sim.districtTrips.sample(960)
  game.sim.tick = 2400
  return game
}

test('historical entry reports survive a cleared queue and link to the selected period', () => {
  const game = afterRush()
  const report = analytics(game, 60, 'stopped')
  assert.match(report, /Road entry/)
  assert.match(report, /zone-id\/8\/entry\/60/)
  assert.match(report, /Old &lt;Town&gt;/)
  assert.doesNotMatch(report, /Old <Town>/)
  assert.match(report, /00:00–00:16/)
  assert.doesNotMatch(analytics(game, 15, 'stopped'), /zone-id\/8\/entry/)
  const panel = districtModesPanel(game, 8, 60)
  assert.match(panel, /focus\/5\/entry\/60/)
  assert.match(panel, /Junction/)
  assert.match(panel, /Timeout/)
  assert.doesNotMatch(districtModesPanel(game, 8, 0), /focus\/5\/entry/)
  const view = new View()
  assert.match(roadDetail(game, game.city.roads[0], view), /zone-id\/8\/entry\/60/)
  view.roadMinutes = 15
  assert.doesNotMatch(roadDetail(game, game.city.roads[0], view), /zone-id\/8\/entry/)
})

test('removed places do not link to unrelated objects', () => {
  const game = afterRush()
  game.edit((city) => {
    city.zones.shift()
    city.roads.shift()
  })
  assert.match(analytics(game, 60, 'delay'), /Former district/)
  assert.doesNotMatch(analytics(game, 60, 'delay'), /zone-id\/8\/entry/)
  assert.match(districtModesPanel(game, 8, 60), /Former section/)
})
