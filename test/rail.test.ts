import assert from 'node:assert/strict'
import test from 'node:test'
import { distance, length } from '../src/core/geometry.ts'
import type { Point } from '../src/core/model.ts'
import { alignment, motion, timing, trainCars } from '../src/transit/rail.ts'
import { service } from '../src/transit/model.ts'
import type { Stop, RunFrame } from '../src/transit/model.ts'
import type { Pattern } from '../src/transit/network.ts'

const stations=(points:number[][]):Stop[]=>points.map(([x,y,angle],i)=>({x,y,angle,id:i+1,name:''+i,parking:0}))
const near=(a:number,b:number,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' differs from '+b)
const square=stations([[0,0],[900,0],[900,900],[0,900]])
const heading=(p:Point,q:Point)=>Math.atan2(q.y-p.y,q.x-p.x)

test('loop tracks meet on the tangent at all four platforms, even across the origin',()=>{
  const forward=alignment(square,'metro',[],true)
  const backward=alignment(square,'metro',[],true,-1)
  assert.equal(forward.length,4)
  for(const [i,leg] of forward.entries()) {
    const next=forward[(i+1)%4]
    near(distance(leg.at(-1)!,next[0]),0)
    near(heading(leg.at(-2)!,leg.at(-1)!),heading(next[0],next[1]))
    assert.ok(distance(leg[0],leg[1])>=50)
    assert.ok(timing('metro',leg).radius>200)
    assert.deepEqual(leg,backward[3-i].slice().reverse())
  }
})

test('a guide shapes the railway through the specified point and both platform axes',()=>{
  const stops=stations([[0,0,180],[2000,0,0]])
  const guide={x:1000,y:500}
  const [leg]=alignment(stops,'rail',[[guide]])
  assert.ok(leg.some(p=>distance(p,guide)<1e-6))
  near(heading(leg[0],leg[1]),0)
  near(heading(leg.at(-2)!,leg.at(-1)!),0)
  const t=timing('rail',leg)
  near(t.metres,length(leg))
  assert.ok(t.metres>2200)
  assert.ok(t.seconds>motion('rail',t.metres))
  near(t.restricted,Math.sqrt(t.radius))
  const back=timing('rail',leg.slice().reverse())
  near(t.seconds,back.seconds)
  for(let i=0;i<t.seconds;i++) near(t.along(i)+back.along(t.seconds-i),t.metres)
})

test('straight line speed profiles reproduce the triangular and cruise cases',()=>{
  for(const d of [12,160,810,1290,4200,11500]) {
    const [leg]=alignment(stations([[0,0],[d,0]]),'rail')
    const t=timing('rail',leg)
    near(t.seconds,motion('rail',d))
    near(t.along(t.seconds/2),d/2)
    near(t.along(1),.65/2)
    assert.equal(t.radius,Infinity)
    assert.equal(t.along(-1),0)
    assert.equal(t.along(t.seconds+1),d)
  }
})

test('the entire consist slows before a sharp bend and resumes after the rear clears',()=>{
  const path=[{x:-1800,y:-100},...Array.from({length:91},(_,i)=>({
    x:100*Math.sin(i*Math.PI/180),y:-100*Math.cos(i*Math.PI/180)
  })),{x:100,y:1800}]
  const t=timing('metro',path)
  near(t.radius,100)
  near(t.restricted,10)
  near(t.peak,80/3.6)
  for(let i=.1;i<t.seconds-.1;i+=.1) {
    const d=t.along(i)
    const a=(d-t.along(i-.1))*10,b=(t.along(i+.1)-d)*10
    assert.ok(Math.abs(b-a)<.1001)
    if(d>=1760&&d<=1997) near(a,10)
  }
})

test('cars straddle legs on a loop and stay in the same place during the dwell',()=>{
  const line=service(7,'Loop','metro',[1,2,3,4])
  const tracks=alignment(square,line.mode,[],true)
  const duration=tracks.map(leg=>timing(line.mode,leg).seconds)
  const p:Pattern={line,tracks,duration,stops:[1,2,3,4,1],direction:1,paths:[],offsets:[]}
  const moving={index:3,status:'moving',since:0} as RunFrame
  const arrival=trainCars(p,moving,duration[3])
  const boarding=trainCars(p,{...moving,index:0,status:'boarding'},0)
  for(const [i,car] of arrival.entries()) {
    near(distance(car.point,boarding[i].point),0)
    near(car.angle,boarding[i].angle)
  }
  const mid=trainCars(p,moving,duration[3]/2)
  for(const [i,car] of mid.slice(1).entries()) {
    near(distance(car.point,mid[i].point),19,.4)
    assert.ok(Math.abs(car.angle-mid[i].angle)>.01)
  }
})
