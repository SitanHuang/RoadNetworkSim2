import test from 'node:test'
import assert from 'node:assert/strict'
import { Flick, wheelFactor } from '../src/ui/navigation.ts'

test('small trackpad deltas and browser pinch gestures accumulate without abrupt wheel jumps', () => {
  assert.ok(wheelFactor(-2, false, 1) ** 50 > 1.65)
  assert.ok(wheelFactor(-100, false, 1) < 1.45)
  assert.ok(wheelFactor(-1, true, 1) ** 60 > 1.8)
  assert.ok(Math.abs(wheelFactor(-8, false, 1) * wheelFactor(8, false, 1) - 1) < 1e-8)
})
test('momentum follows the release direction, decays, and ignores slow releases', () => {
  const drag = new Flick()
  drag.start({ x: 0, y: 0 }, 0)
  for (let i = 1; i <= 5; i++) drag.move({ x: i * 15, y: i * 5 }, i * 10)
  const d = drag.shift(55, 1)
  assert.ok(d.x > 50 && d.x < 180 && d.y > 0)
  assert.ok(drag.shift(80, 1).x < d.x)
  assert.equal(drag.shift(175, 1).x, 0)
  assert.equal(drag.shift(55, 0).x, 0)
  drag.start({ x: 0, y: 0 }, 0)
  drag.move({ x: 3, y: 0 }, 32)
  assert.equal(drag.shift(36, 1).x, 0)
})
