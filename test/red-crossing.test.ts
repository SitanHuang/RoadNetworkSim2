import test from 'node:test'
import assert from 'node:assert/strict'
import { addRoad, splitRoad, removeRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'
import { Game } from '../src/city/game.ts'
import { View } from '../src/ui/view.ts'
import { junctionPanel, junctionChange } from '../src/junctions/ui.ts'
import { corridor } from './fixture.ts'
import { distance } from '../src/core/geometry.ts'
import { speed } from '../src/walk/network.ts'

function setup() {
  const city = corridor()
  const [, south] = addRoad(
    city,
    [
      { x: 400, y: -200 },
      { x: 400, y: 200 },
    ],
    'street',
  )
  city.nodes[1].control = 'signal'
  city.walk = { enabled: true, paths: [] }
  return { city, south }
}

test('red turns yield on the two crossings they use, including transit access walks', () => {
  const { city, south } = setup()
  const sim = new Simulation(city)
  const edge = sim.graph.edges.get(5)!
  const exit = sim.graph.edges.get(south.id)!
  const crossings = sim.transit.network.foot.crossings
  const crossing = crossings.find((c) => c.arm === -south.id)!
  const { a, b } = crossing
  const metres = distance(a, b)
  const walker = {
    id: 1,
    points: [b, a],
    metres,
    seconds: metres / speed,
    start: sim.time - 1,
    source: 8,
    destination: 9,
    purpose: 'Work',
  }
  sim.walk.state.walkers.push(walker)
  assert.equal(sim.pedestrianConflict(edge, exit), true)
  assert.equal(sim.pedestrianConflict(edge, sim.graph.edges.get(6)!), false)
  sim.tick++
  sim.walk.state.walkers = []
  sim.transit.state.walking.push({
    footpath: [a, b],
    ready: sim.time + 2,
    leg: 1,
    legs: [{ line: 7, from: 2, to: 3, direction: 1, walk: 0 }],
    source: 8,
    destination: 9,
    purpose: 'Work',
    start: walker.start - 120,
    id: 2,
    wait: 0,
    drive: 0,
    egress: walker.seconds,
    cost: 140,
  })
  assert.equal(sim.pedestrianConflict(edge, exit), true)
  sim.tick += 20
  assert.equal(sim.pedestrianConflict(edge, exit), false)
})

test('the selected approach keeps both turn settings across a split, removal and undo', () => {
  const game = new Game(setup().city)
  const view = new View()
  view.selection = { type: 'node', id: 2 }
  view.approach = 5
  assert.match(junctionPanel(game, view), /Right on red/)
  junctionChange('redTurn', false, game, view, () => {})
  junctionChange('uTurn', true, game, view, () => {})
  const rule = () => {
    const node = game.city.nodes.find((n) => n.id === 2)!
    assert.deepEqual(node.uTurns, node.noRightOnRed)
    return node.noRightOnRed
  }
  assert.deepEqual(rule(), [5])
  game.edit((c) => splitRoad(c, 5, 'a', 100))
  const next = rule()![0]
  assert.notEqual(next, 5)
  game.edit((c) => removeRoad(c, next))
  assert.equal(rule(), undefined)
  game.undo()
  assert.deepEqual(rule(), [next])
})
