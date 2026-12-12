// Compare one junction at a time from the same Friday checkpoint.
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { dt } from '../src/core/simulation.ts'
import { green } from '../src/core/routes.ts'

const rush = await readFile('src/presets/chicago-rush.json.gz', 'base64')
const scenarios = [4230, 2145, 563]
const limits = { main: 35, cross: 25 }

async function run(selected) {
  const game = await checkpoint(rush)
  // Rebuild both graphs so edits invalidate the same transient state.
  game.edit((city) => {
    const junction = city.nodes.find((n) => n.id === selected)
    if (junction) junction.actuated = limits
  })
  const { sim } = game
  const rows = scenarios.flatMap((id) =>
    sim.graph.incoming.get(id).map((edge) => ({
      id,
      edge,
      link: sim.traffic.get(edge.id),
      queue: 0,
      peak: 0,
      green: 0,
      passed: 0,
      red: 0,
      longest: 0,
    })),
  )
  for (let i = 0; i < 900 / dt; i++) {
    for (const row of rows) {
      let queue = 0
      for (const lane of row.link.lanes) for (const car of lane) if (car.speed < 1.4) queue++
      row.queue += queue
      row.peak = Math.max(row.peak, queue)
      if (green(row.edge, sim.time)) row.green++
      row.red = queue && !green(row.edge, sim.time) ? row.red + 1 : 0
      row.longest = Math.max(row.longest, row.red)
    }
    game.step()
    for (const row of rows) {
      if (sim.tick % (60 / dt) === 0) row.passed += row.link.flow
    }
  }
  for (const id of scenarios) {
    if (selected && selected !== id) continue
    const arms = rows
      .filter((row) => row.id === id)
      .map(({ edge, queue, peak, green, longest, passed }) => ({
        edge: edge.id,
        name: edge.road.name,
        group: edge.primary ? 'main' : 'cross',
        stoppedMinutes: Math.round((queue * dt) / 60),
        peak,
        greenSeconds: Math.round(green * dt),
        longestQueuedRed: Math.round(longest * dt),
        passed,
      }))
    console.log(JSON.stringify({ id, limits: selected ? limits : 'fixed', arms }))
  }
}
for (const id of [0, ...scenarios]) await run(id)
