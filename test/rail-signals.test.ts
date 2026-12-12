import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { service } from '../src/transit/model.ts'
import { trainCars } from '../src/transit/rail.ts'

function network(d: number, loop = false) {
  const city = emptyCity('Rail queue')
  const points = loop
    ? [
        [0, 0],
        [d, 0],
        [d, d],
        [0, d],
      ]
    : [
        [0, 0],
        [d, 0],
        [2 * d, 0],
      ]
  const stops = points.map(([x, y], i) => ({ x, y, id: i + 1, name: 'Stop ' + i, parking: 0 }))
  const line = service(
    10,
    'Central',
    'metro',
    stops.map((s) => s.id),
  )
  line.loop = loop
  line.first = 0
  line.headway = 60
  line.dwell = 120
  city.transit = { stops, lines: [line] }
  return new Game(city, 0)
}

test('a held train brakes short of the occupied platform and restarts after the leader leaves', () => {
  const game = network(350)
  const sim = game.sim.transit
  const p = sim.network.patterns.get(10)!
  let restored: Game | undefined
  const x: number[] = []
  for (let time = 0; time <= 230; time++) {
    sim.step(time, [])
    restored?.sim.transit.step(time, [])
    const runs = sim.frame().runs.filter((r) => r.direction === 1)
    const positions = runs.map((run) => trainCars(p, run, time)[2].point.x)
    for (let j = 1; j < positions.length; j++)
      assert.ok(positions[j - 1] - positions[j] >= 95, 'train overlap at ' + time)
    if (time === 120) restored = Game.load(JSON.parse(JSON.stringify(game.save())))
    const second = runs.find((r) => r.id === 3)
    if (second) x.push(trainCars(p, second, time)[2].point.x)
  }
  assert.deepEqual(restored!.sim.transit.state, sim.state)
  assert.equal(x[60], x[85])
  assert.ok(x[60] < 255)
  assert.ok(x.at(-1)! >= 350)
  for (let i = 2; i < x.length; i++) assert.ok(Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]) <= 1.01)
})

test('a short approach without room for two trains holds the follower at its origin', () => {
  const sim = network(150).sim.transit
  for (let t = 0; t < 130; t++) sim.step(t, [])
  const runs = sim.state.runs.filter((r) => r.direction === 1)
  assert.deepEqual(
    runs.map((r) => [r.index, r.status]),
    [
      [1, 'boarding'],
      [0, 'boarding'],
    ],
  )
})

test('a saturated loop retains space to circulate across repeated departures from the origin', () => {
  for (const d of [150, 500]) {
    const sim = network(d, true).sim.transit
    let first = 0
    for (let t = 0; t < 3600; t++) {
      sim.step(t, [])
      const trains = sim.state.runs.filter((r) => r.direction === 1 && r.status === 'boarding')
      assert.equal(new Set(trains.map((r) => r.index)).size, trains.length)
      if (t === 2400) first = sim.state.counts[10].departures
    }
    assert.ok(sim.state.counts[10].departures > first)
  }
})

test('editing a blocked approach keeps the follower stopped until the platform clears', () => {
  const game = network(350)
  const sim = game.sim.transit
  for (let t = 0; t <= 120; t++) sim.step(t, [])
  const waiting = sim.state.runs.find((r) => r.id === 3)!
  assert.equal(waiting.signal, 'approach')
  game.edit((city) => {
    city.transit!.stops[0].x = -500
  })
  const run = sim.state.runs.find((r) => r.id === 3)!
  assert.equal(run.until, 120)
  for (let t = 121; t <= 240; t++) sim.step(t, [])
  assert.equal(run.index, 1)
  assert.equal(run.signal, undefined)
})
