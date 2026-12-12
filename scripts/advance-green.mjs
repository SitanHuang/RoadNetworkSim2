// Replay the same Friday queues under a range of advance greens.
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { dt } from '../src/core/simulation.ts'
import { historicalTotals } from '../src/ui/roads/history.ts'
import { queueReadings } from '../src/ui/roads/queue-frequency.ts'

const rush = await readFile('src/presets/chicago-rush.json.gz', 'base64')
const minutes = 15
const share = Number(process.env.MAIN_SHARE ?? 50)
async function replay(seconds) {
  const game = await checkpoint(rush)
  game.edit((city) => {
    const node = city.nodes.find((j) => j.id === 3275)
    node.split = share / 100
    if (seconds) node.advanceGreen = { road: 3282, seconds }
  })
  const { sim } = game
  const arms = sim.graph.incoming
    .get(3275)
    .map(({ id }) => ({ id, link: sim.traffic.get(id), longest: 0 }))
  for (let m = 0; m < minutes; m++) {
    for (let tick = 0; tick < 60 / dt; tick++) {
      game.step()
      for (const arm of arms)
        for (const lane of arm.link.lanes)
          for (const car of lane) arm.longest = Math.max(arm.longest, car.standstill)
    }
    recordRoadStats(game)
  }
  const rows = arms.map(({ id, longest }) => {
    const { queue, queueAtGreen, stillWaiting, missed, greens } = queueReadings(game, id, minutes)
    const { exits } = historicalTotals(game, id, minutes)
    return {
      id,
      exits,
      queueMinutes: queue / 6,
      longest,
      missed,
      greens,
      queueAtGreen,
      stillWaiting,
    }
  })
  console.log(JSON.stringify({ share, seconds, rows }))
}
const inputs = process.argv.slice(2).map(Number)
for (const lead of inputs.length ? inputs : [0, 4, 8, 12]) await replay(lead)
