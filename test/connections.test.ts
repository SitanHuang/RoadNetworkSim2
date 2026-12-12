import assert from 'node:assert/strict'
import test from 'node:test'
import { conflicts } from '../src/junctions/conflicts.ts'
import { corridor } from './fixture.ts'
import { Graph } from '../src/core/routes.ts'
import { addRoad, removeRoad, splitRoad } from '../src/core/network.ts'
import { Simulation } from '../src/core/simulation.ts'
import { exitLane } from '../src/junctions/lanes.ts'
import { changeLane } from '../src/core/driving.ts'
import { innerBeijing } from '../src/city/beijing-inner.ts'

function split(through = 3, ramp = 1, side = 1) {
  const city = corridor()
  for (const r of city.roads) Object.assign(r, { kind: 'highway', lanes: 3, oneWay: true })
  city.roads[1].lanes = through
  const [branch] = addRoad(
    city,
    [
      { x: 400, y: 0 },
      { x: 700, y: 100 * side },
    ],
    'ramp',
    { bridge: true, lanes: ramp },
  )
  return { city, branch }
}

test('a through lane is shared with the exit only when it continues beyond the fork', () => {
  for (const [through, ramp, side, expected, exit] of [
    [3, 1, 1, [1, 2, 4], [0, 0, 1]],
    [2, 1, 1, [1, 2, 0], [0, 0, 1]],
    [2, 2, 1, [1, 2, 0], [0, 1, 2]],
    [2, 1, -1, [0, 1, 2], [1, 0, 0]],
    [2, 2, -1, [0, 1, 2], [1, 2, 0]],
  ] as const) {
    const { city, branch } = split(through, ramp, side)
    const approach = new Graph(city).edges.get(5)!
    assert.deepEqual(approach.connections.get(6), expected)
    assert.deepEqual(approach.connections.get(branch.id), exit)
  }
})

test('a shallow exit on a surface avenue starts at the curb and has a separate opposite left turn', () => {
  const { city, branch } = split()
  for (const road of city.roads.slice(0, 3)) Object.assign(road, { kind: 'avenue', oneWay: false })
  const graph = new Graph(city)
  assert.deepEqual(graph.edges.get(5)!.connections.get(branch.id), [0, 0, 1])
  assert.deepEqual(graph.edges.get(-6)!.connections.get(branch.id), [1, 0, 0])
})

test('a junction override survives a split, applies in one direction and can close a movement', () => {
  const city = corridor()
  city.nodes[1].connectors = { 5: { 6: [0] }, 6: { 5: [1] } }
  const piece = splitRoad(city, 5, 'b', 100)
  const graph = new Graph(city)
  assert.equal(graph.route(1, 4), undefined)
  assert.ok(graph.route(4, 1))
  assert.deepEqual(graph.edges.get(piece.id)!.connections.get(6), [0])
  assert.deepEqual(city.nodes[1].connectors[6][piece.id], [1])
  removeRoad(city, piece.id)
  assert.equal(city.nodes[1].connectors?.[piece.id], undefined)
  assert.equal(city.nodes[1].connectors?.[6]?.[piece.id], undefined)
})

test('a driver cannot enter an arbitrary receiving lane to pass a closure', () => {
  const { city } = split()
  city.nodes[1].connectors = { 5: { 6: [4, 2, 1] } }
  const sim = new Simulation(city, 0, 1)
  sim.block(6, 2, 20, 60, 'Roadworks')
  const car = { path: [5, 6], lane: 0 } as import('../src/core/driving.ts').Car
  assert.equal(exitLane(car, sim.graph.edges.get(5)!, sim.traffic.get(6)!, sim.graph), 2)
})

test('a short section requires a compatible lane before the preceding junction', () => {
  const city = corridor()
  city.nodes[2].x = 430
  for (const r of city.roads) r.lanes = 2
  city.nodes[2].connectors = { 6: { 7: [0, 2] } }
  const sim = new Simulation(city, 0, 1)
  request(sim, 4)
  const car = sim.cars.get(1)!
  assert.equal(car.lane, 1)
  const link = sim.traffic.get(5)!
  link.lanes = [[car], []]
  car.lane = 0
  car.x = 200
  assert.equal(changeLane(link, car, 0, 10, sim.graph.edges.get(6), sim.graph), 'required')
  assert.equal(car.lane, 1)
  city.nodes[1].connectors = { 5: { 6: [1, 1] } }
  assert.equal(new Graph(city).route(1, 4), undefined)
  addRoad(
    city,
    [
      { x: 400, y: 0 },
      { x: 600, y: 120 },
      { x: 1200, y: 0 },
    ],
    'street',
    { bridge: true },
  )
  assert.ok(!new Graph(city).route(1, 4)!.includes(6))
})

function request(sim: Simulation, target: number) {
  sim.request({ origin: 1, target, source: -1, destination: -target, start: 0, purpose: 'Through' })
  sim.step(0)
}

