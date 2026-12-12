import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { Random } from '../src/core/demand.ts'

const [dir, out, volume = '180000', seconds = '600'] = process.argv.slice(2)
const city = emptyCity('Chicago Regional')
const read = (key) => readFileSync(join(dir, 'ChicagoRegional_' + key + '.tntp'), 'utf8')
const nodes = new Map()
for (const line of read('node').trim().split('\n').slice(1)) {
  const [id, x, y] = line.trim().split(/\s+/).map(Number)
  if (id <= 1778) continue
  const n = {
    id,
    x: (x - 1000000) * 0.3048,
    y: (1900000 - y) * 0.3048,
    control: 'auto',
    cycle: 90,
    split: 0.5,
    offset: id % 90,
    banned: [],
  }
  nodes.set(id, n)
  city.nodes.push(n)
  city.next = Math.max(city.next, id + 1)
}

// A centroid is a modelled trip endpoint. Connect demand to its nearest
// network node and omit centroid connectors from the drivable street graph.
const gates = new Map(),
  roads = new Map()
for (let id = 1779; id <= 1790; id++) gates.set(id, { node: id, miles: 0 })
for (const line of read('net').trim().split('\n').slice(9)) {
  const [a, b, cap, miles, time, , , , , type] = line.trim().split(/\s+/).map(Number)
  if (type === 3) {
    if (a <= 1790 && (!gates.has(a) || gates.get(a).miles > miles)) gates.set(a, { node: b, miles })
    continue
  }
  const speed = time > 0 ? Math.round(((miles * 1.609344) / time) * 60) : 40
  const kind = time === 0 ? 'ramp' : type === 2 ? 'highway' : cap > 1300 ? 'avenue' : 'street'
  const lanes = Math.max(1, Math.min(6, Math.round(cap / (type === 2 ? 1900 : 900))))
  const other = roads.get(b + '/' + a)
  if (other && other.lanes === lanes && other.speed === speed && other.kind === kind) {
    other.oneWay = false
    continue
  }
  const points = [a, b].map((id) => ({ x: nodes.get(id).x, y: nodes.get(id).y }))
  const road = {
    id: city.next++,
    a,
    b,
    points,
    kind,
    lanes,
    speed,
    oneWay: true,
    bridge: type === 2,
    closed: false,
    name: '',
  }
  city.roads.push(road)
  roads.set(a + '/' + b, road)
}

// Systematic probability-proportional-to-size sampling avoids embedding a
// 1,790 by 1,790 dense matrix in each benchmark save.
const pairs = []
const rng = new Random(21)
let sum = 0,
  threshold = rng.draw() * 10,
  origin = 0
for (const line of read('trips').split('\n')) {
  if (line.startsWith('Origin')) {
    origin = Number(line.slice(6))
    continue
  }
  for (const [, id, weight] of line.matchAll(/(\d+)\s*:\s*([\d.]+);/g)) {
    if (+id === origin || !gates.has(origin) || !gates.has(+id)) continue
    const a = gates.get(origin).node,
      b = gates.get(+id).node
    if (a === b) continue
    sum += Number(weight)
    while (threshold < sum) {
      pairs.push(a, b)
      threshold += 10
    }
  }
}
city.regional = { pairs, hourly: Number(volume) }
console.log({
  nodes: city.nodes.length,
  roads: city.roads.length,
  links: city.roads.reduce((a, r) => a + (r.oneWay ? 1 : 2), 0),
  pairs: pairs.length / 2,
  speedRange: [
    Math.min(...city.roads.map((r) => r.speed)),
    Math.max(...city.roads.map((r) => r.speed)),
  ],
})
const game = new Game(city, 8 * 3600)
game.sim.rng.state = 112
console.time('simulation')
for (let i = 0; i < Number(seconds) / 0.4; i++) {
  game.step()
  if ((i + 1) % 300 === 0)
    console.log({
      seconds: (i + 1) * 0.4,
      active: game.sim.cars.size,
      arrived: game.sim.completed,
      failed: game.sim.failed,
    })
}
console.timeEnd('simulation')
writeFileSync(out, JSON.stringify({ state: game.save() }))
