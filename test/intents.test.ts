import { test } from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Game } from '../src/city/game.ts'
import { intentions } from '../src/ui/intent.ts'

test('planned use counts distinct drivers and groups their final destinations', () => {
  const game = new Game(corridor(), 0)
  const trip = { source: 8, destination: 9, origin: 1, target: 4, start: 0, purpose: 'Work' }
  game.sim.request(trip)
  game.sim.request({ ...trip, origin: 2 })
  game.sim.step(0)
  const road = { type: 'road', id: 6 } as const
  const group = intentions(game, road, 'through')
  assert.equal(group.total, 2)
  assert.equal(group.destinations[0].count, 2)
  assert.equal(group.links.get(7), 2)
  assert.equal(intentions(game, road, 'present').total, 1)
  assert.equal(intentions(game, { type: 'zone', id: 9 }, 'arrivals').total, 2)
  assert.equal(intentions(game, { type: 'zone', id: 8 }, 'departures').total, 2)
})
