import { recordRoadStats } from '../src/city/road-history.ts'
import { holds } from '../src/core/driving.ts'
import { packSamples } from '../src/core/road-samples.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Game } from '../src/city/game.ts'
import { View } from '../src/ui/view.ts'
import {
  junctionAction,
  junctionChange,
  junctionPanel,
  junctionDetail,
} from '../src/junctions/ui.ts'

function inspect() {
  const city = emptyCity()
  addRoad(
    city,
    [
      { x: -100, y: 0 },
      { x: 100, y: 0 },
    ],
    'avenue',
    { name: '<Market>' },
  )
  addRoad(
    city,
    [
      { x: 0, y: -100 },
      { x: 0, y: 100 },
    ],
    'street',
  )
  const id = city.nodes.find((n) => !n.x && !n.y)!.id
  const v = new View(),
    game = new Game(city)
  v.selection = { type: 'node', id }
  v.width = 1000
  v.height = 700
  const panel = () => junctionPanel(game, v)
  const action = (arg: string) => junctionAction(arg, game, v, () => {})
  const change = (key: string, value: string | number | boolean) =>
    junctionChange(key, value, game, v, () => {})
  return { id, game, v, panel, action, change }
}

test('a selected approach controls the turn list, diagram and individual priority rule', () => {
  const { id, game, v, panel, action, change } = inspect()
  const node = game.sim.graph.nodes.get(id)!
  node.gateway = { name: 'East', inbound: 100, outbound: 100, through: 50 }
  assert.match(panel(), /data-field="gateway\/through"/)
  assert.match(panel(), /data-field="name"/)
  assert.match(panel(), /&lt;Market&gt;/)
  assert.doesNotMatch(panel(), /<Market>/)
  assert.match(junctionDetail(game, v), /Clearance/i)
  const incoming = game.sim.graph.incoming.get(id)!
  const selected = incoming.find((e) => e.id < 0)!
  action('from-' + selected.id)
  assert.equal(v.approach, selected.id)
  assert.match(panel(), new RegExp('data-field="turn/' + selected.road.id + '/'))
  game.edit((c) => {
    c.nodes.find((n) => n.id === id)!.control = 'priority'
  })
  change('rule', 'stop')
  assert.equal(game.sim.graph.edges.get(selected.id)!.control, 'stop')
  change('rule', 'auto')
  assert.equal(game.sim.graph.edges.get(selected.id)!.control, 'priority')
})

test('roundabout settings can be previewed, cancelled and applied as one undoable edit', () => {
  const { id, game, v, panel, action, change } = inspect()
  const start = game.city
  action('preview')
  assert.match(panel(), /data-field="junction\/diameter"/)
  assert.ok(v.zoom > 1)
  action('cancel')
  assert.equal(v.zoom, 1)
  assert.equal(game.city, start)
  action('preview')
  change('lanes', 2)
  change('diameter', 58)
  change('name', 'East Circle')
  assert.match(panel(), /data-action="junction\/build"/)
  action('build')
  assert.equal(game.past.length, 1)
  assert.equal(game.city.roads.filter((r) => r.name === 'East Circle' && r.lanes === 2).length, 8)
  assert.equal(v.selection?.id, id)
  assert.doesNotMatch(panel(), /data-action="junction\/preview"/)
  game.undo()
  assert.deepEqual(game.city, start)
})

test('preview state belongs to a single selection', () => {
  const { id, v, panel, action } = inspect()
  action('preview')
  v.reset()
  v.selection = { type: 'node', id }
  assert.doesNotMatch(panel(), /data-action="junction\/build"/)
})

test('vehicle detection has independent limits and preserves the fixed plan', () => {
  const { game, id, panel, change } = inspect()
  assert.match(panel(), /Fixed time/)
  change('timing', 'actuated')
  assert.doesNotMatch(panel(), /data-field="offset"/)
  assert.match(panel(), /No opposing demand/)
  change('main', 44)
  change('cross', 21)
  assert.deepEqual(game.sim.graph.nodes.get(id)!.actuated, { main: 44, cross: 21 })
  change('timing', 'fixed')
  assert.match(panel(), /data-field="offset"/)
  assert.equal(game.sim.graph.nodes.get(id)!.cycle, 60)
})

