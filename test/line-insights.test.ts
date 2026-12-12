import { periodSurvey } from '../src/transit/survey.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Random } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { Game } from '../src/city/game.ts'
import { service } from '../src/transit/model.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { corridor } from './fixture.ts'

function parallel() {
  const city = corridor()
  const stops = [0, 1200].map((x) => ({
    id: city.next++,
    x,
    y: 0,
    name: 'Station ' + x,
    parking: 0,
  }))
  const ids = stops.map((s) => s.id)
  const lines = [service(city.next++, 'A', 'metro', ids), service(city.next++, 'B', 'metro', ids)]
  lines[0].headway = 90
  lines[1].headway = 420
  city.transit = { stops, lines }
  return city
}

const requests = Array.from({ length: 100 }, () => ({
  source: -1,
  destination: -4,
  origin: 1,
  target: 4,
  purpose: 'Work',
  start: 7 * 3600,
}))

test('route competition and mode choice are counted separately, without drawing extra random numbers', () => {
  const city = parallel()
  const transit = new TransitSystem(city, new Graph(city))
  const road = transit.assign(requests, new Random(551))
  const [a, b] = city.transit!.lines
  const data = transit.frame().survey!
  assert.equal(data.requests, 100)
  assert.equal(data.lines[a.id].examined, 100)
  assert.equal(data.lines[a.id].best, 100)
  assert.equal(data.lines[a.id].chosen, 100 - road.length)
  assert.equal(data.lines[a.id].paired, 100)
  assert.equal(data.lines[b.id].examined, 100)
  assert.equal(data.lines[b.id].best, 0)
  assert.equal(data.lines[b.id].other[a.id], 100)
  assert.ok(road.length > 0 && road.length < 100)
})

test('observations survive a save and restart from zero after a network edit', () => {
  const game = new Game(parallel())
  const transit = game.sim.transit
  transit.assign(requests, new Random(166))
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(saved.sim.transit.frame().survey, transit.frame().survey)
  saved.edit((c) => {
    c.transit!.lines[0].headway = 360
  })
  assert.equal(saved.sim.transit.frame().survey!.requests, 0)
})

test('the hourly bus route refresh and a reload retain the player’s choice sample', () => {
  const city = parallel()
  city.transit!.lines[1].mode = 'bus'
  const game = new Game(city)
  const transit = game.sim.transit
  transit.step(7 * 3600, [])
  transit.assign(requests, new Random(120))
  transit.step(8 * 3600, [])
  assert.equal(transit.frame().survey!.requests, requests.length)
  const resumed = Game.load(structuredClone(game.save()))
  resumed.sim.transit.step(8 * 3600 + 1, [])
  assert.equal(resumed.sim.transit.frame().survey!.requests, requests.length)
})

test('line cost periods combine requests and preserve paired denominators through a save and edit', () => {
  const game = new Game(parallel())
  const sim = game.sim.transit
  const id = game.city.transit!.lines[0].id
  const now = 7 * 3600
  sim.assign(requests, new Random(166))
  const early = sim.state.survey!.lines[id]
  sim.assign(
    requests.slice(0, 5).map((r) => ({ ...r, start: now + 1200 })),
    new Random(33),
  )
  const recent = periodSurvey(sim.state, id, now + 1200, 15)
  assert.equal(recent.requests, 5)
  assert.equal(recent.lines[id].paired, 5)
  const hour = periodSurvey(sim.state, id, now + 1200, 60)
  assert.equal(hour.requests, 105)
  assert.equal(hour.lines[id].paired, early.paired)
  assert.ok(Math.abs(hour.lines[id].driving - early.driving) < 1e-6)
  const saved = Game.load(JSON.parse(JSON.stringify(game.save())))
  saved.edit((c) => {
    c.transit!.lines[0].headway = 360
  })
  assert.equal(saved.sim.transit.frame().survey!.requests, 0)
  assert.deepEqual(periodSurvey(saved.sim.transit.state, id, now + 1200, 60), hour)
  assert.equal(periodSurvey(saved.sim.transit.state, id, now + 1200 + 86400, 1440).requests, 0)
})

test('worker updates replace the open survey minute and refresh the day after a missed edit', async () => {
  const { FrameWriter, applyFrame } = await import('../src/runtime/frames.ts')
  const game = new Game(parallel())
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  for (let minute = 0; minute < 4; minute++) {
    for (let half = 0; half < 2; half++) {
      game.sim.transit.assign([{ ...requests[0], start: game.sim.time }], new Random(25))
      for (let i = 0; i < 75; i++) game.sim.step(0)
      const frame = structuredClone(writer.write(game))
      assert.ok(frame.observations!.length <= 2)
      if (minute !== 3) applyFrame(display, frame)
    }
  }
  const total = () =>
    periodSurvey(display.sim.transit.state, game.city.transit!.lines[0].id, game.sim.time, 60)
  assert.equal(total().requests, 6)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.equal(total().requests, 8)
})

test('period loads use total passenger places across changes in train capacity', async () => {
  const { observeDeparture } = await import('../src/transit/survey.ts')
  const city = parallel()
  const system = new TransitSystem(city, new Graph(city))
  const line = city.transit!.lines[0]
  const run = {
    direction: 1,
    riders: [{}, {}],
  } as unknown as import('../src/transit/model.ts').ServiceRun
  system.state.now = 60
  observeDeparture(system.state, run, { ...line, capacity: 4 }, 12)
  system.state.now = 1200
  run.riders.pop()
  observeDeparture(system.state, run, { ...line, capacity: 20 }, 12)
  const current = periodSurvey(system.state, line.id, 1200, 15).lines[line.id]
  const hourly = periodSurvey(system.state, line.id, 1200, 60).lines[line.id]
  assert.deepEqual(current.sections['12'], { passengers: 1, capacity: 20, departures: 1, peak: 1 })
  assert.deepEqual(hourly.sections['12'], { passengers: 3, capacity: 24, departures: 2, peak: 2 })
})
