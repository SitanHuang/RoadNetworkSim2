import type { Game } from '../city/game.ts'
import type { View } from '../ui/view.ts'
import type { Car } from '../core/driving.ts'
import type { Point } from '../core/model.ts'
import { distance } from '../core/geometry.ts'
import { endpoint } from '../core/external.ts'
import { btn, clock, esc, head, num, row } from '../ui/html.ts'
import { editing } from './editor.ts'
import { platformHit, trainCars } from './rail.ts'
import { busCars } from './render.ts'
import type { Intent, Rider, RunFrame } from './model.ts'
import { drawIntent, drawJourney } from './overlay.ts'

export function transitInspect(game:Game,v:View,p:Point) {
  const active=v.tool==='transit'
  if(!game.city.transit || !active&&(v.layer!=='network'||!v.vehicles)) return false
  const {network}=game.sim.transit
  const frame=game.sim.transit.frame()
  let stop:number|undefined, run:number|undefined
  let best=(active?10:6)/v.zoom
  for(const s of network.stops.values()) {
    if(!active&&!s.platform&&!network.serves.get(s.id)?.some(pattern=>pattern.line.mode!=='bus')) continue
    const gap=v.zoom>.24&&platformHit(s,p,network.serves.get(s.id))?0:distance(p,s)
    if(gap<best) {stop=s.id; best=gap}
  }
  const buses=v.vehicles&&active?busCars(game,frame.runs):undefined
  if(v.vehicles) for(const r of frame.runs) {
    const pattern=network.patterns.get(r.line*r.direction)
    if(!pattern) continue
    if(pattern.line.mode==='bus') {
      if(!active) continue
      const car=buses?.get(r.id)
      const point=car?v.locate(game,car):network.stops.get(pattern.stops[r.index])!
      if(distance(p,point)<8/v.zoom) {run=r.id;break}
    } else {
      const cars=trainCars(pattern,r,game.sim.time)
      const hit=cars.some(c=>{
        const dx=p.x-c.point.x, dy=p.y-c.point.y
        const along=Math.abs(dx*Math.cos(c.angle)+dy*Math.sin(c.angle))
        const across=Math.abs(dy*Math.cos(c.angle)-dx*Math.sin(c.angle))
        return along<=c.length/2+3/v.zoom && across<=Math.max(2,5/v.zoom)
      })
      if(hit) {run=r.id;break}
    }
  }
  if(!run&&!stop) return false
  if(!active) {v.reset();v.tool='transit'}
  const editor=editing(game)
  editor.placing=editor.draft=editor.line=editor.destination=undefined
  editor.run=run
  editor.stop=run?undefined:stop
  editor.page=run?'lines':'stops'
  return true
}

const minutes=(s:number)=>num(s/60)+' min'
export function itinerary(game:Game,r:Rider) {
  const {network}=game.sim.transit
  const stop=(id:number)=>esc(network.stops.get(id)?.name??'Former stop')
  const end=(id:number)=>esc(endpoint(game.city,id)??'Former district')
  const line=(id:number)=>esc(network.lines.get(id)?.name??'Former line')
  const first=r.parkingNode?'Drive and park':'Walk'
  const legs=r.legs.map((leg,i)=>{
    const path=row(i?'Transfer':first,stop(leg.from))+
      row(i?'Change time':r.parkingNode?'Park and walk':'Access walk',minutes(leg.walk))
    const pattern=network.patterns.get(leg.line*leg.direction)
    const via=pattern?.line.loop?row('Loop via',stop(pattern.stops[pattern.stops.indexOf(leg.from)+1])):''
    return path+via+row(line(leg.line)+' →',stop(leg.to))
  }).join('')
  return `<section><h3>${end(r.source)} → ${end(r.destination)}</h3>
    ${row(esc(r.purpose)+' · start',clock(r.start))}${legs}
    ${row('Final walk',minutes(r.egress))}${row('Destination',end(r.destination))}
    </section>`
}

