import { Walking } from '../walk/system.ts'
import { mergeLane } from './ramps.ts'
import { risk, cause, baseline } from './incidents.ts'
import type { Incident, IncidentLog } from './incidents.ts'
import { speedAt, approachSpeed, radiusAt } from './alignment.ts'
import { gradeAt } from '../terrain/model.ts'
import { TransitSystem } from '../transit/system.ts'
import { conflicts } from '../junctions/conflicts.ts'
import { canJoinRing } from '../junctions/control.ts'
import { size, bits, vehicleFor } from './vehicles.ts'
import { Demand, Random } from './demand.ts'
import type { Trip } from './demand.ts'
import { advance, chooseLane, changeLane } from './driving.ts'
import type { Car, Traffic } from './driving.ts'
import { lossLog, recordLoss } from './losses.ts'
import type { Reason } from './losses.ts'
import { History } from './history.ts'
import type { City } from './model.ts'
import { Graph, green, turn } from './routes.ts'
import type { Edge } from './routes.ts'
import type { Driveway } from './frontage.ts'
import { at, project } from './geometry.ts'

export const dt = .4
type EntryPlan={path:number[],curb:boolean,reconsider:number}
type Reservation={until:number, from:number, incoming:number, exit:number, lane:number}
const perMinute = 60/dt

export class Simulation {
  graph: Graph
  demand: Demand
  transit: TransitSystem
  walk: Walking
  rng: Random
  conditions={rain:0,frequency:1}
  incidents:IncidentLog={next:1,active:[],past:[],exposure:0}
  private hazards:Random
  traffic = new Map<number,Traffic>()
  cars = new Map<number,Car>()
  pending: Trip[] = []
  private plans = new Map<Trip,EntryPlan>()
  history = new History()
  tick: number
  next = 1
  completed = 0
  failed = 0
  losses = lossLog()
  private busy = new Map<number,Reservation[]>()

  constructor(city: City, start = 7*3600, seed = Math.random()*2**32) {
    this.graph = new Graph(city)
    this.demand = new Demand(city,this.graph)
    this.transit=new TransitSystem(city,this.graph)
    this.walk=new Walking(city,this.transit.network.foot)
    this.rng = new Random(seed)
    this.hazards=new Random(seed^0x1a5d328)
    this.incidents.exposure=-Math.log(1-this.hazards.draw())
    this.tick = Math.round(start/dt)
    this.graph.setHour(Math.floor(this.time/3600)%24)
    this.init()
  }

  get time() { return this.tick*dt }

  private init() {
    this.traffic.clear()
    for (const edge of this.graph.edges.values()) {
      this.traffic.set(edge.id,{edge,lanes:Array.from({length:edge.road.lanes},()=>[]),
        exits:0,flow:0,speed:edge.limit,queue:0,count:0})
    }
  }

  block(edge:number,lane:number,x:number,seconds:number,kind:Incident['kind'],cause='Manual',vehicle?:number) {
    const t=this.traffic.get(edge)!
    if(t.block)throw new Error('This direction already has a blocked lane.')
    const entry={id:this.incidents.next++,edge,lane,x,start:this.time,end:this.time+seconds,kind,cause,vehicle}
    this.incidents.active.push(entry)
    for(const [trip,plan] of this.plans)if(plan.path.includes(edge))this.plans.delete(trip)
    this.attach(entry)
    this.graph.refresh()
    return entry
  }

  private attach(entry:Incident) {
    const t=this.traffic.get(entry.edge)!
    t.block=entry
    t.edge.disruption=t.lanes.length>1?35:Math.min(600,entry.end-this.time)
    const reverse=this.traffic.get(-entry.edge)
    if(reverse&&entry.kind==='Crash')reverse.opposite=t.edge.length-entry.x
  }

