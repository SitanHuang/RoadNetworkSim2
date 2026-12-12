import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { metropolis } from '../src/city/scenarios.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { Simulation } from '../src/core/simulation.ts'
import { View } from '../src/ui/view.ts'
import { transitAction, transitChange, transitClick, transitPanel } from '../src/transit/ui.ts'
import { installTransit } from '../src/transit/scenario.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

test('line edits commit once, reuse interchange stops and survive undo and save', () => {
  const game = new Game(corridor())
  const v = new View()
  v.tool = 'transit'
  const action = (command: string) => transitAction(game, v, 'tx/' + command)
  const click = (x: number) => transitClick(game, v, { x, y: 0 })
  action('new/metro')
  click(0)
  click(1200)
  assert.equal(game.past.length, 0)
  assert.match(transitPanel(game, v), /Save line/)
  action('save')
  assert.equal(game.past.length, 1)
  assert.equal(game.city.transit!.stops.length, 2)
  transitChange(game, v, 'tx/headway', 3)
  transitChange(game, v, 'tx/name', 'Town <Central>')
  assert.match(transitPanel(game, v), /Town &lt;Central&gt;/)
  action('tab/lines')
  action('new/bus')
  click(1200)
  click(800)
  action('save')
  assert.equal(game.city.transit!.stops.length, 3)
  assert.equal(game.city.transit!.lines[1].stops[0], game.city.transit!.lines[0].stops[1])
  assert.equal(game.sim.transit.network.issues.size, 0)
  action('edit/' + game.city.transit!.lines[1].id)
  action('insert/1')
  click(400)
  action('save')
  assert.equal(game.city.transit!.lines[1].stops.length, 3)
  game.undo()
  assert.equal(game.city.transit!.lines[1].stops.length, 2)
  click(0)
  transitChange(game, v, 'tx/parking', 50)
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.equal(loaded.city.transit!.stops[0].parking, 50)
  assert.equal(loaded.city.transit!.lines[0].headway, 180)
  assert.equal(loaded.city.transit!.lines[0].name, 'Town <Central>')
})

test('a real bus carries a rider through the road model without counting a completed car trip', () => {
  const city = corridor()
  const stops = city.nodes.map((n) => ({
    id: city.next++,
    name: 'Stop ' + n.id,
    x: n.x,
    y: n.y,
    parking: 0,
  }))
  const line = service(
    city.next++,
    'B1',
    'bus',
    stops.map((s) => s.id),
  )
  city.transit = { stops, lines: [line] }
  const sim = new Simulation(city, line.first, 55)
  const trip = {
    source: -1,
    destination: -4,
    origin: 1,
    target: 4,
    start: sim.time,
    purpose: 'Flight',
  }
  assert.deepEqual(sim.transit.assign([trip], { state: 0, draw: () => 0 }), [])
  sim.step(0)
  assert.equal(sim.cars.size, 2)
  assert.ok([...sim.cars.values()].every((c) => c.busRun && c.vehicle === 'bus'))
  for (let i = 0; i < 900; i++) sim.step(0)
  assert.equal(sim.transit.state.totals.completed, 1)
  assert.equal(sim.completed, 0)
  assert.equal(sim.failed, 0)
  assert.equal(sim.cars.size, 0)
})

test('worker frames contain loads, recent journeys and platform counts without full manifests', () => {
  const city = installTransit(metropolis())
  const game = new Game(city, 7 * 3600)
  game.sim.rng.state = 192
  for (let i = 0; i < 400; i++) game.sim.step()
  assert.ok(game.sim.transit.state.totals.chosen > 0)
  const frame = structuredClone(new FrameWriter().write(game))
  const view = new Game(structuredClone(city))
  applyFrame(view, frame)
  assert.deepEqual(view.sim.transit.frame(), game.sim.transit.frame())
  assert.ok(frame.transit.runs.every((r) => !('riders' in r)))
  assert.match(transitPanel(view, new View()), /M1 · Western/)
})

test('short headways on a long single section do not accumulate unbounded terminal runs', () => {
  const city = corridor()
  const stops = [0, 25000].map((x) => ({ id: city.next++, x, y: 0, parking: 0, name: String(x) }))
  const line = service(
    city.next++,
    'Express',
    'rail',
    stops.map((s) => s.id),
  )
  line.headway = 60
  city.transit = { stops, lines: [line] }
  const sim = new Simulation(city, line.first)
  for (let t = sim.time; t < sim.time + 3600; t++) sim.transit.step(t, [])
  assert.ok(sim.transit.state.runs.length <= 4)
})
