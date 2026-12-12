// Compare a fixed demand seed with the measured morning at Guang'anmen.
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { dt } from '../src/core/simulation.ts'

const game = prepare({ ...scenario('beijing-inner'), minutes: 0 })
const sim = game.sim
const initial = sim.save()
initial.seed = 7331
initial.conditions.frequency = 0
sim.restore(initial)
const rows = new Map()
const start = performance.now()
for (let m = 0; m < 30; m++) {
  for (let t = 0; t < 60 / dt; t++) game.step()
  for (const id of [2411, -2464, 2126, -2411]) {
    const edge = sim.graph.edges.get(id)
    const lanes = sim.laneStats.read(edge)
    lanes.forEach((lane, i) => {
      for (const move of lane.movements) {
        if (![2468, 2415].includes(move.exit)) continue
        const name = id + ' → ' + move.exit
        const row = rows.get(name) ?? { lanes: [0, 0, 0], missed: 0 }
        if (move.to === undefined) row.missed += move.count
        else row.lanes[i] += move.count
        rows.set(name, row)
      }
    })
  }
}
console.log(Object.fromEntries(rows))
console.log({
  wallSeconds: (performance.now() - start) / 1000,
  active: sim.cars.size,
  completed: sim.completed,
  losses: sim.losses.counts,
})