  displayIncidents(log:IncidentLog) {
    if(!this.incidents.active.length&&!log.active.length&&this.incidents.next===log.next)return
    for(const i of this.incidents.active) {
      const t=this.traffic.get(i.edge)!
      t.block=undefined
      t.edge.disruption=0
    }
    this.incidents=log
    for(const i of log.active)this.attach(i)
    this.graph.refresh()
  }

  clearIncident(id:number) {
    const list=this.incidents.active
    const i=list.findIndex(entry=>entry.id===id)
    if(i<0)return
    const [entry]=list.splice(i,1),t=this.traffic.get(entry.edge)!
    t.block=undefined
    t.edge.disruption=0
    for(const lane of t.lanes)for(const c of lane)c.standstill=0
    const reverse=this.traffic.get(-entry.edge)
    if(reverse)reverse.opposite=undefined
    entry.end=this.time
    this.incidents.past.unshift(entry)
    this.incidents.past.length=Math.min(this.incidents.past.length,30)
    this.graph.refresh()
  }

  request(trip: Trip) { this.pending.push({...trip}) }

  observeTrip?:(trip:Trip,arrival:number|undefined)=>void

  private finish(car:Car) {
    this.observeTrip?.(car,this.time+dt)
    this.transit.finish(car,this.time+dt,true)
    if(car.busRun!==undefined||car.parkRide!==undefined)return
    this.completed++
    this.history.finish(car,this.time+dt)
  }

  private fail(trip:Trip,reason:Reason) {
    this.observeTrip?.(trip,undefined)
    this.transit.finish(trip,this.time,false)
    if(trip.busRun!==undefined||trip.parkRide!==undefined)return
    recordLoss(this.losses,trip,this.time,reason)
    this.failed++
    this.history.failed++
  }

  // Waiting for an entry gap takes many admission cycles. Stagger route
  // reviews by driver style and keep the original choice of street access.
  private entryPlan(trip:Trip):EntryPlan|undefined {
    const {origin,target}=trip
    const vehicle=trip.vehicle!
    const {profile,perception,style}=trip.driver!
    const {entry,exit}=trip
    let curb=true
    const first=entry && this.graph.edges.get(entry.edge)
    const last=exit && this.graph.edges.get(exit.edge)
    let path:number[]|undefined
    if(first&&!last&&!(first.forbidden&bits[vehicle])&&this.graph.nodes.has(target)) {
      const tail=this.graph.route(first.to.id,target,profile,first.id,0,vehicle,perception)
      if(tail)path=[first.id,...tail]
    } else if(last&&!first&&!(last.forbidden&bits[vehicle])&&this.graph.nodes.has(origin)) {
      path=this.graph.route(origin,last.to.id,profile,0,last.id,vehicle,perception)
    } else if(first && last && entry && exit && !(first.forbidden&bits[vehicle]) && !(last.forbidden&bits[vehicle])) {
      if(first===last && entry.x+6<exit.x) path=[first.id]
      else {
        const rest=this.graph.route(first.to.id,last.to.id,profile,first.id,last.id,vehicle,perception)
        if(rest) path=[first.id,...rest]
      }
    }
    // A cul-de-sac or a turn ban can make a particular driveway inaccessible.
    // Allow a walk to another entrance before counting an unserved trip.
    if(!path) {
      curb=false
      if(this.graph.nodes.has(origin) && this.graph.nodes.has(target))
        path=this.graph.route(origin,target,profile,0,0,vehicle,perception)
    }
    if(path?.length)return {path,curb,reconsider:this.time+30+60*style}
  }

