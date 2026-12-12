import test from 'node:test'
import assert from 'node:assert/strict'
import { Random } from '../src/core/demand.ts'
import { WalkNetwork } from '../src/walk/network.ts'
import { Walking, share } from '../src/walk/system.ts'
import { corridor } from './fixture.ts'

const trip = { origin: 1, target: 4, source: 8, destination: 9, purpose: 'Work', start: 10 }

test('distance response uses observed one-mile and two-mile bands', () => {
  assert.ok(Math.abs(share(805) - 0.81) < 0.01)
  assert.ok(Math.abs(share(2414) - 0.36) < 0.01)
  assert.ok(share(120) > share(800))
})

test('mode choice removes a walking trip from the road stream once and completes after a save', () => {
  const c = corridor()
  c.walk = { enabled: true, share: 2, paths: [] }
  const a = new Walking(c, new WalkNetwork(c))
  assert.deepEqual(a.assign([trip], new Random(1)), [])
  assert.equal(a.active, 1)
  a.step(410)
  const frame = a.frame()
  assert.equal(frame.positions.length, 2)
  assert.ok(frame.positions[0] > 350 && frame.positions[0] < 720)
  const b = new Walking(c, new WalkNetwork(c))
  b.restore(JSON.parse(JSON.stringify(a.state)))
  b.step(1300)
  a.step(1300)
  assert.equal(a.totals.completed, 1)
  assert.ok(a.totals.elapsed > 800)
  assert.ok(a.totals.distance >= 1200)
  assert.deepEqual(b.state, a.state)
  assert.equal(b.active, 0)
  b.display(frame)
  assert.equal(b.active, 1)
})

test('walking disabled and ineligible vehicles consume no random draws', () => {
  const c = corridor(),
    rng = new Random(13)
  const a = new Walking(c, new WalkNetwork(c))
  assert.deepEqual(a.assign([trip], rng), [trip])
  c.walk = { enabled: true, paths: [] }
  a.replace(c, new WalkNetwork(c))
  const restricted = [
    { ...trip, vehicle: 'truck' as const },
    { ...trip, source: -1 },
    { ...trip, trial: { id: 1, style: 1, profile: 1 } },
  ]
  assert.deepEqual(a.assign(restricted, rng), restricted)
  assert.equal(rng.state, 13)
})

test('a completed walker finishes the original route even if a path is removed in the meantime', () => {
  const c = corridor()
  c.walk = { enabled: true, share: 2, paths: [] }
  const a = new Walking(c, new WalkNetwork(c))
  a.assign([trip], new Random(1))
  c.walk.enabled = false
  a.replace(c, new WalkNetwork(c))
  a.step(2500)
  assert.equal(a.totals.completed, 1)
})

test('door-to-door trips follow the selected driveway pair instead of district centroids', () => {
  const c = corridor()
  c.walk = { enabled: true, share: 2, paths: [] }
  const walk = new Walking(c, new WalkNetwork(c))
  const access = { ...trip, entry: { edge: 5, x: 150 }, exit: { edge: -7, x: 200 } }
  walk.assign([access, { ...access, entry: { edge: 5, x: 320 } }], new Random(7))
  assert.equal(walk.active, 2)
  const [first, second] = walk.state.walkers
  assert.equal(first.points[0].x, 150)
  assert.equal(first.points.at(-1)!.x, 1000)
  assert.ok(first.metres > second.metres + 120)
  assert.ok(first.points.some((q) => Math.abs(q.y) > 2))
})

test('a selected walker retains the same route as other walkers finish and frames advance', () => {
  const c = corridor()
  c.walk = { enabled: true, share: 2, paths: [] }
  const worker = new Walking(c, new WalkNetwork(c))
  const display = new Walking(c, new WalkNetwork(c))
  worker.assign([trip, { ...trip, start: 300 }], new Random(9))
  worker.step(500)
  const frame = worker.frame()
  display.display(structuredClone(frame))
  const id = display.walkers[1].id
  assert.notEqual(id, display.walkers[0].id)
  const at500 = display.positions(500)[2]
  const at501 = display.positions(500.2)[2]
  assert.ok(at501 > at500 && at501 - at500 < 0.28)
  worker.step(1050)
  const next = worker.frame(worker.state.next)
  assert.deepEqual(next.added, [])
  display.display(structuredClone(next))
  assert.equal(display.walkers.length, 1)
  assert.equal(display.walkers[0].id, id)
  const restored = new Walking(c, new WalkNetwork(c))
  restored.restore(JSON.parse(JSON.stringify(worker.state)))
  assert.equal(restored.walkers[0].id, id)
  restored.assign([{ ...trip, start: 1050 }], new Random(10))
  assert.ok(restored.walkers[1].id > id)
})
