import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { editing } from '../src/transit/editor.ts'
import { service } from '../src/transit/model.ts'
import { transitAction, transitChange, transitClick, transitPanel } from '../src/transit/ui.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

function editor(game = new Game(emptyCity(), 0)) {
  const v = new View()
  v.tool = 'transit'
  v.zoom = 1
  const act = (key: string) => transitAction(game, v, 'tx/' + key)
  const change = (key: string, value: number | boolean) =>
    transitChange(game, v, 'tx/' + key, value)
  const click = (x: number, y: number) => transitClick(game, v, { x, y })
  const panel = () => transitPanel(game, v)
  return { game, act, change, click, panel, v }
}

test('a short section cannot be saved and the draft stays open for correction', () => {
  const { game, act, click, panel } = editor()
  act('new/metro')
  click(0, 0)
  click(80, 0)
  assert.doesNotMatch(panel(), /tx\/enforce/)
  assert.match(panel(), /Stop 1.*Stop 2.*80 m.*112 m/)
  const draft = editing(game).draft
  act('save')
  assert.equal(editing(game).draft, draft)
  assert.equal(game.past.length, 0)
  assert.match(panel(), /Cannot save/)
  act('guide/0')
  click(400, 500)
  assert.match(panel(), /Platform spacing 80 m, need 112 m/)
  act('relax')
  assert.deepEqual(draft!.guides[0], [{ x: 400, y: 500 }])
  act('guide/0')
  act('back')
  click(120, 0)
  act('save')
  assert.equal(game.past.length, 1)
  assert.equal(game.city.transit!.stops[1].x, 120)
})

test('the closing section of a loop can be eased without changing its stations', () => {
  const { game, act, click, panel, v } = editor()
  act('new/metro')
  click(0, 0)
  click(1000, 0)
  click(1000, 1000)
  click(0, 1000)
  act('loop')
  act('guide/3')
  click(-140, 500)
  click(-120, 500)
  act('guide/3')
  assert.match(panel(), /Stop 4.*Stop 1.*radius.*120 m/i)
  act('save')
  assert.equal(editing(game).draft!.guides[3].length, 2)
  act('repair/3')
  assert.equal(editing(game).draft!.guide, 3)
  assert.ok(Math.abs(v.x) < 200 && Math.abs(v.y - 500) < 100)
  const measured = panel().match(/Curve radius ([\d.]+ m)/)![1]
  assert.ok(panel().includes(measured + ' · tight'))
  act('relax')
  assert.doesNotMatch(panel(), /need 120 m/i)
  act('save')
  const plan = Game.load(JSON.parse(JSON.stringify(game.save()))).city.transit!
  assert.equal(plan.lines[0].loop, true)
  assert.equal(plan.lines[0].guides![3].length, 2)
  assert.equal(plan.stops.length, 4)
})

test('lines protect shared stops from short moves and incompatible platform headings', () => {
  const { game, act, change, click, panel } = editor()
  act('place/metro')
  click(0, 0)
  act('new/metro')
  click(0, 0)
  click(330, 0)
  act('save')
  const stop = game.city.transit!.stops[0]
  const before = game.past.length
  act('stop/' + stop.id)
  change('angle', 90)
  assert.equal(game.city.transit!.stops[0].angle, undefined)
  assert.match(panel(), /M1.*radius.*120 m/i)
  act('place/move')
  click(280, 0)
  assert.equal(game.city.transit!.stops[0].x, 0)
  assert.equal(editing(game).placing, 'move')
  assert.match(panel(), /M1.*50 m.*112 m/)
  assert.equal(game.past.length, before)
  click(-100, 0)
  assert.equal(game.city.transit!.stops[0].x, -100)
  change('angle', 5)
  assert.equal(game.city.transit!.stops[0].angle, 5)
  act('auto-angle')
  assert.equal(game.city.transit!.stops[0].angle, undefined)
})

test('a short built platform cannot accept a regional consist, and buses have no rail control', () => {
  const { act, click, panel } = editor()
  act('place/metro')
  click(0, 0)
  act('new/rail')
  click(0, 0)
  click(2000, 0)
  assert.match(panel(), /112 m.*138 m/)
  act('save')
  assert.match(panel(), /Cannot save/)
  act('cancel')
  act('new/bus')
  assert.doesNotMatch(panel(), /Enforce rail limits/)
})

test('legacy trains retain riders through reload and guide repair, with invalid edits blocked', () => {
  const city = corridor()
  const stops = [0, 1200].map((x) => ({ id: city.next++, name: 'Stop ' + x, parking: 0, x, y: 0 }))
  const line = service(
    city.next++,
    'Old route',
    'metro',
    stops.map((s) => s.id),
  )
  line.guides = [
    [
      { x: 600, y: 25 },
      { x: 610, y: 65 },
    ],
  ]
  city.transit = { stops, lines: [line] }
  const original = new Game(city, line.first)
  const sim = original.sim.transit
  sim.assign(
    [{ source: -1, destination: -4, origin: 1, target: 4, purpose: 'Work', start: line.first }],
    { state: 0, draw: () => 0 },
  )
  sim.step(line.first, [])
  sim.step(line.first + 35, [])
  const { game, act, panel } = editor(Game.load(JSON.parse(JSON.stringify(original.save()))))
  const system = game.sim.transit
  const carrying = () => system.state.runs.find((r) => r.riders.length)
  const passenger = carrying()!.riders[0].id
  assert.ok(system.network.railExceptions.has(line.id))
  act('line/' + line.id)
  assert.match(panel(), /tx\/repair\/0/)
  act('repair/0')
  act('save')
  assert.equal(game.past.length, 0)
  act('straight')
  act('save')
  assert.equal(game.past.length, 1)
  assert.ok(!system.network.railExceptions.has(line.id))
  assert.equal(carrying()!.riders[0].id, passenger)
  for (let i = 36; i <= 400; i++) system.step(line.first + i, [])
  assert.equal(system.state.totals.completed, 1)
  assert.equal(system.state.totals.lost, 0)
})

test('legacy services cannot restart until their track is repaired', () => {
  const city = emptyCity()
  const stops = [0, 100].map((x) => ({ id: city.next++, name: String(x), parking: 0, x, y: 0 }))
  const line = service(
    city.next++,
    'Closed',
    'rail',
    stops.map((s) => s.id),
  )
  line.enabled = false
  city.transit = { stops, lines: [line] }
  const { game, act, change, panel } = editor(new Game(city))
  act('line/' + line.id)
  change('enabled', true)
  assert.equal(game.past.length, 0)
  assert.match(panel(), /154 m/)
})

test('a guide on the platform axis preserves the straight, but an early bend shortens it', () => {
  const { act, click, panel } = editor()
  act('new/metro')
  click(0, 0)
  click(1000, 0)
  act('guide/0')
  click(50, 0)
  assert.doesNotMatch(panel(), /need 56 m/)
  act('back')
  click(40, 30)
  assert.match(panel(), /Stop 1 straight 14 m, need 56 m/)
})
