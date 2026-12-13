import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { developmentOverview, growthHint, growthPaint } from '../src/ui/development-overview.ts'
import { landMaps, type LandMetric } from '../src/ui/land/maps.ts'
import { sitePanel } from '../src/ui/land/inspector.ts'
import { corridor } from './fixture.ts'

test('all land maps have a reading, legend and ranked link to a zone without exposing HTML', () => {
  const city = corridor()
  city.zones[0].name = '<script>'
  const game = new Game(city)
  game.measureLand()
  for (const metric of Object.keys(landMaps) as LandMetric[]) {
    const html = developmentOverview(game, metric)
    assert.doesNotMatch(html, /NaN|Infinity|<script>/)
    assert.match(html, /zone-id\//)
    assert.ok(growthPaint(game, metric).size > 0)
    const workplace = metric === 'output' || metric === 'orders' || metric === 'productivity'
    assert.ok(growthHint(game, city.zones[workplace ? 1 : 0].id, metric))
    if (workplace) assert.ok(!growthPaint(game, metric).has(city.zones[0].id))
  }
  const site = sitePanel(game, city.zones[0])
  assert.match(site, /Employment/)
  assert.match(site, /Road noise/)
  assert.match(site, /Industry|Industrial/)
})

test('the value map compares named districts and links back to each report', () => {
  const city = corridor()
  city.districts = [
    {
      id: city.next++,
      name: 'A & B',
      polygon: [
        { x: -200, y: -250 },
        { x: 1400, y: -250 },
        { x: 1400, y: 300 },
        { x: -200, y: 300 },
      ],
    },
  ]
  const game = new Game(city)
  game.measureLand()
  const html = developmentOverview(game, 'value')
  assert.match(html, /district-id\//)
  assert.match(html, /A &amp; B/)
  assert.match(html, /100.0/)
})
