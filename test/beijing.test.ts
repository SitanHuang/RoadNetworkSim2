import test from 'node:test'
import assert from 'node:assert/strict'
import { beijing } from '../src/city/beijing.ts'
import { Game } from '../src/city/game.ts'

test('the 2021 Beijing layout retains scale, ramps and one-way links',()=>{
  const c=beijing()
  assert.equal(c.nodes.length,821)
  assert.equal(c.roads.length,1096)
  assert.equal(c.roads.filter(r=>r.kind==='ramp').length,102)
  assert.equal(c.roads.filter(r=>r.oneWay).length,405)
  assert.equal(Math.max(...c.nodes.map(n=>n.x))-Math.min(...c.nodes.map(n=>n.x)),7875)
  const g=new Game(c,8*3600)
  for(let i=0;i<300;i++)g.step()
  assert.ok(g.sim.cars.size>20)
})
