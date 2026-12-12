import test from 'node:test'
import assert from 'node:assert/strict'
import { shoreline, contours } from '../src/terrain/render.ts'

function trace() {
  return {
    points: [] as number[][],
    loops: 0,
    moveTo(x: number, y: number) {
      this.points.push([x, y])
    },
    lineTo(x: number, y: number) {
      this.points.push([x, y])
    },
    closePath() {
      this.loops++
    },
  }
}

test('shoreline paths preserve islands, bays and diagonal channels', () => {
  const path = trace()
  const water = Uint8Array.from([1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1])
  shoreline(path, water, 4, 4)
  assert.equal(path.loops, 3)
  assert.equal(path.points.length, 12 + 4 + 4)
  assert.equal(new Set(path.points.map((p) => p.join(','))).size, 20)
  assert.ok(path.points.every(([x, y]) => x >= 0 && x <= 4 && y >= 0 && y <= 4))
})

test('isolines are interpolated between pixel centres in a plane', () => {
  const path = trace()
  const heights = Float32Array.from([5, 11, 5, 11])
  contours(path, heights, 2, 2, 10)
  assert.equal(path.points.length, 2)
  assert.deepEqual(path.points.map((p) => p[1]).sort(), [0.5, 1.5])
  assert.ok(path.points.every(([x]) => Math.abs(x - 4 / 3) < 1e-6))
})

test('a diagonal saddle splits into two contour segments, a flat plateau emits none', () => {
  const path = trace()
  contours(path, Float32Array.from([5, 12, 12, 5]), 2, 2, 10)
  assert.equal(path.points.length, 4)
  contours(path, Float32Array.from([10, 10, 10, 10]), 2, 2, 10)
  assert.equal(path.points.length, 4)
})
