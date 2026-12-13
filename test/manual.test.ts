import { pages, groups, related } from '../src/ui/manual/catalog.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildIndex, searchIndex, terms } from '../src/ui/manual/search.ts'

const index = buildIndex({
  trips: ['Transfers', '<p>Metro platforms at Chicago stations.</p>'],
  stations: [
    'Stations and platforms',
    '<p>Place a building.</p><h3>Chicago platforms</h3><p>Choose <b>Metro</b> under Stops.</p>',
  ],
  transit: ['Bus, metro and regional rail', '<p>Metro trains serve stations.</p>'],
  roads: ['Roads', '<h3>Bézier curves</h3><p>Use the curve tool.</p>'],
})

test('wiki ranks titles ahead of passing references and links to the strongest matching section', () => {
  assert.equal(searchIndex(index, 'platform')[0].id, 'stations')
  const results = searchIndex(index, 'Chicago platform')
  assert.equal(results[0].id, 'stations')
  assert.equal(results[0].section, 1)
  assert.match(results[0].excerpt, /Chicago platforms/)
  assert.equal(results.length, 2)
  assert.equal(searchIndex(index, 'regional vs metro')[0].id, 'transit')
})

test('wiki matches variants, partial terms and accents without interpreting markup', () => {
  assert.equal(searchIndex(index, '  BEZIER  curv ')[0].id, 'roads')
  assert.equal(searchIndex(index, 'how to build a platform')[0].id, 'stations')
  assert.equal(searchIndex(index, 'platforms metro').filter((r) => r.id === 'stations').length, 1)
  assert.deepEqual(terms('P+R'), ['p+r'])
  for (const q of ['<h3>', 'zzzz', '', '.*', 'platform truck'])
    assert.deepEqual(searchIndex(index, q), [])
})

test('wiki contents list every page once and all article links resolve', () => {
  assert.deepEqual(Object.values(groups).flat().sort(), Object.keys(pages).sort())
  for (const [id, [, html]] of Object.entries(pages)) {
    const links = Array.from(html.matchAll(/data-action="help\/(\w+)"/g), (match) => match[1])
    for (const target of [...links, ...(related[id] ?? [])])
      assert.ok(pages[target], id + ' → ' + target)
  }
})

test('search resolves player questions, control names and diagnostic messages in the offline wiki', () => {
  const real = buildIndex(pages).filter((page) => page.id !== 'index')
  for (const [query, page] of Object.entries({
    'how to build platforms like in Chicago': 'stations',
    'differences between regional and metro': 'transit',
    'right on red': 'junctions',
    'U-turn': 'junctions',
    intercity: 'region',
    'outside minutes': 'region',
    headway: 'schedule',
    'Exit full': 'traffic',
    'empty line': 'riders',
    'traffic lights': 'junctions',
    'P+R': 'parking',
    Bézier: 'roads',
    footbridge: 'walk',
    'inbound outbound': 'split',
    'mode split': 'split',
    'fixed rush hour': 'demand',
    'journey origins': 'riders',
    boardings: 'riders',
    'rolling average': 'stats',
    'queue ranking': 'stats',
    'vehicle-minutes': 'stats',
    'mean storage': 'stats',
    'short gaps': 'stats',
    'road trips': 'stats',
    'pin baseline': 'stats',
    'platform length': 'stations',
  }))
    assert.equal(searchIndex(real, query)[0]?.id, page, query)
  assert.match(searchIndex(real, 'exit full')[0].excerpt, /Exit full/)
})
