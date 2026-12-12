import type { City } from '../core/model.ts'
import type { Trip, Random } from '../core/demand.ts'
import type { Graph } from '../core/routes.ts'
import { counts, initialState } from './model.ts'
import type { TransitState, TransitFrame, Rider, ServiceRun, Direction, Line, Intent } from './model.ts'
import { circuit, nextDeparture, TransitNetwork } from './network.ts'
import type { Pattern } from './network.ts'
import { holdApproach, holdDeparture, movementTime, platformFree } from './signals.ts'
import { planJourney, transitShare } from './planner.ts'
import { beginWalk, passenger, pedestrian } from './walking.ts'

const stayHours:Record<string,number>={Work:9, Shift:8, School:7, Match:3, Event:3, Flight:12}
const serviceId=(run:ServiceRun)=>run.line*run.direction

function intents(riders:Rider[],now:number):Intent {
  const destinations:Record<number,number>={}, alight:Record<number,number>={}, examples:Record<number,Rider>={}
  let transfer=0
  for(const r of riders) {
    if(r.ready>now) continue
    const target=r.legs[r.leg].to
    alight[target]=(alight[target]??0)+1
    destinations[r.destination]=(destinations[r.destination]??0)+1
    if(r.leg+1<r.legs.length) transfer++
    const prior=examples[r.destination]
    if(!prior || prior.legs.length<r.legs.length) examples[r.destination]=r
  }
  return {destinations,alight,transfer,examples}
}

export class TransitSystem {
  state = initialState()
  network: TransitNetwork
  private occupied:Record<number,number>={}
  private preview?: TransitFrame
  private cached?: TransitFrame
  private city: City
  private hour = -1

  constructor(city:City, graph:Graph) {
    this.city=city
    this.network=new TransitNetwork(city,graph)
    this.restore()
  }

  restore(state?:TransitState) {
    this.state=state??initialState()
    this.preview=this.cached=undefined
    this.occupied={}
    for(const [stop,times] of Object.entries(this.state.parked)) this.occupied[+stop]=times.length
    for(const rider of Object.values(this.state.driving)) this.reserve(rider,1)
    for(const line of this.network.lines.values()) this.state.counts[line.id]??=counts()
  }

  replace(city:City, graph:Graph) {
    const previous=this.network, next=new TransitNetwork(city,graph,city===this.city?previous.foot:undefined)
    this.city=city
    this.network=next
    const {departures,driving,queues,parked,totals}=this.state
    const cancelled=new Set<number>()
    for(const old of previous.lines.values()) {
      const line=next.lines.get(old.id)
      if(!line || !next.patterns.has(old.id) || line.mode!==old.mode || !!line.loop!==!!old.loop ||
        line.stops.length!==old.stops.length || line.stops.some((id,i)=>id!==old.stops[i] ||
          (line.mode==='bus' && previous.nodes.get(id)!==next.nodes.get(id)))) cancelled.add(old.id)
      if(cancelled.has(old.id) || line?.first!==old.first || line?.last!==old.last || line?.headway!==old.headway)
      {
        delete departures[old.id]
        delete this.state.lastCall[old.id]
        delete this.state.lastCall[-old.id]
      }
      if(!line) delete this.state.counts[old.id]
    }
    const keep=(r:Rider)=>{
      if(!r.legs.slice(r.leg).some(l=>cancelled.has(l.line))) return true
      totals.lost++
      return false
    }
    this.state.runs=this.state.runs.filter(run=>{
      run.riders=run.riders.filter(keep)
      if(cancelled.has(run.line)) return false
      const pattern=next.patterns.get(serviceId(run))!
      if(run.status==='moving'&&pattern.line.mode!=='bus') {
        const before=movementTime(previous.patterns.get(serviceId(run))!,run)
        const seconds=movementTime(pattern,run)
        if(seconds!==before) {
          const fraction=Math.min(1,(this.state.now-run.since)/(run.until-run.since))
          run.since=this.state.now-fraction*seconds
          run.until=run.since+seconds
        }
      }
      return true
    })
    for(const [id,r] of Object.entries(driving)) if(!keep(r)) delete driving[+id]
    for(const [id,queue] of Object.entries(queues)) {
      const from=previous.stops.get(+id), to=next.stops.get(+id)
      if(from?.x!==to?.x||from?.y!==to?.y) {
        totals.lost+=queue.length
        delete queues[+id]
      } else queues[+id]=queue.filter(keep)
    }
    for(const stop of Object.keys(parked)) if(!next.stops.has(+stop)) delete parked[+stop]
    this.restore(this.state)
  }

