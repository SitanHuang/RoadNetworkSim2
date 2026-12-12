import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { Random } from '../src/core/demand.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

function neighbourhood() {
  const city = corridor()
  for (const zone of city.zones) {
    const x = zone.polygon[0].x
    // Leave room for a full 20% expansion at the lowest floor area ratio.
    zone.polygon = [
      { x, y: 10 },
      { x: x + 100, y: 10 },
      { x: x + 100, y: 120 },
      { x, y: 120 },
    ]
    zone.occupied = zone.capacity = zone.use === 'housing' ? 100 : 55
    zone.construction = 22 * 3600
  }
  const game = new Game(city, 8 * 3600)
  game.policy.demandMinute = 480
  game.scale = 0
  return game
}

function advance(game: Game, seconds: number) {
  const end = game.sim.time + seconds
  while (game.sim.time < end) game.step()
}

function workTrips(game: Game) {
  return game.sim.demand.generate(
    game.sim.time,
    3600,
    100,
    new Random(122),
    game.policy.demandMinute,
  ).length
}

test('work trips respond to new residents after construction, including after a mid-phase save', () => {
  const game = neighbourhood()
  const before = workTrips(game)
  advance(game, 600)
  const resumed = Game.load(JSON.parse(JSON.stringify(game.save())))
  for (const g of [game, resumed]) {
    assert.ok(g.city.zones[0].construction! > 22 * 3600)
    assert.equal(g.city.zones[0].capacity, 100)
    advance(g, 300)
    assert.equal(g.city.zones[0].capacity, 120)
    advance(g, 3600)
    assert.ok(g.city.zones[0].occupied > 100)
    assert.ok(workTrips(g) > before)
  }
  assert.deepEqual(resumed.city.zones, game.city.zones)
  assert.equal(workTrips(resumed), workTrips(game))
})

test('an older save keeps its pace and requires opting in before new construction', () => {
  const save = structuredClone(neighbourhood().save())
  delete save.policy.densify
  save.policy.pace = 1
  for (const zone of save.city.zones) delete zone.construction
  const restored = Game.load(save)
  advance(restored, 600)
  assert.equal(restored.policy.pace, 1)
  assert.equal(restored.city.zones[0].construction, undefined)
  restored.policy.densify = true
  advance(restored, 300)
  assert.equal(restored.city.zones[0].construction, 300)
})

test('a growth frame updates district counts and the original building footprint together', () => {
  const game = neighbourhood()
  const display = Game.load(structuredClone(game.save()))
  const frames = new FrameWriter(game)
  for (let i = 0; i < 3; i++) {
    advance(game, 300)
    applyFrame(display, structuredClone(frames.write(game)))
    assert.deepEqual(display.city.zones, game.city.zones)
  }
  assert.equal(display.city.zones[0].floorRatio, 1.2)
})