test('junction history separates red waits from other queued vehicle minutes', () => {
  const { game, id, panel, v } = inspect()
  const { sim } = game
  recordRoadStats(game)
  const edge = sim.graph.incoming.get(id)![0]
  sim.tick += 150
  sim.traffic.get(edge.id)!.flow = 28
  sim.roadSamples.lastSamples = 6
  sim.roadSamples.last = packSamples(
    new Map([
      [
        edge.id,
        {
          samples: 6,
          count: 21,
          speed: 0,
          blocked: 3,
          queue: 15,
          holds: holds.map((name) => (name === 'signal' ? 12 : name === 'storage' ? 3 : 0)),
        },
      ],
    ]),
  )
  recordRoadStats(game)
  assert.match(panel(), /Approach history/)
  assert.match(panel(), /<td>28<\/td>.*<td>2.5<\/td><td>2.0<\/td>/s)
  sim.tick += 150 * 16
  sim.roadSamples.last = new Int32Array(0)
  sim.traffic.get(edge.id)!.flow = 0
  recordRoadStats(game)
  v.roadMinutes = 15
  assert.doesNotMatch(panel(), /<td>2\.5<\/td>/)
  v.roadMinutes = 60
  assert.match(panel(), /<td>2\.5<\/td>/)
})

test('advance green shows the two starts and survives switching to detection and back', () => {
  const { game, id, panel, change } = inspect()
  const first = game.sim.graph.incoming.get(id)!.find((e) => e.primary)!
  change('first', String(first.road.id))
  change('lead', 4)
  assert.equal(game.sim.graph.nodes.get(id)!.advanceGreen?.seconds, 4)
  assert.match(panel(), /data-field="junction\/lead"/)
  assert.match(panel(), /Advance green.*4 s/)
  change('timing', 'actuated')
  assert.doesNotMatch(panel(), /data-field="junction\/lead"/)
  change('timing', 'fixed')
  assert.match(panel(), /data-field="junction\/lead"/)
  change('first', 0)
  assert.doesNotMatch(panel(), /data-field="junction\/lead"/)
  assert.ok(game.sim.graph.incoming.get(id)!.every((e) => !e.greenDelay))
})

test('an approach allows right on red by default and U-turns only by request', () => {
  const { game, id, action, panel, change } = inspect()
  const node = () => game.sim.graph.nodes.get(id)!
  const edge = game.sim.graph.incoming.get(id)!.find((a) => a.id < 0)!
  const road = edge.road.id
  action('from-' + edge.id)
  const checked = (name: string) =>
    new RegExp('data-field="junction/' + name + '"[^>]*checked').test(panel())
  assert.equal(checked('redTurn'), true)
  assert.equal(checked('uTurn'), false)
  change('redTurn', false)
  change('uTurn', true)
  assert.deepEqual(node().noRightOnRed, [road])
  assert.deepEqual(node().uTurns, [road])
  assert.equal(checked('redTurn'), false)
  assert.equal(checked('uTurn'), true)
  assert.match(panel(), /<title>U-turn/)
  action('lanes')
  assert.match(panel(), /U-turn · lane 1/)
  assert.doesNotMatch(panel(), new RegExp('junction/lane-out:' + -edge.id + ':'))
  action('lane-cancel')
  change('redTurn', true)
  change('uTurn', false)
  assert.equal(node().noRightOnRed, undefined)
  assert.equal(node().uTurns, undefined)
  game.edit((city) => {
    city.roads.find((r) => r.id === road)!.oneWay = true
  })
  const start = edge.from.id
  const v = new View()
  v.selection = { type: 'node', id: start }
  v.approach = road
  assert.doesNotMatch(junctionPanel(game, v), /data-field="junction\/uTurn"/)
})
