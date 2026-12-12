import { center, distance, inside, project } from '../core/geometry.ts'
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

const acceleration = { metro:1, rail:.65, bus:.9 }
const limit = { metro:80/3.6, rail:120/3.6, bus:50/3.6 }

// The peak speed is limited by the distance required to brake to rest.
export function motion(mode: Mode, metres: number) {
  const a = acceleration[mode], v = Math.min(limit[mode], Math.sqrt(a*metres))
  return v ? v/a + metres/v : 0
}

export function progress(mode: Mode, metres: number, elapsed: number) {
  if (elapsed<=0) return 0
  const duration = motion(mode, metres)
  if (elapsed>=duration) return 1
  const t = Math.min(elapsed,duration-elapsed)
  const a = acceleration[mode], v = Math.min(limit[mode], Math.sqrt(a*metres))
  const d = (t<v/a ? .5*a*t*t : v*(t-.5*v/a))/metres
  return elapsed < duration/2 ? d : 1-d
}

export function roadTime(graph: Graph, path: number[], cap=Infinity) {
  let duration=0
  for(let i=0;i<path.length;i++) {
    const edge=graph.edges.get(path[i])!
    duration+=Math.max(edge.seconds,edge.length/cap)+edge.delay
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
  duration: number[]
  offsets: number[]
}

export function radius(mode: Mode) { return mode==='bus' ? 400 : 800 }
export function walking(metres:number) { return metres*1.2/1.35 }

function zoneDistance(zone: Zone, p: Point) {
  const middle = distance(center(zone.polygon),p)
  const boundary = inside(zone.polygon,p) ? 0 : project([...zone.polygon,zone.polygon[0]],p).distance
  return .25*middle+.75*boundary
}

export class TransitNetwork {
  graph: Graph
  lines = new Map<number,Line>()
  stops = new Map<number,Stop>()
  patterns = new Map<number,Pattern>()
  issues = new Map<number,string>()
  nodes = new Map<number,number>()
  connections = new Map<number,Map<number,number>>()
  serves = new Map<number,Pattern[]>()
  lots: Stop[] = []
  private zones = new Map<number,Zone>()
  private stationIndex = new SpatialIndex<Stop>()
  private access = new Map<number,Map<number,number>>()
  private refreshed = -Infinity

  constructor(city:City, graph:Graph) {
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
      for(const node of junctions.within(bounds([stop],best))) {
        const gap=distance(stop,node)
        if(gap<best) {
          best=gap
          this.nodes.set(stop.id,node.id)
        }
      }
      if(stop.parking && this.nodes.has(stop.id)) this.lots.push(stop)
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
      for(const other of this.stationIndex.within(bounds([stop],220))) {
        const gap=distance(stop,other)
        if(gap<=220) nearby.set(other.id,45+walking(gap))
      }
      this.connections.set(stop.id,nearby)
    }
    for(const z of city.zones) this.zones.set(z.id,z)
    this.refresh(0)
  }

  private pattern(line: Line,direction: Direction) {
    const stops = direction===1 ? line.stops : [...line.stops].reverse()
    const pattern: Pattern={line,direction,stops,paths:[],duration:[],offsets:[0]}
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
      } else pattern.duration.push(motion(line.mode,distance(a,b)))
    }
    return pattern
  }

  refresh(time:number) {
    if(time-this.refreshed<30) return
    this.refreshed=time
    for(const p of this.patterns.values()) {
      for(let i=0;i<p.stops.length-1;i++) {
        if(p.line.mode==='bus') p.duration[i]=roadTime(this.graph,p.paths[i],limit.bus)
        p.offsets[i+1]=p.offsets[i]+p.duration[i]+p.line.dwell
      }
    }
  }

  endpoint(id:number) { return id<0 ? this.graph.nodes.get(-id) : this.zones.get(id) }

  approaches(id:number) {
    let cached=this.access.get(id)
    if(cached) return cached
    cached=new Map()
    this.access.set(id,cached)
    const end=this.endpoint(id)
    if(!end) return cached
    const area=bounds('polygon' in end?end.polygon:[end],800)
    for(const stop of this.stationIndex.within(area)) {
      const gap='polygon' in end?zoneDistance(end,stop):distance(end,stop)
      if(gap<=800) cached.set(stop.id,gap)
    }
    return cached
  }
}
