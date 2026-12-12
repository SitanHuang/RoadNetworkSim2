// node --experimental-strip-types scripts/interchange-study.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../src/city/checkpoint.ts'
import { at, curve } from '../src/core/geometry.ts'
import { addRoad } from '../src/core/network.ts'
import { dt } from '../src/core/simulation.ts'

const friday = await readFile('src/presets/chicago-rush.json.gz', 'base64')
const junction = 4427

function connect(game, lanes, restrict) {
  const west = game.sim.graph.edges.get(4516)
  const north = game.sim.graph.edges.get(4428)
  assert.equal(west.to.id, junction)
  assert.equal(north.to.id, junction)
  const start = at(west.road.points, west.length - 360)
  const end = at(north.road.points, north.length - 360)
  let ramp
  game.edit((city) => {
    const path = curve(start, west.to, end)
    const [road] = addRoad(city, path, 'ramp', { name: 'Kennedy connector', lanes, bridge: true })
    ramp = road.id
    if (restrict) {
      const approach = (node) => city.roads.find((r) => r.a === node && r.b === junction).id
      city.nodes.find((n) => n.id === junction).banned.push([approach(road.a), approach(road.b)])
    }
  })
  return ramp
}

async function replay(lanes, restrict) {
  const game = await checkpoint(friday)
  const { sim } = game
  const { completed, failed } = sim
  // Include both halves of each split section, with or without a ramp.
  const bounds = new Set([junction])
  for (const e of sim.graph.incoming.get(junction)) bounds.add(e.from.id)
  const ramp = lanes ? connect(game, lanes, restrict) : undefined
  if (ramp) {
    const edge = sim.graph.edges.get(ramp)
    bounds.add(edge.from.id)
    bounds.add(edge.to.id)
  }
  const local = [...sim.traffic.values()].filter(
    ({ edge }) => bounds.has(edge.from.id) && bounds.has(edge.to.id),
  )
  assert.equal(local.length, ramp ? 13 : 8)
  let nearby = 0,
    citywide = 0,
    rampExits = 0
  for (let minute = 0; minute < 15; minute++) {
    for (let sample = 0; sample < 6; sample++) {
      for (let i = 0; i < 10 / dt; i++) game.step()
      for (const link of local) nearby += link.queue
      for (const link of sim.traffic.values()) citywide += link.queue
    }
    if (ramp) rampExits += sim.traffic.get(ramp).flow
  }
  return {
    lanes,
    restrict,
    rampExits,
    junctionVehicleMinutes: +(nearby / 6).toFixed(1),
    cityVehicleMinutes: +(citywide / 6).toFixed(1),
    completed: sim.completed - completed,
    failed: sim.failed - failed,
  }
}

for (const [lanes, restrict] of [
  [0, false],
  [1, false],
  [2, false],
  [1, true],
]) {
  console.log(JSON.stringify(await replay(lanes, restrict)))
}
