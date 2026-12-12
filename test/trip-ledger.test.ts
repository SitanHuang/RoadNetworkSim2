import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/core/simulation.ts'
import { Game } from '../src/city/game.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { entryDetail } from '../src/ui/roads/entries.ts'
import { corridor } from './fixture.ts'

const request = { origin: 1, target: 4, source: 8, destination: 9, start: 0, purpose: 'Work' }
test('road trip losses identify the affected places, cause and last occupied road', () => {
  const game = new Game(corridor(), 0)
  const s = game.sim
  s.request(request)
  s.request({ ...request, origin: -1 })
  s.step(0)
  const city = corridor()
  city.roads[1].closed = true
  s.replace(city)
  s.request(request)
  s.request({ ...request, busRun: 100 })
  for (let i = 0; i < 5; i++) s.step(0)
  assert.equal(s.failed, 3)
  assert.deepEqual(
    s.losses.recent.map((entry) => entry.reason),
    ['route', 'edit', 'access'],
  )
  assert.equal(s.losses.recent[1].road, 5)
  assert.equal(s.losses.recent[1].source, 8)
  assert.equal(s.losses.recent[1].destination, 9)
  const restored = new Simulation(city)
  restored.restore(JSON.parse(JSON.stringify(s.save())))
  assert.deepEqual(restored.losses, s.losses)
  const display = new Game(city, 0)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(display.sim.losses, s.losses)
})

test('the diagnostic sample is bounded while reason totals include every lost trip', () => {
  const s = new Simulation(corridor(), 1000, 5)
  for (let i = 0; i < 120; i++) s.request(request)
  s.step(0)
  assert.equal(s.losses.counts.entry, 120)
  assert.equal(s.losses.recent.length, 24)
  assert.equal(s.losses.recent[0].time, 1000)
})

test('a district keeps its entry timeout count when the recent sample rolls over', () => {
  const g = new Game(corridor(), 1000)
  for (let i = 0; i < 50; i++) g.sim.request({ ...request, source: i < 35 ? 8 : 9 })
  g.sim.step(0)
  const restored = Game.load(structuredClone(g.save()))
  assert.deepEqual(restored.sim.losses.entryByOrigin, { 8: 35, 9: 15 })
  const display = new Game(corridor(), 0)
  applyFrame(display, structuredClone(new FrameWriter().write(restored)))
  assert.deepEqual(display.sim.losses.entryByOrigin, restored.sim.losses.entryByOrigin)
})

test('district waiting time includes only its own departures and distinguishes both sides of a street', () => {
  const g = new Game(corridor(), 600)
  g.sim.request({ ...request, entry: { edge: 5, x: 80 } })
  g.sim.request({ ...request, entry: { edge: -5, x: 80 }, start: 540 })
  g.sim.request({ ...request, source: 9, start: -200 })
  const summary = entryDetail(g.sim, 8)
  assert.match(summary, /600 s/)
  assert.match(summary, /60 s/)
  assert.doesNotMatch(summary, /800 s/)
  assert.equal(summary.match(/focus\/5/g)?.length, 2)
  assert.match(summary, /node-id\/1/)
  assert.match(summary, /node-id\/2/)
})
