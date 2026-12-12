import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { preset } from '../src/presets/index.ts'
import { interchanges, lineIntent } from '../src/transit/connections.ts'
import type { RunFrame } from '../src/transit/model.ts'

test('the Chicago diagram distinguishes same-platform service from a walking transfer',()=>{
  const network=new Game(preset('chicago')).sim.transit.network
  const red=[...network.lines.values()].find(line=>line.name==='Red Line')!
  const at=(name:string)=>red.stops.find(id=>network.stops.get(id)!.name===name)!
  assert.ok(interchanges(network,red,at('Fullerton')).some(x=>x.line.name==='Brown Line'&&!x.walk))
  const walk=interchanges(network,red,at('Roosevelt/State')).find(x=>x.line.name==='Orange Line')!
  assert.ok(walk.walk && walk.seconds>45)
  assert.equal(network.stops.get(walk.stop)!.name,'Roosevelt')
})

test('a service manifest combines both directions and keeps transfers separate from final destinations',()=>{
  const runs=[1,1,2].map((line,i)=>({line,direction:i?-1:1,intent:{transfer:1,destinations:{7:2},alight:{3:2},examples:{},nextLines:{8:1}}})) as unknown as RunFrame[]
  const counts=lineIntent(runs,1)
  assert.deepEqual(counts.destinations,{7:4})
  assert.deepEqual(counts.alight,{3:4})
  assert.equal(counts.transfer,2)
  assert.deepEqual(counts.nextLines,{8:2})
})