  private reserve(rider:Rider, amount:number) {
    const stop=rider.legs[0].from
    this.occupied[stop]=(this.occupied[stop]??0)+amount
  }

  private approach(rider:Rider,time:number) {
    const leg=rider.legs[rider.leg]
    if(!beginWalk(this.network,rider,time)) {
      this.state.totals.lost++
      return
    }
    const queue=this.state.queues[leg.from]??=[]
    // Order by arrival at the platform, since access walks have different lengths.
    let pos=queue.length
    while(pos>0 && queue[pos-1].ready>rider.ready) pos--
    queue.splice(pos,0,rider)
  }

  assign(trips:Trip[], rng:Random) {
    if(!trips.length || !this.network.patterns.size) return trips
    const {state,network}=this
    this.cached=undefined
    const road:Trip[]=[]
    for(const trip of trips) {
      if(trip.vehicle && trip.vehicle!=='car' && trip.vehicle!=='taxi' || trip.busRun || trip.parkRide) {
        road.push(trip)
        continue
      }
      network.refresh(trip.start)
      const itinerary=planJourney(network,state,this.occupied,trip,rng)
      if(!itinerary || rng.draw()>=transitShare(network,trip,itinerary)) {
        road.push(trip)
        continue
      }
      const {source,destination,purpose,start}=trip
      const r:Rider={...itinerary,id:state.next++,leg:0,source,destination,purpose,start,ready:start,wait:0,drive:0}
      if(trip.entry) r.entry=trip.entry
      if(trip.exit) r.exit=trip.exit
      state.totals.chosen++
      if(r.parkingNode) {
        state.totals.drive++
        state.driving[r.id]=r
        this.reserve(r,1)
        road.push({...trip,vehicle:'car',parkRide:r.id,target:r.parkingNode,exit:undefined})
      } else this.approach(r,start)
    }
    return road
  }

  // A bus can enter its next stop only after the corresponding road agent arrives.
  finish(trip:Trip, time:number, success:boolean) {
    if(!trip.busRun && !trip.parkRide) {
      if(trip.trial || trip.vehicle!=='car' && trip.vehicle!=='taxi') return
      if(success) {
        this.state.totals.roadCompleted++
        this.state.totals.roadElapsed+=time-trip.start
      } else this.state.totals.roadLost++
      return
    }
    this.cached=undefined
    const {state}=this
    if(trip.parkRide) {
      const rider=state.driving[trip.parkRide]
      if(!rider) return
      delete state.driving[trip.parkRide]
      if(success) {
        rider.drive=time-rider.start
        const parking=state.parked[rider.legs[0].from]??=[]
        parking.push(time+3600*(stayHours[rider.purpose]??2))
        this.approach(rider,time)
      } else {
        this.reserve(rider,-1)
        state.totals.lost++
      }
    } else {
      const index=state.runs.findIndex(run=>run.id===trip.busRun)
      if(index===-1) return
      const run=state.runs[index]
      if(!success) state.totals.lost+=run.riders.length
      if(!success || !this.arrive(run,time)) state.runs.splice(index,1)
    }
  }

  private arrive(run:ServiceRun,time:number) {
    const p=this.network.patterns.get(serviceId(run))!
    const stop=p.stops[++run.index]
    const before=run.riders.length
    run.riders=run.riders.filter(r=>{
      if(r.legs[r.leg].to!==stop) return true
      if(++r.leg===r.legs.length) {
        if(beginWalk(this.network,r,time)) this.state.walking.push(r)
        else this.state.totals.lost++
      } else this.approach(r,time)
      return false
    })
    if(run.retiring && !run.riders.length) return false
    delete run.signal
    run.status='boarding'
    run.since=time
    run.alighted=before-run.riders.length
    run.until=time+p.line.dwell
    if(run.index===p.stops.length-1) {
      if(!p.line.loop) return false
      run.index=0
      const {fleet,period}=circuit(p)
      const slot=run.slot!+period
      if(nextDeparture(p.line,slot)!==slot || this.fleet(p)>fleet) {
        // Finish through journeys, even if their destination comes after
        // the last scheduled departure from the first station.
        if(!run.riders.length) return false
        run.retiring=true
      } else {
        run.slot=slot
        run.until=Math.max(run.until,slot)
      }
    } else if(run.slot!==undefined&&!run.retiring) run.until=Math.max(run.until,run.slot+p.offsets[run.index])
    return true
  }

