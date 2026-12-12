import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { recordRoadStats, recordedMinutes } from '../src/city/road-history.ts'
import { applyFrame, type Frame } from '../src/runtime/frames.ts'
import type { Request } from '../src/runtime/worker.ts'
import { corridor } from './fixture.ts'

test('a high speed request returns each completed minute before later measurements replace it', async (t) => {
  const display = new Game(corridor(), 0)
  display.scale = 0
  recordRoadStats(display)
  const minutes: number[] = []
  const worker: {
    onmessage?: (event: { data: Request }) => void
    postMessage: (message: { frame: Frame }) => void
  } = {
    postMessage: ({ frame }) => {
      applyFrame(display, structuredClone(frame))
      recordRoadStats(display)
      if (frame.roadSamples) minutes.push(frame.tick)
    },
  }
  Object.assign(globalThis, { self: worker })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'self')
  })
  await import('../src/runtime/worker.ts')
  const post = (data: Request) => worker.onmessage!({ data: structuredClone(data) })
  post({ type: 'init', state: display.save() })
  while (display.sim.tick < 460) post({ type: 'advance', steps: 460 - display.sim.tick })
  assert.deepEqual(minutes, [150, 300, 450])
  assert.equal(recordedMinutes(display, 15), 3)
})