  private spawn(trip: Trip) {
    const {target,start} = trip
    const vehicle=trip.vehicle??=vehicleFor(trip.purpose,this.rng.draw())
    const heavy=vehicle==='truck'||vehicle==='bus'
    if(!trip.driver) {
      const draw=this.rng.draw()
      trip.driver={profile:trip.trial?.profile??(draw<.25?1:draw<.5?2:0),
        style:trip.trial?.style??this.rng.draw(),
        perception:trip.busRun?0:1+(trip.trial?trip.trial.id%32:Math.floor(this.rng.draw()*32))}
    }
    const {profile,style}=trip.driver
    let plan=this.plans.get(trip)
    if(!plan || plan.reconsider<=this.time)plan=this.entryPlan(trip)
    if(!plan || this.time-start>900) {
      this.plans.delete(trip)
      const missing=!trip.entry&&trip.origin<0||!trip.exit&&trip.target<0
      this.fail(trip,plan?'entry':missing?'access':'route')
      return true
    }
    const {path,curb}=plan
    const entry=curb?trip.entry:undefined, exit=curb?trip.exit:undefined
    const t=this.traffic.get(path[0])!
    const lane=chooseLane(t,this.graph.edges.get(path[1]))
    const x=entry?.x??0, line=t.lanes[lane]
    let slot=line.length
    while(slot && line[slot-1].x<x) slot--
    const follower=line[slot]
    if(slot && line[slot-1].x-x<size(line[slot-1].vehicle)+4 || follower && x-follower.x<size(vehicle)+3+follower.speed*1.5) {
      this.plans.set(trip,plan)
      return false
    }
    this.plans.delete(trip)
    const car: Car = { ...trip, entry, exit, target:exit?this.graph.edges.get(exit.edge)!.to.id:target, path:[...path],lane,id:trip.trial?.id??this.next++,speed:0,x,
      standstill:0,distance:0,delay:this.time-start,profile,gap:heavy?1.95-style*.45:1.8-style*.9,
      power:heavy?.8+.3*style:1.1+style, factor:heavy?.86+style*.12:.88+style*.23, changed:0,lastCheck:this.time }
    this.cars.set(car.id,car)
    line.splice(slot,0,car)
    return true
  }

  private reroute(car: Car, edge: Edge) {
    car.lastCheck = this.time
    let delay=0
    for(let i=1;i<car.path.length;i++) {const e=this.graph.edges.get(car.path[i])!;delay+=e.delay+e.disruption}
    if(delay<45) return
    const route = this.graph.route(edge.to.id,car.target,car.profile,edge.id,car.exit?.edge,car.vehicle,car.driver?.perception)
    if (!route?.length || route[0] === car.path[1]) return
    const cost = (path: number[]) => path.reduce((sum,id) => {
      const e = this.graph.edges.get(id)!
      return sum + e.delay + e.seconds + e.disruption
    },0)
    if (cost(route)+15 < cost(car.path.slice(1))*.9) {
      car.path = [edge.id,...route]
      car.changed++
      this.history.rerouted++
    }
  }

  private exitLane(car:Car,edge:Edge,next:Traffic) {
    if(car.committed!==undefined)return car.committed
    if(next.block)return chooseLane(next)
    const exit=next.edge
    const merge=mergeLane(edge,exit)
    if(merge!==undefined&&exit.road.kind==='highway')return merge
    const movement=turn(edge,exit)
    if(movement==='right')return next.lanes.length-1
    if(movement==='left')return 0
    if(edge.road.kind===exit.road.kind)return Math.min(car.lane,next.lanes.length-1)
    return chooseLane(next,this.graph.edges.get(car.path[2]))
  }

  private mayEnter(car: Car, edge: Edge, exit: Edge, laneIndex:number) {
    if (!green(edge,this.time)) return false
    const held=this.busy.get(edge.to.id)
    if(held)for(const movement of held) {
      if(movement.until<=this.time)continue
      const from=this.graph.edges.get(movement.from),to=this.graph.edges.get(movement.exit)
      if(from&&to&&conflicts(edge,exit,laneIndex,from,to,movement.lane,car.lane,movement.incoming))return false
    }
    if(edge.control==='free')return true
    if(edge.road.roundabout && edge.road.kind==='ramp' && !edge.primary && edge.control==='priority')
      return canJoinRing(car,edge,this.graph.incoming,this.traffic)
    if(edge.control==='stop' && (edge.to.rules?.[edge.road.id]!=='stop'||car.standstill<1))return car.standstill>=1
    const left = turn(edge,exit) === 'left'
    if ((edge.primary && !left) || car.standstill > 30) return true
    for (const other of this.graph.incoming.get(edge.to.id)!) {
      if (other === edge || !green(other,this.time)) continue
      if (!other.primary && !left) continue
      for (const lane of this.traffic.get(other.id)!.lanes) {
        const head = lane[0]
        if(!head||head.speed<=1||other.length-head.x>=head.speed*3)continue
        const next=this.traffic.get(head.path[1])
        if(next&&conflicts(edge,exit,laneIndex,other,next.edge,this.exitLane(head,other,next),car.lane,head.lane))return false
      }
    }
    return true
  }

