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

test('undoing a road edit preserves new construction and residents', () => {
  const game = new Game(corridor())
  game.edit((city) => {
    city.roads[0].speed = 60
  })
  const home = game.city.zones[0]
  home.capacity += 1000
  home.occupied += 400
  home.construction = 2400
  game.undo()
  assert.deepEqual(game.city.zones[0], home)
  game.undo(true)
  assert.deepEqual(game.city.zones[0], home)
})

test('manually changing capacity can be undone even when both limits are locked', () => {
  const game = new Game(corridor())
  game.city.zones[0].capacityLocked = true
  game.edit((city) => {
    city.zones[0].capacity = 10000
  })
  game.undo()
  assert.equal(game.city.zones[0].capacity, 6000)
  game.undo(true)
  assert.equal(game.city.zones[0].capacity, 10000)
})

test('worker updates include the capacity and progress of each project', async () => {
  const { FrameWriter, applyFrame } = await import('../src/runtime/frames.ts')
  const game = new Game(corridor())
  const display = Game.load(structuredClone(game.save()))
  game.city.zones[0].capacity = 7200
  game.city.zones[1].construction = 3000
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(display.city.zones, game.city.zones)
})

test('new work after undo cannot inherit the history of a removed district', () => {
  const game = new Game(corridor())
  const add = () =>
    game.edit((city) => {
      city.zones.push({ ...structuredClone(city.zones[0]), id: city.next++ })
    })
  add()
  const id = game.city.zones.at(-1)!.id
  game.sim.losses.entryByOrigin[id] = 3
  game.undo()
  game.undo(true)
  assert.equal(game.city.zones.at(-1)!.id, id)
  game.undo()
  add()
  const replacement = game.city.zones.at(-1)!.id
  assert.ok(replacement > id)
  assert.equal(game.sim.losses.entryByOrigin[replacement], undefined)
})
