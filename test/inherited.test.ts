import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { area, inside } from '../src/core/geometry.ts'
import { dryConnection, sample } from '../src/terrain/model.ts'
import { inheritedScenario, origins } from '../src/inherited/index.ts'
import { inheritance } from '../src/ui/inherited/index.ts'

for (const kind of Object.keys(origins)) {
  test(kind + ' layouts are reproducible, with different networks for other survey numbers', () => {
    const generate = (n: number) => inheritedScenario('inherit-' + kind + '-' + n)
    assert.deepEqual(generate(88), generate(88))
    const sizes = new Set<number>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 54989]) {
      const { city } = generate(seed)
      sizes.add(city.roads.length)
      for (const z of city.zones) {
        assert.ok(area(z.polygon) > 1500, z.name)
        assert.ok(
          z.polygon.every((p) => !sample(city.terrain, p)?.water),
          z.name,
        )
        assert.ok(
          city.nodes.every((n) => !inside(z.polygon, n)),
          z.name + ' crosses a street',
        )
      }
      for (const road of city.roads) {
        if (!road.bridge)
          assert.ok(
            road.points.slice(1).every((p, i) => dryConnection(city.terrain, road.points[i], p)),
            road.name,
          )
      }
    }
    assert.ok(sizes.size >= 3)
  })
  test(kind + ' has reachable jobs, homes and external roads on opening and after reload', () => {
    const { city } = inheritedScenario('inherit-' + kind + '-73')
    const game = new Game(city)
    const gates = city.nodes.filter((n) => n.gateway)
    assert.ok(gates.length >= 2)
    for (const n of city.nodes) {
      const gate = gates.find((g) => g !== n)!
      assert.ok(game.sim.graph.route(gate.id, n.id), n.id + ' cannot be reached')
      assert.ok(game.sim.graph.route(n.id, gate.id), n.id + ' has no exit')
    }
    assert.ok(city.zones.some((z) => z.use === 'housing'))
    assert.ok(city.zones.some((z) => z.use === 'industry'))
    assert.ok(city.zones.some((z) => z.use === 'office'))
    for (const z of city.zones) {
      assert.ok(game.sim.demand.gates.get(z.id)?.length, z.name + ' has no entrance')
      assert.ok(game.access.get(z.id)! > 0, z.name + ' is isolated')
    }
    const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
    assert.equal(restored.city.roads.length, city.roads.length)
    assert.deepEqual(restored.city.districts, city.districts)
  })
}
test('a generated preview starts the same city and can be reopened from a survey number', () => {
  const preview = inheritance('river', '004')
  const { city } = inheritedScenario('inherit-river-4')
  assert.ok(preview.includes(city.name))
  assert.match(preview, /data-action="new\/inherit-river-4"/)
  assert.match(preview, /<svg/)
  assert.match(preview, /Bridge/)
})
