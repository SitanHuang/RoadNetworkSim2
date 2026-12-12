import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WalkNetwork } from '../src/walk/network.ts'
import { corridor } from './fixture.ts'

test('reverse distances agree with separate walks to the nearest reachable entrance', () => {
  const city = corridor()
  const foot = new WalkNetwork(city)
  const targets = [
    { x: 30, y: 5 },
    { x: 850, y: -5 },
  ]
  const limit = 400
  const nearest = foot.distancesTo(targets, limit)
  // Interleave point-to-point searches to check that the result survives heap reuse.
  for (const x of [0, 29, 30, 31, 83, 370, 455, 460, 580, 760, 850, 1190]) {
    for (const y of [-5, 5, 40, 150, 420]) {
      const start = { x, y }
      const best = Math.min(...targets.map((p) => foot.route(start, p, limit)?.metres ?? Infinity))
      const result = nearest(start)
      assert.ok(
        result === best || Math.abs(result - best) < 1e-7,
        JSON.stringify({ start, best, result }),
      )
    }
  }
})

test('an off-network destination can be reached on foot unless a motorway blocks the connector', () => {
  const city = corridor()
  city.roads[1].kind = 'highway'
  const foot = new WalkNetwork(city)
  const nearest = foot.distancesTo([{ x: 600, y: 120 }], 400)
  assert.equal(nearest({ x: 600, y: -120 }), Infinity)
  assert.equal(nearest({ x: 600, y: 200 }), 80)
})
