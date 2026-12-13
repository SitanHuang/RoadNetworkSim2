import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { City, Point, Road, Zone } from '../src/core/model.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad, moveNode, removeRoad, reverseRoad } from '../src/core/network.ts'

const p = (x: number, y: number): Point => ({ x, y })
const len = (pts: Point[]) =>
  pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0)
const node = (city: City, id: number) => city.nodes.find((n) => n.id === id)!
const degree = (city: City, id: number) => city.roads.filter((r) => r.a === id || r.b === id).length
const zone = (id: number, polygon: Point[], frontage: number): Zone => ({
  id,
  name: '',
  use: 'housing',
  polygon,
  capacity: 10,
  occupied: 0,
  frontage,
})

function check(city: City) {
  const ids = [...city.nodes, ...city.roads, ...city.zones].map((x) => x.id)
  assert.equal(new Set(ids).size, ids.length, 'ids are unique')
  for (const r of city.roads) {
    const a = node(city, r.a),
      b = node(city, r.b)
    assert.ok(a && b, `road ${r.id} has both nodes`)
    assert.notEqual(r.a, r.b)
    assert.deepEqual(r.points[0], { x: a.x, y: a.y })
    assert.deepEqual(r.points[r.points.length - 1], { x: b.x, y: b.y })
    assert.ok(len(r.points) >= 6, `road ${r.id} is at least 6 m`)
  }
  for (const n of city.nodes) assert.ok(degree(city, n.id) > 0, `node ${n.id} is not orphaned`)
}

function base() {
  const city = emptyCity()
  const [a] = addRoad(city, [p(0, 0), p(100, 0)], 'street')
  return { city, a }
}

test('adds a single road with class defaults', () => {
  const city = emptyCity()
  const roads = addRoad(city, [p(0, 0), p(50, 0), p(100, 10)], 'avenue')
  assert.equal(roads.length, 1)
  const [r] = roads
  assert.equal(city.roads.length, 1)
  assert.equal(city.nodes.length, 2)
  assert.equal(r.kind, 'avenue')
  assert.equal(r.lanes, 2)
  assert.equal(r.speed, 60)
  assert.equal(r.oneWay, false)
  assert.equal(r.bridge, false)
  assert.equal(r.closed, false)
  assert.deepEqual(r.points, [p(0, 0), p(50, 0), p(100, 10)])
  assert.deepEqual([node(city, r.a).x, node(city, r.b).x], [0, 100])
  check(city)
})

test('applies options', () => {
  const city = emptyCity()
  const [r] = addRoad(city, [p(0, 0), p(80, 0)], 'ramp', {
    name: 'Exit 4',
    lanes: 2,
    speed: 70,
    oneWay: false,
    bridge: true,
  })
  assert.deepEqual([r.name, r.lanes, r.speed, r.oneWay, r.bridge], ['Exit 4', 2, 70, false, true])
})

test('rejects invalid drawings', () => {
  const city = emptyCity()
  assert.throws(() => addRoad(city, [p(0, 0)], 'street'), /two/)
  assert.throws(() => addRoad(city, [p(0, 0), p(0, 0)], 'street'), /two/)
  assert.throws(() => addRoad(city, [p(0, 0), p(3, 0)], 'street'), /6 m/)
  assert.throws(
    () => addRoad(city, [p(0, 0), p(50, 0), p(50, 50), p(25, -25)], 'street'),
    /cross itself/,
  )
})

test('snaps an endpoint to a node within 1 m', () => {
  const { city, a } = base()
  const [b] = addRoad(city, [p(100.5, 0.5), p(100, 80)], 'street')
  assert.equal(b.a, a.b)
  assert.deepEqual(b.points[0], p(100, 0))
  assert.equal(city.nodes.length, 3)
  check(city)
})

test('splits a road for a T connection and keeps its geometry', () => {
  const { city, a } = base()
  const made = addRoad(city, [p(40, 0.6), p(40, 50)], 'street')
  assert.equal(made.length, 1)
  assert.equal(city.roads.length, 3)
  assert.deepEqual(a.points, [p(0, 0), p(40, 0)])
  const rest = city.roads.find((r) => r !== a && r !== made[0])!
  assert.deepEqual(rest.points, [p(40, 0), p(100, 0)])
  assert.equal(made[0].a, a.b)
  assert.equal(degree(city, a.b), 3)
  check(city)
})

test('splits both roads at a crossing', () => {
  const { city } = base()
  const made = addRoad(city, [p(50, -50), p(50, 50)], 'street')
  assert.equal(made.length, 2)
  assert.equal(city.roads.length, 4)
  assert.equal(city.nodes.length, 5)
  const mid = made[0].b
  assert.deepEqual([node(city, mid).x, node(city, mid).y], [50, 0])
  assert.equal(degree(city, mid), 4)
  check(city)
})

