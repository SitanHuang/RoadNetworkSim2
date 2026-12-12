import { at, inside, length, project } from './geometry.ts'
import { bounds, SpatialIndex } from './space.ts'
import type { City, Point, Zone } from './model.ts'

export interface Lot extends Point {
  road:number
  along:number
  side:number
  angle:number
  width:number
  depth:number
  rank:number
}

export type Driveway = { edge:number, x:number }

function hash(id:number) {
  let n=Math.imul(id^(id>>>16),0x45d9f3b)
  n=Math.imul(n^(n>>>16),0x45d9f3b)
  return ((n^(n>>>16))>>>0)/4294967296
}

export function streetLots(city:City) {
  const zones=new SpatialIndex<Zone>(200)
  const frontages=new Map<number,Zone[]>()
  const lots=new Map<number,Lot[]>()
  for(const z of city.zones) {
    lots.set(z.id,[])
    if(z.frontage) {
      if(!frontages.has(z.frontage)) frontages.set(z.frontage,[])
      frontages.get(z.frontage)!.push(z)
    } else zones.insert(z,bounds(z.polygon,75))
  }
  const access=new Map<number,Driveway[]>()
  for(const z of city.zones) access.set(z.id,[])
  for(const r of city.roads) {
    if(r.roundabout||r.bridge||r.kind==='highway'||r.kind==='ramp') continue
    const total=length(r.points)
    if(total<32) continue
    const adjacent=zones.within(bounds(r.points))
    const count=Math.max(1,Math.round((total-26)/23))
    const frontage=(total-26)/count
    const entries=new Map<number,Lot[]>()
    for(let i=0;i<count;i++) {
      const d=13+(i+.5)*frontage
      const p=at(r.points,d), q=at(r.points,d+1)
      const angle=Math.atan2(q.y-p.y,q.x-p.x)
      for(const side of [-1,1]) {
        const nx=-Math.sin(angle)*side,ny=Math.cos(angle)*side
        const setback=(r.oneWay?1:2)*r.lanes*1.75+6
        const probe={x:p.x+nx*(setback+12),y:p.y+ny*(setback+12)}
        let selected=frontages.get(r.id)?.find(z=>inside(z.polygon,probe))
        if(!selected) {
          let best=64
          for(const zone of adjacent) {
            if(inside(zone.polygon,probe)) {selected=zone;break}
            const delta=project([...zone.polygon,zone.polygon[0]],probe)
            if(delta.distance>=best)continue
            if((delta.point.x-p.x)*nx+(delta.point.y-p.y)*ny<setback)continue
            best=delta.distance
            selected=zone
          }
        }
        if(!selected)continue
        const id=r.id*1093+i*2+side/2+.5
        const depth=(selected.use==='housing'?14:selected.use==='industry'?30:22)*(1+hash(id)*.65)
        const lot={road:r.id,along:d,side,angle,width:frontage*(.62+.3*hash(id+31)),
          depth,rank:hash(id+91),x:p.x+nx*(setback+depth/2),y:p.y+ny*(setback+depth/2)}
        lots.get(selected.id)!.push(lot)
        if(!entries.has(selected.id)) entries.set(selected.id,[])
        entries.get(selected.id)!.push(lot)
      }
    }
    if(!r.closed) for(const [id,row] of entries) {
      const middle=row[Math.floor(row.length/2)]
      const forward=r.oneWay || middle.side===1
      access.get(id)!.push({edge:forward?r.id:-r.id,x:forward?middle.along:total-middle.along})
    }
  }
  return { lots,access }
}
