import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { preset } from '../src/presets/index.ts'
import { interchanges, lineIntent } from '../src/transit/connections.ts'
import type { RunFrame } from '../src/transit/model.ts'

test('the Chicago diagram distinguishes same-platform service from a walking transfer', () => {
  const network = new Game(preset('chicago')).sim.transit.network
  const red = [...network.lines.values()].find((line) => line.name === 'Red Line')!
  const at = (name: string) => red.stops.find((id) => network.stops.get(id)!.name === name)!
  assert.ok(
    interchanges(network, red, at('Fullerton')).some(
      (x) => x.line.name === 'Brown Line' && !x.walk,
    ),
  )
  const walk = interchanges(network, red, at('Roosevelt/State')).find(
    (x) => x.line.name === 'Orange Line',
  )!
  assert.ok(walk.walk && walk.seconds > 45)
  assert.equal(network.stops.get(walk.stop)!.name, 'Roosevelt')
})

test('a service manifest combines both directions and keeps transfers separate from final destinations', () => {
  const runs = [1, 1, 2].map((line, i) => ({
    line,
    direction: i ? -1 : 1,
    intent: {
      transfer: 1,
      destinations: { 7: 2 },
      origins: { [i + 10]: 2 },
      board: { 5: 2 },
      previousLines: { 6: 1 },
      originExamples: {},
      alight: { 3: 2 },
      examples: {},
      nextLines: { 8: 1 },
    },
  })) as unknown as RunFrame[]
  const counts = lineIntent(runs, 1)
  assert.deepEqual(counts.destinations, { 7: 4 })
  assert.deepEqual(counts.origins, { 10: 2, 11: 2 })
  assert.deepEqual(counts.board, { 5: 4 })
  assert.deepEqual(counts.previousLines, { 6: 2 })
  assert.deepEqual(counts.alight, { 3: 4 })
  assert.equal(counts.transfer, 2)
  assert.deepEqual(counts.nextLines, { 8: 2 })
})

import { View } from '../src/ui/view.ts'
import { transitPanel, transitAction } from '../src/transit/ui.ts'
import { beginSurvey } from '../src/transit/survey.ts'

test('a service has its own queue, departures and choice evidence at a shared stop', () => {
  const game = new Game(preset('chicago'))
  const view = new View()
  const line = game.city.transit!.lines.find((line) => line.name === 'Red Line')!
  const stop = line.stops[0]
  const frame = game.sim.transit.frame()
  frame.lineQueues = { [line.id]: { [stop]: 13 } }
  frame.queues[stop] = 777
  frame.survey = beginSurvey(27000)
  frame.survey.requests = 120
  frame.survey.lines[line.id] = {
    examined: 100,
    best: 70,
    changes: 20,
    chosen: 40,
    paired: 60,
    entryDelayed: 5,
    entrySeconds: 400,
    driving: 60 * 60 * 25,
    transit: 60 * 60 * 30,
    walking: 60 * 60 * 8,
    other: {},
    sections: { [stop]: { passengers: 104, capacity: 520, departures: 1, peak: 104 } },
  }
  const open = (action: string) => {
    transitAction(game, view, 'tx/' + action)
    return transitPanel(game, view)
  }
  const diagram = open('line/' + line.id)
  assert.match(diagram, /Fullerton/)
  assert.match(diagram, /Brown Line/)
  assert.match(diagram, /20%/)
  assert.doesNotMatch(diagram, /tx\/color/)
  const demand = open('section/demand')
  assert.match(demand, /25.0 min/)
  assert.match(demand, /30.0 min/)
  assert.match(demand, /8.0 min/)
  assert.match(demand, /Estimated driveway wait .*5 trips/)
  assert.match(demand, /80 s/)
  const runs = open('section/runs')
  assert.match(runs, />13<\/td>/)
  assert.doesNotMatch(runs, />777<\/td>/)
  assert.match(open('section/edit'), /tx\/color/)
  assert.match(open('line/' + line.id), /Fullerton/)
})
