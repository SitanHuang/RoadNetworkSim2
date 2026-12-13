import assert from 'node:assert/strict'
import test from 'node:test'
import { RoadDraft } from '../src/ui/roads/road-draft.ts'
import { corridor } from './fixture.ts'
import { nameNew, nameExtension } from '../src/city/names.ts'
import { emptyCity } from '../src/core/model.ts'
import { Game, corridorIds } from '../src/city/game.ts'
import { innerBeijing } from '../src/city/beijing-inner.ts'
import { splitRoad, reverseRoad, removeRoad, addRoad } from '../src/core/network.ts'
import {
  corridorPaths,
  roadChain,
  stretch,
  namedRoads,
  applyRoadEdit,
  exceptions,
  corridorFor,
  disband,
} from '../src/city/road-corridors.ts'

test('a physical alignment crosses name and speed changes and excludes side streets and ramps', () => {
  const c = corridor()
  c.roads[1].closed = true
  c.roads[2].name = 'Other'
  reverseRoad(c.roads[2])
  addRoad(
    c,
    [
      { x: 400, y: 0 },
      { x: 400, y: 200 },
    ],
    'street',
  )
  addRoad(
    c,
    [
      { x: 1200, y: 0 },
      { x: 1500, y: 0 },
    ],
    'ramp',
    { name: 'Main' },
  )
  const path = roadChain(c, c.roads[1])
  assert.deepEqual(path.nodes, [1, 2, 3, 4])
  assert.deepEqual(stretch(path, 2, 4), [6, 7])
  assert.deepEqual(stretch(path, 3, 1), [5, 6])
  assert.deepEqual(namedRoads(c, c.roads[0]), [5, 6])
  assert.deepEqual(namedRoads(c, c.roads[3]), [])
})

test('a combined edit updates route geometry in one undo step, preserves exceptions and survives saving', () => {
  const game = new Game(corridor(), 0)
  const ids = new Set([5, 6, 7])
  game.edit((c) =>
    applyRoadEdit(
      c,
      ids,
      { speed: 60, lanes: 2, policy: { from: 7, to: 9, exclude: ['truck'] } },
      { name: 'Crosstown' },
    ),
  )
  const group = corridorFor(game.city, 5)!
  assert.equal(group.name, 'Crosstown')
  assert.equal(game.past.length, 1)
  assert.equal(game.sim.graph.edges.get(-7)!.limit, 60 / 3.6)
  assert.equal(game.sim.traffic.get(5)!.lanes.length, 2)
  game.undo()
  assert.equal(game.city.corridors, undefined)
  assert.equal(game.city.roads[2].speed, 40)
  game.undo(true)
  game.edit((c) => {
    c.roads[0].speed = 30
    c.roads[1].policy!.exclude.push('bus')
  })
  const load = Game.load(JSON.parse(JSON.stringify(game.save())))
  load.edit((c) =>
    applyRoadEdit(c, ids, { speed: 70, lanes: 3, policy: null }, { ...group, keep: true }),
  )
  assert.deepEqual(
    load.city.roads.map((r) => [r.speed, r.lanes]),
    [
      [30, 3],
      [70, 3],
      [70, 3],
    ],
  )
  assert.deepEqual(
    load.city.roads.map((r) => r.policy?.exclude),
    [undefined, ['truck', 'bus'], undefined],
  )
  assert.deepEqual(exceptions(load.city.roads[0], corridorFor(load.city, 5)!), ['speed'])
  load.edit((c) => applyRoadEdit(c, new Set([5]), corridorFor(c, 5)!.defaults))
  assert.equal(load.city.roads[0].speed, 70)
})

test('splits inherit membership and a change of members leaves removed roads alone', () => {
  const c = corridor()
  applyRoadEdit(c, new Set([5, 6]), { speed: 60 }, { name: 'Main' })
  const part = splitRoad(c, 5, 'b', 100, 3)
  const group = corridorFor(c, part.id)!
  assert.equal(group.name, 'Main')
  assert.deepEqual(exceptions(part, group), ['lanes'])
  applyRoadEdit(c, new Set([5, part.id, 7]), { speed: 50 }, group)
  assert.equal(corridorFor(c, 6), undefined)
  assert.equal(c.roads.find((r) => r.id === 6)!.speed, 60)
  assert.equal(corridorFor(c, 7)?.name, 'Main')
  removeRoad(c, part.id)
  removeRoad(c, 7)
  removeRoad(c, 5)
  assert.equal(c.corridors?.length, 0)
})

test('a corridor cannot silently move a section out of another group', () => {
  const c = corridor()
  applyRoadEdit(c, new Set([5, 6]), {}, { name: 'Trunk' })
  assert.throws(() => applyRoadEdit(c, new Set([6, 7]), { speed: 80 }, { name: 'Branch' }), /Trunk/)
  disband(c, c.corridors![0].id)
  assert.equal(corridorFor(c, 5), undefined)
  assert.equal(c.roads[0].speed, 40)
})

