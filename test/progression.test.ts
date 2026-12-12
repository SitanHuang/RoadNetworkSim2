import { arrivalProfile } from '../src/junctions/arrival-profile.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Graph, green } from '../src/core/routes.ts'
import {
  alignGreens,
  balanceGreens,
  bandwidth,
  progression,
  signalRuns,
} from '../src/junctions/progression.ts'

function signals() {
  const city = corridor()
  for (const node of city.nodes) {
    node.control = 'signal'
    node.cycle = 60
    node.split = 0.5
  }
  city.nodes[3].control = 'free'
  const graph = new Graph(city)
  const edges = [5, 6, 7].map((id) => graph.edges.get(id)!)
  return { city, graph, edges }
}

test('offsets advance the signal clock and the opposing direction sees the same edit', () => {
  const { graph, edges } = signals()
  const [run] = signalRuns(edges)
  const { outward, back } = progression(graph, edges, run, 36)
  assert.deepEqual(
    outward.map((s) => s.edge.id),
    [5, 6],
  )
  assert.deepEqual(
    back!.map((s) => s.edge.id),
    [-7, -6],
  )
  assert.equal(outward[1].seconds, 40)
  assert.equal(bandwidth(outward).width, 7)
  assert.equal(bandwidth(back!).width, 7)
  const offsets = alignGreens(outward)
  assert.equal(offsets.get(3), 20)
  assert.equal(bandwidth(outward, offsets).width, 27)
  assert.equal(bandwidth(back!, offsets).width, 7)
  assert.equal(edges[1].to.offset, 0)
})

test('a cross phase and fractional green are aligned across the cycle boundary', () => {
  const { graph, edges } = signals()
  edges[0].to.offset = 8
  edges[1].primary = false
  edges[1].to.split = 0.55
  const { outward } = progression(graph, edges, signalRuns(edges)[0], 36)
  const offsets = alignGreens(outward)
  const result = bandwidth(outward, offsets)
  assert.equal(result.width, 24)
  for (const { edge } of outward) edge.to.offset = offsets.get(edge.to.id) ?? edge.to.offset
  for (let t = 0; t < 60; t += 0.25) {
    const departure = t + 60 + result.origin
    const pass = outward.every((s) => green(s.edge, departure + s.seconds))
    assert.equal(pass, t >= result.start && t < result.start + result.width)
  }
})

test('travel includes intervening sections and respects each speed limit', () => {
  const { graph, edges } = signals()
  edges[1].control = 'free'
  edges[1].road.speed = 20
  edges[2].control = 'signal'
  const [run] = signalRuns(edges)
  const { outward, back } = progression(graph, edges, run, 60)
  assert.equal(outward[1].metres, 800)
  assert.equal(outward[1].seconds, 108)
  assert.equal(back, undefined)
})

test('a stop, a detector or an incompatible cycle breaks a fixed-time run', () => {
  const { edges } = signals()
  edges[2].control = 'signal'
  assert.equal(signalRuns(edges).length, 1)
  edges[1].to.actuated = { main: 30, cross: 30 }
  assert.equal(signalRuns(edges).length, 0)
  delete edges[1].to.actuated
  edges[1].to.cycle = 70
  assert.equal(signalRuns(edges).length, 0)
  edges[1].control = 'stop'
  assert.equal(signalRuns(edges).length, 0)
})

test('a turn ban on the return route prevents a misleading reverse band', () => {
  const { graph, edges } = signals()
  graph.edges.get(-7)!.next = []
  assert.equal(progression(graph, edges, signalRuns(edges)[0], 36).back, undefined)
})

test('balancing both directions trades some of the longest forward window for a wider return window', () => {
  const { graph, edges } = signals()
  const { outward, back } = progression(graph, edges, signalRuns(edges)[0], 36)
  const balanced = balanceGreens(outward, back!)
  assert.equal(bandwidth(outward, balanced).width, 17)
  assert.equal(bandwidth(back!, balanced).width, 17)
  assert.equal(balanced.get(3), 30)
  assert.equal(edges[1].to.offset, 0)
})

test('a banned exit at the final return signal precludes the reverse trip', () => {
  const { graph, edges } = signals()
  graph.edges.get(-6)!.next = []
  assert.equal(progression(graph, edges, signalRuns(edges)[0], 36).back, undefined)
})

test('the predicted window agrees with the simulation clock across mixed phases and wraparound', () => {
  const { graph, edges } = signals()
  edges[2].control = 'signal'
  const route = progression(graph, edges, signalRuns(edges)[0], 36).outward
  for (let i = 0; i < 80; i++) {
    for (const [j, edge] of edges.entries()) {
      edge.to.offset = (i * (j + 1) * 7) % 60
      edge.primary = (i & (1 << j)) === 0
      edge.to.split = [0.3, 0.5, 0.7][(i + j) % 3]
    }
    const computed = bandwidth(route)
    let longest = 0,
      current = 0
    for (let t = 0; t < 60; t++) {
      const start = 60 + computed.origin + t + 0.5
      const clears = route.every((s) => green(s.edge, start + s.seconds))
      if (clears) current++
      else current = 0
      longest = Math.max(longest, current)
    }
    assert.ok(Math.abs(computed.width - longest) < 1e-7)
  }
})

test('arrival profiles keep early platoons together as draft greens cross cycle zero', () => {
  const { edges } = signals()
  const edge = edges[0]
  edge.primary = true
  edge.to.offset = 5
  const times = [52, 54, 55, 60, 81.8, 82, 75, 92, 115]
  const profile = arrivalProfile(edge, times, new Map([[edge.to.id, 10]]))
  assert.equal(profile.current, 5)
  assert.equal(profile.draft, 6)
  assert.equal(
    profile.bins.reduce((a, b) => a + b),
    times.length,
  )
  assert.equal(profile.bins[0], 0)
  assert.equal(profile.bins[15], 2)
  assert.equal(profile.bins[12], 1)
  assert.equal(profile.currentStart, 15)
  assert.equal(profile.draftStart, 10)
  assert.equal(profile.duration, 27)
})

test('a draft that starts just before the plotted cycle ends wraps to the beginning', () => {
  const { edges } = signals()
  const edge = edges[0]
  edge.primary = false
  const profile = arrivalProfile(edge, [9.8, 10, 29, 35, 37, 60], new Map([[edge.to.id, 20]]))
  assert.equal(profile.draftStart, 55)
  assert.equal(profile.current, 2)
  assert.equal(profile.draft, 3)
  assert.equal(profile.bins[0], 0)
  assert.equal(profile.bins[55], 1)
})
