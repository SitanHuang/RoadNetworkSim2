import { packSamples } from '../src/core/road-samples.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { holds } from '../src/core/driving.ts'
import { history, importRoadHistory, recordRoadStats } from '../src/city/road-history.ts'
import { averageQueue, historicalRoad, series, queueRanking } from '../src/ui/roads/history.ts'
import { corridor } from './fixture.ts'
import { queueFrequency, queueCauses } from '../src/ui/roads/queue-frequency.ts'
import { roadHint } from '../src/ui/map/network.ts'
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
