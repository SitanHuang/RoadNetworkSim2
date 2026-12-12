import assert from 'node:assert/strict'
import test from 'node:test'
import { QueueHistory } from '../src/city/queue-history.ts'
import { holds, type Hold } from '../src/core/driving.ts'
import { packSamples, type RoadSample } from '../src/core/road-samples.ts'

function cause(reason: Hold, n: number) {
  return holds.map((name) => (name === reason ? n : 0))
}

function sample(reason: Hold, queue: number, blocked = 1, samples = 6): RoadSample {
  return { samples, blocked, queue, holds: cause(reason, queue), speed: 0, count: queue }
}

function frame(...rows: [number, RoadSample][]) {
  return packSamples(new Map(rows))
}

test('quiet minutes contribute observations while missing and legacy minutes contribute none', () => {
  const log = new QueueHistory()
  assert.equal(log.save(), undefined)
  log.record(2, 6, frame([-5, sample('signal', 9, 3)], [5, sample('leader', 1)]))
  log.record(3, 6, frame())
  log.record(4, 0, frame())
  log.record(7, 4, frame([-5, sample('conflict', 1, 1, 4)]))
  const counts = cause('signal', 9)
  counts[holds.indexOf('conflict')] = 1
  assert.deepEqual(log.report(-5, 1, 7), {
    samples: 16,
    spillSamples: 16,
    spillback: 0,
    greens: 0,
    missed: 0,
    queueAtGreen: 0,
    stillWaiting: 0,
    trackedGreens: 0,
    arrivals: 0,
    onGreen: 0,
    expectedGreen: 0,
    blocked: 4,
    queue: 10,
    holds: counts,
  })
  assert.deepEqual(log.report(5, 1, 7), {
    samples: 16,
    spillSamples: 16,
    spillback: 0,
    blocked: 1,
    queue: 1,
    greens: 0,
    missed: 0,
    queueAtGreen: 0,
    stillWaiting: 0,
    trackedGreens: 0,
    arrivals: 0,
    onGreen: 0,
    expectedGreen: 0,
    holds: cause('leader', 1),
  })
  assert.deepEqual(log.report(6, 1, 7), {
    samples: 16,
    spillSamples: 16,
    spillback: 0,
    blocked: 0,
    queue: 0,
    greens: 0,
    missed: 0,
    queueAtGreen: 0,
    stillWaiting: 0,
    trackedGreens: 0,
    arrivals: 0,
    onGreen: 0,
    expectedGreen: 0,
    holds: cause('clear', 0),
  })
  assert.equal(log.report(6, 4, 6).samples, 0)
  assert.equal(log.report(6, 8, 7).samples, 0)
})

test('the first partial minute for a new direction overrides the shared denominator', () => {
  const log = new QueueHistory()
  log.record(1, 6, frame([5, sample('yield', 12, 6)]))
  log.record(2, 6, frame([5, sample('leader', 0, 0, 2)], [8, sample('stop', 4, 1, 3)]))
  log.record(3, 6, frame([5, sample('closure', 11, 5)]))
  assert.equal(log.report(5, 1, 3).samples, 14)
  assert.equal(log.report(8, 2, 3).samples, 9)
  assert.deepEqual(log.report(5, 2, 3), {
    samples: 8,
    spillSamples: 8,
    spillback: 0,
    blocked: 5,
    queue: 11,
    greens: 0,
    missed: 0,
    queueAtGreen: 0,
    stillWaiting: 0,
    trackedGreens: 0,
    arrivals: 0,
    onGreen: 0,
    expectedGreen: 0,
    holds: cause('closure', 11),
  })
  assert.equal(log.report(9, 1, 3).samples, 18)
  assert.equal(log.report(5, 1, 3).queue, 23)
})

test('a rolling window drops expired reasons and keeps signed directions separate across a day', () => {
  const log = new QueueHistory()
  for (let m = 1; m <= 1455; m++) {
    log.record(m, 6, frame([-3, sample('clear', m, 1)], [3, sample('leader', 1)]))
    const n = Math.min(m, 15)
    assert.equal(log.report(-3, m - 14, m).queue, (n * (2 * m - n + 1)) / 2)
    assert.equal(log.report(3, m - 14, m).queue, n)
  }
  assert.equal(log.report(3, 1, 1455).queue, 1440)
  assert.equal(log.report(3, 1, 15).samples, 0)
  log.record(3000, 6, frame())
  assert.equal(log.report(3, 1, 3000).samples, 6)
  assert.equal(log.report(3, 1, 3000).queue, 0)
})

