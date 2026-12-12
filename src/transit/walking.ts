import { at, length } from '../core/geometry.ts'
import { speed } from '../walk/network.ts'
import type { Rider } from './model.ts'
import type { TransitNetwork } from './network.ts'

export function walkingPath(network:TransitNetwork,rider:Rider,index:number) {
  const {legs,source,destination,entry,exit}=rider
  if(index===legs.length) {
    const egress=network.walkRoutes(destination,exit).get(legs.at(-1)!.to)
    if(egress) return [...egress.points].reverse()
    return
  }
  const from=legs[index].from
  if(index>0) return network.transfers.get(legs[index-1].to)?.get(from)
  if(!rider.parkingNode) return network.walkRoutes(source,entry).get(from)?.points
  const parking=network.parkingAccess.get(from)
  if(parking) return [...parking.points,network.stops.get(from)!]
}

// The platform change and parking allowances precede the mapped walk.
// Pack position and velocity together for smooth rendering between updates.
export function pedestrian(network:TransitNetwork,rider:Rider,now:number,output:number[]) {
  const path=walkingPath(network,rider,rider.leg)
  if(!path) return
  const metres=length(path)
  const travelled=metres-(rider.ready-now)*speed
  if(travelled<0||travelled>=metres) return
  const p=at(path,travelled), q=at(path,travelled+speed)
  output.push(p.x,p.y,q.x-p.x,q.y-p.y)
}
