import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { develop } from '../src/city/growth.ts'
import { nameNew, nameDrawn, renameGenerated } from '../src/city/names.ts'

test('a named chain keeps a common name when split and a language change spares custom names', () => {
  const city = emptyCity()
  city.naming = 'zh'
  const roads = addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 1200, y: 0 },
    ],
    'street',
  )
  develop(city, roads)
  const label = nameNew(city, roads)
  assert.match(label, /路|街|巷/)
  assert.ok(city.zones.every((z) => /[\u3400-\u9fff]/.test(z.name)))
  const ext = addRoad(
    city,
    [
      { x: 1200, y: 0 },
      { x: 1800, y: 10 },
    ],
    'street',
  )
  assert.equal(nameDrawn(city, ext), label)
  const cross = addRoad(
    city,
    [
      { x: 500, y: -100 },
      { x: 500, y: 100 },
    ],
    'street',
    { name: 'Station Road' },
  )
  nameNew(city, cross)
  assert.equal(city.roads.filter((r) => r.name === label).length, 3)
  city.zones[0].name = 'Jade Square'
  city.naming = 'en'
  renameGenerated(city)
  assert.equal(city.zones[0].name, 'Jade Square')
  assert.equal(cross[0].name, 'Station Road')
  assert.match(roads[0].name, /Road|Street|Lane/)
  assert.equal(city.roads.filter((r) => r.name === roads[0].name).length, 3)
})

test('different corridors receive distinct names and generated names can be disabled', () => {
  const c = emptyCity()
  c.naming = 'en'
  for (let i = 0; i < 300; i++)
    nameNew(
      c,
      addRoad(
        c,
        [
          { x: 0, y: i * 80 },
          { x: 100, y: i * 80 },
        ],
        'street',
      ),
    )
  assert.equal(new Set(c.roads.map((r) => r.name)).size, 300)
  c.naming = 'off'
  assert.equal(
    nameNew(
      c,
      addRoad(
        c,
        [
          { x: 0, y: -80 },
          { x: 100, y: -80 },
        ],
        'street',
      ),
    ),
    '',
  )
})

test('drawing through crossings continues a named road from either end without renaming existing sections', () => {
  for (const reverse of [true, false]) {
    const city = emptyCity()
    city.naming = 'en'
    const a = { x: 0, y: 0 },
      b = { x: 400, y: 0 }
    addRoad(city, [{ x: -200, y: 0 }, a], 'street', { name: 'East Road' })
    addRoad(
      city,
      [
        { x: 200, y: -200 },
        { x: 200, y: 200 },
      ],
      'street',
      { name: 'Cross' },
    )
    const sections = addRoad(city, reverse ? [b, a] : [a, b], 'street')
    nameDrawn(city, sections)
    city.naming = 'zh'
    renameGenerated(city)
    assert.deepEqual(
      sections.map((r) => r.name),
      ['East Road', 'East Road'],
    )
    assert.equal(city.roads.filter((r) => r.name === 'Cross').length, 2)
  }
})

test('changes of class, sharp turns and opposing one-way streets start fresh names', () => {
  for (const kind of ['street', 'avenue', 'highway', 'ramp'] as const) {
    const city = emptyCity()
    city.naming = 'en'
    const a = { x: 0, y: 0 },
      b = { x: 200, y: 0 },
      c = { x: 400, y: 0 }
    addRoad(city, [a, b], kind, { name: 'Waterfront', oneWay: true })
    const extension = addRoad(city, [b, c], kind, { oneWay: true })
    nameDrawn(city, extension)
    assert.equal(extension[0].name, 'Waterfront')
    for (const piece of [
      addRoad(city, [{ x: 600, y: 0 }, c], kind, { oneWay: true }),
      addRoad(city, [b, { x: 200, y: 200 }], kind),
      addRoad(city, [{ x: -200, y: 0 }, a], kind === 'avenue' ? 'street' : 'avenue'),
    ]) {
      nameDrawn(city, piece)
      assert.ok(piece[0].name)
      assert.notEqual(piece[0].name, 'Waterfront')
    }
  }
})

test('the drawing start wins a conflict, with explicit and one-shot overrides', () => {
  const city = emptyCity()
  city.naming = 'en'
  const draw = (x: number, end: number, name = '', fresh = false) => {
    const pieces = addRoad(
      city,
      [
        { x, y: 0 },
        { x: end, y: 0 },
      ],
      'street',
      { name },
    )
    nameDrawn(city, pieces, fresh)
    return pieces[0]
  }
  const west = draw(0, 100, 'West')
  const east = draw(200, 300, 'East')
  assert.equal(draw(200, 100).name, 'East')
  assert.equal(west.name, 'West')
  assert.equal(east.name, 'East')
  assert.equal(draw(300, 400, 'Chosen').name, 'Chosen')
  const fresh = draw(400, 500, '', true)
  assert.notEqual(fresh.name, 'Chosen')
  const continuation = draw(500, 600)
  city.naming = 'zh'
  renameGenerated(city)
  assert.match(fresh.name, /\p{Script=Han}/u)
  assert.equal(continuation.name, fresh.name)
})

test('a perpendicular expressway at a two-arm junction starts a new name', () => {
  const city = emptyCity()
  city.naming = 'en'
  const corner = { x: 200, y: 0 }
  addRoad(city, [{ x: 0, y: 0 }, corner], 'highway', { name: 'East Expressway' })
  const exit = addRoad(city, [corner, { x: 200, y: 200 }], 'highway')
  nameDrawn(city, exit)
  assert.notEqual(exit[0].name, 'East Expressway')
})