  private reserve(edge:Edge,exit:Edge,lane:number,car:Car) {
    if(edge.control==='free'&&edge.road.lanes<=exit.road.lanes&&edge.next.length===1&&
      this.graph.incoming.get(edge.to.id)!.every(e=>e===edge||e.road===exit.road))return
    const held=this.busy.get(edge.to.id)?.filter(r=>r.until>this.time)??[]
    const duration=Math.max(edge.control==='stop'?1.6:.7,Math.min(4,edge.setback/Math.max(3,car.speed)))
    held.push({until:this.time+duration,from:edge.id,incoming:car.lane,exit:exit.id,lane})
    this.busy.set(edge.to.id,held)
  }

  private move(t: Traffic, lane: Car[],controlled:boolean) {
    const edge = t.edge
    let leader: Car | undefined
    let front = Infinity
    for (let i=0; i<lane.length; i++) {
      const car = lane[i]
      if (this.moved.has(car)) break
      let gap = front-car.x-(leader?size(leader.vehicle):0)
      let speed = leader?.speed ?? 0
      const remaining = edge.length-car.x
      const line=Math.min(edge.length*.6,edge.setback+(size(car.vehicle)-5)/2)
      let next: Traffic | undefined
      let admitted=false
      let index = 0
      if (!leader && car.path.length>1) {
        if (car.committed===undefined && this.time-car.lastCheck > 140+car.id%90 && remaining < 120 && car.profile !== 2) this.reroute(car,edge)
        next = this.traffic.get(car.path[1])!
        index=this.exitLane(car,edge,next)
        const tail = next.lanes[index].at(-1)
        const obstruction=next.block?.lane===index?next.block.x:Infinity
        const space=Math.min(tail?tail.x-size(tail.vehicle):Infinity,obstruction)
        const need=Math.min(next.edge.length*.7,line+size(car.vehicle)/2)
        const clear=car.committed!==undefined||this.mayEnter(car,edge,next.edge,index)
        admitted=car.committed!==undefined || clear&&space>=need
        // A moving tail can clear the box before this car arrives. Follow
        // it at its measured speed but withhold entry until space is free.
        const clearing=tail && space<obstruction && tail.speed>1 && remaining-line>car.speed*dt+1
        if(!clear || !admitted&&!clearing)gap=Math.max(0,remaining-line+2)
        else if(space<Infinity) {
          gap=Math.max(0,remaining+space)
          speed=space<obstruction?tail!.speed:0
        }
      } else if(leader&&car.committed===undefined&&car.path.length>1&&remaining>=line&&remaining-line+2<gap&&(!green(edge,this.time)||remaining-line<=car.speed*dt+1)) {
        gap=remaining-line+2
        speed=0
      }
      const block=t.block
      if(block&&block.lane===car.lane&&car.x<=block.x&&block.x-car.x<gap) {
        gap=block.x-car.x
        speed=0
      }
      const before = car.x,velocity=car.speed
      const heavy=car.vehicle==='truck'||car.vehicle==='bus'
      let limit=speedAt(edge,before,heavy)
      if(remaining<edge.limit*edge.limit/4+5&&car.path.length>1) {
        const exit=next?.edge??this.graph.edges.get(car.path[1])!
        limit=Math.min(limit,approachSpeed(edge,exit,remaining))
      }
      if(t.opposite!==undefined&&Math.abs(t.opposite-before)<70)limit*=.8
      if(block&&Math.abs(block.x-before)<90)limit*=.7
      const rain=controlled?0:this.conditions.rain
      advance(car,dt,limit,gap,speed,gradeAt(edge.profile,before,edge.id<0),rain)
      if(next&&admitted&&car.committed===undefined&&edge.length-car.x<line) {
        car.committed=index
        this.reserve(edge,next.edge,index,car)
      }
      if(!controlled&&!block&&this.conditions.frequency&&car.x>before&&car.x<edge.length) {
        const radius=radiusAt(edge,before),ramp=edge.road.kind==='ramp'
        const crossing=remaining<40 && edge.control!=='free'
        const braking=(velocity-car.speed)/dt,ttc=velocity>speed?gap/(velocity-speed):Infinity
        const factor=risk(velocity,edge.limit,radius,ramp,crossing,braking,ttc,rain)
        this.incidents.exposure-=(car.x-before)*baseline*factor*this.conditions.frequency
        if(this.incidents.exposure<=0) {
          this.incidents.exposure=-Math.log(1-this.hazards.draw())
          this.block(edge.id,car.lane,car.x,300+1200*this.hazards.draw(),'Crash',
            cause(velocity,edge.limit,radius,ramp,crossing,braking,ttc),car.id)
          car.speed=0
        }
      }
      if (car.path.length===1 && car.exit && car.x>=car.exit.x) {
        car.distance-=car.x-car.exit.x
        t.exits++
        this.finish(car)
        this.cars.delete(car.id)
        lane.splice(i--,1)
      } else if (car.standstill > 600 && !t.block) {
        this.fail(car,'standstill')
        this.cars.delete(car.id)
        lane.splice(i--,1)
      } else if (car.x >= edge.length && !leader) {
        t.exits++
        if(car.parkRide) {
          const rider=this.transit.state.driving[car.parkRide]
          if(rider)(rider.driven??=[]).push(edge.id)
        }
        lane.splice(i--,1)
        if (next) {
          delete car.committed
          car.x -= edge.length
          car.approach=edge.id
          car.approachLane=car.lane
          car.path.shift()
          car.lane = index
          if(car.lastLaneChange!==undefined) car.previousLane=index
          next.lanes[index].push(car)
          this.moved.add(car)
        } else {
          this.finish(car)
          this.cars.delete(car.id)
        }
      } else {
        // Use the leader's position at the start of this step for its follower.
        leader = car
        front = before
      }
    }
  }

