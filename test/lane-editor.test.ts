import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { Game } from '../src/city/game.ts'
import { View } from '../src/ui/view.ts'
import { junctionAction, junctionPanel } from '../src/junctions/ui.ts'
import { laneMarkerAt, laneMarkers } from '../src/junctions/lane-overlay.ts'

function split() {
  const city = emptyCity()
  const n = { x: 0, y: 0 }
  const options = { oneWay: true, lanes: 3 }
  const [approach] = addRoad(city, [{ x: -350, y: 0 }, n], 'highway', options)
  const [through] = addRoad(city, [n, { x: 350, y: 0 }], 'highway', options)
  const [exit] = addRoad(city, [n, { x: 150, y: 80 }], 'ramp', { bridge: true, name: '<Exit>' })
  const view = new View()
  const game = new Game(city)
  view.width = 900
  view.height = 700
  view.selection = { type: 'node', id: approach.b }
  const action = (arg: string) => junctionAction(arg, game, view, () => {})
  const panel = () => junctionPanel(game, view)
  return { game, view, approach, through, exit, action, panel }
}

test('the lane panel previews one movement without altering the running graph until Apply', () => {
  const { game, view, approach, through, exit, action, panel } = split()
  const node = () => game.sim.graph.nodes.get(approach.b)!
  action('lanes')
  assert.equal(view.approach, approach.id)
  assert.match(panel(), /&lt;Exit&gt;/)
  action('lane-in:1')
  action('lane-out:' + exit.id + ':0')
  assert.equal(node().connectors, undefined)
  action('lane-apply')
  assert.deepEqual(node().connectors?.[approach.id][exit.id], [0, 1, 1])
  assert.equal(node().connectors?.[approach.id][through.id], undefined)
  assert.equal(game.past.length, 1)
  action('lanes')
  action('lane-reset')
  action('lane-cancel')
  assert.ok(node().connectors)
  action('lanes')
  action('lane-reset')
  action('lane-apply')
  assert.equal(node().connectors, undefined)
  game.undo()
  assert.deepEqual(node().connectors?.[approach.id][exit.id], [0, 1, 1])
})

test('a dedicated exit can be shared again and disconnections are reported before applying', () => {
  const { game, approach, through, exit, action, panel } = split()
  action('lanes')
  action('lane-dedicated')
  action('lane-apply')
  const allowed = () => game.sim.graph.edges.get(approach.id)!.connections
  assert.deepEqual(allowed().get(through.id), [1, 2, 0])
  action('lanes')
  action('lane-shared')
  action('lane-in:2')
  action('lane-out:' + exit.id + ':0')
  assert.match(panel(), /No connection/)
  action('lane-apply')
  assert.deepEqual(allowed().get(through.id), [1, 2, 4])
  assert.deepEqual(allowed().get(exit.id), [0, 0, 0])
})

test('map handles select the numbered lanes on the through road and ramp independently', () => {
  const { game, view, action } = split()
  action('lanes')
  const markers = laneMarkers(game.sim.graph, view)
  assert.equal(markers.length, 7)
  for (const m of markers) assert.equal(laneMarkerAt(game.sim.graph, view, m)?.action, m.action)
})

test('history within the panel applies to the draft until it is accepted', () => {
  const { game, view, through, approach, action } = split()
  action('lanes')
  action('lane-in:2')
  action('lane-dedicated')
  const main = () => view.laneEdit!.rules[approach.id]?.[through.id]
  assert.deepEqual(main(), [1, 2, 0])
  action('lane-in:0')
  action('lane-undo')
  assert.equal(main(), undefined)
  assert.equal(view.laneEdit!.lane, 2)
  action('lane-redo')
  assert.deepEqual(main(), [1, 2, 0])
  assert.equal(game.past.length, 0)
  action('lane-apply')
  assert.equal(game.past.length, 1)
})
