import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { streetLots } from '../src/core/frontage.ts'
import { addRoad, changeRoadLevel, moveNode } from '../src/core/network.ts'
import { emptyCity } from '../src/core/model.ts'
import { district, frontage } from '../src/city/growth.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'

function sample() {
  const city = emptyCity()
  for (const y of [0, 40, 1200]) {
    const [road] = addRoad(
      city,
      [
        { x: 0, y },
        { x: 200, y },
      ],
      'street',
    )
    frontage(city, road, y === 1200 ? 'retail' : 'housing', 1, 1)
  }
  return new Game(city)
}

test('edited lots and driveways agree with a full layout rebuild after nearby and distant edits', () => {
  const game = sample()
  const { city } = game
  const far = city.zones[2].id
  const lot = game.sim.demand.lots.get(far)![0]
  assert.ok(lot)
  for (const change of [
    (c: typeof city) => {
      c.roads[1].lanes = 4
    },
    (c: typeof city) => {
      c.roads[0].oneWay = true
    },
    (c: typeof city) => {
      c.roads[0].closed = true
    },
    (c: typeof city) => {
      moveNode(c, c.roads[1].a, { x: 0, y: 100 })
    },
    (c: typeof city) => {
      changeRoadLevel(c, c.roads[1], 1)
    },
    (c: typeof city) => {
      c.zones[0].use = 'industry'
    },
  ]) {
    game.edit(change)
    const expected = streetLots(game.city)
    assert.deepEqual(game.sim.demand.lots, expected.lots)
    assert.deepEqual(game.sim.demand.driveways, expected.access)
    assert.equal(game.sim.demand.lots.get(far)![0], lot)
  }
})

test('a worker frame supplies access before a display read and a local read computes it once', (t) => {
  const game = sample()
  const refresh = t.mock.method(game, 'refreshAccess')
  game.edit((c) => {
    c.roads[0].speed = 30
  })
  assert.equal(refresh.mock.callCount(), 0)
  const worker = new Game(structuredClone(game.city))
  applyFrame(game, FrameWriter.afterEdit().write(worker))
  assert.deepEqual(game.access, worker.access)
  assert.equal(refresh.mock.callCount(), 0)
  game.undo()
  assert.deepEqual(game.connections, new Game(structuredClone(game.city)).connections)
  assert.equal(refresh.mock.callCount(), 1)
  void game.access
  assert.equal(refresh.mock.callCount(), 1)
})

test('unchanged road profiles survive lane edits but speed changes rebuild directional travel times', () => {
  const city = emptyCity()
  const [r] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 100, y: 30 },
      { x: 200, y: 0 },
    ],
    'street',
  )
  const game = new Game(city)
  const edge = () => game.sim.graph.edges.get(r.id)!
  const alignment = edge().alignment
  assert.ok(alignment)
  game.edit((c) => c.roads[0].lanes++)
  assert.equal(edge().alignment, alignment)
  game.edit((c) => (c.roads[0].speed = 75))
  assert.notEqual(edge().alignment, alignment)
  assert.equal(edge().seconds, new Game(game.city).sim.graph.edges.get(r.id)!.seconds)
})

test('deleting a distant zone cannot change priority between overlapping local zones on reload', () => {
  const city = emptyCity()
  addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 500, y: 0 },
    ],
    'street',
  )
  function rectangle(x: number, y: number, width: number) {
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + 40 },
      { x, y: y + 40 },
    ]
  }
  district(city, rectangle(100, -1000, 10), 'housing', 1)
  district(city, rectangle(300, 10, 200), 'industry', 1)
  district(city, rectangle(100, 10, 400), 'retail', 1)
  const game = new Game(city)
  game.edit((c) => c.zones.shift())
  const fresh = streetLots(game.city)
  assert.deepEqual(game.sim.demand.lots, fresh.lots)
  assert.deepEqual(game.sim.demand.driveways, fresh.access)
})
