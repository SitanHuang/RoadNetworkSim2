import test from 'node:test'
import assert from 'node:assert/strict'
import { individual, corridorShade } from '../src/ui/scale.ts'

test('automatic vehicle detail resolves a 7 m queue spacing as points or an aggregate', () => {
  assert.equal(individual(0.004, 'auto'), false)
  assert.equal(individual(0.12, 'auto'), false)
  assert.equal(individual(0.19, 'auto'), false)
  assert.equal(individual(0.2, 'auto'), true)
  assert.equal(individual(0.25, 'auto'), true)
  assert.equal(individual(0.01, 'individual'), true)
  assert.equal(individual(4, 'roads'), false)
})
test('individual red signals do not mark an entire long expressway as jammed', () => {
  assert.equal(corridorShade(0, 2000, 3), undefined)
  assert.equal(corridorShade(1, 2000, 3), undefined)
  assert.ok(corridorShade(45, 250, 2))
})
