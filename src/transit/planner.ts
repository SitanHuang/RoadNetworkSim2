import type { Trip } from '../core/demand.ts'
import { center, distance } from '../core/geometry.ts'
import type { Journey, Leg, TransitState } from './model.ts'
import { nextDeparture, radius, roadTime, walking } from './network.ts'
import type { Pattern, TransitNetwork } from './network.ts'

type Label = {
  cost: number
  arrival: number
  walk: number
  legs: Leg[]
  parkingNode?: number
}

function improve(labels:Map<number,Label>, stop:number, label:Label) {
  if((labels.get(stop)?.cost??Infinity)>label.cost) labels.set(stop,label)
}

export function carDuration(network:TransitNetwork, origin:number,target:number) {
  const {graph}=network
  if(!graph.nodes.has(origin)||!graph.nodes.has(target)) return Infinity
  const path=graph.route(origin,target)
  return path ? roadTime(graph,path) : Infinity
}

// Door-to-door comparison. Parking and retrieval add time even on a free-flow road.
export function transitShare(network:TransitNetwork,trip:Trip,journey:Journey) {
  const driving=carDuration(network,trip.origin,trip.target)
  const end=network.endpoint(trip.destination)
  const parking=end && 'use' in end && end.use==='airport' ? 420 : trip.destination<0 ? 90 : 210
  return 1/(1+Math.exp((journey.cost-driving-parking)/270))
}

function access(network:TransitNetwork,trip:Trip,occupied:Record<number,number>) {
  const first=new Map<number,Label>()
  for(const [id,metres] of network.approaches(trip.source)) {
    const walk=walking(metres)
    improve(first,id,{cost:1.7*walk,arrival:trip.start+walk,walk,legs:[]})
  }
  if(!network.lots.length) return first
  const origin=network.endpoint(trip.source)
  if(!origin) return first
  const start='polygon' in origin ? center(origin.polygon) : origin
  for(const lot of network.lots) {
    const node=network.nodes.get(lot.id)!
    if((occupied[lot.id]??0)>=lot.parking || node===trip.origin || first.has(lot.id)) continue
    if(distance(start,lot)>7500) continue
    const drive=carDuration(network,trip.origin,node)
    const walk=90+walking(distance(network.graph.nodes.get(node)!,lot))
    improve(first,lot.id,{cost:drive+1.7*walk,arrival:trip.start+drive+walk,walk,legs:[],parkingNode:node})
  }
  return first
}

function boarding(p:Pattern,index:number,label:Label,state:TransitState) {
  const {line,offsets}=p, stop=p.stops[index]
  const scheduled=nextDeparture(line,label.arrival-offsets[index])+offsets[index]
  const wait=scheduled-label.arrival
  if(wait>line.headway+1) return
  let ahead=0
  const queue=state.queues[stop]
  if(queue) for(const r of queue) {
    const leg=r.legs[r.leg]
    if(leg.line===line.id && leg.direction===p.direction && r.ready<=scheduled) ahead++
  }
  const overflow=Math.floor(ahead/line.capacity)*line.headway
  // Random arrivals see longer intervals more often. Weight observed
  // headways by their duration once there are enough intermediate calls.
  const c=state.counts[line.id]
  const regularity=c.gaps>=4&&c.gapSum ? c.gapSquares/c.gapSum : 1
  const expected=line.headway<600 ? line.headway*Math.max(1,regularity)/2 : wait
  const penalty=label.legs.length ? 120 : 0
  const leg:Leg={line:line.id,from:stop,to:stop,direction:p.direction,walk:label.walk}
  return {cost:label.cost+1.8*(expected+overflow)+penalty,arrival:scheduled+overflow,walk:0,
    legs:[...label.legs,leg],parkingNode:label.parkingNode}
}

// One scan per direction per round. A label can board once per round.
// Keeping the lowest generalised cost at each stop bounds the search.
export function planJourney(network:TransitNetwork, state:TransitState, occupied:Record<number,number>,
                            trip:Trip): Journey | undefined {
  const exits=network.approaches(trip.destination)
  if(!exits.size) return
  const approaches=network.approaches(trip.source)
  let marked=access(network,trip,occupied)
  let best:Journey|undefined
  for(let round=0;round<3 && marked.size;round++) {
    const patterns=new Set<Pattern>()
    for(const id of marked.keys()) for(const p of network.serves.get(id)??[]) patterns.add(p)
    const next=new Map<number,Label>()
    for(const p of patterns) {
      const {stops,line}=p
      let onboard:Label|undefined
      for(let i=0;i<stops.length;i++) {
        const id=stops[i]
        if(onboard) {
          const leg=onboard.legs.at(-1)!
          leg.to=id
          onboard.arrival+=p.duration[i-1]
          onboard.cost+=p.duration[i-1]*(line.mode==='bus'?1.15:1)
          const gap=exits.get(id)
          const egress=gap!==undefined && gap<=radius(line.mode) ? walking(gap) : Infinity
          if(onboard.cost+egress*1.7<(best?.cost??Infinity)) {
            best={legs:onboard.legs.map(l=>({...l})),egress,cost:onboard.cost+egress*1.7}
            if(onboard.parkingNode) best.parkingNode=onboard.parkingNode
          }
          if(round<2 && onboard.cost<(best?.cost??Infinity)) {
            for(const [other,walk] of network.connections.get(id)!) {
              improve(next,other,{arrival:onboard.arrival+walk,cost:onboard.cost+1.7*walk,
                walk,legs:onboard.legs.map(l=>({...l})),parkingNode:onboard.parkingNode})
            }
          }
          onboard.arrival+=line.dwell
          onboard.cost+=line.dwell
        }
        if(i===stops.length-1) break
        const label=marked.get(id)
        if(!label || label.legs.some(l=>l.line===line.id)) continue
        if(!round && !label.parkingNode && approaches.get(id)!>radius(line.mode)) continue
        const board=boarding(p,i,label,state)
        if(board && board.cost<(onboard?.cost??Infinity)) onboard=board
      }
    }
    marked=next
  }
  return best
}
