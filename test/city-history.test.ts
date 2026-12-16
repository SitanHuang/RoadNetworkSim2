import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { archive, unpack } from '../src/runtime/archive.ts'
import { Book, openPlan } from '../src/history/book.ts'
import { viewport } from '../src/history/extent.ts'
import { animatedMap, mapFrame } from '../src/history/map.ts'
import { navigate, zoomBy, panBy, visibleTotals } from '../src/history/camera.ts'
import { service } from '../src/transit/model.ts'
import { raster } from '../src/terrain/grid.ts'
import { growthBalance } from '../src/city/development.ts'
import { occupancyChanges } from '../src/history/changes.ts'
import type { City } from '../src/core/model.ts'

test('City history captures the layout when requested, even during paused edits', async () => {
  const game = new Game(linton())
  const book = new Book()
  game.policy.pace = 3
  const first = game.city.roads[0]
  const name = first.name
  book.start(game)
  first.name = 'Bypass'
  game.policy.pace = 2
  const edited = await book.capture(game)
  assert.equal(edited.length, 2)
  assert.deepEqual(await book.capture(game), edited)
  const old = await openPlan(edited[0])
  assert.equal(old.city.roads[0].name, name)
  assert.equal(old.policy.pace, 3)
  assert.equal((await openPlan(edited[1])).city.roads[0].name, 'Bypass')
  const branch = await book.branch(edited, 0)
  assert.equal(branch.game.sim.time, game.sim.time)
  assert.equal(branch.game.policy.pace, 3)
  assert.equal(branch.history.length, 1)
  assert.equal(game.city.roads[0].name, 'Bypass')
})

test('History survives worker archive and JSON save, with no duplicates on resume', async () => {
  const game = new Game(linton())
  const history = await new Book().capture(game)
  const camera = { x: 4, y: 5, zoom: 1 }
  const save = await unpack({ state: archive(game.save()), camera, history })
  const restored = JSON.parse(JSON.stringify(save))
  const book = new Book()
  const next = Game.load(restored.state)
  book.start(next, restored.history)
  assert.deepEqual(await book.capture(next), history)
  assert.deepEqual((await unpack(restored)).history, history)
})

test('History covers older and recent edits within both retention limits', async () => {
  const game = new Game(linton())
  const book = new Book(5, 1000000)
  for (let i = 0; i < 60; i++) {
    game.city.name = 'Port ' + i
    await book.capture(game)
  }
  const kept = await book.capture(game)
  assert.equal(kept.length, 5)
  assert.equal(kept[0].number, 1)
  assert.equal(kept.at(-1)?.number, 60)
  assert.ok(kept.some((x) => x.number > 10 && x.number < 45))
  const tight = new Book(99, kept[0].plan.length * 2.5)
  tight.start(game, kept)
  assert.equal((await tight.capture(game)).length, 2)
})

test('A stationary paused town is not repeated. A later change retains its own timestamp.', async () => {
  const game = new Game(linton())
  const book = new Book()
  book.start(game)
  game.sim.tick += 9000
  assert.equal((await book.capture(game)).length, 1)
  game.city.zones[0].occupied += 30
  const updated = await book.capture(game)
  assert.equal(updated.length, 2)
  assert.equal(updated[1].time, game.sim.time)
})

test('City film uses a common viewport and safely encodes the city name', async () => {
  const game = new Game(linton())
  game.city.name = 'A & <script>alert(1)</script>'
  const book = new Book()
  book.start(game)
  const old = game.city.roads.pop()!
  const frames = await book.capture(game)
  const plans = await Promise.all(frames.map(openPlan))
  const extent = viewport(plans.map((p) => p.city))
  for (const p of old.points) assert.ok(p.x >= extent.x && p.x <= extent.x + extent.width)
  assert.match(mapFrame(plans[0].city, extent, plans[1].city), /stroke-dasharray/)
  const film = await animatedMap(frames)
  assert.ok(!film.includes('<script'))
  assert.match(film, /&amp;/)
  assert.equal(film.match(/<animate /g)?.length, 2)
  assert.ok(!film.includes('NaN'))
})

test('Overlapping captures commit in order without mutating earlier archives', async () => {
  const game = new Game(linton())
  const book = new Book()
  const before = book.capture(game)
  game.city.name = 'East End'
  const after = book.capture(game)
  const latest = await after
  assert.equal(latest.length, 2)
  assert.equal((await before).length, 1)
  assert.equal((await openPlan(latest[1])).city.name, 'East End')
  assert.notEqual((await openPlan(latest[0])).city.name, 'East End')
})

