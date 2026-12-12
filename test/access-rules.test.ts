import test from 'node:test'
import assert from 'node:assert/strict'
import { Graph } from '../src/core/routes.ts'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'
import { addRoad } from '../src/core/network.ts'
import { size } from '../src/core/vehicles.ts'

test('a truck ban redirects freight and leaves private traffic unaffected',()=>{
  const c=corridor()
  addRoad(c,[{x:400,y:0},{x:400,y:120},{x:800,y:120},{x:800,y:0}],'street')
  c.roads[1].policy={exclude:['truck'],from:7,to:19}
  const g=new Graph(c)
  g.setHour(8)
  assert.deepEqual(g.route(1,4),[5,6,7])
  assert.ok(!g.route(1,4,0,0,0,'truck').includes(6))
  g.setHour(21)
  assert.deepEqual(g.route(1,4,0,0,0,'truck'),[5,6,7])
})
test('district restrictions span midnight and affect all intersected roads',()=>{
  const c=corridor()
  c.zones.push({...c.zones[0],id:11,policy:{exclude:['car','truck'],from:22,to:6},
    polygon:[{x:550,y:-30},{x:600,y:-30},{x:600,y:30},{x:550,y:30}]})
  const g=new Graph(c)
  for(const h of [23,4]){
    g.setHour(h)
    assert.equal(g.route(1,4),undefined)
    assert.deepEqual(g.route(1,4,0,0,0,'service'),[5,6,7])
  }
  g.setHour(6)
  assert.deepEqual(g.route(1,4),[5,6,7])
})
test('heavy vehicles occupy more road and accelerate more slowly',()=>{
  assert.ok(size('truck')>size('car'))
  const sim=new Simulation(corridor(),0,4)
  const trip={source:8,destination:9,origin:1,target:4,start:0,purpose:'Delivery',vehicle:'truck'}
  sim.request(trip)
  sim.step(0)
  const car=sim.cars.get(1)
  assert.equal(car.vehicle,'truck')
  assert.ok(car.power<=1.1)
})
