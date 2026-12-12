import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import type { Trip } from '../src/core/demand.ts'
import { service } from '../src/transit/model.ts'
import type { Mode } from '../src/transit/model.ts'
import { planJourney } from '../src/transit/planner.ts'

function ring(mode: Mode = 'metro', branch = false) {
  const city = emptyCity('Ring')
  const xy = [
    [0, 0],
    [1200, 0],
    [1800, 1040],
    [1200, 2080],
    [0, 2080],
    [-600, 1040],
    [1200, -3000],
  ]
  for (const [x, y] of xy)
    city.nodes.push({
      id: city.next++,
      x,
      y,
      control: 'free',
      cycle: 60,
      split: 0.5,
      offset: 0,
      banned: [],
    })
  for (let i = 0; i < 6; i++) {
    const a = city.nodes[i],
      b = city.nodes[(i + 1) % 6]
    city.roads.push({
      id: city.next++,
      a: a.id,
      b: b.id,
      points: [a, b],
      name: 'Loop',
      kind: 'avenue',
      lanes: 2,
      speed: 50,
      oneWay: false,
      bridge: false,
      closed: false,
    })
  }
  const stops = city.nodes.map(({ x, y }, i) => ({
    id: city.next++,
    x,
    y,
    name: 'ABCDEFG'[i],
    parking: 0,
  }))
  const ids = stops.slice(0, 6).map((s) => s.id)
  const loop = service(city.next++, 'Ring', mode, ids)
  loop.loop = true
  loop.headway = 90
  loop.first = 0
  const lines = [loop]
  if (branch) {
    const express = service(city.next++, 'Airport', 'rail', [ids[1], stops[6].id])
    express.first = 0
    express.headway = 120
    lines.push(express)
  }
  city.transit = { lines, stops }
  return { game: new Game(city, 0), loop, ids }
}
const random = { state: 0, draw: () => 0 }
const trip = (origin: number, target: number, start: number): Trip => ({
  source: -origin,
  destination: -target,
  origin,
  target,
  start,
  purpose: 'Flight',
})

test('loop routing includes the closing section in both directions with one boarding', () => {
  for (const mode of ['metro', 'rail', 'bus'] as const) {
    const { game, loop, ids } = ring(mode)
    const { network, state } = game.sim.transit
    for (const direction of [1, -1]) {
      const p = network.patterns.get(loop.id * direction)!
      const cycle = [...ids, ids[0]]
      assert.deepEqual(p.stops, direction === 1 ? cycle : cycle.reverse())
      assert.equal(p.duration.length, ids.length)
      const [a, b] = direction === 1 ? [6, 2] : [2, 6]
      const choice = planJourney(network, state, {}, trip(a, b, p.offsets[5] - 1))!
      assert.equal(choice.legs.length, 1)
      assert.deepEqual(choice.legs[0], {
        line: loop.id,
        from: ids[a - 1],
        to: ids[b - 1],
        direction,
        walk: 0,
      })
    }
    assert.equal(network.serves.get(ids[0])!.length, 2)
  }
})

test('a passenger stays on the same train across the first station, saves, then changes lines', () => {
  const { game, loop } = ring('metro', true)
  const sim = game.sim.transit
  const p = sim.network.patterns.get(loop.id)!
  const start = Math.floor(p.offsets[5]) - 10
  for (let t = 0; t < start; t++) sim.step(t, [])
  assert.deepEqual(sim.assign([trip(6, 7, start)], random), [])
  const find = () => sim.state.runs.find((r) => r.riders.length)
  let t = start
  for (; !find() && t < start + 250; t++) sim.step(t, [])
  const run = find()!
  assert.equal(run.direction, 1)
  assert.equal(run.index, 5)
  for (; find()?.index === 5 && t < start + 500; t++) sim.step(t, [])
  assert.equal(find()?.id, run.id)
  assert.equal(find()?.index, 0)
  assert.equal(sim.state.totals.transfers, 0)
  const restored = Game.load(JSON.parse(JSON.stringify(game.save()))).sim.transit
  for (; t < start + 1100; t++) {
    sim.step(t, [])
    restored.step(t, [])
  }
  assert.deepEqual(restored.state, sim.state)
  assert.equal(sim.state.totals.completed, 1)
  assert.equal(sim.state.totals.transfers, 1)
  assert.equal(sim.state.counts[loop.id].boarded, 1)
})

test('loop buses reuse road agents by run and carry the last passengers past close of service', () => {
  const { game, loop } = ring('bus')
  game.edit((city) => {
    city.transit!.lines[0].last = 60
  })
  const sim = game.sim.transit
  const p = sim.network.patterns.get(loop.id)!
  const start = Math.floor(p.offsets[5]) - 10
  const road: Trip[] = []
  const calls: Trip[] = []
  for (let t = 0; t < 1200; t++) {
    if (t === start) assert.deepEqual(sim.assign([trip(6, 2, start)], random), [])
    for (let i = road.length - 1; i >= 0; i--)
      if (t >= road[i].start + 88) sim.finish(road.splice(i, 1)[0], t, true)
    const pending: Trip[] = []
    sim.step(t, pending)
    calls.push(...pending)
    road.push(...pending)
  }
  const forward = calls.filter((call) => call.busRun === calls[0].busRun)
  assert.deepEqual(
    forward.map((t) => t.target),
    [2, 3, 4, 5, 6, 1, 2],
  )
  assert.equal(sim.state.totals.completed, 1)
  assert.equal(sim.state.totals.lost, 0)
  assert.equal(sim.state.counts[loop.id].departures, 2)
  assert.equal(sim.state.runs.length, 0)
})

test('a loop keeps a bounded fleet through repeated circuits and opening it cancels affected trips', () => {
  const { game, loop } = ring()
  const sim = game.sim.transit
  const p = sim.network.patterns.get(loop.id)!
  for (let t = 0; t < 7200; t++) sim.step(t, [])
  const slots = Math.ceil(p.offsets.at(-1)! / loop.headway)
  assert.equal(sim.state.runs.filter((r) => r.direction === 1).length, slots)
  assert.ok(sim.state.runs.some((r) => r.id === 1))
  assert.deepEqual(sim.assign([trip(6, 2, 7200)], random), [])
  game.edit((city) => {
    city.transit!.lines[0].loop = false
  })
  assert.equal(sim.state.totals.lost, 1)
  assert.equal(sim.state.runs.length, 0)
})

test('residential access includes the through ride and scheduled dwell independent of the first stop', () => {
  const { game, loop } = ring()
  let home = 0
  game.edit((city) => {
    for (const road of city.roads) road.closed = true
    for (const [index, use] of [
      [5, 'housing'],
      [1, 'office'],
    ] as const) {
      const { x, y } = city.nodes[index]
      const id = city.next++
      if (use === 'housing') home = id
      city.zones.push({
        id,
        use,
        name: use,
        capacity: 500,
        occupied: 300,
        polygon: [
          { x: x - 15, y: y - 15 },
          { x: x + 15, y: y - 15 },
          { x: x + 15, y: y + 15 },
          { x: x - 15, y: y + 15 },
        ],
      })
    }
  })
  const { offsets, duration } = game.sim.transit.network.patterns.get(loop.id)!
  const cost = offsets[6] - offsets[5] + duration[0] + 0.9 * loop.headway
  const score = game.access.get(home)!
  assert.ok(Math.abs(score - Math.exp(-cost / 1200)) < 1e-8)
  game.edit((city) => {
    const stops = city.transit!.lines[0].stops
    stops.push(...stops.splice(0, 3))
  })
  assert.ok(Math.abs(game.access.get(home)! - score) < 1e-8)
})
