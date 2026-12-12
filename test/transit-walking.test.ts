import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

function connection() {
  const city=corridor()
  city.nodes[3].x=3700
  const stops=[80,1200,1280,3600].map((x,i)=>({id:city.next++,x,y:0,name:['North','Hall','Plaza','Airport'][i],parking:0}))
  const ids=stops.map(s=>s.id)
  const lines=[service(city.next++,'Blue','metro',ids.slice(0,2)),service(city.next++,'Express','rail',ids.slice(2))]
  for(const l of lines) {l.first=120;l.headway=180}
  city.transit={stops,lines}
  const game=new Game(city,0)
  const trip={source:-1,destination:-4,origin:1,target:4,start:0,purpose:'Flight'}
  const sim=game.sim.transit
  assert.deepEqual(sim.assign([trip],{state:0,draw:()=>0}),[])
  return {game,sim,trip,ids}
}

test('one watched passenger retains identity during transfer, final walk and arrival',()=>{
  const {game,sim}=connection()
  sim.step(10,[])
  const frame=sim.frame()
  assert.equal(frame.walkerIds.length,1)
  const id=frame.walkerIds[0]
  assert.equal(frame.watched,undefined)
  sim.watch(id)
  const states=new Set<string>()
  for(let t=11;t<=900;t++) {
    sim.step(t,[])
    const f=sim.frame()
    assert.equal(f.walkerIds.length,f.walkers.length/4)
    const w=f.watched!
    assert.equal(w.id,id)
    assert.equal(w.rider!.id,id)
    if(w.phase==='onboard') assert.ok(f.runs.some(r=>r.id===w.run))
    states.add(w.phase)
    if(t===270) {
      const loaded=Game.load(JSON.parse(JSON.stringify(game.save()))).sim.transit
      loaded.watch(id)
      assert.deepEqual(loaded.frame().watched,w)
    }
  }
  assert.deepEqual([...states],['access','waiting','onboard','transfer','egress','arrived'])
  sim.watch(undefined)
  assert.equal(sim.frame().watched,undefined)
})

test('a cancelled passenger is explicitly stranded and the watcher cannot switch to a neighbour',()=>{
  const {game,sim}=connection()
  sim.step(20,[])
  const id=sim.frame().walkerIds[0]
  sim.watch(id)
  assert.equal(sim.frame().watched?.phase,'access')
  game.edit(city=>{city.transit!.lines[1].enabled=false})
  assert.equal(sim.frame().watched?.phase,'lost')
  assert.equal(sim.frame().watched?.id,id)
  assert.equal(sim.frame().walkerIds.length,0)
})

