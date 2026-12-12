import { updateExternalDemand } from '../city/boundary.ts'
import type { Game } from '../city/game.ts'
import type { Car } from '../core/driving.ts'
import { History } from '../core/history.ts'

const columns=14

// Paths and trip attributes change less often than positions. Send them only
// on admission or rerouting. The consumer returns the packed buffer for reuse.
export class FrameWriter {
  private previous=new Map<number,number>()
  private lastTick=-1
  private next=0
  private nextWalker=0

  write(game:Game,buffer?:ArrayBuffer) {
    const {sim}=game
    const changed:Car[]=[],removed:number[]=[]
    const n=sim.cars.size*columns
    const positions=buffer&&buffer.byteLength>=n*8?new Float64Array(buffer,0,n):new Float64Array(n)
    let i=0
    for(const car of sim.cars.values()) {
      if(car.id>=this.next||this.previous.get(car.id)!==car.changed) {
        changed.push(car)
        this.previous.set(car.id,car.changed)
      }
      positions[i++]=car.id
      positions[i++]=car.path.length
      positions[i++]=car.x
      positions[i++]=car.speed
      positions[i++]=car.lane
      positions[i++]=car.delay
      positions[i++]=car.distance
      positions[i++]=car.standstill
      positions[i++]=car.lastCheck
      positions[i++]=car.previousLane??-1
      positions[i++]=car.lastLaneChange??-1
      positions[i++]=car.approach??0
      positions[i++]=car.approachLane??0
      positions[i++]=car.committed??-1
    }
    for(const id of this.previous.keys()) if(!sim.cars.has(id)) {
      removed.push(id)
      this.previous.delete(id)
    }
    const due=(period:number)=>Math.floor(sim.tick/period)!==Math.floor(this.lastTick/period)
    let links:Float64Array|undefined
    if(due(25)) {
      links=new Float64Array(sim.traffic.size*5)
      let k=0
      for(const t of sim.traffic.values()) {
        links[k++]=t.count
        links[k++]=t.speed
        links[k++]=t.edge.delay
        links[k++]=t.flow
        links[k++]=t.queue
      }
    }
    const growth=due(750)?{access:game.access,balance:game.policy.balance,
      occupancy:game.city.zones.map(z=>z.occupied),events:sim.demand.events}:undefined
    const history=due(150)?sim.history:undefined
    const reset=this.lastTick<0
    this.lastTick=sim.tick
    this.next=sim.next
    const walk=sim.walk.frame(this.nextWalker)
    this.nextWalker=sim.walk.state.next
    return {walk,incidents:sim.incidents,transit:sim.transit.frame(),positions,changed,removed,links,growth,history,reset,
      tick:sim.tick,failed:sim.failed,losses:sim.losses,completed:sim.completed,pending:sim.pending}
  }
}

export type Frame=ReturnType<FrameWriter['write']>

// The display copy is used for inspection only. Lane queues and the random
// stream stay in the worker, which also supplies the complete save state.
export function applyFrame(game:Game,frame:Frame) {
  const {sim}=game
  const {positions,links,growth,history}=frame
  sim.transit.display(frame.transit)
  sim.walk.display(frame.walk)
  sim.tick=frame.tick
  sim.displayIncidents(frame.incidents)
  sim.graph.setHour(Math.floor(sim.time/3600)%24)
  sim.completed=frame.completed
  sim.failed=frame.failed
  sim.losses=frame.losses
  sim.pending=frame.pending
  if(frame.reset) sim.cars.clear()
  for(const id of frame.removed) sim.cars.delete(id)
  for(const car of frame.changed) sim.cars.set(car.id,car)
  for(let i=0;i<positions.length;i+=columns) {
    const car=sim.cars.get(positions[i])!
    const size=positions[i+1]
    if(size!==car.path.length) car.path.splice(0,car.path.length-size)
    car.x=positions[i+2]
    car.speed=positions[i+3]
    car.lane=positions[i+4]
    car.delay=positions[i+5]
    car.distance=positions[i+6]
    car.standstill=positions[i+7]
    car.lastCheck=positions[i+8]
    if(positions[i+13]>=0)car.committed=positions[i+13]
    else if(car.committed!==undefined)delete car.committed
    if(positions[i+11]) {car.approach=positions[i+11];car.approachLane=positions[i+12]}
    if(positions[i+9]>=0) {car.previousLane=positions[i+9];car.lastLaneChange=positions[i+10]}
  }
  if(links) {
    let i=0
    for(const t of sim.traffic.values()) {
      t.count=links[i++]
      t.speed=links[i++]
      t.edge.delay=links[i++]
      t.flow=links[i++]
      t.queue=links[i++]
    }
    sim.graph.refresh()
  }
  if(history) sim.history=Object.assign(new History(),history)
  if(growth) {
    game.policy.balance=growth.balance
    game.access=growth.access
    game.city.zones.forEach((z,i)=>z.occupied=growth.occupancy[i])
    sim.demand.events=growth.events
    updateExternalDemand(game.city)
  }
}
