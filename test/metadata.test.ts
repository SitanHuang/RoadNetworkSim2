import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { applyMetadata } from '../src/city/metadata.ts'
import { service } from '../src/transit/model.ts'
import { Editor } from '../src/ui/editor.ts'
import { View } from '../src/ui/view.ts'
import { applySetting } from '../src/ui/settings.ts'
import { corridor } from './fixture.ts'

function starter() {
  const city = corridor()
  const stops = [0, 1200].map((x) => ({
    id: city.next++,
    x,
    y: 0,
    name: 'Station ' + x,
    parking: 0,
  }))
  city.transit = {
    stops,
    lines: [
      service(
        city.next++,
        'Metro',
        'metro',
        stops.map((s) => s.id),
      ),
    ],
  }
  return new Game(city)
}

test('renames and line colours are reversible without replacing traffic or transit', () => {
  const game = starter()
  for (let i = 0; i < 300; i++) game.step()
  const { city, sim, access } = game
  const { graph, transit, demand } = sim
  const line = city.transit!.lines[0]
  const stop = city.transit!.stops[0]
  const lane = sim.traffic.values().next().value!
  const mirror = structuredClone(city)
  const initial = structuredClone(city)
  const before = structuredClone(sim.save())
  const flush = () => {
    applyMetadata(mirror, structuredClone(game.drainMetadata()))
    assert.deepEqual(mirror, city)
    assert.deepEqual(game.drainMetadata(), [])
    assert.equal(game.revision, 0)
    assert.equal(game.previousLayout, undefined)
    assert.equal(game.access, access)
    assert.equal(game.city, city)
    assert.equal(sim.graph, graph)
    assert.equal(sim.traffic.get(lane.edge.id), lane)
    assert.equal(sim.transit, transit)
    assert.equal(sim.demand, demand)
    assert.deepEqual(structuredClone(sim.save()), before)
  }
  game.metadata(
    { type: 'line', id: line.id, name: 'Interim', color: '#ffe112' },
    { type: 'line', id: line.id, name: 'Crosstown' },
    { type: 'stop', id: stop.id, name: 'Park' },
    { type: 'node', id: city.nodes[0].id, name: 'North Plaza' },
  )
  assert.equal(transit.network.lines.get(line.id)!.name, 'Crosstown')
  assert.equal(transit.network.lines.get(line.id)!.color, '#ffe112')
  assert.equal(transit.network.stops.get(stop.id)!.name, 'Park')
  flush()
  game.undo()
  assert.deepEqual(city, initial)
  flush()
  game.undo(true)
  flush()
  assert.equal(line.name, 'Crosstown')
  assert.equal(Game.load(structuredClone(game.save())).city.transit!.lines[0].color, '#ffe112')
})

test('real layouts are kept for experiments across metadata undo and redo', () => {
  const game = starter()
  const id = game.city.roads[0].id
  game.metadata({ type: 'road', id, name: 'River Road' })
  game.edit((c) => {
    c.roads[0].speed = 30
  })
  assert.deepEqual(game.drainMetadata(), [])
  game.metadata({ type: 'road', id, name: 'Canal Road' })
  assert.equal(game.previousLayout?.roads[0].name, 'River Road')
  assert.equal(game.previousLayout?.roads[0].speed, 40)
  game.city.zones[0].occupied = 555
  game.undo()
  assert.equal(game.revision, 1)
  assert.equal(game.city.roads[0].name, 'River Road')
  game.undo()
  assert.equal(game.revision, 2)
  assert.equal(game.city.zones[0].occupied, 555)
  assert.equal(game.previousLayout, undefined)
  assert.deepEqual(game.drainMetadata(), [])
  game.undo()
  assert.equal(game.city.roads[0].name, 'Main')
  for (let i = 0; i < 3; i++) game.undo(true)
  assert.equal(game.city.roads[0].speed, 30)
  assert.equal(game.city.roads[0].name, 'Canal Road')
  assert.equal(game.revision, 3)
  game.undo()
  game.metadata({ type: 'road', id, name: 'Field Way' })
  assert.equal(game.future.length, 0)
})