test('handles multiple crossings', () => {
  const city = emptyCity()
  addRoad(city, [p(0, 0), p(100, 0)], 'street')
  addRoad(city, [p(0, 30), p(100, 30)], 'street')
  const made = addRoad(city, [p(50, -20), p(50, 50)], 'avenue')
  assert.deepEqual(
    made.map((r) => len(r.points)),
    [20, 30, 20],
  )
  assert.equal(city.roads.length, 7)
  check(city)
})

test('bridges skip internal crossings on either side', () => {
  const { city } = base()
  assert.equal(addRoad(city, [p(50, -50), p(50, 50)], 'street', { bridge: true }).length, 1)
  assert.equal(city.roads.length, 2)
  const other = emptyCity()
  addRoad(other, [p(0, 0), p(100, 0)], 'highway', { bridge: true })
  assert.equal(addRoad(other, [p(50, -50), p(50, 50)], 'street').length, 1)
  assert.equal(other.roads.length, 2)
})

test('bridge endpoints still connect to roads at any level', () => {
  const { city } = base()
  addRoad(city, [p(50, 0.5), p(50, 60)], 'ramp', { bridge: true })
  assert.equal(city.roads.length, 3)
  check(city)
  const other = emptyCity()
  addRoad(other, [p(0, 0), p(100, 0)], 'highway', { bridge: true })
  addRoad(other, [p(50, 60), p(50, 0.4)], 'ramp')
  assert.equal(other.roads.length, 3)
  check(other)
})

test('trims a short overshoot past a road into a T connection', () => {
  const { city } = base()
  const made = addRoad(city, [p(50, 50), p(50, -3)], 'street')
  assert.equal(made.length, 1)
  assert.deepEqual(made[0].points[1], p(50, 0))
  assert.equal(city.roads.length, 3)
  check(city)
})

test('uses an existing node instead of leaving a sliver', () => {
  const { city, a } = base()
  const made = addRoad(city, [p(97, -40), p(97, 40)], 'street')
  assert.equal(made.length, 2)
  assert.equal(city.roads.length, 3)
  assert.equal(made[0].b, a.b)
  assert.equal(degree(city, a.b), 3)
  check(city)
})

test('rejects junctions closer than 6 m', () => {
  const city = emptyCity()
  addRoad(city, [p(0, 0), p(100, 0)], 'street')
  addRoad(city, [p(0, 4), p(100, 4)], 'street')
  assert.throws(() => addRoad(city, [p(50, -20), p(50, 20)], 'street'), /6 m apart/)
})

test('rejects duplicate and overlaid roads', () => {
  const { city } = base()
  assert.throws(() => addRoad(city, [p(0, 0), p(100, 0)], 'street'), /overlap/)
  assert.throws(() => addRoad(city, [p(50, 0), p(150, 0)], 'street'), /overlap/)
})

test('closed loops become two segments', () => {
  const city = emptyCity()
  const made = addRoad(city, [p(0, 0), p(100, 0), p(100, 100), p(0, 100), p(0, 0.5)], 'street')
  assert.equal(made.length, 2)
  assert.equal(city.nodes.length, 2)
  assert.deepEqual([made[0].a, made[0].b], [made[1].b, made[1].a])
  check(city)
})

test('builds a grid with shared junctions', () => {
  const city = emptyCity()
  for (const y of [0, 50, 100]) addRoad(city, [p(0, y), p(100, y)], 'street')
  for (const x of [0, 50, 100]) addRoad(city, [p(x, 0), p(x, 100)], 'street')
  assert.equal(city.nodes.length, 9)
  assert.equal(city.roads.length, 12)
  check(city)
})

test('updates turn bans and priority on split roads', () => {
  const { city, a } = base()
  const c = addRoad(city, [p(100, 0), p(100, 100)], 'street')[0]
  const start = node(city, a.a),
    end = node(city, a.b)
  end.banned = [[a.id, c.id]]
  end.priority = a.id
  start.priority = a.id
  addRoad(city, [p(50, -50), p(50, 50)], 'street')
  const far = city.roads.find((r) => r.b === end.id && r.id !== a.id)!
  assert.notEqual(far.id, a.id)
  assert.deepEqual(end.banned, [[far.id, c.id]])
  assert.equal(end.priority, far.id)
  assert.equal(start.priority, a.id)
  assert.equal(a.a, start.id)
})

