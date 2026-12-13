// node --experimental-strip-types scripts/widening-study.mjs
import { compare } from '../src/experiment/compare.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'

const p = (x, y = 0) => ({ x, y })
const city = emptyCity()
const [first] = addRoad(city, [p(0), p(350)], 'street')
const [middle] = addRoad(city, [p(350), p(396)], 'street')
const [last] = addRoad(city, [p(396), p(800)], 'street')
const [cross] = addRoad(city, [p(396), p(396, 230)], 'street')
const node = city.nodes.find((n) => n.id === middle.b)
Object.assign(node, { control: 'signal', cycle: 90, split: 0.6, offset: 0, priority: cross.id })
city.regional = { pairs: [first.a, last.b], hourly: 660 }
const after = structuredClone(city)
after.roads.find((r) => r.id === middle.id).lanes = 2
const continued = structuredClone(after)
continued.roads.find((r) => r.id === last.id).lanes = 2
for (let seed = 45; seed < 50; seed++) {
  const trial = {
    multimodal: false,
    before: city,
    start: 28800,
    scale: 1,
    minutes: 10,
    seed,
    warmup: 3,
    limit: 6,
  }
  const result = compare({ ...trial, after })
  const extended = compare({ ...trial, after: continued })
  const row = result.spillback.rows.find((r) => r.id === middle.id)
  const through = extended.spillback.rows.find((r) => r.id === middle.id)
  console.log(
    JSON.stringify({
      seed,
      trips: result.trips,
      blocked: [row?.before ?? 0, row?.after ?? 0, through?.after ?? 0],
      arrivals: [result.before.completed, result.after.completed, extended.after.completed],
      seconds: [result.before.capped, result.after.capped, extended.after.capped],
    }),
  )
}