  private moved = new Set<Car>()

  private measure() {
    for (const t of this.traffic.values()) {
      let count = 0, speed = 0, queue = 0
      for (const lane of t.lanes) for (const car of lane) {
        count++
        speed += car.speed
        if (car.speed < 1.4) queue++
      }
      t.queue = queue
      t.count = count
      t.speed = count ? speed/count : t.edge.limit
      const extra = t.edge.length/Math.max(1,t.speed)-t.edge.seconds
      t.edge.delay = .65*t.edge.delay + .35*Math.max(0,Math.min(300,extra),queue*2/t.lanes.length)
    }
    this.graph.refresh()
  }

  private refreshPolicies() {
    if(!this.graph.hasAccessRules)return
    this.plans.clear()
    // A save can fall on the hour, before the first step under the new rules.
    // On restore the masks are current but the vehicles still need rerouting.
    this.graph.setHour(Math.floor(this.time/3600)%24)
    for(const car of this.cars.values()) {
      const mask=bits[car.vehicle??'car']
      if(!car.path.some((id,i)=>i>0&&this.graph.edges.get(id)!.forbidden&mask))continue
      const edge=this.graph.edges.get(car.path[0])!
      const path=this.graph.route(edge.to.id,car.target,car.profile,edge.id,car.exit?.edge,car.vehicle,car.driver?.perception)
      if(path) {
        if(car.path[1]!==path[0])delete car.committed
        car.path=[edge.id,...path]
        car.changed++
        this.history.rerouted++
      } else {
        const lane=this.traffic.get(edge.id)!.lanes[car.lane]
        lane.splice(lane.indexOf(car),1)
        this.cars.delete(car.id)
        this.fail(car,'policy')
      }
    }
  }

