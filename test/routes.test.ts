import test from 'node:test'
import assert from 'node:assert/strict'
import { roadTime } from '../src/core/travel-time.ts'
import { Graph, turn, green } from '../src/core/routes.ts'
import { emptyCity } from '../src/core/model.ts'
import { Simulation } from '../src/core/simulation.ts'

function crossroads() {
  const city = emptyCity()
  city.nodes = [
    [0, 0],
    [100, 0],
    [200, 0],
    [100, 100],
    [100, -100],
  ].map(([x, y], id) => ({
    id,
    x,
    y,
    control: 'free',
    cycle: 80,
    split: 0.6,
    offset: 0,
    banned: [],
  }))
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [1, 3],
    [3, 2],
    [4, 1],
  ]) {
    city.roads.push({
      id: city.next++,
      a,
      b,
      points: [city.nodes[a], city.nodes[b]],
      name: '',
      speed: 40,
      lanes: 1,
      oneWay: true,
      closed: false,
      bridge: false,
      kind: 'street',
    })
  }
  return city
}
test('one-way links, turns and closures constrain the entire path', () => {
  const c = crossroads()
  let g = new Graph(c)
  assert.equal(g.route(2, 0), undefined)
  assert.deepEqual(g.route(0, 2), [1, 2])
  assert.equal(turn(g.edges.get(1), g.edges.get(3)), 'right')
  c.nodes[1].banned.push([1, 2])
  g = new Graph(c)
  assert.deepEqual(g.route(0, 2), [1, 3, 4])
  assert.deepEqual(g.route(4, 2), [5, 2])
  c.roads[3].closed = true
  assert.equal(new Graph(c).route(0, 2), undefined)
})
test('live delays change route choice and a mid-trip change respects approach bans', () => {
  const c = crossroads()
  const g = new Graph(c)
  g.edges.get(2).delay = 90
  assert.deepEqual(g.route(0, 2), [1, 3, 4])
  c.nodes[1].banned.push([1, 3])
  assert.deepEqual(new Graph(c).route(1, 2, 0, 1), [2])
})

test('restored delays override routes calculated before a save was loaded', () => {
  const sim = new Simulation(crossroads())
  const snapshot = sim.save()
  snapshot.traffic.find(([id]) => id === 2)![1] = 90
  assert.deepEqual(sim.graph.route(0, 2), [1, 2])
  sim.restore(snapshot)
  assert.deepEqual(sim.graph.route(0, 2), [1, 3, 4])
})

test('cost updates preserve driver preferences and the requested final approach', () => {
  const city = crossroads()
  const graph = new Graph(city)
  const direct = graph.edges.get(2)!
  const alternative = graph.edges.get(3)!
  direct.delay = 23
  graph.refresh()
  assert.deepEqual(graph.route(0, 2, 0), [1, 3, 4])
  assert.deepEqual(graph.route(0, 2, 2), [1, 2])
  assert.deepEqual(graph.route(1, 2, 0, 1, 2), [2])
  alternative.disruption = 60
  graph.refresh()
  assert.deepEqual(graph.route(0, 2, 0), [1, 2])
  assert.deepEqual(graph.route(1, 2, 1, 1, 4, 'car', 14), [3, 4])
})

test('large road and junction identifiers survive a route in either direction', () => {
  const city = crossroads()
  const road = city.roads[0]
  road.id = 2 ** 33 + 1
  road.oneWay = false
  city.nodes[0].id = road.a = 2 ** 32 + 7
  const graph = new Graph(city)
  assert.deepEqual(graph.route(road.a, road.b), [road.id])
  assert.deepEqual(graph.route(road.b, road.a), [-road.id])
  assert.deepEqual(graph.route(road.b, road.a, 1, 0, -road.id), [-road.id])
})

test('opposing signal groups alternate and respect offsets', () => {
  const c = crossroads()
  Object.assign(c.nodes[1], { control: 'signal', priority: 1, offset: 10 })
  const g = new Graph(c)
  assert.ok(green(g.edges.get(1), 10))
  assert.ok(!green(g.edges.get(5), 10))
  assert.ok(green(g.edges.get(5), 50))
  assert.ok(!green(g.edges.get(1), 50))
})

test('landmark bounds agree with reference Dijkstra after delay changes', async () => {
  const { beijing } = await import('../src/city/beijing.ts')
  const c = beijing()
  const g = new Graph(c)
  assert.ok(g.landmarkCount > 0)
  const ref = (start: number, target: number) => {
    const best = new Map()
    const queue = []
    function relax(e, cost) {
      cost += e.seconds + Math.max(0, e.delay - e.controlWait)
      if (cost < (best.get(e.id) ?? Infinity)) {
        best.set(e.id, cost)
        queue.push(e)
      }
    }
    for (const e of g.outgoing.get(start)) relax(e, 0)
    for (const e of queue) e.next.forEach((exit, i) => relax(exit, best.get(e.id) + e.penalty[i]))
    return Math.min(...g.incoming.get(target).map((e) => best.get(e.id) ?? Infinity))
  }
  for (let n = 1; n <= 80; n++) {
    const a = c.nodes[(n * 101) % c.nodes.length].id,
      b = c.nodes[(n * 67) % c.nodes.length].id
    for (const e of g.edges.values()) e.delay = Math.abs(e.id * n) % 27
    g.refresh()
    const result = g.route(a, b)
    const expected = ref(a, b)
    if (expected === Infinity) assert.equal(result, undefined)
    else {
      const cost = roadTime(g, result)
      assert.ok(Math.abs(expected - cost) < 1e-7)
    }
  }
})

