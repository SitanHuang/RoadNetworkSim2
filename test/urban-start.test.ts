import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scenario } from '../src/city/examples.ts'
import { growthBalance } from '../src/city/development.ts'

for (const [name, key, population] of [
  ['Beijing', 'beijing', 90000],
  ['Chicago', 'chicago', 180000],
] as const) {
  test(name + ' offers an urban morning alongside the original streets', () => {
    const setup = scenario(key + '-urban')
    const original = scenario(key)
    assert.equal(setup.minutes, 30)
    assert.equal(setup.city.name, name + ' · Urban')
    assert.equal(setup.city.naming, original.city.naming)
    assert.ok(setup.city.walk?.enabled)
    assert.ok(growthBalance(setup.city).residents > population)
    assert.ok(growthBalance(original.city).residents < population / 2)
  })
}
