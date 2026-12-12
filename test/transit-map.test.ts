import test from 'node:test'
import assert from 'node:assert/strict'
import { transitInspect } from '../src/transit/inspect.ts'
import { at, length } from '../src/core/geometry.ts'
import { View } from '../src/ui/view.ts'
import { overlays } from '../src/ui/map/drawing.ts'
import { colour } from '../src/transit/colour.ts'
import { service } from '../src/transit/model.ts'
import { Game } from '../src/city/game.ts'
import { metropolis } from '../src/city/scenarios.ts'
import { installTransit } from '../src/transit/scenario.ts'
import { editing, transitChange } from '../src/transit/editor.ts'

test('Transit suppresses road traffic until requested and leaves other tools alone', () => {
  const v = new View()
  v.zoom = 0.05
  assert.ok(overlays(v).aggregate)
  v.tool = 'transit'
  assert.ok(overlays(v).muted)
  assert.ok(!overlays(v).aggregate)
  v.layer = 'speed'
  assert.ok(!overlays(v).muted)
  v.layer = 'network'
  const game = new Game(metropolis())
  transitChange(game, v, 'tx/muted', false)
  assert.ok(overlays(v).aggregate)
  assert.equal(game.revision, 0)
  v.tool = 'inspect'
  assert.ok(!overlays(v).muted)
})

test('the service colour is kept across saves and undo restores the default', () => {
  const game = new Game(installTransit(metropolis()))
  const line = () => game.city.transit!.lines[0]
  const original = colour(line())
  const v = new View()
  editing(game).line = line().id
  transitChange(game, v, 'tx/color', '#b53344')
  const restored = Game.load(structuredClone(game.save()))
  assert.equal(colour(restored.city.transit!.lines[0]), '#b53344')
  game.undo(false)
  assert.equal(colour(line()), original)
})

test('imported service colours cannot insert markup into the swatch', () => {
  const line = service(5, 'Red', 'metro', [1, 2])
  assert.equal(colour({ ...line, color: '" onmouseover="bad' }), colour(line))
})

test('selecting an empty section of track opens its service without changing the network', () => {
  const game = new Game(installTransit(metropolis()))
  const line = game.city.transit!.lines[0]
  const track = game.sim.transit.network.patterns.get(line.id)!.tracks[0]
  const view = new View()
  view.tool = 'transit'
  assert.ok(transitInspect(game, view, at(track, length(track) / 2)))
  assert.equal(editing(game).line, line.id)
  assert.equal(game.revision, 0)
  view.tool = 'inspect'
  assert.ok(!transitInspect(game, view, at(track, length(track) / 2)))
})
