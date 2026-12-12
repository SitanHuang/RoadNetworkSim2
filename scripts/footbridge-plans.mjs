// node --experimental-strip-types scripts/footbridge-plans.mjs 7331 7332 7333
import { scenario } from '../src/city/examples.ts'
import { compare } from '../src/experiment/compare.ts'

const { city: before, scale } = scenario('beijing-inner')
const after = structuredClone(before)
const stop = after.transit.stops.find((s) => s.name === '阜成门')
after.walk.paths.push({
  id: after.next++,
  name: '西二环天桥',
  bridge: true,
  points: [{ x: 15250, y: 11709 }, stop.entrance],
})

const seeds = process.argv.slice(2).map(Number)
for (const seed of seeds.length ? seeds : [7331]) {
  const result = compare({
    before,
    after,
    scale,
    start: 7 * 3600 + 45 * 60,
    minutes: 15,
    warmup: 5,
    limit: 30,
    seed,
    multimodal: true,
  })
  const { trips, before: a, after: b, origins, modes } = result
  function switches(rows) {
    return rows
      .filter((m) => m.from !== m.to)
      .map((m) => [
        m.from,
        m.to,
        m.trips,
        m.before.completed,
        m.after.completed,
        (m.after.capped - m.before.capped).toFixed(1),
      ])
  }
  const affected = origins
    .filter((o) => switches(o.modes).length)
    .map((o) => [o.name, o.trips, switches(o.modes)])
  console.log(JSON.stringify({ seed, trips, a, b, changes: switches(modes), affected }))
}
