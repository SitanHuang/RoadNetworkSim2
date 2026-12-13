import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game } from '../src/city/game.ts'
import { compare, type TrialSpec } from '../src/experiment/compare.ts'
import {
  experimentAction,
  experimentPanel,
  loadTrialPlans,
  selectTrialJunction,
  updateTrialSettings,
} from '../src/experiment/ui.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

function saved(game: Game, label: string) {
  return { save: { state: game.save(false), camera: { x: 0, y: 0, zoom: 1 } }, label }
}

function trial() {
  const game = new Game(corridor())
  const settings = { day: 1, start: 8 * 3600000, minutes: 5, warmup: 1, limit: 5, seed: 33 }
  const elements = new Map<string, HTMLElement>()
  function element(id: string) {
    if (!elements.has(id)) elements.set(id, {} as HTMLElement)
    return elements.get(id)!
  }
  Object.assign(element('trial-options'), {
    querySelectorAll: () =>
      Object.entries(settings).map(([name, valueAsNumber]) => ({
        name,
        valueAsNumber,
        validity: { valid: true },
        reportValidity: () => true,
      })),
  })
  let spec: TrialSpec
  let finish: () => void
  class TrialWorker {
    onmessage!: (event: { data: unknown }) => void
    postMessage(message: { spec: TrialSpec }) {
      spec = structuredClone(message.spec)
      finish = () => this.onmessage({ data: { type: 'trial-result', result: compare(spec) } })
    }
    terminate() {}
  }
  Object.assign(globalThis, {
    Worker: TrialWorker,
    workerSource: '',
    document: { getElementById: element },
  })
  const action = (key: string) => experimentAction('trial/' + key, game, () => {})
  return {
    game,
    panel: () => experimentPanel(game),
    action,
    element,
    settings,
    run() {
      action('run')
      finish()
      return spec
    },
  }
}

test('a saved reference supplies demand and the day while B follows edits to the active map', () => {
  const { game, panel, action, run } = trial()
  assert.match(panel(), /trial\/saved/)
  action('pin')
  assert.match(panel(), /trial\/saved/)
  const a = new Game(corridor(), 4 * 86400 + 600)
  a.scale = 1.5
  a.policy.market = 'regional'
  a.policy.demandMinute = 480
  a.sim.demand.events.push({ zone: 9, start: 28800, duration: 60, volume: 30, outbound: false })
  loadTrialPlans(game, saved(a, '<Friday>'))
  a.city.roads[0].closed = true
  a.sim.demand.events.length = 0
  assert.match(panel(), /Saved · &lt;Friday&gt;/)
  assert.match(panel(), /24 h · Day 5/)
  assert.match(panel(), /B · New town · Current map/)
  game.edit((city) => {
    city.roads[1].speed = 60
  })
  const spec = run()
  assert.equal(spec.before.roads[0].closed, false)
  assert.equal(spec.after.roads[1].speed, 60)
  assert.equal(spec.scale, 1.5)
  assert.equal(spec.demandMinute, 480)
  assert.equal(spec.market, 'regional')
  assert.equal(spec.events!.length, 1)
  assert.match(panel(), /zone-id\//)
  game.undo()
  assert.match(panel(), /Plan B has changed/)
  assert.doesNotMatch(panel(), /Unserved/)
})

test('a saved B supplies the service guide and remains independent of the open city', () => {
  const { game, panel, action, run, element, settings } = trial()
  const a = new Game(corridor())
  const b = new Game(corridor())
  b.city.nodes[1].control = 'signal'
  b.city.transit = {
    stops: [0, 1200].map((x, i) => ({ id: i + 10, x, y: 0, name: 'Station ' + i, parking: 0 })),
    lines: [service(20, 'Cross town', 'metro', [10, 11])],
  }
  const active = structuredClone(game.save(false))
  loadTrialPlans(game, saved(a, 'Morning'), saved(b, '<Proposal>'))
  b.city.transit.lines[0].name = 'Replacement'
  assert.match(panel(), /Saved · &lt;Proposal&gt;/)
  assert.match(panel(), /For Cross town in B/)
  action('warmup')
  assert.match(panel(), /name="warmup".*value="15"/)
  const spec = run()
  assert.equal(spec.after.transit!.lines[0].name, 'Cross town')
  assert.deepEqual(game.save(false), active)
  game.edit((city) => {
    city.roads[0].speed = 60
  })
  assert.match(panel(), /Unserved/)
  assert.doesNotMatch(panel(), /Draw a district before/)
  assert.doesNotMatch(panel(), /Plan B has changed|Revision|zone-id\/|node-id\/|focus\//)
  selectTrialJunction(game, 2)
  assert.match(element('trial-junction-results').innerHTML, /Junction 2/)
  assert.doesNotMatch(element('trial-junction-results').innerHTML, /node-id\/|focus\//)
  settings.seed++
  updateTrialSettings(game)
  assert.equal(element('trial-output').hidden, true)
  settings.seed--
  updateTrialSettings(game)
  assert.equal(element('trial-output').hidden, false)
  action('clear')
  assert.doesNotMatch(panel(), /Proposal|Unserved/)
})

test('a rename preserves identity but unrelated locations with the same IDs get a warning', () => {
  const { game, panel } = trial()
  const a = new Game(corridor())
  a.city.name = 'Before'
  loadTrialPlans(game, saved(a, 'A'))
  assert.doesNotMatch(panel(), /Check the maps/)
  game.edit((city) => {
    for (const p of city.zones[0].polygon) p.y += 500
  })
  assert.match(panel(), /Check the maps.*Zone 8/)
  game.undo()
  assert.doesNotMatch(panel(), /Check the maps/)
  for (const node of a.city.nodes) node.x += 3000
  loadTrialPlans(game, saved(a, 'A'), saved(game, 'B'))
  assert.match(panel(), /Check the maps.*Junction 1/)
})

test('the warning distinguishes removed endpoints from IDs reused in a different place', () => {
  const { game, panel } = trial()
  const a = new Game(corridor())
  game.edit((city) => {
    city.zones = []
  })
  loadTrialPlans(game, saved(a, 'A'))
  assert.match(panel(), /B has none of the zone IDs from A/)
  assert.doesNotMatch(panel(), /different locations/)
})
