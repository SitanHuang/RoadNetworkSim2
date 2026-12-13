import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { archive, unpack } from '../src/runtime/archive.ts'
import { Book, openPlan } from '../src/history/book.ts'
import { viewport } from '../src/history/extent.ts'
import { animatedMap, mapFrame } from '../src/history/map.ts'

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
