import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Game } from '../src/city/game.ts'
import { Demand, Random } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { raster } from '../src/terrain/model.ts'

test('an expressway moves its external terminals when extended without overriding a manual gate', () => {
  const city = emptyCity()
  city.boundary = 1
  const game = new Game(city)
  game.edit((c) =>
    addRoad(
      c,
      [
        { x: 0, y: 0 },
        { x: 1300, y: 0 },
      ],
      'highway',
    ),
  )
  assert.equal(game.city.nodes.filter((n) => n.gateway?.automatic).length, 2)
  game.edit((c) => {
    c.nodes[0].gateway = { name: 'Manual', inbound: 0, outbound: 10, through: 10 }
    addRoad(
      c,
      [
        { x: 1300, y: 0 },
        { x: 2500, y: 0 },
      ],
      'highway',
    )
  })
  assert.equal(game.city.nodes[0].gateway!.name, 'Manual')
  assert.equal(game.city.nodes[1].gateway, undefined)
  assert.ok(game.city.nodes[2].gateway!.through > 0)
  game.edit((c) => (c.boundary = 0))
  assert.equal(game.city.nodes.filter((n) => n.gateway).length, 1)
})

test('an open district on the opposite bank cannot use a gate across water', () => {
  const c = corridor()
  c.terrain = raster(
    { x: -100, y: -20, cols: 70, rows: 20, cell: 2 },
    new Float32Array(1400),
    Uint8Array.from({ length: 1400 }, (_, i) => Number(Math.floor(i / 70) === 12)),
  )
  assert.deepEqual(new Demand(c, new Graph(c)).gates.get(8), [])
})

test('external commuters use actual access points on the local side', () => {
  const c = corridor()
  c.zones[0].polygon = [
    { x: 90, y: 10 },
    { x: 350, y: 10 },
    { x: 350, y: 90 },
    { x: 90, y: 90 },
  ]
  c.zones = [c.zones[0]]
  c.nodes[3].gateway = { name: 'West', inbound: 600, outbound: 600, through: 0 }
  const d = new Demand(c, new Graph(c))
  const generated = d.generate(28800, 600, 1, new Random(7))
  assert.ok(generated.length > 50)
  for (const t of generated) assert.ok(t.source < 0 ? t.exit : t.entry)
})
