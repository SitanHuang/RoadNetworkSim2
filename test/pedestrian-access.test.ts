import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { WalkNetwork } from '../src/walk/network.ts'
import { applyRoadEdit, exceptions } from '../src/city/road-corridors.ts'

const start = { x: 100, y: 5 },
  end = { x: 700, y: 5 }
function block() {
  const city = emptyCity()
  const [road] = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 800, y: 0 },
    ],
    'street',
  )
  return { city, road }
}
test('automatic sidewalks respond to speed and class, with explicit access overrides', () => {
  const { city, road } = block()
  const canWalk = () => !!new WalkNetwork(city).route(start, end, 900)
  road.speed = 80
  assert.ok(canWalk())
  road.speed = 81
  assert.ok(!canWalk())
  road.pedestrians = 'allow'
  assert.ok(canWalk())
  road.pedestrians = 'auto'
  road.speed = 40
  road.kind = 'highway'
  assert.ok(!canWalk())
  road.kind = 'ramp'
  assert.ok(!canWalk())
  road.kind = 'street'
  road.pedestrians = 'block'
  assert.ok(!canWalk())
  assert.equal(new WalkNetwork(city).distancesTo([end], 900)(start), Infinity)
})
test('blocked surface roads prevent direct station access across them while a footbridge still connects', () => {
  const { city, road } = block()
  road.pedestrians = 'block'
  const a = { x: 200, y: -20 },
    b = { x: 200, y: 20 }
  assert.equal(new WalkNetwork(city).route(a, b, 200), undefined)
  city.walk = {
    enabled: true,
    paths: [{ name: 'Bridge', id: city.next++, points: [a, b], bridge: true }],
  }
  assert.equal(new WalkNetwork(city).route(a, b, 200)?.metres, 40)
})
test('corridor walking rules preserve local overrides and can be reset to automatic', () => {
  const { city, road } = block()
  const ids = new Set([road.id])
  applyRoadEdit(city, ids, { pedestrians: 'block' }, { name: 'Bypass', keep: false })
  const group = city.corridors![0]
  road.pedestrians = 'allow'
  assert.deepEqual(exceptions(road, group), ['pedestrians'])
  applyRoadEdit(city, ids, { pedestrians: 'auto' }, { name: 'Bypass', id: group.id, keep: true })
  assert.equal(road.pedestrians, 'allow')
  applyRoadEdit(city, ids, city.corridors![0].defaults)
  assert.equal(road.pedestrians, 'auto')
})

test('a driveway on a restricted street connects to a separate path on its side', () => {
  const { city, road } = block()
  road.pedestrians = 'block'
  city.walk = {
    enabled: true,
    paths: [
      {
        id: city.next++,
        name: 'Path',
        points: [
          { x: 100, y: 9 },
          { x: 700, y: 9 },
        ],
        bridge: false,
      },
    ],
  }
  const foot = new WalkNetwork(city)
  const door = foot.doorway({ edge: road.id, x: 100 })!
  assert.equal(foot.route(door, { x: 700, y: 9 }, 800)?.metres, 604)
  assert.equal(foot.route(door, { x: 700, y: -9 }, 800), undefined)
})

test('a parallel street offers a detour without restoring a blocked sidewalk', () => {
  const { city, road } = block()
  road.pedestrians = 'block'
  addRoad(
    city,
    [
      { x: 0, y: 60 },
      { x: 800, y: 60 },
    ],
    'street',
  )
  const foot = new WalkNetwork(city)
  const target = { x: 200, y: 5 }
  const walk = foot.route(start, target, 400)!
  assert.ok(walk.metres > 100)
  assert.equal(foot.distancesTo([target], 400)(start), walk.metres)
})
