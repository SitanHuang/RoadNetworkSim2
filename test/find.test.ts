import assert from 'node:assert/strict'
import test from 'node:test'
import { corridor } from './fixture.ts'
import { search } from '../src/ui/panels.ts'

test('Find distinguishes sections with a shared road name and looks up report IDs', () => {
  const city = corridor()
  city.nodes[0].name = 'Market <Square>'
  const results = search(city, 'main')
  for (const road of city.roads) assert.ok(results.includes('data-action="focus/' + road.id + '"'))
  assert.match(search(city, 'Road 6'), /focus\/6/)
  assert.match(search(city, '#6'), /focus\/6/)
  assert.doesNotMatch(search(city, '#6'), /focus\/7/)
  assert.match(search(city, 'Junction 2'), /node-id\/2/)
  assert.match(search(city, 'square'), /Market &lt;Square&gt;/)
})
