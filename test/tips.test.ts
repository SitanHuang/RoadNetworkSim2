import test from 'node:test'
import assert from 'node:assert/strict'
import { actionTip, describeControl, fieldTip } from '../src/ui/tips.ts'

test('descriptions differentiate dynamic turn permissions, access hours and local controls', () => {
  assert.match(fieldTip('turn/83/17')!, /approach/)
  assert.match(fieldTip('allow/bus')!, /entry/)
  assert.match(fieldTip('allow/from')!, /hour/)
  assert.match(fieldTip('split')!, /cycle/)
  assert.match(fieldTip('offset')!, /earlier/)
  assert.notEqual(fieldTip('tx/angle'), fieldTip('angle'))
  assert.notEqual(fieldTip('tx/capacity'), fieldTip('capacity'))
  assert.equal(fieldTip('unknown'), undefined)
})

test('the names, weather, simulation, trial and transport controls have concise guidance', () => {
  for (const key of [
    'naming',
    'boundary',
    'rain',
    'frequency',
    'gateway/through',
    'rate',
    'trend',
    'mode',
    'pace',
    'scale',
    'auto',
    'kind',
    'oneWay',
    'density',
    'capacity',
    'approach',
    'junction/rule',
    'junction/diameter',
    'priority',
    'control',
    'clearance',
    'allow/to',
    'cal/intensity',
    'cal/home',
    'terrain-place',
    'terrain-lat',
    'terrain-size',
    'terrain-contour',
    'walk-share',
    'tx/parking',
    'tx/hold',
    'tx/dwell',
    'tx/headway',
    'tx/first',
    'tx/last',
    'trial/day',
    'trial/start',
    'trial/minutes',
    'trial/warmup',
    'trial/limit',
    'trial/seed',
  ]) {
    const tip = fieldTip(key)
    assert.ok(tip && tip.length >= 25 && tip.length <= 180, key)
  }
  for (const command of [
    'intent/through',
    'series/p90',
    'trial/pin',
    'trial/run',
    'walk/bridge',
    'walk/toggle',
    'cal/new',
    'tx/place/rail',
    'tx/new/metro',
    'terrain/download',
    'junction/build',
    'shape/arc',
  ])
    assert.ok(actionTip(command), command)
})

test('custom titles and descriptions survive subsequent enhancement', () => {
  const attr = new Map([['title', 'Existing details']])
  const field = {
    dataset: { field: 'scale' },
    getAttribute: (k: string) => attr.get(k) ?? null,
    hasAttribute: (k: string) => attr.has(k),
    setAttribute: (k: string, v: string) => attr.set(k, v),
    closest: () => null,
  } as unknown as HTMLElement
  describeControl(field)
  assert.equal(attr.get('title'), 'Existing details')
  assert.equal(attr.get('aria-description'), fieldTip('scale'))
  attr.delete('title')
  attr.set('aria-description', 'For assistive technology')
  describeControl(field)
  assert.equal(attr.get('title'), fieldTip('scale'))
  assert.equal(attr.get('aria-description'), 'For assistive technology')
})
