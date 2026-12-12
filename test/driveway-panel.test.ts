import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { View } from '../src/ui/view.ts'
import { entryDetail, roadEntries } from '../src/ui/roads/entries.ts'
import { previewPlace } from '../src/ui/preview.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

const request = { origin: 1, target: 4, source: 8, destination: 9, start: 0, purpose: 'Work' }

test('different driveway positions on a street have separate queues and point at their own curb', () => {
  const game = new Game(corridor(), 100)
  game.city.zones[0].name = 'Oak <West>'
  const sim = game.sim
  sim.request({ ...request, entry: { edge: 5, x: 30 }, entryWait: { reason: 'front', lane: 0 } })
  sim.request({
    ...request,
    entry: { edge: 5, x: 30 },
    entryWait: { reason: 'line', lane: 0 },
    start: 90,
  })
  sim.request({
    ...request,
    entry: { edge: -5, x: 75 },
    entryWait: { reason: 'both', lane: 0 },
    start: 10,
  })
  sim.request({
    ...request,
    entry: { edge: 5, x: 310 },
    entryWait: { reason: 'back', lane: 0 },
    start: 20,
  })
  sim.request({ ...request, entry: { edge: 5, x: 40 }, busRun: 15 })
  const road = roadEntries(game, 5)
  assert.match(road, /Oak &lt;West&gt;/)
  assert.doesNotMatch(road, /driveway\/5\/40/)
  assert.equal((road.match(/data-action="driveway\//g) ?? []).length, 3)
  assert.match(road, /zone-id\/8/)
  assert.match(road, /100 s/)
  assert.match(road, /Est. 100 s/)
  assert.match(road, /Needs space ahead/)
  assert.match(road, /Needs space behind/)
  assert.match(road, /Needs both gaps/)
  assert.match(road, /driveway\/-5\/75/)
  assert.equal(previewPlace(game, new View(), 'driveway/-5/75')?.point.x, 325)
  assert.equal(previewPlace(game, new View(), 'driveway/5/30')?.point.x, 30)
  assert.equal(roadEntries(game, 6), '')
  const panel = entryDetail(sim, 8)
  assert.match(panel, /driveway\/5\/310/)
  assert.match(panel, /driveway\/5\/30/)
  assert.match(panel, /driveway\/-5\/75/)
})

test('a visible driver who offers a gap can be inspected through the worker display', () => {
  const game = new Game(corridor(), 100)
  const sim = game.sim
  sim.request({ ...request, entry: { edge: 5, x: 80 } })
  sim.step(0)
  sim.request({
    ...request,
    entry: { edge: 5, x: 100 },
    entryWait: { reason: 'front', lane: 0, offer: { id: 1, until: 110 } },
  })
  const display = new Game(corridor())
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  const html = roadEntries(display, 5)
  assert.match(html, /vehicle\/1/)
  assert.match(html, /Yielding/)
  display.sim.cars.clear()
  assert.doesNotMatch(roadEntries(display, 5), /vehicle\/1/)
})
