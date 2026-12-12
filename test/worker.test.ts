import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { applyFrame } from '../src/runtime/frames.ts'
import type { Frame } from '../src/runtime/frames.ts'
import type { Request } from '../src/runtime/worker.ts'
import { corridor } from './fixture.ts'

test('the first worker frame after a closure preserves the edited accessibility scores', async (t) => {
  const display = new Game(corridor())
  const start = display.sim.tick
  const worker: {
    onmessage?: (event: { data: Request }) => void
    postMessage: (message: { frame: Frame }) => void
  } = {
    postMessage: ({ frame }) => applyFrame(display, structuredClone(frame)),
  }
  Object.assign(globalThis, { self: worker })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'self')
  })
  await import('../src/runtime/worker.ts')
  const post = (data: Request) => worker.onmessage!({ data: structuredClone(data) })
  post({ type: 'init', state: display.save() })
  assert.ok(display.access.get(8)! > 0)
  display.edit((city) => {
    city.roads[1].closed = true
  })
  assert.equal(display.access.get(8), 0)
  post({ type: 'edit', city: display.city, revision: display.revision })
  post({ type: 'advance', steps: 1 })
  assert.equal(display.sim.tick, start + 1)
  assert.equal(display.access.get(8), 0)
})
