import { unpack, type Snapshot } from '../src/runtime/archive.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { metropolis } from '../src/city/scenarios.ts'
import { installTransit } from '../src/transit/scenario.ts'
import { editing, transitChange } from '../src/transit/editor.ts'
import { View } from '../src/ui/view.ts'
import type { Request } from '../src/runtime/worker.ts'

test('changing a service colour preserves junctions and the worker snapshot follows undo', async (t) => {
  const game = new Game(installTransit(metropolis()))
  const id = game.city.transit!.lines[0].id
  editing(game).line = id
  const graph = game.sim.graph
  let saved: Snapshot
  const scope: {
    onmessage?: (event: { data: Request }) => void
    postMessage: (data: { state: Snapshot }) => void
  } = {
    postMessage: ({ state }) => {
      saved = structuredClone(state)
    },
  }
  Object.assign(globalThis, { self: scope })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'self')
  })
  await import('../src/runtime/worker.ts')
  function send(data: Request) {
    scope.onmessage!({ data: structuredClone(data) })
  }
  send({ type: 'init', state: game.save() })
  transitChange(game, new View(), 'tx/color', '#007799')
  assert.ok(graph === game.sim.graph)
  for (const colour of ['#007799', undefined]) {
    send({ type: 'metadata', changes: game.drainMetadata() })
    send({ type: 'snapshot', id: 1 })
    const { state } = await unpack({ state: saved!, camera: { x: 0, y: 0, zoom: 1 } })
    assert.equal(state.city.transit!.lines[0].color, colour)
    assert.equal(game.revision, 0)
    if (colour) game.undo()
  }
})
