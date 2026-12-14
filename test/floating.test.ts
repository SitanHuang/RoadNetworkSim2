import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { addDistrict } from '../src/districts/model.ts'
import { service } from '../src/transit/model.ts'
import { editing } from '../src/transit/editor.ts'
import { View } from '../src/ui/view.ts'
import { target } from '../src/ui/floating/target.ts'
import { FloatingReport } from '../src/ui/floating/report.ts'
import { corridor } from './fixture.ts'

test('object links can open separate reports but edits cannot', () => {
  assert.equal(target('focus/5/entry/30'), 'focus/5')
  assert.equal(target('residents/place/8'), 'zone-id/8')
  assert.equal(target('tx/origin/-4'), 'node-id/4')
  assert.equal(target('tx/locate/19'), 'tx/stop/19')
  for (const action of [
    'district/remove',
    'tx/edit/2',
    'new/linton',
    'region/apply',
    'junction/lanes',
  ])
    assert.equal(target(action), undefined)
})

test('district periods and road tabs are local to each comparison window', () => {
  const city = corridor()
  const d = addDistrict(
    city,
    [
      { x: -100, y: -100 },
      { x: 200, y: -100 },
      { x: 200, y: 100 },
      { x: -100, y: 100 },
    ],
    'West',
  )
  const game = new Game(city)
  const v = new View()
  const report = new FloatingReport(game, v, 'district-id/' + d.id)
  report.change('district/period/60')
  assert.match(report.read()!.html, /district\/period\/60" class="on"/)
  assert.equal(v.districtPeriod, 1440)
  const a = new FloatingReport(game, v, 'focus/5')
  const b = new FloatingReport(game, v, 'focus/5')
  a.change('roadstats/history')
  assert.match(a.read()!.html, /roadstats\/history" class="on"/)
  assert.match(b.read()!.html, /roadstats\/queues" class="on"/)
  city.districts = []
  assert.equal(report.read(), undefined)
})

test('two transit reports retain independent views alongside the line editor', () => {
  const city = corridor()
  const stops = [0, 1200].map((x) => ({ id: city.next++, name: 'Stop ' + x, x, y: 0, parking: 0 }))
  const line = service(
    city.next++,
    'Metro',
    'metro',
    stops.map((s) => s.id),
  )
  city.transit = { stops, lines: [line] }
  const game = new Game(city),
    v = new View()
  const before = { ...editing(game) }
  const a = new FloatingReport(game, v, 'tx/line/' + line.id)
  const b = new FloatingReport(game, v, 'tx/stop/' + stops[0].id)
  a.change('tx/section/riders')
  a.change('tx/group/origins')
  assert.match(a.read()!.html, /tx\/group\/origins" class="on"/)
  assert.match(b.read()!.html, /tx\/group\/destinations" class="on"/)
  assert.deepEqual(editing(game), before)
})