  step(scale = 1, controlled=false) {
    for(let i=this.incidents.active.length-1;i>=0;i--) {
      const entry=this.incidents.active[i]
      if(entry.end<=this.time)this.clearIncident(entry.id)
      else if(this.tick%25===0)this.attach(entry)
    }
    if(this.tick%9000===0)this.refreshPolicies()
    if(!controlled){this.walk.step(this.time);this.transit.step(this.time,this.pending)}
    if (this.tick%5 === 0) {
      if(!controlled) {
        const fresh=this.demand.generate(this.time,dt*5,scale,this.rng)
        this.pending.push(...this.transit.assign(this.walk.assign(fresh,this.rng),this.rng))
      }
      if (this.pending.length) this.pending = this.pending.filter(trip => !this.spawn(trip))
    }
    // Stagger decisions over five ticks so a platoon does not switch at once.
    for(const t of this.traffic.values()) {
      if(t.lanes.length===1)continue
      for(const lane of t.lanes) for(let i=lane.length-1;i>=0;i--) {
        const car=lane[i]
        if((car.id+this.tick)%5===0)
          changeLane(t,car,i,this.time,this.graph.edges.get(car.path[1]))
      }
    }
    this.moved.clear()
    for (const t of this.traffic.values()) {
      for (const lane of t.lanes) if (lane.length) this.move(t,lane,controlled)
    }
    this.tick++
    if (this.tick%25 === 0) this.measure()
    if (this.tick%perMinute === 0) this.history.sample(this.time,this.pending.length,this.traffic)
  }

  replace(city: City) {
    this.plans.clear()
    const previous = this.traffic
    this.traffic = new Map()
    this.graph = new Graph(city)
    this.graph.setHour(Math.floor(this.time/3600)%24)
    this.transit.replace(city,this.graph)
    this.walk.replace(city,this.transit.network.foot)
    const events = this.demand.events
    this.demand = new Demand(city,this.graph)
    this.demand.events = events.filter(event => this.demand.gates.has(event.zone))
    this.init()
    for (const [id,t] of this.traffic) {
      const old = previous.get(id)
      if (old) {
        t.edge.delay = old.edge.delay
        t.flow = old.flow
        t.exits = old.exits
      }
    }
    const relocate=(location:Driveway) => {
      const old=previous.get(location.edge)?.edge
      if(!old)return
      const current=this.graph.edges.get(old.id)
      if(current && old.from.id===current.from.id && old.to.id===current.to.id)
        return {edge:current.id,x:location.x*current.length/old.length}
      const point=at(old.road.points,old.id>0?location.x:old.length-location.x)
      let best=1, found
      for(const candidate of this.graph.edges.values()) {
        if(Math.sign(candidate.id)!==Math.sign(old.id))continue
        const snap=project(candidate.road.points,point)
        if(snap.distance<best) {
          best=snap.distance
          found={edge:candidate.id,x:old.id>0?snap.along:candidate.length-snap.along}
        }
      }
      return found
    }
    this.incidents.active=this.incidents.active.filter(entry=>{
      const next=relocate(entry)
      if(!next)return false
      Object.assign(entry,next)
      entry.lane=Math.min(entry.lane,this.traffic.get(entry.edge)!.lanes.length-1)
      this.attach(entry)
      return true
    })
    for(const trip of this.pending) {
      if(trip.entry)trip.entry=relocate(trip.entry)
      if(trip.exit)trip.exit=relocate(trip.exit)
    }
    for (const car of this.cars.values()) {
      const where=relocate({edge:car.path[0],x:car.x})
      const t=where && this.traffic.get(where.edge)
      if(car.exit) {
        car.exit=relocate(car.exit)
        if(car.exit) car.target=this.graph.edges.get(car.exit.edge)!.to.id
      }
      if(!t || !this.graph.nodes.has(car.target)) {
        this.fail(car,'edit')
        this.cars.delete(car.id)
        continue
      }
      car.x=where!.x
      // Keep a driver's planned route if every remaining movement is legal.
      // A local edit should only trigger searches for the affected drivers.
      let valid=car.path[0]===t.edge.id
      let last=t.edge
      for(let i=1;valid && i<car.path.length;i++) {
        const next=this.graph.edges.get(car.path[i])
        if(!next || next.forbidden&bits[car.vehicle??'car'] || !last.next.includes(next))valid=false
        else last=next
      }
      if(!valid || last.to.id!==car.target || car.exit && car.exit.edge!==last.id) {
        const atExit=car.exit && car.exit.edge===t.edge.id && car.exit.x>=car.x
        const remaining=atExit?[]:this.graph.route(t.edge.to.id,car.target,car.profile,t.edge.id,car.exit?.edge,car.vehicle,car.driver?.perception)
        if(!remaining) {
          this.fail(car,'edit')
          this.cars.delete(car.id)
          continue
        }
        car.path=[t.edge.id,...remaining]
      }
      if(!valid||car.committed!==undefined&&car.committed>=(this.traffic.get(car.path[1])?.lanes.length??0))delete car.committed
      car.lane = Math.min(car.lane,t.lanes.length-1)
      t.lanes[car.lane].push(car)
    }
    this.sortLanes()
    this.measure()
  }

