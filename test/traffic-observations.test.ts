import { roadDetail } from '../src/ui/roads/inspection.ts'
import { queueReport } from '../src/ui/roads/queue-report.ts'
import { speeds } from '../src/ui/map/drawing.ts'
import { packSamples } from '../src/core/road-samples.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { holds } from '../src/core/driving.ts'
import { history, importRoadHistory, recordRoadStats } from '../src/city/road-history.ts'
import { averageQueue, historicalRoad, series, queueRanking } from '../src/ui/roads/history.ts'
import { corridor } from './fixture.ts'
import { queueFrequency, queueCauses } from '../src/ui/roads/queue-frequency.ts'
import { roadHint, roadColor } from '../src/ui/map/network.ts'
import { View } from '../src/ui/view.ts'
import { mapWindowButtons } from '../src/ui/map/guides.ts'

function trip() {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  const { sim } = game
  sim.rng.state = 42
  sim.pending.push({ source: 8, destination: 9, origin: 1, target: 4, purpose: 'Work', start: 0 })
  sim.block(5, 0, 35, 17, 'Works')
  let observations = 0,
    speed = 0
  for (let i = 0; i < 150; i++) {
    sim.step(0)
    if (i % 25 === 24) {
      const link = sim.traffic.get(5)!
      observations += link.count
      speed += link.count * link.speed
    }
  }
  recordRoadStats(game)
  return { game, observations, mean: (speed * 3.6) / observations }
}

test('a vehicle that stops and clears before the minute boundary is included in both road histories', () => {
  const { game, observations, mean } = trip()
  assert.ok(observations > 0)
  for (const g of [game, Game.load(JSON.parse(JSON.stringify(game.save())))]) {
    for (const duration of [15, 1440]) {
      const road = historicalRoad(g, g.city.roads[0], duration)!
      assert.equal(road.count, observations)
      assert.ok(Math.abs(road.ratio * 40 - mean) <= 0.05)
      const [first] = series(g, 5, duration)
      const reasons = history(g).constraints.report(5, 1, 1)
      assert.equal(reasons.samples, 6)
      assert.equal(reasons.blocked, 1)
      assert.equal(reasons.holds[holds.indexOf('closure')], 1)
      assert.equal(first?.queue, 1 / 6)
      assert.equal(averageQueue(g, 5, duration), 1 / 6)
      assert.equal(queueRanking(g, duration)[0].queue, 1 / 6)
    }
  }
})

test('a minute from an older save keeps its queue length and carries no inferred causes', () => {
  const game = new Game(corridor(), 60)
  importRoadHistory(game, {
    version: 1,
    data: 'ABBBAGKBCBoBCECDwEABECDwNAJCBBAMCDBALDCBAODEBANEDBA',
  })
  for (const g of [game, Game.load(JSON.parse(JSON.stringify(game.save())))]) {
    for (const duration of [15, 1440]) {
      assert.equal(history(g).constraints.report(5, 1, 1).samples, 0)
      assert.equal(averageQueue(g, 5, duration), 2)
      assert.equal(historicalRoad(g, g.city.roads[0], duration)?.count, 3)
    }
  }
})