test('street, corridor, junction and district labels can be edited in place', () => {
  const game = starter()
  const v = new View()
  const editor = Object.assign(Object.create(Editor.prototype), {
    game,
    v,
    render: () => {},
  }) as Editor
  const [a, b] = game.city.roads
  const node = game.city.nodes[0]
  const zone = game.city.zones[0]
  a.generated = { group: 1, label: 'Main' }
  zone.automatic = true
  v.selection = { type: 'road', id: a.id }
  editor.change('name', 'College')
  editor.roadAction('corridor')
  assert.equal(b.name, 'College')
  assert.deepEqual(b.generated, a.generated)
  game.undo()
  assert.equal(b.name, 'Main')
  assert.ok(!('generated' in b))
  v.selection = { type: 'node', id: node.id }
  editor.change('name', 'Junction')
  assert.equal(node.name, 'Junction')
  v.selection = { type: 'zone', id: zone.id }
  editor.change('name', 'University')
  assert.equal(zone.name, 'University')
  assert.equal(zone.automatic, false)
  game.undo()
  assert.equal(zone.automatic, true)
  assert.equal(game.revision, 0)
  v.selection = { type: 'road', id: a.id }
  editor.roadAction('reverse')
  assert.equal(game.revision, 1)
})

test('an automatic gateway follows road names until the gateway is named manually', () => {
  const city = corridor()
  city.boundary = 1
  city.roads[0].kind = city.roads[2].kind = 'highway'
  const game = new Game(city)
  const [a, , , b] = city.nodes
  const original = b.gateway!.through
  const v = new View()
  const editor = Object.assign(Object.create(Editor.prototype), {
    game,
    v,
    render: () => {},
  }) as Editor
  v.selection = { type: 'road', id: city.roads[0].id }
  editor.change('name', 'Parkway')
  assert.equal(a.gateway!.name, 'West · Parkway')
  v.selection = { type: 'node', id: a.id }
  editor.change('gateway/name', 'Airport')
  assert.equal(a.gateway!.name, 'Airport')
  assert.equal(a.gateway!.automatic, false)
  assert.ok(b.gateway!.through > original)
  game.undo()
  assert.equal(a.gateway!.automatic, true)
  assert.equal(b.gateway!.through, original)
  assert.equal(a.gateway!.name, 'West · Parkway')
  game.undo()
  assert.equal(a.gateway!.name, 'West · Main')
  assert.equal(game.revision, 0)
})

test('an automatic naming language change restores the labels in use before the change', () => {
  const city = corridor()
  city.boundary = 1
  city.roads[0].kind = 'highway'
  city.roads[0].generated = { group: 5, label: 'Main' }
  city.roads[1].generated = { group: 6, label: 'Customised' }
  city.zones[0].generated = { group: 8, label: city.zones[0].name }
  const game = new Game(city)
  const original = structuredClone(city)
  const peer = structuredClone(city)
  const v = new View()
  const flush = () => {
    applyMetadata(peer, structuredClone(game.drainMetadata()))
    assert.deepEqual(peer, city)
    assert.equal(game.revision, 0)
  }
  applySetting(game, v, 'naming', 'zh')
  flush()
  assert.match(city.roads[0].name, /高速公路|快速路/)
  assert.equal(city.nodes[0].gateway!.name, 'West · ' + city.roads[0].name)
  assert.equal(city.roads[1].name, 'Main')
  assert.match(city.zones[0].name, /[\u3400-\u9fff]/)
  const chinese = structuredClone(city)
  applySetting(game, v, 'naming', 'off')
  flush()
  assert.equal(city.naming, 'off')
  assert.equal(city.roads[0].name, chinese.roads[0].name)
  game.undo()
  game.undo()
  flush()
  assert.deepEqual(city, original)
  game.undo(true)
  flush()
  assert.deepEqual(city, chinese)
})