  private doorsOpen(run:ServiceRun,time:number,line:Line,stop:number) {
    const queue=run.retiring?undefined:this.state.queues[stop]
    let boarding=0
    if(queue) for(const rider of queue) {
      if(rider.ready>time || boarding>=line.capacity-run.riders.length) break
      const leg=rider.legs[rider.leg]
      if(leg.line===run.line && leg.direction===run.direction) boarding++
    }
    const doors=line.mode==='bus'?4+Math.max(1.5*run.alighted,2*boarding):10+(run.alighted+boarding)/8
    run.until=run.since+Math.max(line.dwell,doors)
    return time<run.until
  }

  private held(run:ServiceRun,time:number,line:Line) {
    const calls=this.state.lastCall[serviceId(run)]??=[]
    const last=calls[run.index]
    const stats=this.state.counts[line.id]
    if(last!==undefined && run.index>0) {
      const gap=time-last
      const hold=Math.min(last+.8*line.headway,run.since+line.dwell+120)-time
      if(line.mode==='bus' && line.hold && hold>0) {
        stats.held+=hold
        run.until=time+hold
        return true
      }
      if(gap<=4*line.headway) {
        if(gap<.5*line.headway) stats.short++
        stats.gaps++
        const relative=gap/line.headway
        stats.gapSum+=relative
        stats.gapSquares+=relative*relative
      }
    }
    calls[run.index]=time
    return false
  }

  private depart(run:ServiceRun,time:number,pending:Trip[]) {
    const p=this.network.patterns.get(serviceId(run))!
    if(p.line.mode!=='bus' && this.state.runs.some(other=>other!==run &&
      serviceId(other)===serviceId(run) && other.index===run.index && other.status==='moving')) return
    if(p.line.mode!=='bus'&&holdDeparture(p,this.state.runs,run.index,time))return
    const stop=p.stops[run.index], next=p.stops[run.index+1]
    if(this.doorsOpen(run,time,p.line,stop) || this.held(run,time,p.line)) return
    const stats=this.state.counts[run.line]
    if(!run.index&&!run.retiring) stats.departures++
    const bin=this.state.history.at(-1)!
    const queue=run.retiring?undefined:this.state.queues[stop]
    if(queue) this.state.queues[stop]=queue.filter(r=>{
      if(r.ready>time) return true
      const leg=r.legs[r.leg]
      if(leg.line!==run.line || leg.direction!==run.direction) return true
      if(run.riders.length>=p.line.capacity) {
        stats.denied++
        bin.denied++
        return true
      }
      delete r.footpath
      run.riders.push(r)
      stats.boarded++
      bin.boarded++
      stats.wait+=time-r.ready
      r.wait+=time-r.ready
      if(r.leg) this.state.totals.transfers++
      return false
    })
    stats.peak=Math.max(stats.peak,run.riders.length)
    run.status='moving'
    run.since=time
    run.until=time+p.duration[run.index]
    if(p.line.mode==='bus') {
      const origin=this.network.nodes.get(stop)!, target=this.network.nodes.get(next)!
      pending.push({origin,target,source:-origin,destination:-target,vehicle:'bus',purpose:p.line.name,start:time,busRun:run.id})
    }
  }

  private fleet(pattern:Pattern) {
    let active=0
    for(const r of this.state.runs)
      if(!r.retiring && r.line===pattern.line.id && r.direction===pattern.direction) active++
    return active
  }

  private launch(line:Line,time:number) {
    const {state}=this
    const departure=state.departures[line.id]??=nextDeparture(line,time)
    if(departure>time) return
    state.departures[line.id]=nextDeparture(line,time+.01)
    for(const direction of [1,-1] as Direction[]) {
      if(line.loop) {
        const pattern=this.network.patterns.get(line.id*direction)!
        if(this.fleet(pattern)>=circuit(pattern).fleet) continue
      }
      // A blocked platform can hold one train. Drop further slots until it clears.
      if(line.mode!=='bus'&&!platformFree(this.network.patterns.get(line.id*direction)!,state.runs,time))continue
      state.runs.push({id:state.next++,line:line.id,direction,status:'boarding',index:0,
        ...(line.loop?{slot:departure}:{}),
        since:time-line.dwell,until:time,alighted:0,riders:[]})
    }
    this.cached=undefined
  }

