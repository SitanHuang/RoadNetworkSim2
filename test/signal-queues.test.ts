import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { history, recordRoadStats } from '../src/city/road-history.ts'
import type { Car } from '../src/core/driving.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

function road() {
  const city = corridor()
  Object.assign(city.nodes[1], { control: 'signal', cycle: 60, split: 0.5, priority: 5 })
  const game = new Game(city, 54)
  recordRoadStats(game)
  return game
}

function report(game: Game) {
  return history(game).constraints.report(5, 1, 2)
}

function driver(id: number, x: number, values: Partial<Car> = {}) {
  return { id, x, path: [5, 6], speed: 0, ...values } as Car
}

test('a queue that crosses before the end of green clears even if other cars have since stopped', () => {
  const game = road()
  const { sim } = game
  const lane = sim.traffic.get(5)!.lanes[0]
  lane.push(driver(1, 397), driver(2, 390))
  sim.signalQueues.update(60, sim.roadSamples)
  lane.splice(0, 2, driver(2, 399, { committed: 0 }), driver(3, 391))
  sim.signalQueues.update(87, sim.roadSamples)
  sim.roadSamples.endSnapshot()
  sim.roadSamples.sample()
  sim.tick = 300
  recordRoadStats(game)
  assert.equal(report(game).greens, 1)
  assert.equal(report(game).missed, 0)
  assert.equal(report(game).queueAtGreen, 2)
  assert.equal(report(game).stillWaiting, 0)
})

test('only a queue at the line with an onward movement starts an observation', () => {
  const game = road()
  const { sim } = game
  const lane = sim.traffic.get(5)!.lanes[0]
  const arrivals = [
    driver(1, 397, { path: [5] }),
    driver(2, 399, { committed: 0 }),
    driver(3, 380),
    driver(4, 396, { speed: 4 }),
  ]
  for (const [i, car] of arrivals.entries()) {
    lane[0] = car
    sim.signalQueues.update(60 * (i + 1), sim.roadSamples)
    sim.signalQueues.update(60 * (i + 1) + 27, sim.roadSamples)
  }
  sim.roadSamples.sample()
  assert.equal(sim.roadSamples.last.length, 0)
})

test('a stopped follower still approaching the line at the end of green counts once across lanes', () => {
  const game = road()
  const { sim } = game
  const link = sim.traffic.get(5)!
  link.lanes[0].push(driver(1, 397), driver(2, 390), driver(3, 383))
  sim.signalQueues.update(60, sim.roadSamples)
  link.lanes[0].shift()
  link.lanes.push([link.lanes[0].pop()!])
  link.lanes[0][0].speed = 3
  sim.signalQueues.update(87, sim.roadSamples)
  const saved = sim.roadSamples.save()
  sim.roadSamples.restore(saved)
  sim.roadSamples.endSnapshot()
  sim.roadSamples.sample()
  sim.tick = 300
  recordRoadStats(game)
  for (const copy of [game, Game.load(JSON.parse(JSON.stringify(game.save())))]) {
    assert.equal(report(copy).greens, 1)
    assert.equal(report(copy).missed, 1)
    assert.equal(report(copy).queueAtGreen, 3)
    assert.equal(report(copy).stillWaiting, 2)
    assert.equal(report(copy).queue, 0)
    assert.equal(report(copy).samples, 1)
  }
})

test('a blocked exit leaves a queue after a complete green across a worker restart', () => {
  const display = road()
  const writer = new FrameWriter(display)
  let worker = Game.load(structuredClone(display.save()))
  const { sim } = worker
  sim.request({ source: 8, destination: 9, purpose: 'Work', origin: 1, target: 4, start: 54 })
  sim.block(6, 0, 1, 150, 'Works')
  sim.step(0)
  const car = [...sim.cars.values()][0]
  car.x = 397
  car.speed = 0
  while (sim.time < 60) sim.step(0)
  applyFrame(display, structuredClone(writer.write(worker)))
  recordRoadStats(display)
  assert.equal(report(display).greens, 0)
  worker = Game.load(structuredClone(worker.save()))
  while (worker.sim.time < 120) worker.sim.step(0)
  applyFrame(display, structuredClone(writer.write(worker)))
  recordRoadStats(display)
  assert.equal(report(display).greens, 1)
  assert.equal(report(display).missed, 1)
  assert.equal(report(display).queueAtGreen, 1)
  assert.equal(report(display).stillWaiting, 1)
})

test('unrelated edits retain a queue in progress but changing its signal plan drops that observation', () => {
  for (const local of [true, false]) {
    const game = road()
    const { sim } = game
    sim.traffic.get(5)!.lanes[0].push(driver(1, 397))
    sim.tick = 150
    sim.signalQueues.update(60, sim.roadSamples)
    game.edit((city) => {
      city.nodes[local ? 1 : 3].offset = 1
    })
    sim.signalQueues.update(87, sim.roadSamples)
    sim.roadSamples.endSnapshot()
    sim.roadSamples.sample()
    sim.tick = 300
    recordRoadStats(game)
    assert.equal(report(game).greens, local ? 0 : 1)
  }
})

test('a removed driver cannot make a failed queue appear to have cleared', () => {
  const game = road()
  const { sim } = game
  const lane = sim.traffic.get(5)!.lanes[0]
  lane.push(driver(6, 397))
  sim.signalQueues.update(60, sim.roadSamples)
  sim.signalQueues.lost(lane.pop()!)
  sim.signalQueues.update(87, sim.roadSamples)
  sim.roadSamples.sample()
  assert.equal(sim.roadSamples.last.length, 0)
})

test('a downstream loss leaves the upstream crossing in the completed green', () => {
  const game = road()
  const { sim } = game
  const lane = sim.traffic.get(5)!.lanes[0]
  lane.push(driver(6, 397))
  sim.signalQueues.update(60, sim.roadSamples)
  const departed = lane.pop()!
  departed.path.shift()
  sim.signalQueues.lost(departed)
  sim.signalQueues.update(87, sim.roadSamples)
  sim.roadSamples.endSnapshot()
  sim.roadSamples.sample()
  sim.tick = 300
  recordRoadStats(game)
  assert.equal(report(game).greens, 1)
  assert.equal(report(game).missed, 0)
})

test('a driver displaced by a narrowing cannot count as crossing on green', () => {
  const game = road()
  game.edit((city) => {
    city.roads[0].lanes = 2
  })
  const { sim } = game
  for (let i = 0; i < 2; i++)
    sim.request({ source: 8, destination: 9, purpose: 'Work', origin: 1, target: 4, start: 54 })
  sim.step(0, true)
  for (const car of sim.cars.values()) Object.assign(car, { x: 397, speed: 0 })
  sim.block(6, 0, 1, 150, 'Works')
  while (sim.time < 60) sim.step(0, true)
  assert.equal(sim.signalQueues.save()[0][1].length, 2)
  game.edit((city) => {
    city.roads[0].lanes = 1
  })
  assert.equal(sim.displaced.length, 1)
  while (sim.time < 120) sim.step(0, true)
  recordRoadStats(game)
  assert.equal(report(game).greens, 0)
  assert.equal(report(game).queueAtGreen, 0)
})
