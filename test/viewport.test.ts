import test from 'node:test'
import assert from 'node:assert/strict'
import { View } from '../src/ui/view.ts'
import { distance } from '../src/core/geometry.ts'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'

test('wheel zoom stays anchored through every frame and repeated notches', () => {
  const v = new View()
  Object.assign(v, { width: 1163.25, height: 704.5, x: 450, y: -130, zoom: 0.41 })
  const cursor = { x: 921.4, y: 246 },
    p = v.world(cursor)
  v.zoomBy(1.4, cursor)
  for (let i = 0; i < 40; i++) {
    if (i === 3) v.zoomBy(1.3, cursor)
    v.animate(0.016)
    assert.ok(distance(cursor, v.screen(p)) < 0.00001)
    if (!i) assert.ok(v.zoom > 0.41 && v.zoom < 0.41 * 1.4)
  }
  assert.ok(Math.abs(v.zoom - 0.41 * 1.4 * 1.3) < 1e-7)
})

test('pan settles precisely and a direct camera command cancels it', () => {
  const v = new View()
  v.panTo({ x: 240, y: 110 })
  v.animate(0.016)
  assert.ok(v.x > 0 && v.x < 240)
  for (let i = 0; i < 30; i++) v.animate(0.016)
  assert.equal(v.x, 240)
  v.panTo({ x: 100, y: 250 })
  v.center({ x: -30, y: 12 })
  v.animate(0.1)
  assert.equal(v.x, -30)
})

test('the hit target follows the drawn lane and frame interpolation', () => {
  const c = corridor()
  c.roads[0].lanes = 3
  const g = new Game(c, 0)
  g.sim.request({ source: 8, destination: 9, origin: 1, target: 4, start: 0, purpose: 'Work' })
  g.sim.step(0)
  const v = new View()
  v.zoom = 8
  v.fraction = 0.35
  const car = g.sim.cars.get(1)!
  Object.assign(car, { lane: 2, x: 170, speed: 20 })
  const p = { x: 177, y: 9.25 }
  assert.deepEqual(v.pick(g, p), { type: 'car', id: 1 })
  assert.deepEqual(v.pick(g, { x: 170, y: 0 }), { type: 'road', id: 5 })
  assert.deepEqual(v.pick(g, { x: 193, y: -8 }), { type: 'road', id: 5 })
})

test('a flick preserves the full drag and coasts without reversing at any frame rate', () => {
  for (const zoom of [0.02, 1, 8])
    for (const step of [1 / 144, 1 / 60, 0.045]) {
      const view = new View()
      view.zoom = zoom
      view.panTo({ x: -100 / zoom, y: 75 / zoom })
      view.animate(step)
      view.panTo({ x: -160 / zoom, y: 80 / zoom })
      view.releasePan({ x: 240, y: -60 })
      for (let i = 0; i < 2 / step; i++) {
        const { x, y } = view
        view.animate(step)
        assert.ok(view.x <= x && view.y >= y)
      }
      assert.ok(Math.abs(view.x * zoom + 400) < 0.001)
      assert.ok(Math.abs(view.y * zoom - 140) < 0.001)
    }
})

test('grabbing the map cancels all remaining momentum', () => {
  const view = new View()
  view.panTo({ x: -80, y: 32 })
  view.releasePan({ x: 160, y: -50 })
  view.animate(0.03)
  view.stopMotion()
  const { x, y } = view
  assert.equal(view.animate(0.016), false)
  assert.deepEqual({ x: view.x, y: view.y }, { x, y })
})
