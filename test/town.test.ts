import test from 'node:test'
import assert from 'node:assert/strict'
import { linton } from '../src/city/linton.ts'
import { Game } from '../src/city/game.ts'

test('the demonstration town has reachable districts and a working morning peak',()=>{
  const g = new Game(linton(),7.5*3600)
  for(const zone of g.city.zones) assert.ok(g.access.get(zone.id)! > 0,zone.name)
  for(let i=0;i<1500;i++) g.step()
  assert.ok(g.sim.completed>100)
  assert.ok(g.sim.cars.size>50)
  assert.equal(g.sim.failed,0)
})
