import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { queueReadings } from '../src/ui/roads/queue-frequency.ts'
import { historicalRoad } from '../src/ui/roads/history.ts'
import { fadeSpeed } from '../src/ui/roads/speed.ts'
import { holds } from '../src/core/driving.ts'

import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { dt } from '../src/core/simulation.ts'

function morning(preset) {
  const game = prepare({ ...scenario(preset), minutes: 0 })
  const initial = game.sim.save()
  initial.seed = 7331
  initial.conditions.frequency = 0
  game.sim.restore(initial)
  recordRoadStats(game)
  for (let m = 0; m < 60; m++) {
    for (let t = 0; t < 60 / dt; t++) game.step()
    recordRoadStats(game)
  }
  return game
}

const path = process.argv[2] ?? 'src/presets/chicago-rush.json.gz'
const morningRun = path.endsWith('-urban') || path === 'beijing-inner'
const game = morningRun ? morning(path) : await checkpoint(await readFile(path, 'base64'))
for (const minutes of morningRun ? [15, 60] : [15, 60, 1440]) {
  const slow = []
  for (const road of game.city.roads) {
    if (road.closed || road.lanes !== 1) continue
    const speed = historicalRoad(game, road, minutes)
    if (!speed || speed.ratio >= 0.2 || fadeSpeed(game, road, minutes, speed)) continue
    const directions = [road.id, -road.id]
      .map((id) => queueReadings(game, id, minutes))
      .filter(Boolean)
    const sum = (key) => directions.reduce((s, d) => s + d[key], 0)
    const totals = holds.map((_, i) => directions.reduce((s, d) => s + d.holds[i], 0))
    slow.push({
      id: road.id,
      name: road.name,
      dominant: holds[totals.indexOf(Math.max(...totals))],
      queue: sum('queue'),
      greens: sum('greens'),
      missed: sum('missed'),
      spill: sum('spillback'),
      arrivals: sum('arrivals'),
      onGreen: sum('onGreen'),
    })
  }
  console.log(
    JSON.stringify({
      minutes,
      slow: slow.length,
      dominant: Object.fromEntries(
        holds.map((h) => [h, slow.filter((r) => r.dominant === h).length]),
      ),
      spill: slow.filter((r) => r.spill).length,
      missed: slow.filter((r) => r.missed).length,
      entries: slow.sort((a, b) => b.queue - a.queue).slice(0, 8),
    }),
  )
  const approaches = []
  for (const edge of game.sim.graph.edges.values()) {
    const read = queueReadings(game, edge.id, minutes)
    if (!read?.greens) continue
    const { greens, missed, queue } = read
    const dominant = queue && holds[read.holds.indexOf(Math.max(...read.holds))]
    approaches.push({
      id: edge.id,
      name: edge.road.name,
      node: edge.to.id,
      lanes: edge.road.lanes,
      greens,
      missed,
      queue,
      dominant,
    })
  }
  approaches.sort((a, b) => b.missed - a.missed || b.missed / b.greens - a.missed / a.greens)
  for (const [scope, rows] of [
    ['all', approaches],
    ['single', approaches.filter((row) => row.lanes === 1)],
  ]) {
    const missed = rows.reduce((total, row) => total + row.missed, 0)
    const greens = rows.reduce((total, row) => total + row.greens, 0)
    const repeated = rows.filter((row) => row.missed >= 2)
    const high = repeated.filter((row) => row.missed >= row.greens / 4)
    console.log(
      JSON.stringify({
        scope,
        minutes,
        approaches: rows.length,
        greens,
        missed,
        repeated: repeated.length,
        high: high.length,
        first: rows[0],
      }),
    )
  }
}
