import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { Editor } from '../src/ui/editor.ts'
import { View } from '../src/ui/view.ts'
import { buildingPicker } from '../src/ui/building.ts'
import { densityHint } from '../src/ui/density.ts'
import { drawLandmark } from '../src/ui/landmarks.ts'
import { setBuilding } from '../src/city/buildings.ts'
import { corridor } from './fixture.ts'

test('only polygon sites for housing, offices and shops offer the building picker', () => {
  const site = corridor().zones[0]
  assert.equal(buildingPicker({ ...site, frontage: 1 }), '')
  assert.equal(buildingPicker({ ...site, use: 'industry' }), '')
  assert.equal(buildingPicker({ ...site, use: 'airport' }), '')
  assert.match(buildingPicker(site), /Office tower/)
})

test('editing a building updates the inspector, map label and use together', () => {
  const game = new Game(corridor())
  const v = new View()
  const site = () => game.city.zones[0]
  v.selection = { type: 'zone', id: site().id }
  const editor = Object.assign(Object.create(Editor.prototype), { v, game, render: () => {} })
  editor.change('building', 'tower')
  editor.change('floors', 10)
  editor.change('coverage', 40)
  assert.equal(site().use, 'office')
  const html = buildingPicker(site())
  assert.match(html, /3,600 m²/)
  assert.match(html, /240 jobs/)
  assert.match(densityHint(game.city, site().id), /Office tower/)
  editor.change('use', 'industry')
  assert.ok(!site().building)
  assert.equal(site().use, 'industry')
  assert.equal(buildingPicker(site()), '')
})

test('small triangular sites have distinct clipped roof plans, even without roadside lots', () => {
  const zone = corridor().zones[0]
  const roofs = new Set<string>()
  for (const kind of ['tower', 'arcade', 'courtyard'] as const) {
    setBuilding(zone, kind)
    const calls: string[] = []
    const ctx = new Proxy(
      {},
      {
        get:
          (_, key) =>
          (...args: number[]) =>
            calls.push(String(key) + args.join(',')),
      },
    ) as CanvasRenderingContext2D
    assert.ok(drawLandmark(ctx, zone, 8))
    assert.ok(calls.includes('clip'))
    assert.ok(calls.some((call) => call.startsWith('fillRect')))
    assert.equal(calls.at(-1), 'restore')
    roofs.add(calls.join(' '))
  }
  assert.equal(roofs.size, 3)
})
