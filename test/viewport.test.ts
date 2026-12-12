import test from 'node:test'
import assert from 'node:assert/strict'
import { View } from '../src/ui/view.ts'
import { distance } from '../src/core/geometry.ts'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'

test('wheel zoom stays anchored through every frame and repeated notches',()=>{
  const v=new View()
  Object.assign(v,{width:1163.25,height:704.5,x:450,y:-130,zoom:.41})
  const cursor={x:921.4,y:246},p=v.world(cursor)
  v.zoomBy(1.4,cursor)
  for(let i=0;i<40;i++){
    if(i===3)v.zoomBy(1.3,cursor)
    v.animate(.016)
    assert.ok(distance(cursor,v.screen(p))<.00001)
    if(!i)assert.ok(v.zoom>.41&&v.zoom<.41*1.4)
  }
  assert.ok(Math.abs(v.zoom-.41*1.4*1.3)<1e-7)
})

test('pan settles precisely and a direct camera command cancels it',()=>{
  const v=new View()
  v.panTo({x:240,y:110})
  v.animate(.016)
  assert.ok(v.x>0&&v.x<240)
  for(let i=0;i<30;i++)v.animate(.016)
  assert.equal(v.x,240)
  v.panTo({x:100,y:250})
  v.center({x:-30,y:12})
  v.animate(.1)
  assert.equal(v.x,-30)
})

test('the hit target follows the drawn lane and frame interpolation',()=>{
  const c=corridor()
  c.roads[0].lanes=3
  const g=new Game(c,0)
  g.sim.request({source:8,destination:9,origin:1,target:4,start:0,purpose:'Work'})
  g.sim.step(0)
  const v=new View()
  v.zoom=8
  v.fraction=.35
  const car=g.sim.cars.get(1)!
  Object.assign(car,{lane:2,x:170,speed:20})
  const p={x:177,y:9.25}
  assert.deepEqual(v.pick(g,p),{type:'car',id:1})
  assert.deepEqual(v.pick(g,{x:170,y:0}),{type:'road',id:5})
  assert.deepEqual(v.pick(g,{x:193,y:-8}),{type:'road',id:5})
})
