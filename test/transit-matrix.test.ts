import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { preset } from '../src/presets/index.ts'
import { service } from '../src/transit/model.ts'
import { matrix } from '../src/transit/matrix.ts'

function fixture() {
  const city = emptyCity()
  const stops = ['Central', 'Central east', 'Market', 'Library', 'Airport'].map((name, i) => ({
    id: city.next++,
    x: [0, 108, 1400, 3000, 4100][i],
    y: 0,
    name,
    parking: 0,
  }))
  const lines = [
    service(city.next++, 'Blue', 'metro', [1, 3]),
    service(city.next++, 'Orange', 'metro', [2, 4]),
    service(city.next++, 'Green', 'metro', [1, 4]),
    service(city.next++, 'Local', 'rail', [5, 4]),
  ]
  lines[0].color = '#1265ab'
  city.transit = { stops, lines }
  return city
}

test('transfer times distinguish the arrival platform from the destination of the walk', () => {
  const city = fixture()
  const html = matrix(new Game(city))
  assert.match(html, /tx\/line\/6/)
  assert.match(html, /#1265ab/)
  assert.match(
    html,
    /data-action="tx\/stop\/1"[^>]*Blue → Orange[^>]*Central → Central east[^>]*>125</,
  )
  assert.match(
    html,
    /data-action="tx\/stop\/2"[^>]*Orange → Blue[^>]*Central east → Central[^>]*>125</,
  )
  assert.match(html, /data-action="tx\/stop\/1"[^>]*Blue → Green[^>]*>45</)
  assert.doesNotMatch(html, /Blue → Local/)
  // The shared stop at Library is faster than walking from Central east.
  assert.match(html, /Orange → Green[^>]*Library[^>]*>45</)
})

test('only routable lines contribute transfers and user names are escaped', () => {
  const city = fixture()
  const plan = city.transit!
  plan.lines[1].enabled = false
  plan.lines[0].name = 'North <a>'
  plan.stops[0].name = 'Grand <img>'
  plan.lines.push(service(city.next++, 'Disconnected bus', 'bus', [1, 3]))
  const html = matrix(new Game(city))
  assert.match(html, /North &lt;a&gt;/)
  assert.match(html, /Grand &lt;img&gt;/)
  assert.doesNotMatch(html, /Orange|Disconnected bus|<img>|<a>/)
  assert.match(matrix(new Game(emptyCity())), /two lines/)
})

test('Chicago includes shared stops and walking interchanges between subway platforms', () => {
  const html = matrix(new Game(preset('chicago')))
  assert.match(html, /Green Line → Pink Line/)
  assert.match(html, /Red Line → Blue Line/)
  assert.match(html, /Loop Local/)
})

test('isolated lines do not produce a square array of empty controls', () => {
  const city = emptyCity()
  const stops = Array.from({ length: 120 }, (_, i) => ({
    id: city.next++,
    name: String(i),
    parking: 0,
    x: i * 1000,
    y: 0,
  }))
  const lines = Array.from({ length: 60 }, (_, i) =>
    service(city.next++, 'Rail ' + i, 'rail', [i * 2 + 1, i * 2 + 2]),
  )
  city.transit = { stops, lines }
  const html = matrix(new Game(city))
  assert.match(html, /Rail 59/)
  assert.ok(html.length < 70000)
  assert.doesNotMatch(html, /tx\/stop\//)
})

test('the transfer filter selects the arriving line and keeps connections to other modes', () => {
  const html = matrix(new Game(fixture()), 'rail')
  assert.match(html, /Local → Green/)
  assert.doesNotMatch(html, /Green → Local/)
})
