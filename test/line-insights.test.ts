import test from 'node:test'
import assert from 'node:assert/strict'
import { Random } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { Game } from '../src/city/game.ts'
import { service } from '../src/transit/model.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { corridor } from './fixture.ts'

function parallel() {
  const city = corridor()
  const stops = [0, 1200].map((x) => ({
    id: city.next++,
    x,
    y: 0,
    name: 'Station ' + x,
    parking: 0,
  }))
  const ids = stops.map((s) => s.id)
  const lines = [service(city.next++, 'A', 'metro', ids), service(city.next++, 'B', 'metro', ids)]
  lines[0].headway = 90
  lines[1].headway = 420
  city.transit = { stops, lines }
  return city
}

const requests = Array.from({ length: 100 }, () => ({
  source: -1,
  destination: -4,
  origin: 1,
  target: 4,
  purpose: 'Work',
  start: 7 * 3600,
}))

test('route competition and mode choice are counted separately, without drawing extra random numbers', () => {
  const city = parallel()
  const transit = new TransitSystem(city, new Graph(city))
  const road = transit.assign(requests, new Random(551))
  const [a, b] = city.transit!.lines
  const data = transit.frame().survey!
  assert.equal(data.requests, 100)
  assert.equal(data.lines[a.id].examined, 100)
  assert.equal(data.lines[a.id].best, 100)
  assert.equal(data.lines[a.id].chosen, 100 - road.length)
  assert.equal(data.lines[a.id].paired, 100)
  assert.equal(data.lines[b.id].examined, 100)
  assert.equal(data.lines[b.id].best, 0)
  assert.equal(data.lines[b.id].other[a.id], 100)
  assert.ok(road.length > 0 && road.length < 100)
})

test('observations survive a save and restart from zero after a network edit', () => {
  const game = new Game(parallel())
  const transit = game.sim.transit
  transit.assign(requests, new Random(166))
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(saved.sim.transit.frame().survey, transit.frame().survey)
  saved.edit((c) => {
    c.transit!.lines[0].headway = 360
  })
  assert.equal(saved.sim.transit.frame().survey!.requests, 0)
})

test('the hourly bus route refresh and a reload retain the player’s choice sample', () => {
  const city = parallel()
  city.transit!.lines[1].mode = 'bus'
  const game = new Game(city)
  const transit = game.sim.transit
  transit.step(7 * 3600, [])
  transit.assign(requests, new Random(120))
  transit.step(8 * 3600, [])
  assert.equal(transit.frame().survey!.requests, requests.length)
  const resumed = Game.load(structuredClone(game.save()))
  resumed.sim.transit.step(8 * 3600 + 1, [])
  assert.equal(resumed.sim.transit.frame().survey!.requests, requests.length)
})
