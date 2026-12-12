import { writeFileSync } from 'node:fs'
import { emptyCity } from '../src/core/model.ts'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { beijing } from '../src/city/beijing.ts'
import { dt } from '../src/core/simulation.ts'
import { length } from '../src/core/geometry.ts'

function region(n) {
  const c = emptyCity('Synthetic grid')
  const step = 300
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const id = c.next++
      const node = {
        id,
        x: x * step,
        y: y * step,
        control: 'auto',
        cycle: 90,
        split: 0.5,
        offset: ((x + y) * 16) % 90,
        banned: [],
      }
      c.nodes.push(node)
      for (const [i, axis] of [
        [x ? 1 : 0, y],
        [y ? n : 0, x],
      ]) {
        if (!i) continue
        const a = c.nodes[c.nodes.length - i - 1]
        const major = axis % 4 === 0
        c.roads.push({
          id: c.next++,
          a: a.id,
          b: id,
          kind: major ? 'avenue' : 'street',
          name: '',
          points: [
            { x: a.x, y: a.y },
            { x: node.x, y: node.y },
          ],
          speed: major ? 70 : 40,
          lanes: major ? 3 : 1,
          oneWay: false,
          closed: false,
          bridge: false,
        })
      }
      if (x % 3 === 1 && y % 3 === 1) {
        const use =
          (x + y) % 2
            ? 'housing'
            : ['office', 'industry', 'school', 'retail'][Math.floor(x / 3) % 4]
        const polygon = [
          [-50, -50],
          [50, -50],
          [50, 50],
          [-50, 50],
        ].map(([dx, dy]) => ({ x: node.x + dx, y: node.y + dy }))
        c.zones.push({ id: c.next++, name: '', use, occupied: 2000, capacity: 3000, polygon })
      }
    }
  return c
}

const [map = 'linton', seconds = '900', scale = '1'] = process.argv.slice(2)
const city = map === 'linton' ? linton() : map === 'beijing' ? beijing() : region(Number(map))
const start = performance.now()
const game = new Game(city, 7.75 * 3600)
game.sim.rng.state = 333
game.scale = Number(scale)
const sim = game.sim
const roads = city.roads.length
console.log({
  map,
  roads,
  nodes: city.nodes.length,
  zones: city.zones.length,
  laneKm: Math.round(
    city.roads.reduce((s, r) => s + length(r.points) * r.lanes * (r.oneWay ? 1 : 2), 0) / 1000,
  ),
  initMs: Math.round(performance.now() - start),
})
const timers = {}
function measure(object, method) {
  const fn = object[method]
  const stats = (timers[method] = { count: 0, ms: 0 })
  object[method] = function (...args) {
    const t = performance.now()
    const v = fn.apply(this, args)
    stats.ms += performance.now() - t
    stats.count++
    return v
  }
}
measure(sim.graph, 'route')
measure(sim.demand, 'generate')
const stepTimes = []
const before = performance.now()
for (let i = 0; i < Number(seconds) / dt; i++) {
  const t = performance.now()
  game.step()
  stepTimes.push(performance.now() - t)
  if ((i + 1) % 750 === 0)
    console.log(
      'elapsed',
      Math.round((i + 1) * dt),
      's',
      sim.cars.size,
      'driving',
      sim.pending.length,
      'waiting',
    )
}
const ms = performance.now() - before
stepTimes.sort((a, b) => a - b)
const p = (f) => +stepTimes[Math.floor(f * stepTimes.length)].toFixed(2)
console.log({
  active: sim.cars.size,
  completed: sim.completed,
  failed: sim.failed,
  ms: Math.round(ms),
  speedup: +((Number(seconds) * 1000) / ms).toFixed(1),
  p50: p(0.5),
  p95: p(0.95),
  p99: p(0.99),
  max: +stepTimes.at(-1).toFixed(2),
  timers,
  heapMB: Math.round(process.memoryUsage().heapUsed / 1e6),
})

if (process.argv[5]) writeFileSync(process.argv[5], JSON.stringify({ state: game.save() }))