test('driver routes stay within the perception budget', async () => {
  const { beijing } = await import('../src/city/beijing.ts')
  const c = beijing(),
    g = new Graph(c)
  const cost = (path: number[]) => roadTime(g, path)
  for (let n = 1; n <= 120; n++) {
    const a = c.nodes[(n * 41) % c.nodes.length].id,
      b = c.nodes[(n * 107) % c.nodes.length].id
    for (const e of g.edges.values()) e.delay = Math.abs(e.id * n) % 12
    g.refresh()
    const best = g.route(a, b)
    const choice = g.route(a, b, 0, 0, 0, 'car', 1 + (n % 32))
    if (!best) assert.equal(choice, undefined)
    else assert.ok(cost(choice!) <= cost(best) * 1.14 + 1e-6)
  }
})

test('expected red wait includes clearance on both approaches and stops at the destination', async () => {
  const city = crossroads()
  Object.assign(city.nodes[1], { control: 'signal', priority: 1, offset: 30 })
  const graph = new Graph(city)
  const { roadTime: busTime } = await import('../src/transit/network.ts')
  assert.equal(roadTime(graph, [1]), 9)
  assert.equal(roadTime(graph, [1, 2]), 18 + 35 ** 2 / 160)
  assert.equal(roadTime(graph, [5, 2]), 18 + 51 ** 2 / 160 + 5)
  assert.equal(roadTime(graph, [1, 3]), 18 + (5 * 35) / 80 + 2)
  city.nodes[1].noRightOnRed = [1]
  assert.equal(roadTime(new Graph(city), [1, 3]), 18 + 35 ** 2 / 160 + 2)
  graph.edges.get(1)!.delay = 20
  graph.edges.get(2)!.delay = 4
  graph.edges.get(2)!.disruption = 10
  assert.equal(roadTime(graph, [1, 2]), 52)
  assert.equal(busTime(graph, [1, 2], 5), 74)
  assert.equal(
    roadTime(graph, [2], { approach: graph.edges.get(1), exit: { edge: 2, x: 50 } }),
    35 ** 2 / 160 + 11.5,
  )
})

test('a driver avoids a long signal but does not pay twice for a measured red queue', () => {
  const city = crossroads()
  Object.assign(city.nodes[1], { control: 'signal', priority: 1 })
  const via = { ...city.nodes[0], id: 6, x: 100, y: 50 }
  city.nodes.push(via)
  for (const [a, b] of [
    [city.nodes[0], via],
    [via, city.nodes[2]],
  ]) {
    city.roads.push({ ...city.roads[0], id: city.next++, a: a.id, b: b.id, points: [a, b] })
  }
  const graph = new Graph(city)
  assert.deepEqual(graph.route(0, 2), [6, 7])
  graph.edges.get(1)!.delay = 8
  graph.edges.get(6)!.delay = 1
  graph.refresh()
  assert.deepEqual(graph.route(0, 2), [1, 2])
})

test('a reroute must justify both the first turn and controls along the detour', () => {
  const city = crossroads()
  city.nodes[3].control = 'stop'
  const sim = new Simulation(city, 0, 1)
  sim.request({
    purpose: 'Work',
    vehicle: 'car',
    origin: 0,
    target: 2,
    source: -1,
    destination: -2,
    start: 0,
    driver: { profile: 0, style: 0.5, perception: 0 },
  })
  sim.step(0, true)
  const car = [...sim.cars.values()][0]
  const retry = (seconds: number) => {
    car.lastCheck = -300
    sim.graph.edges.get(2)!.delay = seconds
    sim.graph.refresh()
    sim.step(0, true)
    return car.path
  }
  assert.deepEqual(retry(45), [1, 2])
  assert.deepEqual(retry(46), [1, 3, 4])
})

test('route planner includes junction decisions and incident time in the selected path', async () => {
  const { Game } = await import('../src/city/game.ts')
  const { View } = await import('../src/ui/view.ts')
  const { panel } = await import('../src/ui/panels.ts')
  const city = crossroads()
  Object.assign(city.nodes[1], { control: 'signal', priority: 1 })
  const game = new Game(city)
  game.sim.graph.edges.get(5)!.delay = 20
  game.sim.graph.edges.get(2)!.disruption = 10
  const view = new View()
  view.tool = 'route'
  view.routeStart = 4
  view.routeEnd = 2
  const { RouteComparison } = await import('../src/ui/route-panel.ts')
  view.comparison = new RouteComparison(game, view.routeStart, view.routeEnd)
  assert.deepEqual(view.path, [5, 2])
  const html = panel(game, view)
  assert.match(html, /Estimated time/)
  assert.match(html, /53 s/)
  assert.match(html, /Signals/)
  assert.match(html, /Turns/)
  assert.match(html, /Incidents/)
  assert.match(html, /node-id\/1/)
})
