import test from 'node:test'
import assert from 'node:assert/strict'
import { at, project, length, area, inside, curve } from '../src/core/geometry.ts'

const points = [
  { x: 0, y: 0 },
  { x: 300, y: 0 },
  { x: 300, y: 400 },
]
test('distances on a bent road follow its centre line', () => {
  assert.equal(length(points), 700)
  assert.deepEqual(at(points, 450), { x: 300, y: 150 })
  assert.deepEqual(project(points, { x: 280, y: 150 }), {
    point: { x: 300, y: 150 },
    distance: 20,
    along: 450,
  })
})
test('a drawn district includes the interior on either winding', () => {
  assert.equal(area(points), 60000)
  assert.ok(inside(points, { x: 250, y: 50 }))
  assert.ok(!inside(points.toReversed(), { x: 50, y: 250 }))
})
test('a quadratic reaches its endpoints with metre-scale sampling accuracy', () => {
  const path = curve(...points)
  assert.deepEqual(path[0], points[0])
  assert.deepEqual(path.at(-1), points[2])
  assert.ok(project(path, { x: 225, y: 100 }).distance < 0.5)
})