test('reassigns frontage to the nearest piece', () => {
  const { city, a } = base()
  city.zones.push(zone(city.next++, [p(80, 5), p(90, 5), p(90, 15), p(80, 15)], a.id))
  city.zones.push(zone(city.next++, [p(10, 5), p(20, 5), p(20, 15), p(10, 15)], a.id))
  addRoad(city, [p(50, -50), p(50, 50)], 'street')
  const far = city.roads.find(
    (r) => r.points[0].x === 50 && r.points[0].y === 0 && r.points[1].x === 100,
  )!
  assert.equal(city.zones[0].frontage, far.id)
  assert.equal(city.zones[1].frontage, a.id)
})

test('removeRoad cleans nodes, bans, priority and frontage', () => {
  const { city, a } = base()
  const c = addRoad(city, [p(100, 0), p(100, 100)], 'street')[0]
  const end = node(city, a.b)
  end.banned = [
    [a.id, c.id],
    [c.id, c.id],
  ]
  end.priority = a.id
  city.zones.push(zone(city.next++, [p(10, 5), p(20, 5), p(20, 15)], a.id))
  removeRoad(city, a.id)
  assert.deepEqual(city.roads, [c])
  assert.equal(city.nodes.length, 2)
  assert.deepEqual(end.banned, [[c.id, c.id]])
  assert.equal(end.priority, undefined)
  assert.equal(city.zones[0].frontage, undefined)
  assert.throws(() => removeRoad(city, a.id), /no longer exists/)
  check(city)
})

test('moveNode deforms connected roads and keeps far ends fixed', () => {
  const city = emptyCity()
  const [a] = addRoad(city, [p(0, 0), p(50, 0), p(100, 0)], 'street')
  const [c] = addRoad(city, [p(100, 0), p(100, 100)], 'street')
  moveNode(city, a.b, p(100, 20))
  assert.deepEqual(a.points, [p(0, 0), p(50, 10), p(100, 20)])
  assert.deepEqual(c.points, [p(100, 20), p(100, 100)])
  assert.deepEqual([node(city, a.b).x, node(city, a.b).y], [100, 20])
  check(city)
  assert.throws(() => moveNode(structuredClone(city), a.b, p(100, 97)), /6 m/)
  assert.throws(() => moveNode(structuredClone(city), a.b, p(0, 0.5)), /on top/)
  assert.throws(() => moveNode(city, 999, p(0, 0)), /no longer exists/)
})

test('reverseRoad swaps ends and points', () => {
  const road = { a: 1, b: 2, points: [p(0, 0), p(5, 5), p(10, 0)] } as Road
  reverseRoad(road)
  assert.deepEqual([road.a, road.b], [2, 1])
  assert.deepEqual(road.points, [p(10, 0), p(5, 5), p(0, 0)])
})

// Four survey points along one radial road in Motor suburbs, layout 54989.
// The first and last segments are parallel up to floating point roundoff.
const radial = [
  p(-1058.584994316238, 1136.312813361044),
  p(-1198.3209401210213, 1286.309031480177),
  p(-1338.0568859258049, 1436.3052495993104),
  p(-1477.7928317305884, 1586.3014677184437),
]

test('a straight radial road does not cross itself between survey points', () => {
  const city = emptyCity()
  addRoad(city, radial, 'street')
  assert.equal(city.roads.length, 1)
  check(city)
})

test('two disjoint pieces of a radial road retain the gap between them', () => {
  const city = emptyCity()
  addRoad(city, radial.slice(0, 2), 'street')
  addRoad(city, radial.slice(2), 'street')
  assert.equal(city.nodes.length, 4)
  assert.equal(city.roads.length, 2)
  check(city)
})

// A new street in mill town 73 approaches the far end of an existing road.
// The two parameters estimated from the cross products place the intersection
// at 95.65% of the extension and 100% of the original, over six metres apart.
test('a nearly collinear extension meets the existing street only at the shared end', () => {
  const city = emptyCity()
  const shared = p(1395.365175667298, -884.7341015156817)
  const [first] = addRoad(city, [p(1101.335175667298, -854.8050294590794), shared], 'street')
  const [next] = addRoad(city, [p(1540.6146471618654, -899.5189258483836), shared], 'street')
  assert.equal(next.b, first.b)
  assert.equal(city.nodes.length, 3)
  assert.equal(city.roads.length, 2)
  check(city)
})

test('disagreeing intersection projections do not join streets on opposite sides of a gap', () => {
  const city = emptyCity()
  addRoad(
    city,
    [p(1101.335175667298, -854.8050294590794), p(1389.190545667298, -884.105591002493)],
    'street',
  )
  addRoad(
    city,
    [p(1540.6146471618654, -899.5189258483836), p(1395.365175667298, -884.7341015156817)],
    'street',
  )
  assert.equal(city.nodes.length, 4)
  assert.equal(city.roads.length, 2)
  check(city)
})
