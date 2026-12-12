// node --experimental-strip-types scripts/driveway-study.mjs [seed] [minutes] [signed section]
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { Random } from '../src/core/demand.ts'
import { dt } from '../src/core/simulation.ts'

const seed = Number(process.argv[2] ?? 7331)
const minutes = Number(process.argv[3] ?? 180)
const edge = Number(process.argv[4] ?? 1399)
const game = prepare({ ...scenario('beijing-urban'), minutes: 0 })
const { sim } = game
const save = sim.save()
const hazards = new Random(seed ^ 0x1a5d328)
save.seed = seed
save.incidents.exposure = -Math.log(1 - hazards.draw())
save.hazards = hazards.state
sim.restore(save)

const link = sim.traffic.get(edge)
let queued = 0,
  offStreet = 0,
  networkWait = 0,
  through = 0
const delays = []
const entered = new Map()
const active = new Set()
const exits = new Set()
let given = 0
const seen = new Set()
for (let minute = 1; minute <= minutes; minute++) {
  for (let tick = 0; tick < 60 / dt; tick++) {
    if (sim.tick % 5 === 0) {
      for (const trip of sim.pending) {
        if (trip.entry && trip.busRun === undefined) {
          networkWait += 2
          if (trip.entry.edge === edge) offStreet += 2
        }
      }
    }
    game.step()
    for (const trip of sim.pending) {
      const offer = trip.entryWait?.offer
      if (offer && trip.entry.edge === edge && !seen.has(trip)) {
        seen.add(trip)
        given++
      }
    }
    active.clear()
    for (const lane of link.lanes)
      for (const car of lane) {
        if (car.speed < 1.4) queued += dt
        if (car.entry?.edge === edge && car.approach === undefined) {
          exits.add(car.id)
        } else if (car.path.length > 1) {
          active.add(car.id)
          if (!entered.has(car.id)) entered.set(car.id, sim.time)
        }
      }
    for (const [id, since] of entered) {
      if (active.has(id)) continue
      if (sim.cars.has(id)) {
        through++
        delays.push(sim.time - since)
      }
      entered.delete(id)
    }
  }
  if (minute % 60 && minute !== minutes) continue
  delays.sort((a, b) => a - b)
  const round = Math.round
  console.log(
    JSON.stringify({
      seed,
      minute,
      edge,
      curbEntries: exits.size,
      requestsOfferedGap: given,
      through,
      meanSeconds: round(delays.reduce((s, x) => s + x, 0) / through),
      p90Seconds: round(delays[Math.ceil(0.9 * delays.length) - 1]),
      queuedMin: round(queued / 60),
      drivewayWaitMin: round(offStreet / 60),
      networkDrivewayWaitMin: round(networkWait / 60),
      completed: sim.completed,
      losses: sim.losses.counts,
      entryByOrigin: sim.losses.entryByOrigin,
    }),
  )
}
