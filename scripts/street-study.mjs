// node --experimental-strip-types scripts/street-study.mjs [Friday checkpoint file]
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { history, recordRoadStats } from '../src/city/road-history.ts'
import { dt } from '../src/core/simulation.ts'
import { View } from '../src/ui/view.ts'
import { historicalRoad } from '../src/ui/roads/history.ts'
import { speeds } from '../src/ui/map/drawing.ts'
import { roadColor, roadHint, roadMetrics } from '../src/ui/map/network.ts'
import { queuePressure } from '../src/ui/roads/queue-pressure.ts'

const path = process.argv[2] ?? 'src/presets/chicago-rush.json.gz'
const game = await checkpoint(await readFile(path, 'base64'))
const roads = game.city.roads.filter((r) => r.lanes === 1 && !r.closed)
const view = new View()
view.layer = 'speed'
for (const minutes of [15, 1440]) {
  view.mapMinutes = minutes
  const slow = roads.filter((road) => {
    const sample = historicalRoad(game, road, minutes)
    return sample?.count >= 3 && sample.ratio < 0.2
  })
  const strong = slow.filter((road) => roadColor(game, road, view) === speeds[0][0])
  const washington = roads.find((road) => road.id === 564)
  console.log({
    minutes,
    slow: slow.length,
    strong: strong.length,
    example: washington && roadHint(game, washington, view),
  })
}
const samples = 60
const counts = { occupied: 0, slow: 0, alone: 0, aloneWithLongDelay: 0, highStorageUse: 0 }
const links = new Map()
for (let sample = 0; sample < samples; sample++) {
  for (let step = 0; step < 10 / dt; step++) game.step()
  if ((sample + 1) % 6 === 0) recordRoadStats(game)
  for (const road of roads) {
    const { count, ratio } = roadMetrics(game, road)
    if (!count) continue
    counts.occupied++
    const queue = queuePressure(game, road, 0)
    if (queue.share > 0.4) counts.highStorageUse++
    if (ratio >= 0.2) continue
    counts.slow++
    if (count === 1) {
      counts.alone++
      const delay = (id) => game.sim.traffic.get(id)?.edge.delay ?? 0
      if (Math.max(delay(road.id), delay(-road.id)) > 45) counts.aloneWithLongDelay++
    }
    const link = links.get(road.id) ?? { id: road.id, name: road.name, slow: 0, peakQueue: 0 }
    link.slow++
    link.peakQueue = Math.max(link.peakQueue, queue.queued)
    links.set(road.id, link)
  }
}
const persistent = [...links.values()].filter((r) => r.slow >= samples / 2)
console.log({ path, samples, roads: roads.length, ...counts, persistent })

const log = history(game)
const exposures = []
for (const link of game.sim.traffic.values()) {
  const { id, road } = link.edge
  const { spillSamples, spillback, blocked } = log.constraints.report(
    id,
    log.minute - 9,
    log.minute,
  )
  if (spillSamples !== 60) throw Error('Expected sixty spillback readings')
  if (spillback) exposures.push({ id, name: road.name, lanes: road.lanes, blocked, spillback })
}
exposures.sort((a, b) => b.spillback - a.spillback)
console.log({
  directions: exposures.length,
  oneLane: exposures.filter((x) => x.lanes === 1).length,
  top: exposures.slice(0, 6),
})
