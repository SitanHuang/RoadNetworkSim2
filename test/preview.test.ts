import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { service } from '../src/transit/model.ts'
import { editing, transitAction, transitClick } from '../src/transit/editor.ts'
import { View } from '../src/ui/view.ts'
import { bindPreviews, markerPosition, previewPlace } from '../src/ui/preview.ts'
import { corridor } from './fixture.ts'

function fixture() {
  const city = corridor()
  city.nodes[0].gateway = { name: 'West', inbound: 50, outbound: 50, through: 0 }
  city.transit = {
    stops: [
      { id: 10, x: 0, y: 20, name: 'A', parking: 0 },
      { id: 11, x: 1200, y: 20, name: 'B', parking: 0 },
    ],
    lines: [service(12, 'Cross town', 'metro', [10, 11])],
  }
  const game = new Game(city)
  const view = new View()
  view.width = 1000
  view.height = 600
  return { game, view }
}

test('journey links resolve stops, blocks, gateways, roads and transit lines by ID', () => {
  const { game, view } = fixture()
  const target = (cmd: string) => previewPlace(game, view, cmd)
  assert.equal(target('tx/origin/-1')?.name, 'West')
  assert.equal(target('tx/destination/9')?.name, 'office')
  assert.deepEqual(target('zone-id/9')?.point, { x: 1200, y: 30 })
  assert.equal(target('tx/locate/11')?.point.x, 1200)
  assert.equal(target('tx/stop/11')?.name, 'B')
  assert.equal(target('tx/line/12')?.name, 'Cross town')
  assert.equal(target('node-id/4')?.point.x, 1200)
  assert.equal(target('focus/5')?.point.x, 200)
  assert.equal(target('tx/stop/90'), undefined)
  assert.equal(target('tx/place/move'), undefined)
})

test('draft stations can be previewed without committing edits or changing placement', () => {
  const { game, view } = fixture()
  view.tool = 'transit'
  transitAction(game, view, 'tx/new/metro')
  transitClick(game, view, { x: 600, y: 420 })
  const draft = editing(game).draft!
  assert.equal(previewPlace(game, view, 'tx/draft/0')?.point, draft.stops[0])
  assert.equal(game.city.transit!.stops.length, 2)
  assert.equal(editing(game).draft, draft)
})

test('a preview beyond the visible map points along its bearing and stays inside the rulers', () => {
  const { view } = fixture()
  for (const point of [
    { x: 2000, y: 1000 },
    { x: -2000, y: -1000 },
    { x: 0, y: -2500 },
  ]) {
    const marker = markerPosition(view, point)
    assert.ok(marker.offscreen)
    assert.ok(marker.x >= 20 && marker.x < view.width)
    assert.ok(marker.y >= 18 && marker.y < view.height - 50)
    assert.equal(Math.atan2(marker.y - 300, marker.x - 500), Math.atan2(point.y, point.x))
  }
  assert.deepEqual(markerPosition(view, { x: 40, y: 50 }), { x: 540, y: 350, offscreen: false })
})

test('right-click centres a reference without changing the inspector, zoom or active trip filter', () => {
  const { game, view } = fixture()
  view.zoom = 2
  view.selection = { type: 'road', id: 5 }
  view.intent = 'through'
  const panel = new EventTarget()
  const button = { title: 'Lime Park', dataset: { action: 'zone-id/9' } }
  Object.assign(panel, { closest: () => button })
  bindPreviews(
    panel as HTMLElement,
    () => game,
    view,
    () => assert.fail('selection changed'),
  )
  panel.dispatchEvent(new Event('pointerover'))
  assert.match(button.title, /^Lime Park · Right-click/)
  assert.equal(view.x, 0)
  const menu = () => panel.dispatchEvent(new Event('contextmenu', { cancelable: true }))
  assert.equal(menu(), false)
  assert.equal(button.title.match(/Right-click/g)?.length, 1)
  assert.equal(view.x, 1200)
  assert.equal(view.y, 30)
  assert.equal(view.zoom, 2)
  assert.equal(view.intent, 'through')
  assert.deepEqual(view.selection, { type: 'road', id: 5 })
  button.dataset.action = 'remove'
  assert.equal(menu(), true)
})
