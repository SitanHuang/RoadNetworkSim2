import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { editing } from '../src/transit/editor.ts'
import { transitAction, transitChange, transitClick, transitPanel } from '../src/transit/ui.ts'
import { View } from '../src/ui/view.ts'

function editor() {
  const game = new Game(emptyCity(), 0)
  const v = new View()
  v.tool = 'transit'
  v.zoom = 1
  const act = (key: string) => transitAction(game, v, 'tx/' + key)
  const change = (key: string, value: number | boolean) =>
    transitChange(game, v, 'tx/' + key, value)
  const click = (x: number, y: number) => transitClick(game, v, { x, y })
  const panel = () => transitPanel(game, v)
  return { game, act, change, click, panel }
}

test('advisory drafts show short platforms and can be saved without changing legacy defaults', () => {
  const { game, act, click, change, panel } = editor()
  act('new/metro')
  click(0, 0)
  click(80, 0)
  assert.match(panel(), /Enforce rail limits/)
  assert.match(panel(), /Stop 1.*Stop 2.*80 m.*112 m/)
  change('enforce', true)
  const draft = editing(game).draft
  act('save')
  assert.equal(editing(game).draft, draft)
  assert.equal(game.past.length, 0)
  assert.match(panel(), /Cannot save/)
  change('enforce', false)
  act('save')
  assert.ok(!game.city.transit!.lines[0].enforce)
  change('enforce', true)
  assert.ok(!game.city.transit!.lines[0].enforce)
  assert.equal(game.past.length, 1)
  assert.match(panel(), /112 m/)
})

test('a strict loop checks the last curve, preserves its guides and persists after correction', () => {
  const { game, act, change, click, panel } = editor()
  act('new/metro')
  click(0, 0)
  click(1000, 0)
  click(1000, 1000)
  click(0, 1000)
  act('loop')
  change('enforce', true)
  act('guide/3')
  click(-140, 500)
  click(-120, 500)
  act('guide/3')
  assert.match(panel(), /Stop 4.*Stop 1.*radius.*120 m/i)
  act('save')
  assert.equal(editing(game).draft!.guides[3].length, 2)
  act('guide/3')
  act('straight')
  act('save')
  const plan = Game.load(JSON.parse(JSON.stringify(game.save()))).city.transit!
  assert.equal(plan.lines[0].enforce, true)
  act('edit/' + plan.lines[0].id)
  assert.equal(editing(game).draft?.enforce, true)
})

test('strict lines protect shared stops from short moves and incompatible platform headings', () => {
  const { game, act, change, click, panel } = editor()
  act('place/metro')
  click(0, 0)
  act('new/metro')
  click(0, 0)
  click(330, 0)
  act('save')
  change('enforce', true)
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
})

test('a short built platform cannot accept a regional consist, and buses have no rail control', () => {
  const { act, click, panel } = editor()
  act('place/metro')
  click(0, 0)
  act('new/rail')
  click(0, 0)
  click(2000, 0)
  assert.match(panel(), /112 m.*138 m/)
  act('cancel')
  act('new/bus')
  assert.doesNotMatch(panel(), /Enforce rail limits/)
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
