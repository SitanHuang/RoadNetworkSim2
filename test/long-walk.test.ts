import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { scenario } from '../src/city/examples.ts'
import { reach } from '../src/city/reach.ts'
import { Random } from '../src/core/demand.ts'
import { length } from '../src/core/geometry.ts'
import { alternatives } from '../src/transit/alternatives.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { planJourney, transitShare } from '../src/transit/planner.ts'
import { periodSurvey } from '../src/transit/survey.ts'
import { accessCost, choiceScale, distanceFactor } from '../src/transit/walk-cost.ts'
import { walkingLinks } from '../src/ui/map/catchment.ts'
import { corridor } from './fixture.ts'

const time = 16 * 3600 + 37 * 60

function trip(mode: Mode, access: number, headway = 120) {
  const city = corridor()
  city.nodes[1].x = access
  city.nodes[2].x = access + 2000
  city.nodes[3].x = access + 4000
  const stops = [access, access + 4000].map((x, i) => ({
    id: 10 + i,
    x,
    y: 0,
    name: String(i),
    parking: 0,
  }))
  city.transit = { stops, lines: [{ ...service(20, 'A', mode, [10, 11]), headway }] }
  return new Game(city, time).sim
}

for (const [mode, limit] of [
  ['bus', 400],
  ['metro', 800],
  ['rail', 800],
] as const) {
  test(mode + ' access and egress remain available past the reference circle', () => {
    const sim = trip(mode, limit + 300)
    const out = alternatives(sim, 1, 4).transit!
    const back = alternatives(sim, 4, 1).transit!
    assert.ok(out && back)
    assert.equal(out.steps[0].mode, 'walk')
    assert.equal(back.steps.at(-1)!.mode, 'walk')
    assert.ok(Math.abs(out.cost - back.cost) < 1e-6)
    assert.ok(out.steps[0].seconds > (limit + 300) / 1.35)
    assert.ok(out.steps[0].seconds < (limit + 350) / 1.35)
    assert.equal(alternatives(trip(mode, 2550), 1, 4).transit, undefined)
  })
}

test('the distance adjustment is continuous and applied once to transit odds', () => {
  for (const [mode, reference] of [
    ['bus', 500],
    ['metro', 875],
    ['rail', 1250],
  ] as const) {
    const cost = (d: number) => accessCost(d / 1.35, mode)
    assert.ok(Math.abs(cost(reference) - (reference * 1.7) / 1.35) < 1e-8)
    assert.ok(cost(reference + 1) - cost(reference - 1) < 3)
    const odds = Math.exp(-(cost(2 * reference) - 2 * cost(reference)) / choiceScale)
    assert.ok(Math.abs(odds - 0.5) < 1e-8)
    assert.equal(distanceFactor(2 * reference, mode), 0.5)
  }
})

test('long station walks compete with driving and respond to service frequency', () => {
  function chosen(gap: number, headway: number) {
    const { network, state } = trip('metro', gap, headway).transit
    const request = {
      origin: 1,
      target: 4,
      source: -1,
      destination: -4,
      start: time,
      purpose: 'Work',
    }
    const rng = new Random(4927)
    let n = 0
    for (let i = 0; i < 1500; i++) {
      const journey = planJourney(network, state, {}, request, rng)!
      if (rng.draw() < transitShare(network, request, journey)) n++
    }
    return n
  }
  const medium = chosen(850, 120)
  assert.ok(medium > 0 && medium < chosen(350, 120))
  assert.ok(medium > chosen(850, 480))
  assert.ok(chosen(1500, 120) < medium / 5)
})

test('a stadium entrance can reach Line 5 and transfer to Line 2 at Chongwenmen', () => {
  const { sim, city } = new Game(scenario('beijing-inner').city, time)
  const { network, state } = sim.transit
  const [source, destination] = ['北京体育馆', '官园'].map(
    (name) => city.zones.find((z) => z.name === name)!.id,
  )
  const request = {
    source,
    destination,
    origin: 1,
    target: 2,
    start: time,
    purpose: 'Event',
    entry: sim.demand.driveways.get(source)![0],
    exit: sim.demand.driveways.get(destination)![5],
  }
  const journey = planJourney(network, state, {}, request)!
  assert.deepEqual(
    journey.legs.map((l) => network.stops.get(l.from)!.name),
    ['天坛东门', '崇文门 · 2'],
  )
  assert.ok(Math.abs(journey.legs[0].walk * 1.35 - 1422) < 1)
})

test('a transit itinerary cannot walk farther to double back than walking directly', () => {
  const sim = trip('metro', 900)
  assert.equal(alternatives(sim, 1, 2).transit, undefined)
})

test('the line report distinguishes choices from proposals for the initial walk', () => {
  const { transit } = trip('metro', 1400)
  const request = {
    origin: 1,
    target: 4,
    source: -1,
    destination: -4,
    start: time,
    purpose: 'Work',
  }
  const rng = new Random(0)
  rng.draw = () => 0
  transit.assign([request], rng)
  rng.draw = () => 0.999
  transit.assign([request], rng)
  const survey = periodSurvey(transit.state, 20, time, 15)
  assert.deepEqual(survey.lines[20].accessWalks, [0, 0, 0, 0, 0, 0, 2, 1, 0, 0])
  assert.deepEqual(survey.lines[20].accessWalks, transit.state.survey!.lines[20].accessWalks)
  assert.equal(periodSurvey(transit.state, 20, time + 900, 15).lines[20], undefined)
})

test('a park and ride search cannot drive past the destination and ride back', () => {
  const city = corridor()
  const stops = [400, 1200].map((x, i) => ({
    id: 10 + i,
    x,
    y: 0,
    name: String(i),
    parking: i * 5,
  }))
  city.transit = { stops, lines: [service(20, 'A', 'metro', [10, 11])] }
  const { sim } = new Game(city, time)
  assert.equal(alternatives(sim, 1, 2).park, undefined)
  const { network, state } = sim.transit
  const trip = { origin: 1, target: 2, source: -1, destination: -2, start: time, purpose: 'Work' }
  assert.equal(planJourney(network, state, {}, trip), undefined)
})

test('the district trace links the sampled entrances and both platforms of the transfer', () => {
  const game = new Game(scenario('beijing-inner').city, time)
  const [source, destination] = ['北京体育馆', '官园'].map((name) =>
    game.city.zones.find((z) => z.name === name)!,
  )
  const plan = reach(game.city, game.sim, destination).get(source.id)!.transitPlan!
  const links = walkingLinks(game, plan, source.id, destination.id)
  assert.equal(links.length, 3)
  assert.ok(Math.abs(length(links[0]) - plan.accessMetres) < 0.01)
  assert.ok(Math.abs(length(links[2]) - plan.egressMetres) < 0.01)
  assert.deepEqual(links[0][0], plan.accessPoint)
  assert.deepEqual(links[2].at(-1), plan.egressPoint)
  assert.equal(walkingLinks(game, plan, source.id, destination.id), links)
})
