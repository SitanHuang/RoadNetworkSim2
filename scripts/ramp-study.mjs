// Supply a saved 08:00 start to compare two versions with the same initial queues.
import { readFile, writeFile } from 'node:fs/promises'
import { scenario } from '../src/city/examples.ts'
import { Game } from '../src/city/game.ts'
import { prepare } from '../src/city/prepare.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { dt } from '../src/core/simulation.ts'
import { historicalTotals } from '../src/ui/roads/history.ts'
import { queueReadings } from '../src/ui/roads/queue-frequency.ts'

async function morning(input, output) {
  if (input) return Game.load(JSON.parse(await readFile(input, 'utf8')))
  const game = prepare({ ...scenario('beijing-inner'), minutes: 0 })
  const initial = game.sim.save()
  initial.seed = 7331
  initial.conditions.frequency = 0
  game.sim.restore(initial)
  for (let i = 0; i < (45 * 60) / dt; i++) game.step()
  const saved = JSON.stringify(game.save())
  if (output) await writeFile(output, saved, { flag: 'wx' })
  return Game.load(JSON.parse(saved))
}

const [path, output] = process.argv.slice(2)
const game = await morning(path === '--save' ? undefined : path, output)
const minutes = 15
const ramps = [2396, 2404].map((id) => game.sim.traffic.get(id))
const counts = () => ramps.map((ramp) => ramp.lanes[0].length)
const start = counts()
recordRoadStats(game)
for (let m = 0; m < minutes; m++) {
  for (let i = 0; i < 60 / dt; i++) game.step()
  recordRoadStats(game)
}
const end = counts()
for (const [index, { edge }] of ramps.entries()) {
  const { id } = edge
  const { exits } = historicalTotals(game, id, minutes)
  const { greens, missed, spillback, spillSamples, queue, queueAtGreen, stillWaiting } =
    queueReadings(game, id, minutes)
  console.log(
    JSON.stringify({
      id,
      name: edge.road.name,
      start: start[index],
      end: end[index],
      exits,
      greens,
      missed,
      queueAtGreen,
      stillWaiting,
      spillback,
      spillSamples,
      queuedMinutes: queue / 6,
    }),
  )
}
