// The default run covers a day in Linton. For Chicago, pass the duration
// in hours followed by noon, rush or match.
// node --experimental-strip-types scripts/soak.mjs 0.25 rush
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { checkpoint as openCheckpoint } from '../src/city/checkpoint.ts'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { dt } from '../src/core/simulation.ts'
import { size } from '../src/core/vehicles.ts'

const hours = Number(process.argv[2] ?? 24)
assert.ok(Number.isFinite(hours) && hours > 0, 'Pass a positive duration in hours.')
const stepsPerHour = Math.round(3600 / dt)
const steps = Math.max(1, Math.round(hours * stepsPerHour))

function scenario() {
  const city = linton()
  city.boundary = 1
  city.walk = { enabled: true, share: 0.6, paths: [] }
  const game = new Game(city, 7.25 * 3600)
  game.scale = 1.45
  // Driver choices and crash exposure are sampled from separate streams.
  const state = game.sim.save()
  state.seed = 7331
  state.hazards = 52874
  state.incidents.exposure = 1
  game.sim.restore(state)
  return game
}

function checkLanes(sim) {
  let count = 0
  for (const [edge, link] of sim.traffic) {
    for (let lane = 0; lane < link.lanes.length; lane++) {
      // Lanes are ordered downstream first. Each vehicle occupies its length
      // behind its position, so the next position must be behind its rear.
      let rear = Infinity
      for (const car of link.lanes[lane]) {
        if (car.lane !== lane || car.path[0] !== edge || sim.cars.get(car.id) !== car)
          fail(sim, edge, lane, car, 'Lane membership disagrees with the vehicle record')
        if (!(car.x >= 0 && car.x <= link.edge.length + 1e-6))
          fail(sim, edge, lane, car, 'Position outside the road')
        if (car.x > rear + 1e-6) fail(sim, edge, lane, car, `Overlap of ${car.x - rear} m`)
        if (!Number.isFinite(car.speed) || car.speed < 0)
          fail(sim, edge, lane, car, `Invalid speed ${car.speed}`)
        if (car.committed !== undefined && !sim.traffic.get(car.path[1])?.lanes[car.committed])
          fail(sim, edge, lane, car, `Missing exit lane ${car.committed} on edge ${car.path[1]}`)
        rear = car.x - size(car.vehicle)
        count++
      }
    }
  }
  assert.equal(
    count,
    sim.cars.size,
    `Lane population differs from vehicle count at tick ${sim.tick}`,
  )
  return count
}

function fail(sim, edge, lane, car, reason) {
  assert.fail(
    `${reason} at tick ${sim.tick}, edge ${edge}, lane ${lane}, vehicle ${car.id}, x ${car.x}`,
  )
}

function snapshot(game) {
  return JSON.parse(JSON.stringify(game.save()))
}

function checkReplay(game, restored) {
  const { simulation, ...city } = snapshot(game)
  const { simulation: replay, ...loaded } = snapshot(restored)
  const message = `Replay diverged at tick ${simulation.tick} in`
  assert.ok(isDeepStrictEqual(city, loaded), `${message} city state`)
  for (const key of new Set([...Object.keys(simulation), ...Object.keys(replay)])) {
    assert.ok(isDeepStrictEqual(simulation[key], replay[key]), `${message} simulation.${key}`)
  }
}

async function chicago(phase) {
  const starts = ['noon', 'rush', 'match']
  const load = (name) =>
    readFile(new URL(`../src/presets/chicago-${name}.json.gz`, import.meta.url), 'base64')
  const demand = await Promise.all(
    starts.slice(0, starts.indexOf(phase) + 1).map((name) => load('demand-' + name)),
  )
  return openCheckpoint(await load(phase), demand)
}

const game = process.argv[3] ? await chicago(process.argv[3]) : scenario()
const { completed, failed } = game.sim
const priorLosses = { ...game.sim.losses.counts }
const start = performance.now()
let samples = 0,
  replays = 0,
  peak = 0
for (let startTick = 0; startTick < steps; startTick += stepsPerHour) {
  const count = Math.min(stepsPerHour, steps - startTick)
  // Replay 72 seconds across a minute boundary so that the next history
  // sample is compared. Short runs begin the replay at the halfway point.
  const checkpoint = Math.min(Math.round(1600 / dt), Math.floor(count / 2))
  const end = Math.min(checkpoint + Math.round(72 / dt), count)
  let restored
  for (let i = 0; i < count; i++) {
    if (i === checkpoint) restored = Game.load(snapshot(game))
    game.step()
    const active = checkLanes(game.sim)
    samples += active
    peak = Math.max(peak, active)
    if (restored) {
      restored.step()
      if (i + 1 === end) {
        checkReplay(game, restored)
        replays++
        restored = undefined
      }
    }
  }
}
const failures = Object.entries(game.sim.losses.counts)
  .map(([reason, count]) => [reason, count - priorLosses[reason]])
  .filter(([, count]) => count)
assert.equal(
  failures.reduce((sum, [, count]) => sum + count, 0),
  game.sim.failed - failed,
)
console.log({
  city: game.city.name,
  simulatedSeconds: steps * dt,
  elapsedSeconds: Math.round(performance.now() - start) / 1000,
  vehicleSamples: samples,
  peakVehicles: peak,
  arrivals: game.sim.completed - completed,
  failedTrips: game.sim.failed - failed,
  byReason: Object.fromEntries(failures),
  pendingTrips: game.sim.pending.length,
  replays,
})
