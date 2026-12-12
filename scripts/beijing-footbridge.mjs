// node --experimental-strip-types scripts/beijing-footbridge.mjs [minutes] [seed]
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { dt } from '../src/core/simulation.ts'

const minutes = Number(process.argv[2] ?? 150)
const seed = Number(process.argv[3] ?? 7331)
for (const bridge of [false, true]) {
  const setup = scenario('beijing-inner')
  const { city } = setup
  const stop = city.transit.stops.find((s) => s.name === '阜成门')
  if (bridge)
    city.walk.paths.push({
      id: city.next++,
      name: '西二环天桥',
      bridge: true,
      points: [{ x: 15250, y: 11709 }, stop.entrance],
    })
  const game = prepare({ ...setup, minutes: 0 })
  const { sim } = game
  const state = sim.save()
  state.seed = seed
  state.conditions.frequency = 0
  sim.restore(state)
  for (let i = 0; i < (minutes * 60) / dt; i++) game.step()
  const batches = sim.transit.state.boardings.batches.filter((b) => b[2] === stop.id)
  const districts = city.zones
    .filter((z) => ['阜外医院', '百万庄', '月坛北里'].includes(z.name))
    .map((z) => {
      const doors = sim.demand.driveways.get(z.id)
      let boardings = 0
      for (const batch of batches)
        for (let i = 3; i < batch.length; i += 5)
          if (batch[i] === z.id && !batch[i + 3]) boardings++
      const { outbound } = sim.districtTrips.totals(z.id, minutes)
      return {
        name: z.name,
        entrances: doors.length,
        reachable: doors.filter((d) => sim.transit.network.walkRoutes(z.id, d).has(stop.id)).length,
        firstBoardings: boardings,
        outboundMetro: outbound.metro,
        timeouts: sim.losses.entryByOrigin[z.id] ?? 0,
      }
    })
  console.log(
    JSON.stringify({
      bridge,
      minutes,
      seed,
      districts,
      chosen: sim.transit.state.totals.chosen,
      completed: sim.completed,
      losses: sim.losses.counts,
    }),
  )
}