test('queue frequency shows the more frequently stopped direction and reports what held up the front car', () => {
  const { game } = trip()
  const road = game.city.roads[0]
  const v = new View()
  v.layer = 'speed'
  v.trafficMetric = 'frequency'
  v.mapMinutes = 15
  const result = queueFrequency(game, road, 15)!
  assert.equal(result.edge.id, 5)
  assert.equal(result.share, 1 / 6)
  assert.match(roadHint(game, road, v), /16.7%.*1 of 6.*Lane blocked/)
  assert.match(mapWindowButtons(v), /Frequency/)
  assert.doesNotMatch(mapWindowButtons(v), /map-window\/0"/)
  const summary = queueCauses(game, 5, 15)
  assert.match(summary, /Lane blocked/)
  v.trafficMetric = 'speed'
  assert.match(roadHint(game, road, v), /Lane blocked/)
  assert.match(summary, /100%/)
  assert.doesNotMatch(queueCauses(game, -5, 15), /Lane blocked/)
  game.edit((city) => {
    city.roads[0].a = 4
  })
  assert.equal(queueFrequency(game, road, 15), undefined)
})

test('a partial minute allocates only the time observed to a queue', () => {
  const game = new Game(corridor(), 50)
  recordRoadStats(game)
  const link = game.sim.traffic.get(5)!
  game.sim.tick = 150
  game.sim.roadSamples.lastSamples = 1
  game.sim.roadSamples.last = packSamples(
    new Map([
      [
        5,
        {
          samples: 1,
          count: 1,
          speed: 0,
          queue: 1,
          blocked: 1,
          holds: holds.map((name) => Number(name === 'signal')),
        },
      ],
    ]),
  )
  recordRoadStats(game)
  assert.equal(queueRanking(game, 15)[0].queue, 1 / 6)
  assert.equal(queueFrequency(game, link.edge.road, 15)?.share, 1)
})

test('five readings of one short stop stay pale while persistent blockage with no exits stays red', () => {
  const game = new Game(corridor(), 0)
  const { sim } = game
  const road = game.city.roads[0]
  recordRoadStats(game)
  const view = new View()
  view.layer = 'speed'
  view.mapMinutes = 15
  for (let minute = 1; minute <= 15; minute++) {
    sim.tick = minute * 150
    sim.roadSamples.lastSamples = 6
    const queue = minute === 1 ? 5 : 0
    sim.roadSamples.last = packSamples(
      new Map([
        [
          5,
          {
            samples: 6,
            count: queue,
            speed: 0,
            queue,
            blocked: queue,
            holds: holds.map((h) => (h === 'signal' ? queue : 0)),
          },
        ],
        [
          6,
          {
            samples: 6,
            count: 6,
            speed: 0,
            queue: 6,
            blocked: 6,
            holds: holds.map((h) => (h === 'closure' ? 6 : 0)),
          },
        ],
      ]),
    )
    sim.traffic.get(5)!.flow = minute === 1 ? 1 : 0
    recordRoadStats(game)
  }
  assert.equal(roadColor(game, road, view), '#d8a496')
  assert.equal(roadColor(game, game.city.roads[1], view), speeds[0][0])
  assert.match(roadHint(game, road, view), /0% of limit.*1 exit[^s].*5 of 90.*0.1%/s)
  assert.match(roadHint(game, game.city.roads[1], view), /0 exits.*90 of 90/s)
  assert.match(mapWindowButtons(view), /ten-second readings/)
})

test('the signal map distinguishes a single missed green from recurring missed greens', () => {
  const city = corridor()
  city.nodes[1].control = 'signal'
  const game = new Game(city, 54)
  recordRoadStats(game)
  const v = new View()
  v.layer = 'speed'
  v.trafficMetric = 'signals'
  v.mapMinutes = 15
  const roadSection = game.city.roads[0]
  assert.doesNotMatch(mapWindowButtons(v), /map-window\/0"/)
  assert.match(roadHint(game, roadSection, v), /No queued greens/)
  const { sim } = game
  function minute(missed: boolean) {
    sim.roadSamples.greenEnd(5, 4, missed ? 1 : 0)
    sim.roadSamples.endSnapshot()
    sim.roadSamples.sample()
    sim.tick = (Math.floor(sim.tick / 150) + 1) * 150
    recordRoadStats(game)
  }
  minute(false)
  assert.match(roadHint(game, roadSection, v), /0 of 1/)
  minute(true)
  const once = roadColor(game, roadSection, v)
  assert.match(roadHint(game, roadSection, v), /1 of 2/)
  minute(true)
  assert.notEqual(roadColor(game, roadSection, v), once)
  assert.match(roadHint(game, roadSection, v), /2 of 3/)
  assert.match(roadDetail(game, roadSection, v), /2 of 3/)
  assert.match(roadHint(game, roadSection, v), /10 of 12/)
  assert.match(roadDetail(game, roadSection, v), /10 of 12/)
  assert.match(queueReport(game, 15), /Missed greens/)
  for (let i = 0; i < 15; i++) minute(false)
  assert.match(roadHint(game, roadSection, v), /0 of 15/)
  assert.equal(roadHint(game, roadSection, v).includes('2 of 3'), false)
  v.mapMinutes = 60
  assert.match(roadHint(game, roadSection, v), /2 of 18/)
})

test('progression compares the green share with arrivals and separates small samples', () => {
  const city = corridor()
  city.nodes[1].control = 'signal'
  const game = new Game(city, 54)
  recordRoadStats(game)
  const view = new View()
  view.layer = 'speed'
  view.trafficMetric = 'progression'
  view.mapMinutes = 15
  const road = city.roads[0]
  assert.doesNotMatch(mapWindowButtons(view), /map-window\/0"/)
  const { sim } = game
  const empty = roadColor(game, road, view)
  function minute(n: number, green: number) {
    for (let i = 0; i < n; i++) sim.roadSamples.arrival(5, i < green, 0.6)
    sim.roadSamples.endSnapshot()
    sim.roadSamples.sample()
    sim.tick = (Math.floor(sim.tick / 150) + 1) * 150
    recordRoadStats(game)
  }
  minute(25, 5)
  assert.equal(roadColor(game, road, view), empty)
  assert.match(roadHint(game, road, view), /5 of 25/)
  minute(25, 10)
  assert.notEqual(roadColor(game, road, view), empty)
  assert.match(roadHint(game, road, view), /15 of 50.*30.0%.*60.0%/)
  assert.match(roadDetail(game, road, view), /15 of 50/)
  assert.match(queueReport(game, 15), /15 of 50/)
  for (let i = 0; i < 15; i++) minute(0, 0)
  assert.equal(roadColor(game, road, view), empty)
})

test('a ten point gap is coloured on either side of the green time share', () => {
  const game = new Game(corridor(), 54)
  recordRoadStats(game)
  const v = new View()
  v.layer = 'speed'
  v.trafficMetric = 'progression'
  v.mapMinutes = 15
  const { sim } = game
  for (let i = 0; i < 40; i++) {
    sim.roadSamples.arrival(5, i < 18, 0.55)
    sim.roadSamples.arrival(6, i < 22, 0.45)
  }
  sim.roadSamples.endSnapshot()
  sim.roadSamples.sample()
  sim.tick = 150
  recordRoadStats(game)
  assert.equal(roadColor(game, game.city.roads[0], v), '#dc8c35')
  assert.equal(roadColor(game, game.city.roads[1], v), '#278375')
})

test('the speed tooltip separates routine red lights from a blocked entry', () => {
  const city = corridor()
  city.nodes[1].control = 'signal'
  const game = new Game(city, 0)
  recordRoadStats(game)
  const view = new View()
  view.layer = 'speed'
  view.mapMinutes = 15
  const { sim } = game
  const road = city.roads[0]
  for (const minute of [1, 2]) {
    sim.roadSamples.arrival(5, false, 0.45, 15)
    sim.roadSamples.greenEnd(5, 3, minute === 2 ? 1 : 0)
    sim.roadSamples.endSnapshot()
    const state = sim.roadSamples.save()
    const row = state.rows[0][1]
    row.queue = row.count = 2
    row.blocked = 1
    row.holds[holds.indexOf('signal')] = 2
    if (minute === 2) row.spillback = 1
    sim.roadSamples.restore(state)
    sim.roadSamples.sample()
    sim.tick = minute * 150
    recordRoadStats(game)
    const hint = roadHint(game, road, view)
    assert.match(hint, /Red signal/)
    if (minute === 1) {
      assert.match(hint, /0 of 1 greens missed/)
      assert.doesNotMatch(hint, /Entry blocked/)
    } else {
      assert.match(hint, /1 of 2 greens missed/)
      assert.match(hint, /Entry blocked.*1 of 2/)
    }
  }
})
