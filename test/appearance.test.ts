import assert from 'node:assert/strict'
import test from 'node:test'
import { Appearance } from '../src/ui/appearance.ts'

test('new installations follow system changes without replacing the selected preference', () => {
  const appearance = new Appearance(null)
  assert.equal(appearance.choice, 'system')
  assert.equal(appearance.palette(true), 'dark')
  assert.equal(appearance.palette(false), 'light')
  assert.equal(appearance.choice, 'system')
})

test('existing explicit themes stay fixed until follow system is selected', () => {
  for (const choice of ['dark', 'light']) {
    const appearance = new Appearance(choice)
    assert.equal(appearance.palette(false), choice)
    assert.equal(appearance.palette(true), choice)
    appearance.choice = 'system'
    assert.equal(appearance.palette(false), 'light')
    assert.equal(appearance.palette(true), 'dark')
  }
})
