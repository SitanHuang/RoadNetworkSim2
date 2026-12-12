import test from 'node:test'
import assert from 'node:assert/strict'
import { Demand, profile, Random } from '../src/core/demand.ts'
import { emptyCity } from '../src/core/model.ts'
import { Graph } from '../src/core/routes.ts'

export function corridor() {
  const c = emptyCity()
  for (let i=0; i<4; i++) {
    c.nodes.push({ id:c.next++, x:i*400, y:0, control:'free', cycle:80, split:.5, offset:0, banned:[] })
  }
  for (let i=0; i<3; i++) c.roads.push({
    id:c.next++,a:i+1,b:i+2,points:c.nodes.slice(i,i+2),kind:'street',
    lanes:1,speed:40,oneWay:false,closed:false,bridge:false,name:'Main'
  })
  for (const [x,use] of [[0,'housing'],[1200,'office']] as const) c.zones.push({
    id:c.next++, polygon:[{x,y:10},{x:x+30,y:40},{x:x-30,y:40}], capacity:6000,occupied:5000,name:use,use
  })
  return c
}
test('morning commute, afternoon dismissal and evening return have different directions', () => {
  assert.ok(profile('office',8)[0] > 5*profile('office',8)[1])
  assert.ok(profile('school',15)[1] > profile('school',15)[0])
  assert.ok(profile('office',18)[0] < profile('office',18)[1])
})
test('trips are seeded for replay, use street access and respond to events', () => {
  const c = corridor(), d = new Demand(c,new Graph(c))
  const sample = (time:number) => {
    const rng = new Random(100)
    return Array.from({length:360},()=>d.generate(time,1,1,rng)).flat()
  }
  const trips = sample(8*3600)
  assert.ok(trips.length>25)
  assert.deepEqual(trips,sample(8*3600))
  assert.ok(trips.filter(t=>t.origin===1 && t.target===4).length > trips.length*0.8)
  d.events.push({zone:9,start:3600,duration:600,volume:800,outbound:true})
  assert.ok(sample(3900).filter(t=>t.origin===4).length>300)
  assert.equal(sample(4800).filter(t=>t.purpose==='Event').length,0)
})