test('Beijing groups both Second Ring carriageways and separates Chang’an from connecting avenues', () => {
  const c = innerBeijing()
  const ring = c.corridors!.find((group) => group.name === '二环路')!
  const roads = c.roads.filter((r) => r.corridor === ring.id)
  assert.equal(roads.length, 95)
  assert.ok(roads.every((r) => r.oneWay && r.kind === 'highway'))
  const a = roadChain(c, roads[0])
  assert.equal(a.nodes[0], a.nodes.at(-1))
  const b = roadChain(
    c,
    roads.find((r) => !a.ids.includes(r.id))!,
  )
  assert.equal(b.nodes[0], b.nodes.at(-1))
  assert.deepEqual(new Set([...a.ids, ...b.ids]), new Set(roads.map((r) => r.id)))
  assert.equal(stretch(a, a.nodes.at(-2)!, a.nodes[2]).length, 3)
  const changan = c.corridors!.find((group) => group.name === '长安街')!
  const avenue = c.roads.filter((r) => r.corridor === changan.id)
  assert.ok(avenue.some((r) => r.name === '东长安街') && avenue.some((r) => r.name === '西长安街'))
  assert.ok(
    avenue.every((r) => r.points.every((p) => p.y === 13425 && p.x >= 17550 && p.x <= 20625)),
  )
})

test('adding a section applies submitted fields even when existing exceptions are protected', () => {
  const c = corridor()
  applyRoadEdit(c, new Set([5, 6]), { speed: 60 }, { name: 'Main' })
  c.roads[0].speed = 20
  applyRoadEdit(c, new Set([5, 6, 7]), { speed: 70 }, { ...c.corridors![0], keep: true })
  assert.deepEqual(
    c.roads.map((r) => r.speed),
    [20, 70, 70],
  )
  c.roads[0].roundabout = 2
  assert.throws(() => roadChain(c, c.roads[0]), /roundabout/i)
})

test('corridor times follow each continuous direction and break at prohibited turns', () => {
  const c = corridor()
  const ids = new Set([5, 6, 7])
  const sim = new Game(c, 0).sim
  assert.deepEqual(corridorPaths(sim.graph, ids), [
    [5, 6, 7],
    [-7, -6, -5],
  ])
  c.nodes[1].banned.push([5, 6])
  assert.deepEqual(corridorPaths(new Game(c, 0).sim.graph, ids), [[5], [6, 7], [-7, -6, -5]])
})

test('a stretch keeps its save preference when the endpoint moves', () => {
  const c = corridor()
  const d = new RoadDraft(c, c.roads[0])
  d.choose('stretch')
  d.save = true
  d.setEnd('to', 4)
  assert.equal(d.saving, true)
  assert.equal(d.ids.size, 3)
})

test('a local policy is not the starting policy for a whole corridor', () => {
  const c = corridor()
  applyRoadEdit(
    c,
    new Set([5, 6]),
    { policy: { from: 8, to: 16, exclude: ['truck'] } },
    { name: 'Main' },
  )
  c.roads[0].policy!.exclude.push('bus')
  const d = new RoadDraft(c, c.roads[0])
  assert.deepEqual(d.rule.exclude, ['truck'])
  d.choose('section')
  assert.deepEqual(d.rule.exclude, ['truck', 'bus'])
})

test('a failed budget check leaves the entire draft unapplied', () => {
  const game = new Game(corridor())
  game.policy.mode = 'budget'
  game.policy.balance = 1
  const d = new RoadDraft(game.city, game.city.roads[0])
  d.patch = { lanes: 5, speed: 100 }
  d.save = true
  assert.ok(d.charge > 1)
  assert.throws(() => d.apply(game), /balance/)
  assert.equal(game.past.length, 0)
  assert.equal(game.city.corridors, undefined)
  assert.ok(game.city.roads.every((r) => r.lanes === 1 && r.speed === 40))
})

test('a fork cannot transfer an alignment name to both diverging arms', () => {
  const c = emptyCity()
  for (const [x, y] of [
    [-180, 0],
    [145, 96],
    [147, -80],
  ]) {
    addRoad(
      c,
      [
        { x: 0, y: 0 },
        { x, y },
      ],
      'street',
    )
  }
  assert.deepEqual(corridorIds(c, c.roads[1].id), new Set([c.roads[0].id, c.roads[1].id]))
})

test('a local extension of a named avenue does not select the avenue by default', () => {
  const c = corridor()
  c.roads[0].kind = 'avenue'
  const draft = new RoadDraft(c, c.roads[2])
  assert.deepEqual(draft.ids, new Set([6, 7]))
  draft.choose('named')
  assert.deepEqual(draft.ids, new Set([5, 6, 7]))
})
test('a connection between two names favours the hand-named road in either drawing direction', () => {
  for (const reverse of [false, true]) {
    const c = emptyCity()
    c.naming = 'en'
    const a = { x: 0, y: 0 },
      b = { x: 160, y: 0 }
    nameNew(c, addRoad(c, [{ x: -160, y: 0 }, a], 'street'))
    addRoad(c, [b, { x: 320, y: 0 }], 'street', { name: 'Grand Street' })
    const gap = addRoad(c, reverse ? [b, a] : [a, b], 'street')
    nameExtension(c, gap)
    assert.equal(gap[0].name, 'Grand Street')
  }
})
