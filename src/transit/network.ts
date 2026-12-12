import { distance, length } from '../core/geometry.ts'
import type { Driveway } from '../core/frontage.ts'
import type { WalkRoute } from '../walk/model.ts'
import { WalkNetwork, speed } from '../walk/network.ts'
import { motion, track } from './rail.ts'
export { motion, progress } from './rail.ts'
import type { City, Junction, Point, Zone } from '../core/model.ts'
import type { Graph } from '../core/routes.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import type { Direction, Line, Mode, Stop } from './model.ts'

const day = 86400
export function nextDeparture(line: Line, time: number) {
  const start = Math.floor((time-line.first)/day)*day+line.first
  const end = start + (line.last>line.first ? line.last-line.first : line.last-line.first+day)
  const next = start + Math.ceil((time-start)/line.headway)*line.headway
  return next < end ? next : start+day
}

export function roadTime(graph: Graph, path: number[], cap=Infinity) {
  let duration=0
  for(let i=0;i<path.length;i++) {
    const edge=graph.edges.get(path[i])!
    duration+=Math.max(edge.seconds,edge.length/cap)+edge.delay+edge.disruption
    if(i+1<path.length) {
      const next=graph.edges.get(path[i+1])!
      duration+=edge.penalty[edge.next.indexOf(next)]
    }
  }
  return duration
}

export type Pattern = {
  line: Line
  direction: Direction
  stops: number[]
  paths: number[][]
  tracks: Point[][]
  duration: number[]
  offsets: number[]
}

export function radius(mode: Mode) { return mode==='bus' ? 400 : 800 }
export function walking(metres:number) { return metres/speed }

export class TransitNetwork {
  graph: Graph
  foot: WalkNetwork
  lines = new Map<number,Line>()
  stops = new Map<number,Stop>()
  patterns = new Map<number,Pattern>()
  issues = new Map<number,string>()
  nodes = new Map<number,number>()
  connections = new Map<number,Map<number,number>>()
  transfers = new Map<number,Map<number,Point[]>>()
  parkingAccess = new Map<number,WalkRoute>()
  serves = new Map<number,Pattern[]>()
  lots: Stop[] = []
  private zones = new Map<number,Zone>()
  private stationIndex = new SpatialIndex<Stop>()
  private access = new Map<string,Map<number,WalkRoute>>()
  private refreshed = -Infinity

  constructor(city:City, graph:Graph, foot=new WalkNetwork(city)) {
    this.foot=foot
    this.graph=graph
    const plan=city.transit
    if(!plan?.stops.length) return
    const junctions=new SpatialIndex<Junction>()
    for(const node of graph.nodes.values()) {
      if(graph.outgoing.get(node.id)!.some(e=>e.road.kind==='street'||e.road.kind==='avenue'))
        junctions.insert(node,bounds([node]))
    }
    for(const stop of plan.stops) {
      this.stops.set(stop.id,stop)
      this.stationIndex.insert(stop,bounds([stop]))
      let best=180
      const gate=stop.entrance??stop
      for(const node of junctions.within(bounds([gate],best))) {
        const gap=distance(gate,node)
        if(gap<best) {
          best=gap
          this.nodes.set(stop.id,node.id)
        }
      }
      if(stop.parking && this.nodes.has(stop.id)) {
        const node=graph.nodes.get(this.nodes.get(stop.id)!)!
        const link=foot.route(node,gate,240)
        if(link) {
          this.lots.push(stop)
          this.parkingAccess.set(stop.id,foot.sidewalk(link))
        }
      }
    }
    for(const line of plan.lines) {
      this.lines.set(line.id,line)
      const forward=this.pattern(line,1), backward=this.pattern(line,-1)
      if(!forward||!backward||!line.enabled) continue
      for(const pattern of [forward,backward]) {
        this.patterns.set(line.id*pattern.direction,pattern)
        for(const id of pattern.stops.slice(0,-1)) {
          if(!this.serves.has(id)) this.serves.set(id,[])
          this.serves.get(id)!.push(pattern)
        }
      }
    }
    for(const stop of plan.stops) {
      const nearby=new Map<number,number>()
      const paths=new Map<number,Point[]>()
      for(const other of this.stationIndex.within(bounds([stop],280))) {
        if(stop===other) {
          nearby.set(stop.id,45)
          continue
        }
        const a=stop.entrance??stop, b=other.entrance??other
        const path=foot.route(a,b,220)
        if(!path) continue
        const link=foot.sidewalk(path)
        const metres=link.metres+distance(a,stop)+distance(b,other)
        nearby.set(other.id,45+walking(metres))
        paths.set(other.id,[stop,...link.points,other])
      }
      this.connections.set(stop.id,nearby)
      this.transfers.set(stop.id,paths)
    }
    for(const z of city.zones) this.zones.set(z.id,z)
    this.refresh(0)
  }

  private pattern(line: Line,direction: Direction) {
    const stops = direction===1 ? line.stops : [...line.stops].reverse()
    const pattern: Pattern={line,direction,stops,paths:[],tracks:[],duration:[],offsets:[0]}
    for(let i=1;i<stops.length;i++) {
      const a=this.stops.get(stops[i-1])!, b=this.stops.get(stops[i])!
      if(line.mode==='bus') {
        const origin=this.nodes.get(a.id), target=this.nodes.get(b.id)
        const path=origin&&target&&this.graph.route(origin,target,0,0,0,'bus')
        if(!path || !path.length) {
          const reason=!origin||!target ? 'No local junction within 180 m' :
            origin===target ? 'Same junction' : 'No bus route'
          this.issues.set(line.id,`${reason} · ${a.name} → ${b.name}`)
          return
        }
        pattern.paths.push(path)
      } else {
        const path=track(a,b)
        pattern.tracks.push(path)
        pattern.duration.push(motion(line.mode,length(path)))
      }
    }
    return pattern
  }

  refresh(time:number) {
    if(time-this.refreshed<30) return
    this.refreshed=time
    for(const p of this.patterns.values()) {
      for(let i=0;i<p.stops.length-1;i++) {
        if(p.line.mode==='bus') p.duration[i]=roadTime(this.graph,p.paths[i],50/3.6)
        p.offsets[i+1]=p.offsets[i]+p.duration[i]+p.line.dwell
      }
    }
  }

  endpoint(id:number) { return id<0 ? this.graph.nodes.get(-id) : this.zones.get(id) }

  approaches(id:number) {
    const distances=new Map<number,number>()
    for(const [stop,route] of this.walkRoutes(id)) distances.set(stop,route.metres)
    return distances
  }

  walkRoutes(id:number,door?:Driveway) {
    const key=door? id+'/'+door.edge+'/'+door.x : String(id)
    let cached=this.access.get(key)
    if(cached) return cached
    cached=new Map()
    if(this.access.size>=8192) this.access.delete(this.access.keys().next().value!)
    this.access.set(key,cached)
    const end=(door&&this.foot.doorway(door))??this.endpoint(id)
    if(!end) return cached
    const area=bounds('polygon' in end?end.polygon:[end],830)
    for(const stop of this.stationIndex.within(area)) {
      const gate=stop.entrance??stop
      const internal=distance(gate,stop)
      const route=this.foot.approach(end,gate,800-internal)
      if(!route)continue
      const link=this.foot.sidewalk(route)
      if(link.metres+internal<=800)cached.set(stop.id,{points:[...link.points,stop],metres:link.metres+internal,
        seconds:link.seconds+walking(internal)})
    }
    return cached
  }
}
