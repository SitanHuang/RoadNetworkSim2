import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Game, corridorIds } from '../src/city/game.ts'
import { addRoad } from '../src/core/network.ts'

test('a route name can extend along the same street past side streets', () => {
  const city = corridor()
  addRoad(
    city,
    [
      { x: 400, y: 0 },
      { x: 400, y: 200 },
    ],
    'street',
  )
  assert.deepEqual([...corridorIds(city, 5)].sort(), [5, 6, 7])
})
test('undo refunds the construction charge and redo restores it', () => {
  const g = new Game(corridor())
  g.policy.mode = 'budget'
  const before = g.policy.balance
  g.edit((c) =>
    addRoad(
      c,
      [
        { x: 0, y: 0 },
        { x: 0, y: 200 },
      ],
      'street',
    ),
  )
  const after = g.policy.balance
  assert.ok(after < before)
  g.undo()
  assert.equal(g.policy.balance, before)
  assert.equal(g.city.roads.length, 3)
  g.undo(true)
  assert.equal(g.policy.balance, after)
  assert.equal(g.city.roads.length, 4)
})
test('a failed construction leaves the current network and funds untouched', () => {
  const g = new Game(corridor())
  g.policy.mode = 'budget'
  assert.throws(() =>
    g.edit((c) =>
      addRoad(
        c,
        [
          { x: 0, y: 0 },
          { x: 0, y: 50000 },
        ],
        'highway',
      ),
    ),
  )
  assert.equal(g.city.roads.length, 3)
  assert.equal(g.policy.balance, 1e6)
})