test('Zoom follows the pointer and a focused view counts nearby blocks independently', () => {
  const city = linton()
  const bounds = viewport([city])
  const screen = navigate()
  const zoom = zoomBy(screen, 900, 200, 4)
  assert.equal(zoom.x + 0.75 * zoom.width, 900)
  assert.equal(zoom.y + zoom.height / 3, 200)
  assert.deepEqual(zoomBy(zoom, 900, 200, 0.1), screen)
  const move = panBy(zoom, 50, 22)
  assert.equal(move.x, zoom.x - 50)
  assert.equal(move.y, zoom.y - 22)
  const totals = visibleTotals(city, bounds)
  assert.equal(totals(screen).residents, growthBalance(city).residents)
  assert.ok(totals(zoom).residents < totals(screen).residents)
})

function metro(city: City) {
  city.transit = {
    stops: [
      { id: 10001, name: 'West', parking: 0, x: 10, y: 40 },
      { id: 10002, name: 'East', parking: 0, x: 140, y: 40 },
      { id: 10003, name: 'Lake', parking: 0, x: 340, y: 40 },
    ],
    lines: [service(20001, 'Blue', 'metro', [10001, 10002])],
  }
  return city.transit.lines[0]
}

test('Only the changed sections of an extended line are marked new', () => {
  const city = linton()
  const line = metro(city)
  const next = structuredClone(city)
  next.transit!.lines[0].stops.push(10003)
  const svg = mapFrame(city, viewport([city, next]), next)
  assert.equal((svg.match(/data-change="new-rail"/g) ?? []).length, 1)
  assert.equal((svg.match(/data-change="old-rail"/g) ?? []).length, 0)
  line.stops = [10001, 10003]
  assert.match(mapFrame(city, viewport([city, next]), next), /data-change="old-rail"/)
})

test('Snapshots record line openings once, without waiting for the next autosave', async () => {
  const game = new Game(linton())
  const book = new Book(4)
  book.start(game)
  const line = metro(game.city)
  game.revision++
  const archive = await book.recordOpening(game)
  assert.match(archive!.at(-1)!.opening!, /Blue/)
  assert.deepEqual(archive!.at(-1)!.opened, [line.id])
  assert.equal(book.recordOpening(game), undefined)
  game.revision++
  assert.equal(book.recordOpening(game), undefined)
  line.stops.push(10003)
  game.revision++
  const extended = await book.recordOpening(game)
  assert.match(extended!.at(-1)!.opening!, /Blue/)
  for (let i = 0; i < 6; i++) {
    game.city.name = 'Day ' + i
    await book.capture(game)
  }
  const frames = await book.capture(game)
  assert.ok(frames.some((f) => f.opening))
  assert.equal(frames.length, 4)
})

test('Occupancy changes include new and removed blocks, without counting a split as a boom', () => {
  const old = linton()
  const house = old.zones.find((z) => z.use === 'housing')!
  const next = structuredClone(old)
  const kept = next.zones.find((z) => z.id === house.id)!
  kept.occupied = house.occupied * 0.5
  next.zones.push({ ...kept, id: 65000, splitFrom: house.id })
  const afterSplit = occupancyChanges(old, next)
  assert.ok(afterSplit.every((x) => x.delta === 0))
  kept.occupied += 32
  const removed = next.zones.splice(
    next.zones.findIndex((z) => z.use === 'office'),
    1,
  )[0]
  const changes = occupancyChanges(old, next)
  assert.equal(
    Math.round(changes.filter((x) => x.zone.use === 'housing').reduce((s, x) => s + x.delta, 0)),
    32,
  )
  assert.equal(changes.find((x) => x.zone.id === removed.id)?.delta, -removed.occupied)
})

test('Terrain water appears on the plan and in exported animations', async () => {
  const city = linton()
  city.terrain = raster(
    { x: 0, y: 0, cell: 100, rows: 2, cols: 2 },
    new Float32Array(4),
    Uint8Array.of(0, 1, 1, 1),
  )
  const svg = mapFrame(city, viewport([city]))
  assert.match(svg, /data-water/)
  const film = await animatedMap(await new Book().capture(new Game(city)))
  assert.match(film, /data-water/)
})

test('hiding transit omits stations, opening highlights and rail changes from replay and export', async () => {
  const city = linton()
  const line = metro(city)
  const next = structuredClone(city)
  next.transit!.lines[0].stops.push(10003)
  const box = viewport([city, next])
  const hidden = mapFrame(city, box, next, undefined, [line.id], false)
  const streets = { ...city, transit: undefined }
  assert.equal(hidden, mapFrame(streets, box, { ...next, transit: undefined }))
  const frames = await new Book().capture(new Game(city))
  assert.match(await animatedMap(frames), /#863573/)
  assert.doesNotMatch(await animatedMap(frames, false), /#863573/)
})
