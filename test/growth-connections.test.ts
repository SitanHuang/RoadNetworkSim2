import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { accessibility } from '../src/city/access.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

test('district access details explain the score without changing it or running another route search', () => {
  const city = corridor()
  const [home, work] = city.zones
  city.zones.push({ ...work, id: city.next++, use: 'retail', occupied: 100 })
  city.zones.push({
    ...work,
    id: city.next++,
    use: 'retail',
    occupied: 1000,
    polygon: home.polygon,
  })
  const game = new Game(city)
  const group = game.connections.get(home.id)!
  assert.deepEqual(
    group.map((d) => d.group),
    ['Work', 'Shopping'],
  )
  assert.equal(group[0].destination, work.id)
  assert.equal(group[0].mode, 'Car')
  assert.equal(group[0].cost, 123)
  assert.equal(group[1].destination, city.zones[3].id)
  assert.equal(group[1].penalty, 0)
  const score = group.reduce((s, d) => s + d.share * Math.exp(-d.cost / 1200), 0) / (0.52 + 0.27)
  assert.equal(game.access.get(home.id), score)
  assert.deepEqual(game.access, accessibility(city, game.sim))
  assert.equal(game.connections.get(work.id)![0].group, 'Residents')
})

test('a parking change can switch to walking and a severed route has no winning district', () => {
  const city = corridor()
  const [home, work] = city.zones
  city.walk = { enabled: true, paths: [] }
  work.parkingSeconds = 4000
  const game = new Game(city)
  const chosen = () => game.connections.get(home.id)![0]
  assert.equal(chosen().mode, 'Walk')
  game.edit((c) => {
    c.walk!.enabled = false
    c.roads[1].closed = true
  })
  assert.equal(chosen().destination, undefined)
  assert.equal(chosen().cost, Infinity)
  assert.equal(chosen().mode, undefined)
  assert.equal(game.access.get(home.id), 0)
})

test('gateway details survive frame updates and can be reconstructed from a save', () => {
  const city = corridor()
  city.nodes[3].gateway = { name: 'West', outbound: 900, inbound: 0, through: 0 }
  const game = new Game(city)
  const other = new Game(corridor())
  assert.equal(game.connections.get(8)![0].destination, -4)
  applyFrame(other, structuredClone(new FrameWriter().write(game)))
  assert.deepEqual(other.connections, game.connections)
  const data = JSON.parse(JSON.stringify(game.save()))
  assert.ok(!('connections' in data))
  assert.deepEqual(Game.load(data).connections, game.connections)
})
