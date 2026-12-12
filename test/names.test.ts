import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { develop } from '../src/city/growth.ts'
import { nameNew, renameGenerated } from '../src/city/names.ts'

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
  assert.equal(nameNew(city, ext, label), label)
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