test('a sparse archive preserves every cause, partial observations and missing minutes', () => {
  const log = new QueueHistory()
  const row = sample('signal', 36, 6)
  row.holds = holds.map((_, i) => i + 1)
  log.record(
    37,
    6,
    frame([-1234567, row], [1, sample('yield', 1530, 6)], [1234567, sample('clear', 0, 0, 2)]),
  )
  log.record(49, 3, frame())
  const archive = log.save()!
  const copy = new QueueHistory()
  copy.restore(JSON.parse(JSON.stringify(archive)))
  for (const id of [-1234567, 1, 2, 1234567])
    assert.deepEqual(copy.report(id, 30, 50), log.report(id, 30, 50))
  assert.equal(copy.report(1, 30, 50).queue, 1530)
  assert.deepEqual(copy.report(-1234567, 30, 50).holds, row.holds)
  assert.equal(copy.report(1234567, 30, 50).samples, 5)
  const baseline = copy.report(1, 30, 50)
  assert.throws(() => copy.restore({ ...archive, data: archive.data.slice(0, -1) }), /history/i)
  assert.deepEqual(copy.report(1, 30, 50), baseline)
  copy.restore()
  assert.equal(copy.report(1, 30, 50).samples, 0)
})

test('under memory pressure a whole minute is evicted, including its quiet observations', () => {
  const log = new QueueHistory(20)
  log.record(10, 6, frame([7, sample('yield', 3)]))
  assert.equal(log.report(7, 10, 10).queue, 3)
  log.record(11, 6, frame([-8, sample('conflict', 2)]))
  assert.equal(log.report(7, 10, 11).queue, 0)
  assert.equal(log.report(7, 10, 11).samples, 6)
  assert.equal(log.report(-8, 10, 11).queue, 2)
  assert.equal(log.report(7, 10, 10).samples, 0)
})

test('new roads in a shared window keep only the samples since opening', () => {
  const log = new QueueHistory()
  for (let i = 1; i <= 15; i++)
    log.record(i, 6, frame([-1, sample('yield', i)], [2, sample('storage', 4)]))
  for (let n = 0; n < 2; n++) {
    assert.equal(log.report(-1, 1, 15, 11).queue, 65)
    assert.equal(log.report(2, 1, 15, 5).samples, 66)
    assert.equal(log.report(-1, 1, 15).queue, 120)
    assert.equal(log.report(2, 1, 15).samples, 90)
    assert.equal(log.report(2, 1, 15, 16).samples, 0)
  }
  log.record(16, 6, frame([2, sample('conflict', 8)]))
  assert.equal(log.report(2, 2, 16, 5).queue, 52)
  assert.equal(log.report(2, 2, 16, 5).samples, 72)
})

test('queue sizes cover only greens measured after an older save resumes', () => {
  const history = new QueueHistory()
  const legacy = { ...sample('signal', 8), greens: 1, missed: 1 }
  history.record(1, 6, frame([5, legacy]))
  const measured = {
    ...legacy,
    greens: 2,
    trackedGreens: 2,
    queueAtGreen: 11,
    stillWaiting: 3,
    arrivals: 1,
    onGreen: 1,
    expectedGreen: 0.5,
    projections: [37],
    spillback: 2,
  }
  history.record(2, 6, frame([5, measured]))
  history.record(3, 6, frame([5, { ...measured, queueAtGreen: 7, stillWaiting: 2 }]))
  const loaded = new QueueHistory()
  loaded.restore(history.save())
  for (const log of [history, loaded]) {
    for (const first of [1, 1, 2, 2, 3, 3]) {
      const row = log.report(5, first, 3)
      assert.equal(row.greens, first === 1 ? 5 : first === 2 ? 4 : 2)
      assert.equal(row.trackedGreens, first === 3 ? 2 : 4)
      assert.equal(row.queueAtGreen, first === 3 ? 7 : 18)
      assert.equal(row.stillWaiting, first === 3 ? 2 : 5)
      assert.equal(row.arrivals, first === 3 ? 1 : 2)
      assert.equal(row.spillback, first === 3 ? 2 : 4)
      assert.equal(row.queue, 8 * (4 - first))
    }
  }
})