  private cleanup(time:number) {
    const {queues,parked,totals}=this.state
    for(const [stop,queue] of Object.entries(queues)) {
      queues[+stop]=queue.filter(r=>{
        const line=this.network.lines.get(r.legs[r.leg].line)!
        if(time-r.ready<=Math.max(1800,3*line.headway)) return true
        totals.lost++
        return false
      })
    }
    for(const [stop,times] of Object.entries(parked)) {
      const active=times.filter(end=>end>time)
      this.occupied[+stop]-=times.length-active.length
      parked[+stop]=active
    }
  }

  step(time:number,pending:Trip[]) {
    if(!this.network.lines.size && !this.state.walking.length && !this.network.lots.length) return
    const {state}=this
    const hour=Math.floor(time/3600)
    if(this.hour!==hour) {
      if(this.city.transit?.lines.some(l=>l.mode==='bus'))
        this.replace(this.city,this.network.graph)
      this.hour=hour
    }
    if(Math.floor(state.now)!==Math.floor(time)) this.cached=undefined
    if(Math.floor(state.now/60)!==Math.floor(time/60)) this.cleanup(time)
    state.now=time
    const start=Math.floor(time/300)*300
    if(state.history.at(-1)?.time!==start) {
      let waiting=0
      for(const queue of Object.values(state.queues)) for(const rider of queue) {
        if(rider.ready>time) break
        waiting++
      }
      state.history.push({time:start,boarded:0,waiting,denied:0})
      if(state.history.length>36) state.history.shift()
      this.cached=undefined
    }
    for(const line of this.network.lines.values()) if(this.network.patterns.has(line.id)) this.launch(line,time)
    for(let i=0;i<state.runs.length;i++) {
      const run=state.runs[i]
      if(run.status==='moving') {
        const p=this.network.patterns.get(serviceId(run))!
        if(p.line.mode==='bus'||holdApproach(p,state.runs,run,time))continue
      }
      if(run.until>time) continue
      if(run.status==='boarding') this.depart(run,time,pending)
      else if(!this.arrive(run,time)) state.runs.splice(i--,1)
      this.cached=undefined
    }
    for(let i=state.walking.length-1;i>=0;i--) {
      const rider=state.walking[i]
      if(rider.ready>time) continue
      state.walking.splice(i,1)
      state.totals.completed++
      state.totals.elapsed+=rider.ready-rider.start
      state.totals.platformTime+=rider.wait
      state.totals.drivingTime+=rider.drive
      state.totals.walkingTime+=rider.egress+rider.legs.reduce((sum,l)=>sum+l.walk,0)
      state.recent.unshift(rider)
      if(state.recent.length>5) state.recent.pop()
      this.cached=undefined
    }
  }

  display(frame:TransitFrame) { this.preview=frame }

  watching?: number
  private lastPassenger?: Rider

  watch(id?:number) {
    if(id===this.watching) return
    this.watching=id
    this.lastPassenger=undefined
    this.cached=undefined
  }

  frame():TransitFrame {
    if(this.preview) return this.preview
    if(this.cached) return this.cached
    const {runs,totals,counts,driving,recent,now}=this.state
    const queues:Record<number,number>={}, waiting:Record<number,number>={}
    const platforms:Record<number,Intent>={}
    let walking=this.state.walking.length
    const positions:number[]=[], ids:number[]=[]
    for(const r of this.state.walking) pedestrian(this.network,r,now,positions,ids)
    for(const [stop,queue] of Object.entries(this.state.queues)) {
      queues[+stop]=0
      if(queue.length) platforms[+stop]=intents(queue,now)
      for(const rider of queue) {
        if(rider.ready>now) {
          walking++
          pedestrian(this.network,rider,now,positions,ids)
          continue
        }
        queues[+stop]++
        const line=rider.legs[rider.leg].line
        waiting[line]=(waiting[line]??0)+1
      }
    }
    const watched=this.watching?passenger(this.state,this.watching,this.lastPassenger):undefined
    this.lastPassenger=watched?.rider
    this.cached={runs:runs.map(({riders,...r})=>({...r,load:riders.length,intent:intents(riders,now)})),
      watched,walkerIds:new Uint32Array(ids),
      totals,counts,queues,platforms,access:driving,time:now,walkers:new Float32Array(positions),
      parking:this.occupied,waiting,samples:recent,history:this.state.history,walking,driving:Object.keys(driving).length}
    return this.cached
  }
}
