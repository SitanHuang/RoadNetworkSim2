import test from 'node:test'
import assert from 'node:assert/strict'
import { preset } from '../src/presets/index.ts'
import { grid, location, sample } from '../src/terrain/model.ts'
import { Game } from '../src/city/game.ts'

const anchors = { sf: [37.775, -122.442], vegas: [36.124, -115.17], capital: [39.94, 116.39] }
for (const id of ['sf', 'vegas', 'capital'] as const) {
  test(id + ' has offline terrain with a blank counterpart and a connected starter network', () => {
    const c = preset(id),
      empty = preset(id, true)
    assert.ok(c.terrain?.location)
    assert.deepEqual(c.terrain, empty.terrain)
    assert.equal(empty.nodes.length + empty.roads.length + empty.zones.length, 0)
    const middle = location(c.terrain, { x: 0, y: 0 })!
    assert.ok(Math.abs(middle.lat - anchors[id][0]) < 0.0002)
    assert.ok(Math.abs(middle.lon - anchors[id][1]) < 0.0002)
    const { heights, water } = grid(c.terrain)
    assert.ok(water.some(Boolean))
    assert.ok(heights.every(Number.isFinite))
    const gateways = c.nodes.filter((n) => n.gateway)
    assert.ok(gateways.length >= 2)
    assert.ok(
      gateways.every((n) => !sample(c.terrain, n)?.water),
      id + ' water gate',
    )
    const game = new Game(c)
    for (const edge of game.sim.graph.edges.values()) {
      assert.ok(edge.length >= 30, edge.road.name + ' has a short junction approach')
      assert.ok(
        !edge.profile?.water || edge.road.bridge,
        edge.road.name + ' crosses water at grade',
      )
    }
    for (const z of c.zones) {
      assert.ok(game.sim.demand.gates.get(z.id)!.length, z.name + ' is disconnected')
      assert.ok(game.access.get(z.id)! > 0, z.name + ' has no access')
    }
    for (const a of gateways)
      for (const b of gateways)
        if (a !== b)
          assert.ok(game.sim.graph.route(a.id, b.id), a.gateway!.name + ' to ' + b.gateway!.name)
    const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
    assert.deepEqual(loaded.city.terrain, c.terrain)
    assert.equal(loaded.city.roads.length, c.roads.length)
  })
}