  private sortLanes() {
    for (const t of this.traffic.values()) for (const lane of t.lanes) lane.sort((a,b) => b.x-a.x)
  }

  save() {
    return {
      incidents:this.incidents,conditions:this.conditions,hazards:this.hazards.state,
      tick:this.tick,next:this.next,seed:this.rng.state,completed:this.completed,failed:this.failed,losses:this.losses,
      cars:[...this.cars.values()],pending:this.pending,plans:this.pending.map(t=>this.plans.get(t)??null),events:this.demand.events,history:this.history,
      walk:this.walk.state,transit:this.transit.state,
      busy:[...this.busy],traffic:[...this.traffic].map(([id,t]) =>
        [id,t.edge.delay,t.flow,t.exits,t.count,t.speed,t.queue])
    }
  }

  restore(state: ReturnType<Simulation['save']>) {
    this.tick = state.tick
    this.graph.setHour(Math.floor(this.time/3600)%24)
    this.next = state.next
    this.rng.state = state.seed
    this.completed = state.completed
    this.failed = state.failed
    this.losses = state.losses??lossLog()
    this.history = Object.assign(new History(),state.history)
    this.transit.restore(state.transit)
    this.walk.restore(state.walk)
    this.pending = state.pending
    this.plans.clear()
    state.plans?.forEach((plan,i)=>{if(plan)this.plans.set(this.pending[i],plan)})
    this.busy = new Map(state.busy.filter(([,value])=>Array.isArray(value)))
    this.demand.events = state.events
    this.init()
    if(state.incidents) {
      this.incidents=state.incidents
      this.conditions=state.conditions
      this.hazards.state=state.hazards
      for(const entry of this.incidents.active)this.attach(entry)
    }
    this.cars.clear()
    for (const car of state.cars) {
      this.cars.set(car.id,car)
      this.traffic.get(car.path[0])!.lanes[car.lane].push(car)
    }
    this.sortLanes()
    for (const [id,delay,flow,exits,count,speed,queue] of state.traffic) {
      const t = this.traffic.get(id)!
      t.edge.delay = delay
      Object.assign(t,{flow,exits,count,speed,queue})
    }
  }
}
