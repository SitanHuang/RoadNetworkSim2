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

test('alternating exits, route limits and catchments do not carry destinations between searches', () => {
  const foot = new WalkNetwork(corridor())
  const start = { x: 10, y: 5 }
  const near = { x: 125, y: 5 }
  const far = { x: 1150, y: 5 }
  const fromFar = foot.distancesTo([far], 1200)
  for (const target of [near, far, near, far]) {
    const metres = target.x - start.x
    assert.equal(foot.route(start, target, metres - 0.01), undefined)
    const walk = foot.route(start, target, metres)!
    assert.ok(Math.abs(walk.metres - metres) < 1e-7)
    assert.deepEqual(walk.points.at(-1), target)
    assert.ok(Math.abs(foot.distancesTo([target], metres + 0.01)(start) - metres) < 1e-7)
    assert.ok(Math.abs(fromFar(start) - (far.x - start.x)) < 1e-7)
  }
})
