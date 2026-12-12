import type { Game } from '../city/game.ts'
import type { View } from '../ui/view.ts'
import type { Point } from '../core/model.ts'
import { center } from '../core/geometry.ts'
import type { Intent, Rider } from './model.ts'
import { trackAxis } from './rail.ts'
import { walkingPath } from './walking.ts'

function trace(ctx:CanvasRenderingContext2D,points:Point[]) {
  ctx.beginPath()
  ctx.moveTo(points[0].x,points[0].y)
  for(let i=1;i<points.length;i++) ctx.lineTo(points[i].x,points[i].y)
}

export function drawJourney(ctx:CanvasRenderingContext2D,game:Game,v:View,rider:Rider) {
  const {network}=game.sim.transit
  const z=v.zoom
  ctx.save()
  ctx.lineCap='round'
  ctx.lineJoin='round'
  const route=(points:Point[],walk=false)=>{
    trace(ctx,points)
    ctx.setLineDash(walk?[3/z,4/z]:[])
    ctx.lineWidth=(walk?4:6)/z
    ctx.strokeStyle='white'
    ctx.stroke()
    ctx.lineWidth=(walk?1.8:3.4)/z
    ctx.strokeStyle=walk?'#0e7466':'#036487'
    ctx.stroke()
  }
  const markers:Point[]=[]
  for(const [index,leg] of rider.legs.entries()) {
    const p=network.patterns.get(leg.line*leg.direction)
    if(!p) continue
    const start=p.stops.indexOf(leg.from), end=p.stops.indexOf(leg.to)
    if(start<0||end<0) continue
    const count=p.stops.length-1
    const legs=end-start+(p.line.loop&&end<start?count:0)
    if(legs<=0) continue
    const a=network.stops.get(leg.from)!, b=network.stops.get(leg.to)!
    const path=walkingPath(network,rider,index)
    if(path) route(path,true)
    markers.push(a,b)
    for(let offset=0;offset<legs;offset++) {
      const i=(start+offset)%count
      if(p.line.mode==='bus') {
        for(const edge of p.paths[i]) route(game.sim.graph.edges.get(edge)!.road.points)
      } else route(z>=.85?trackAxis(p.tracks[i]).right:p.tracks[i])
    }
  }
  const exit=walkingPath(network,rider,rider.legs.length)
  if(exit) {
    route(exit,true)
    markers.push(exit.at(-1)!)
  }
  ctx.setLineDash([])
  for(const p of markers) {
    ctx.beginPath()
    ctx.arc(p.x,p.y,4/z,0,2*Math.PI)
    ctx.fillStyle='#fff'
    ctx.strokeStyle='#064865'
    ctx.lineWidth=2/z
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

// District fills encode final destinations. Counts at stops encode where
// travellers leave this vehicle, including those who change lines.
export function drawIntent(ctx:CanvasRenderingContext2D,game:Game,v:View,intent:Intent,selected?:number) {
  const {network}=game.sim.transit
  const z=v.zoom
  const entries=Object.entries(intent.destinations).sort((a,b)=>b[1]-a[1])
  if(!entries.length) return
  const peak=entries[0][1]
  if(selected&&intent.examples[selected]) drawJourney(ctx,game,v,intent.examples[selected])
  ctx.save()
  ctx.font=`bold ${11/z}px monospace`
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  const placed:Point[]=[]
  function count(point:Point,n:number,colour:string) {
    if(placed.some(p=>Math.abs(p.x-point.x)*z<26&&Math.abs(p.y-point.y)*z<16)) return
    placed.push(point)
    const label=String(n), width=(label.length*7+6)/z
    ctx.fillStyle=colour
    ctx.fillRect(point.x-width/2,point.y-7/z,width,14/z)
    ctx.fillStyle='#fff'
    ctx.fillText(label,point.x,point.y+.5/z)
  }
  for(const [key,n] of entries) {
    const id=Number(key)
    const zone=network.endpoint(id)
    if(!zone) continue
    if('polygon' in zone) {
      trace(ctx,zone.polygon)
      ctx.closePath()
      ctx.fillStyle='#16799f'
      ctx.strokeStyle='#0a536e'
      ctx.lineWidth=1.3/z
      ctx.globalAlpha=selected&&id!==selected ? .07 : .12+.39*Math.sqrt(n/peak)
      ctx.fill()
      if(id===selected) ctx.stroke()
      ctx.globalAlpha=1
    }
    if(!selected||id===selected) count('polygon' in zone?center(zone.polygon):zone,n,'#0c5370')
  }
  for(const [id,n] of Object.entries(intent.alight)) {
    const stop=network.stops.get(Number(id))
    if(stop) count({x:stop.x,y:stop.y+16/z},n,'#444e57')
  }
  ctx.restore()
}
