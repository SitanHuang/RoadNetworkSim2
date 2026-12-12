import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compare } from '../src/experiment/compare.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

function trial(mode?: Mode) {
  const before = corridor()
  const after = structuredClone(before)
  const start = 8 * 3600
  if (mode) {
    const stops = [0, 1200].map((x) => ({
      id: after.next++,
      x,
      y: 0,
      name: 'Stop ' + x,
      parking: 0,
    }))
    const line = service(
      after.next++,
      'Direct',
      mode,
      stops.map((s) => s.id),
    )
    line.headway = 90
    after.transit = { stops, lines: [line] }
  }
  return {
    before,
    after,
    start,
    minutes: 2,
    limit: 25,
    warmup: 1,
    seed: 7331,
    scale: 0,
    events: [{ zone: 9, duration: 60, start, volume: 75, outbound: false }],
    multimodal: true,
  }
}

test('a switch to walking counts through the final walk and respects each departure deadline', () => {
  const spec = trial()
  spec.after.walk = { enabled: true, share: 2, paths: [] }
  const base = compare({ ...spec, multimodal: false })
  const result = compare(spec)
  assert.ok(result.trips > 20)
  assert.equal(result.trips, base.trips)
  assert.deepEqual(base.before, base.after)
  const walk = result.modes!.find((m) => m.to === 'walk')!
  assert.equal(walk.from, 'road')
  assert.ok(walk.trips > 20)
  assert.equal(walk.after.completed, walk.trips)
  assert.ok(walk.after.mean! > 700)
  const short = compare({ ...spec, limit: 5 }).modes!.find((m) => m.to === 'walk')!
  assert.equal(short.after.unfinished, walk.trips)
  assert.equal(short.after.capped, 300)
})

for (const mode of ['metro', 'bus'] as const) {
  test(
    mode + ' riders count once across service and walk legs, with repeatable mode choices',
    () => {
      const spec = trial(mode)
      const result = compare(spec)
      const group = result.modes!.find((m) => m.to === (mode === 'bus' ? 'scheduledBus' : 'metro'))!
      assert.ok(group.trips > 0)
      assert.equal(group.from, 'road')
      assert.ok(group.after.completed > 0)
      assert.ok(group.after.mean! > 60)
      assert.equal(
        result.modes!.reduce((n, g) => n + g.trips, 0),
        result.trips,
      )
      assert.deepEqual(result.origins[0].modes, result.modes)
      const same = compare({ ...spec, before: structuredClone(spec.after) })
      assert.deepEqual(same.before, same.after)
      assert.deepEqual(same.after, result.after)
      assert.equal(same.pairedDelta, 0)
      assert.ok(same.modes!.every((m) => m.from === m.to))
      const late = compare({ ...spec, limit: 1 })
      assert.equal(late.modes!.find((m) => m.to === group.to)!.after.unfinished, group.trips)
    },
  )
}

test('the fallback vehicle class cannot exclude eligible walks before mode choice', () => {
  const spec = trial()
  spec.after.walk = { enabled: true, share: 2, paths: [] }
  spec.events[0].volume = 300
  const result = compare({ ...spec, limit: 1 })
  assert.ok(result.trips > 200)
  assert.deepEqual(
    result.modes!.map((m) => [m.from, m.to, m.trips]),
    [['road', 'walk', result.trips]],
  )
})

test('park and ride arrivals require the train and final walk after parking', () => {
  const spec = trial('metro')
  for (const city of [spec.before, spec.after]) {
    city.nodes[2].x = 1200
    city.nodes[3].x = 4200
    for (const p of city.zones[1].polygon) p.x += 3000
    city.roads[2].speed = 10
  }
  const [first, last] = spec.after.transit!.stops
  first.x = 1200
  first.parking = 80
  last.x = 4200
  const riders = (limit: number) =>
    compare({ ...spec, limit }).modes!.find((m) => m.to === 'parkRide')!
  const all = riders(25)
  assert.ok(all.trips > 0)
  assert.ok(all.after.completed > 0)
  assert.ok(all.after.mean! > 220)
  assert.equal(riders(3).after.unfinished, all.trips)
})

test('removing a gateway cuts off through trips even if the adjacent metro is still open', () => {
  const spec = trial('metro')
  spec.scale = 1
  spec.events = []
  for (const city of [spec.before, spec.after]) {
    city.zones = []
    city.nodes[0].gateway = { name: 'West', inbound: 0, outbound: 0, through: 1200 }
    city.nodes[3].gateway = { name: 'East', inbound: 0, outbound: 0, through: 0 }
  }
  for (const i of [0, 3]) {
    const after = structuredClone(spec.after)
    delete after.nodes[i].gateway
    const result = compare({ ...spec, after })
    assert.ok(result.trips > 0)
    assert.equal(result.after.failed, result.trips)
    assert.equal(result.modes![0].to, 'unavailable')
  }
})

test('a late queue abandonment is counted as a failure only within its deadline', () => {
  const spec = trial('metro')
  // The last train fills at the first stop. The intermediate platform
  // queue does not include passengers who will already be aboard.
  const city = spec.after
  for (const node of city.nodes) node.x *= 3
  for (const point of city.zones[1].polygon) point.x += 2400
  const middle = structuredClone(city.zones[0])
  middle.id = city.next++
  for (const point of middle.polygon) point.x += 1200
  city.zones.push(middle)
  spec.before = structuredClone(city)
  delete spec.before.transit

  const {
    stops,
    lines: [line],
  } = city.transit!
  stops[1].x = 3600
  const stop = { ...stops[0], id: city.next++, name: 'Middle', x: 1200 }
  stops.push(stop)
  line.stops.splice(1, 0, stop.id)
  line.capacity = 5
  line.first = spec.start + 90
  line.last = spec.start + 130
  line.headway = 240
  const first = compare({ ...spec, limit: 20 })
  const late = compare({ ...spec, limit: 40 }).modes!.find((m) => m.to === 'metro')!.after
  const early = first.modes!.find((m) => m.to === 'metro')!.after
  const queued = first.origins
    .find((o) => o.id === middle.id)!
    .modes!.find((m) => m.to === 'metro')!
  assert.equal(early.completed, line.capacity)
  assert.equal(queued.after.unfinished, queued.trips)
  assert.equal(queued.trips, early.unfinished)
  assert.ok(early.unfinished > 0)
  assert.equal(early.failed, 0)
  assert.equal(late.failed, early.unfinished)
  assert.equal(late.unfinished, 0)
  assert.equal(late.completed, early.completed)
})
