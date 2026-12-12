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
