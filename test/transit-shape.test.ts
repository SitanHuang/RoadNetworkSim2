import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { editing } from '../src/transit/editor.ts'
import { transitAction, transitClick, transitPanel } from '../src/transit/ui.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

function editor(game = new Game(emptyCity(), 0)) {
  const view = new View()
  view.tool = 'transit'
  view.zoom = 1
  const click = (x: number, y: number) => transitClick(game, view, { x, y })
  const action = (key: string) => transitAction(game, view, 'tx/' + key)
  const panel = () => transitPanel(game, view)
  return { game, action, click, panel }
}

test('a click on the first draft stop closes a line, and the return path can be shaped and reopened', () => {
  const { game, action, click, panel } = editor()
  action('new/metro')
  click(0, 0)
  click(1200, 0)
  click(1200, 1200)
  click(0, 1200)
  click(0, 0)
  assert.ok(editing(game).draft?.loop)
  assert.match(panel(), /Open loop/)
  action('guide/3')
  click(-350, 600)
  assert.match(panel(), /Radius/)
  assert.equal(editing(game).draft!.stops.length, 4)
  assert.equal(game.past.length, 0)
  action('save')
  assert.equal(game.past.length, 1)
  const plan = game.city.transit!
  const [line] = plan.lines
  assert.equal(line.loop, true)
  assert.equal(plan.stops.length, 4)
  assert.deepEqual(line.guides?.[3], [{ x: -350, y: 600 }])
  assert.match(panel(), /Circuit/)
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(loaded.city.transit, plan)
  assert.ok(loaded.sim.transit.network.patterns.get(line.id)!.tracks[3].some((p) => p.x < -300))
  action('edit/' + line.id)
  action('loop')
  action('save')
  const [opened] = game.city.transit!.lines
  assert.equal(!!opened.loop, false)
  assert.ok(!opened.guides?.[3])
  game.undo()
  assert.equal(game.city.transit!.lines[0].loop, true)
})

test('guide editing, inserting an intermediate stop and cancelling keep the correct control points', () => {
  const { game, action, click } = editor()
  action('new/rail')
  click(0, 0)
  click(5000, 0)
  action('guide/0')
  click(1200, 450)
  click(4200, 720)
  action('back')
  click(3800, 460)
  action('insert/1')
  click(2600, 510)
  action('save')
  const [line] = game.city.transit!.lines
  const expected = [[{ x: 1200, y: 450 }], [{ x: 3800, y: 460 }]]
  assert.deepEqual(line.guides, expected)
  action('edit/' + line.id)
  action('guide/0')
  click(1500, 1000)
  action('cancel')
  assert.deepEqual(line.guides, expected)
  action('edit/' + line.id)
  action('cut/1')
  action('save')
  assert.deepEqual(game.city.transit!.lines[0].guides, [expected.flat()])
})

test('loop buses use routed sections, and the vehicle inspector resolves a closing section', () => {
  const { game, action, click, panel } = editor(new Game(corridor(), 0))
  action('new/bus')
  click(0, 0)
  click(400, 0)
  click(1200, 0)
  action('loop')
  assert.doesNotMatch(panel(), /tx\/guide/)
  action('save')
  const [line] = game.city.transit!.lines
  const sim = game.sim.transit
  const pattern = sim.network.patterns.get(line.id)!
  assert.equal(pattern.paths.length, 3)
  sim.step(line.first, [])
  const run = sim.state.runs[0]
  run.index = 2
  assert.match(panel(), /Circuit/)
  action('run/' + run.id)
  assert.match(panel(), /Next stop/)
  assert.match(panel(), /Loop/)
})

test('reshaping an occupied section preserves its passengers and recomputes the remaining time', () => {
  const { game, action, click } = editor(new Game(corridor(), 0))
  action('new/metro')
  click(0, 0)
  click(1200, 0)
  action('save')
  const [line] = game.city.transit!.lines
  const sim = game.sim.transit
  const demand = {
    source: -1,
    destination: -4,
    origin: 1,
    target: 4,
    purpose: 'Work',
    start: line.first,
  }
  sim.assign([demand], { state: 0, draw: () => 0 })
  sim.step(line.first, [])
  sim.step(line.first + 30, [])
  const run = sim.state.runs.find((r) => r.riders.length)!
  const fraction = (sim.state.now - run.since) / (run.until - run.since)
  const before = run.until
  action('edit/' + line.id)
  action('guide/0')
  click(600, 1400)
  action('save')
  const after = sim.state.runs.find((r) => r.id === run.id)!
  assert.ok(after.until > before)
  assert.ok(Math.abs((sim.state.now - after.since) / (after.until - after.since) - fraction) < 1e-9)
  assert.equal(after.riders.length, 1)
  assert.equal(sim.state.totals.lost, 0)
})