test('a missed exit takes a legal detour without changing the destination', () => {
  const { city, branch } = split()
  addRoad(
    city,
    [
      { x: 800, y: 0 },
      { x: 700, y: 100 },
    ],
    'avenue',
    { bridge: true },
  )
  const sim = new Simulation(city, 0, 1)
  request(sim, branch.b)
  const car = sim.cars.get(1)!
  assert.equal(car.path[1], branch.id)
  assert.equal(car.lane, 2)
  const approach = sim.traffic.get(5)!
  approach.lanes = [[car], [], []]
  Object.assign(car, { lane: 0, x: 395, speed: 10 })
  sim.step(0)
  assert.equal(car.path.includes(6), true)
  assert.equal(car.target, branch.b)
  assert.equal(car.changed, 1)
  for (let i = 0; i < 240; i++) sim.step(0)
  assert.equal(sim.completed, 1)
  assert.equal(sim.laneStats.read(approach.edge)![0].missed, 1)
})

test('a stranded driver cannot cross the stop line from a disconnected lane', () => {
  const { city, branch } = split()
  const sim = new Simulation(city, 0, 1)
  request(sim, branch.b)
  const car = sim.cars.get(1)!
  const approach = sim.traffic.get(5)!
  approach.lanes = [[car], [], []]
  Object.assign(car, { lane: 0, x: 399, speed: 10 })
  sim.step(0)
  assert.equal(car.path[0], 5)
  assert.equal(car.committed, undefined)
})

test('the two Guang’anmen ramps have distinct turn lanes on each avenue approach', () => {
  const graph = new Graph(innerBeijing())
  for (const [id, ramp, side] of [
    [2411, 2468, 0],
    [-2464, 2468, 2],
    [2126, 2415, 2],
    [-2411, 2415, 0],
  ]) {
    const lanes = graph.edges.get(id)!.connections.get(ramp)!
    assert.deepEqual(
      lanes,
      [0, 1, 2].map((i) => Number(i === side)),
    )
  }
})

test('a custom exit across another freeway lane reserves that crossing', () => {
  const { city, branch } = split()
  city.nodes[1].connectors = { 5: { [branch.id]: [0, 1, 0] } }
  const graph = new Graph(city)
  const [edge, through, exit] = [5, 6, branch.id].map((id) => graph.edges.get(id)!)
  assert.ok(conflicts(edge, exit, 0, edge, through, 2, 1, 2))
  assert.ok(!conflicts(edge, exit, 0, edge, through, 0, 1, 0))
})

test('a custom on-ramp merge into the middle lane conflicts with the outer stream', () => {
  const { city, branch } = split()
  branch.points = [{ x: 100, y: 100 }, city.nodes[1]]
  branch.a = branch.b
  branch.b = 2
  city.nodes[1].connectors = { [branch.id]: { 6: [2] } }
  const graph = new Graph(city)
  const [edge, through, ramp] = [5, 6, branch.id].map((id) => graph.edges.get(id)!)
  assert.ok(conflicts(ramp, through, 1, edge, through, 2, 0, 2))
  assert.ok(!conflicts(ramp, through, 1, edge, through, 0, 0, 0))
})

test('a patient driver leaves room for a stopped neighbour with no connected movement', () => {
  const { city, branch } = split()
  const sim = new Simulation(city, 0, 12)
  request(sim, branch.b)
  const stuck = sim.cars.get(1)!
  const approach = sim.traffic.get(5)!
  const front = approach.edge.length - approach.edge.setback
  Object.assign(stuck, { vehicle: 'car', lane: 1, x: front, speed: 0, standstill: 4 })
  const helper = { ...stuck, id: 2, lane: 2, gap: 1.6, speed: 1, x: front - 9, path: [5, 6, 7] }
  approach.lanes = [[], [stuck], [helper]]
  sim.cars.set(2, helper)
  sim.step(0)
  assert.equal(helper.hold, 'yield')
  assert.ok(helper.x <= front - 7)
  for (let i = 0; i < 12; i++) sim.step(0)
  assert.ok(stuck.lane === 2 || stuck.approachLane === 2)
})

test('removing the road beyond a short pocket reroutes an approaching driver', () => {
  const city=corridor()
  city.nodes[2].x=435
  city.roads[1].lanes=2
  const [last]=addRoad(city,[{x:1200,y:0},{x:1400,y:0}],'street')
  const sim=new Simulation(city,0,42)
  request(sim,last.b)
  const edited=structuredClone(city)
  removeRoad(edited,7)
  const [detour]=addRoad(edited,[{x:400,y:0},{x:600,y:200},{x:1200,y:0}],'avenue',{bridge:true})
  sim.replace(edited)
  assert.deepEqual(sim.cars.get(1)!.path,[5,detour.id,last.id])
})

test('a driver on a twelve metre pocket rejoins a reachable lane after an edit',()=>{
 const city=corridor()
 city.nodes[2].x=412
 city.roads[1].lanes=2
 const sim=new Simulation(city,0,42)
 sim.request({origin:2,target:4,source:-2,destination:-4,start:0,purpose:'Through'})
 sim.step(0)
 const car=sim.cars.get(1)!
 assert.equal(car.lane,0)
 const edited=structuredClone(city)
 edited.nodes[2].connectors={6:{7:[0,1]}}
 sim.replace(edited)
 assert.equal(car.lane,1)
 assert.equal(sim.displaced.length,0)
})
