import { corridorEdges } from '../src/junctions/corridor.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'
import { Corridor, timeIntervals, readingLabel, readingIndex } from '../src/ui/roads/corridor.ts'
import { recordRoadStats } from '../src/ui/roads/history.ts'

function scene(start = 0) {
  const city = corridor()
  city.roads[1].name = 'Market & Lake'
  city.nodes[2].name = 'Harbour'
  const game = new Game(city, start * 60)
  recordRoadStats(game)
  function sample(minute: number, queue = 0, count = 0, speed = 0) {
    game.sim.tick = minute * 150
    Object.assign(game.sim.traffic.get(6)!, { queue, count, speed, flow: 3 })
    recordRoadStats(game)
  }
  return { game, sample }
}

test('sections follow travel order across roads drawn backwards and stop at one-way breaks', () => {
  const city = corridor()
  const first = city.roads[0]
  ;[first.a, first.b] = [first.b, first.a]
  first.points.reverse()
  city.roads[2].oneWay = true
  const game = new Game(city)
  const edges = (id: number) => corridorEdges(game.sim.graph, id).map((e) => e.id)
  assert.deepEqual(edges(6), [-5, 6, 7])
  assert.deepEqual(edges(-6), [-6, 5])
  assert.deepEqual(edges(-7), [])
  assert.deepEqual(edges(7), [-5, 6, 7])
})

test('no continuation is inferred through banned turns, different classes or closed roads', () => {
  const city = corridor()
  city.nodes[1].banned.push([5, 6])
  city.roads[2].kind = 'avenue'
  const game = new Game(city)
  const edges = (id: number) => corridorEdges(game.sim.graph, id).map((e) => e.id)
  assert.deepEqual(edges(6), [6])
  assert.deepEqual(edges(-6), [-6, -5])
  game.edit((c) => {
    c.roads[1].closed = true
  })
  assert.deepEqual(edges(6), [])
  assert.match(new Corridor(game, 6, 15).html(), /closed/)
})

test('a fork follows the straighter road and a closed circuit visits each road once', () => {
  const city = corridor()
  city.nodes.push({ ...city.nodes[3], id: 10, y: 100 })
  city.roads.push({ ...city.roads[2], id: 11, b: 10, points: [city.nodes[2], city.nodes[4]] })
  assert.deepEqual(
    corridorEdges(new Game(city).sim.graph, 6).map((e) => e.id),
    [5, 6, 7],
  )
  const loop = corridor()
  loop.zones = []
  loop.nodes = Array.from({ length: 12 }, (_, i) => ({
    ...city.nodes[0],
    id: i + 1,
    x: 500 * Math.cos((i * Math.PI) / 6),
    y: 500 * Math.sin((i * Math.PI) / 6),
  }))
  loop.roads = loop.nodes.map((node, i) => {
    const next = loop.nodes[(i + 1) % 12]
    return { ...city.roads[0], id: 20 + i, a: node.id, b: next.id, points: [node, next] }
  })
  const edges = corridorEdges(new Game(loop).sim.graph, 26)
  assert.equal(new Set(edges.map((e) => e.road.id)).size, 12)
  assert.equal(edges.length, 12)
  assert.ok(edges.every((e, i) => e.to === edges[(i + 1) % 12].from))
})

test('intervals retain partial quarters, empty spans and the midnight boundary', () => {
  assert.deepEqual(timeIntervals(9, 31, 15), [9, 15, 30, 31])
  assert.deepEqual(timeIntervals(1438, 1441, 1), [1438, 1439, 1440, 1441])
  assert.deepEqual(timeIntervals(1425, 1440, 15), [1425, 1440])
  assert.deepEqual(timeIntervals(0, 0, 1), [0])
  assert.match(readingLabel(1439, 1440, undefined), /23:59–00:00.*No reading/)
  assert.match(readingLabel(0, 1, { time: 60, queue: 0, exits: 5 }), /No vehicles.*5.*exits/)
  assert.match(readingLabel(0, 1, { time: 60, queue: 7, exits: 0, kmh: 0 }), /0.*km\/h.*7.*queued/)
})

test('pointer coordinates use the widths of partial intervals and include the right border', () => {
  const times = timeIntervals(9, 31, 15)
  assert.equal(readingIndex(times, 0), 0)
  assert.equal(readingIndex(times, 6 / 22), 1)
  assert.equal(readingIndex(times, 20 / 22), 1)
  assert.equal(readingIndex(times, 21 / 22), 2)
  assert.equal(readingIndex(times, 1), 2)
})

test('dialog keeps signed readings, section names and missing cells across metric and direction switches', () => {
  const { game, sample } = scene()
  const panel = new Corridor(game, 6, 60)
  assert.match(panel.html(), /next.*minute/i)
  sample(1)
  sample(3, 7, 7, 0)
  sample(4, 2, 12, 5)
  const html = panel.html()
  assert.match(html, /Market &amp; Lake/)
  assert.match(html, /Harbour/)
  assert.match(html, /focus\/6/)
  assert.match(html, /3 of 60 min/)
  assert.match(html, /--corridor-empty/)
  assert.match(html, /transparent/)
  assert.match(html, /--corridor-stop/)
  assert.match(html, /00:04/)
  assert.ok(html.indexOf('focus/5') < html.indexOf('focus/7'))
  panel.select('corridor-mode', 'queue')
  assert.match(panel.html(), /corridor-mode\/queue" class="on"/)
  panel.select('corridor-direction', 'reverse')
  const reverse = panel.html()
  assert.ok(reverse.indexOf('focus/5') > reverse.indexOf('focus/7'))
  assert.doesNotMatch(reverse, /--corridor-stop\) [0-9]/)
  panel.select('corridor-window', '360')
  assert.match(panel.html(), /15 min/)
  assert.doesNotMatch(panel.html(), /NaN|Infinity/)
})

test('one-way sections cannot be reversed, and a partial day has clock-aligned columns', () => {
  const { game, sample } = scene(9)
  game.edit((city) => {
    city.roads[1].oneWay = true
  })
  sample(10, 3, 4, 10)
  sample(31, 1, 2, 15)
  const html = new Corridor(game, 6, 1440).html()
  assert.doesNotMatch(html, /corridor-direction\/reverse/)
  assert.match(html, /00:09/)
  assert.match(html, /00:31/)
  assert.match(html, /No reading/)
})

test('an unnamed junction is identified by the intersecting street', () => {
  const { game, sample } = scene()
  game.edit((city) => {
    const node = { ...city.nodes[2], id: 10, y: 300, name: undefined }
    city.nodes.push(node)
    city.roads.push({
      ...city.roads[0],
      id: 11,
      a: 2,
      b: 10,
      points: [city.nodes[1], node],
      name: 'Quay <North>',
    })
  })
  sample(1, 0, 1, 4)
  const html = new Corridor(game, 6, 15).html()
  assert.match(html, /Quay &lt;North&gt;/)
  assert.doesNotMatch(html, /focus\/11/)
})
