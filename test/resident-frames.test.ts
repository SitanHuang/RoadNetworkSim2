import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'

test('resident trips are sent once per change while display bookmarks survive in-flight frames', () => {
  const worker = new Game(corridor(), 0)
  const display = new Game(corridor(), 0)
  const writer = new FrameWriter(worker)
  const [home, office] = worker.city.zones
  const p = worker.sim.residents.assign(home, office, false, 'Work', 28800)!
  const frame = structuredClone(writer.write(worker))
  applyFrame(display, frame)
  assert.equal(display.sim.residents.people.get(p.id)?.active?.to, office.id)
  assert.equal(writer.write(worker).residents, undefined)
  display.sim.residents.pins = [p.id]
  worker.sim.residents.arrive(p.id, 'walk', 29456)
  applyFrame(display, structuredClone(writer.write(worker)))
  assert.deepEqual(display.sim.residents.pins, [p.id])
  assert.equal(display.sim.residents.people.get(p.id)?.at, office.id)
})