export function manifest(game:Game,intent:Intent,selected?:number) {
  const {network}=game.sim.transit
  const entries=(data:Record<number,number>)=>Object.entries(data).sort((a,b)=>b[1]-a[1])
  const destinations=entries(intent.destinations)
  if(!destinations.length) return ''
  const total=destinations.reduce((sum,[,n])=>sum+n,0)
  const sample=selected&&intent.examples[selected]
  const bars=(data:[string,number][],destination:boolean)=>{
    const rows=data.map(([key,n])=>{
      const id=Number(key)
      const name=(destination?endpoint(game.city,id):network.stops.get(id)?.name)??'Removed'
      const command=destination?'tx/destination/':'tx/locate/'
      const label=`<span style="color:var(--ink)" class="ell">${esc(name)}</span>`
      const colour=destination&&selected===id?'#0a3349':destination?'#30718c':'#59686e'
      const bar=`<svg style="filter:var(--drawing,none)" width="76" height="8" aria-hidden="true"><rect width="76" height="8" fill="#e6ebed"/>
        <rect width="${76*n/total}" height="8" fill="${colour}"/></svg>`
      return `<tr><td>${btn(command+key,label,'flat',name)}</td>
        <td>${bar}</td><td>${num(n)}</td><td>${Math.round(100*n/total)}%</td></tr>`
    }).join('')
    return `<div class="tx-intent" style="max-height:185px;overflow:auto"><table><tbody>${rows}</tbody></table></div>`
  }
  return `<div class="dock">${head('Final destinations · '+num(total),'')}
      ${bars(destinations,true)}</div>
    ${sample?head('Example journey','')+itinerary(game,sample):'<section>Select a destination to inspect one journey.</section>'}
    <div class="dock">${head('Alighting stops · '+num(intent.transfer)+' transferring','')}
      ${bars(entries(intent.alight),false)}</div>`
}

export function vehicleDetail(game:Game,r:RunFrame) {
  const {network}=game.sim.transit
  const line=network.lines.get(r.line)!
  const pattern=network.patterns.get(r.line*r.direction)!
  const index=r.index+(r.status==='moving'?1:0)
  const next=pattern.stops[index]
  const name=(id:number)=>esc(network.stops.get(id)!.name)
  const kind=line.mode==='bus'?'Bus':line.mode==='metro'?'Metro':'Train'
  const route=line.loop?row('Loop',r.direction===1?'Forward ↓':'Reverse ↑'):row('Towards',name(pattern.stops.at(-1)!))
  return `<section><h3>${kind} ${r.id} · ${esc(line.name)}</h3>
    ${route}${row(r.status==='boarding'?'At stop':'Next stop',name(next))}
    ${r.retiring?'<p>Last circuit · alighting only.</p>':''}
    ${row('Passengers',num(r.load)+' / '+num(line.capacity))}
    <div class="buttons">${btn('tx/line/'+line.id,'Line service')}${btn('tx/locate/'+next,'Locate stop')}</div>
    </section>${r.load?manifest(game,r.intent,editing(game).destination):'<section>No passengers aboard.</section>'}`
}

export function transitItinerary(game:Game,car:Car) {
  if(!car.busRun&&!car.parkRide) return ''
  const frame=game.sim.transit.frame()
  if(car.parkRide) {
    const rider=frame.access[car.parkRide]
    return rider?head('Park and ride','')+itinerary(game,rider):''
  }
  const run=frame.runs.find(r=>r.id===car.busRun)
  if(!run) return ''
  return `<section>${row('On board',run.load)}
    ${row('Transferring',run.intent.transfer)}
    ${btn('tx/run/'+run.id,'Inspect passenger destinations','wide')}</section>`
}

export function transitHighlight(ctx:CanvasRenderingContext2D,game:Game,v:View,car:Car) {
  if(!car.busRun&&!car.parkRide) return
  const frame=game.sim.transit.frame()
  if(car.parkRide) {
    const r=frame.access[car.parkRide]
    if(r) drawJourney(ctx,game,v,r)
  } else {
    const run=frame.runs.find(r=>r.id===car.busRun)
    if(run) drawIntent(ctx,game,v,run.intent)
  }
}
