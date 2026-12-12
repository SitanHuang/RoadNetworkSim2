import { drawLandmark, drawLot, labels as landmarkInk } from './landmarks.ts'
import { traceWalk, pedestrianPoint } from '../walk/inspect.ts'
import { drawCrossings, drawPaths, drawWalkers } from '../walk/render.ts'
import { drawIncidents } from './incidents.ts'
import { transitHighlight } from '../transit/inspect.ts'
import { drawIntent } from './intent.ts'
import { drawTransit } from '../transit/ui.ts'
import { drawTerrain } from '../terrain/render.ts'
import { drawJunction } from '../junctions/ui.ts'
import { individual } from './scale.ts'
import { drawQueues } from './queues.ts'
import { bridgeCasing, pavement } from './roadways.ts'
import { joinRamp, markings, signalPosition } from './markings.ts'
import { Vehicles, width } from './vehicles.ts'
import type { Game } from '../city/game.ts'
import type { Point, Road, Use } from '../core/model.ts'
import { uses } from '../core/model.ts'
import { at, area, center, distance, length, project, inside } from '../core/geometry.ts'
import { green } from '../core/routes.ts'
import type { View } from './view.ts'
import { el, metres } from './html.ts'

export const colors: Record<Use,string> = {
  housing:'#7ca693',office:'#809fc7',retail:'#d7a25c',industry:'#a59f95',school:'#b695bc',
  stadium:'#d77c60',airport:'#8096a3',leisure:'#9eaf67',hospital:'#cf8088'
}
const ink='#24282b', accent='#007a86'
const speeds=['#c24130','#df7b34','#d0a82b','#39877a']
const flows=['#bac3c6','#78959e','#35667a','#183846']
type Context=CanvasRenderingContext2D

function path(ctx:Context, points:Point[]) {
  ctx.beginPath()
  ctx.moveTo(points[0].x,points[0].y)
  for(let i=1;i<points.length;i++) ctx.lineTo(points[i].x,points[i].y)
}
function stroke(ctx:Context, points:Point[], width:number, color:string) {
  path(ctx,points)
  ctx.lineWidth=width
  ctx.strokeStyle=color
  ctx.stroke()
}
function dot(ctx:Context,p:Point,radius:number,color:string) {
  ctx.beginPath()
  ctx.arc(p.x,p.y,radius,0,Math.PI*2)
  ctx.fillStyle=color
  ctx.fill()
}

export function roadMetrics(game:Game,road:Road) {
  const a=game.sim.traffic.get(road.id), b=game.sim.traffic.get(-road.id)
  const count=(a?.count??0)+(b?.count??0)
  const queue=(a?.queue??0)+(b?.queue??0)
  const flow=(a?.flow??0)+(b?.flow??0)
  const ratio=count?((a?a.speed*a.count:0)+(b?b.speed*b.count:0))*3.6/count/road.speed:1
  return {count,queue,flow,ratio,speed:ratio*road.speed}
}
export class MapRenderer {
  canvas=el('map') as HTMLCanvasElement
  traffic=el('traffic') as HTMLCanvasElement
  gpu?:Vehicles
  private highlighted?:string
  private cached?:{x:number,y:number,zoom:number}
  private moving=0
  private lastX=0
  private lastY=0
  private lastZoom=0
  ctx=this.canvas.getContext('2d')!
  background=document.createElement('canvas')
  base=this.background.getContext('2d')!
  image=new Image()
  source=''
  ratio=1
  period=-1
  view:View
  constructor(view:View) {
    this.view=view
    const gl=this.traffic.getContext('webgl2',{antialias:false,depth:false})
    if(gl) this.gpu=new Vehicles(gl)
    this.traffic.addEventListener('webglcontextlost',e=>{e.preventDefault(); this.gpu=undefined})
    this.traffic.addEventListener('webglcontextrestored',()=>{this.gpu=new Vehicles(gl!)})
    this.image.onload=()=>view.dirty=true
    this.image.onerror=()=>{throw new Error('The reference image could not be decoded.')}
    this.resize()
  }

  resize() {
    const v=this.view
    this.ratio=devicePixelRatio
    const rect=this.canvas.getBoundingClientRect()
    v.width=rect.width
    v.height=rect.height
    this.traffic.width=this.canvas.width=v.width*this.ratio
    this.traffic.height=this.canvas.height=v.height*this.ratio
    this.background.width=this.canvas.width*1.4
    this.background.height=this.canvas.height*1.4
    this.cached=undefined
    v.dirty=true
  }

  private transform(ctx:Context) {
    const {width,height,x,y,zoom}=this.view
    const r=this.ratio
    ctx.setTransform(r*zoom,0,0,r*zoom,(width/2-x*zoom)*r,(height/2-y*zoom)*r)
    ctx.lineCap=ctx.lineJoin='round'
  }

  private renderBase(game:Game) {
    const ctx=this.base,v=this.view,z=v.zoom,city=game.city
    ctx.resetTransform()
    ctx.clearRect(0,0,this.background.width,this.background.height)
    this.transform(ctx)
    ctx.translate(v.width*.2/z,v.height*.2/z)
    if(city.terrain)drawTerrain(ctx,city.terrain)
    this.cached={x:v.x,y:v.y,zoom:z}
    const bg=game.underlay
    if(bg) {
      if(bg.src!==this.source) {this.source=bg.src;this.image.src=bg.src}
      if(this.image.naturalWidth) {
        ctx.globalAlpha=bg.opacity
        ctx.drawImage(this.image,bg.x,bg.y,bg.width,bg.width*this.image.naturalHeight/this.image.naturalWidth)
        ctx.globalAlpha=1
      }
    }
    const thematic=v.layer==='speed'||v.layer==='flow'
    const zoning=v.layer==='zones'||v.tool==='zone'
    for(const zone of city.zones) {
      const selected=v.selection?.type==='zone'&&v.selection.id===zone.id
      const color=colors[zone.use]
      if(zoning||selected) {
        path(ctx,zone.polygon)
        ctx.closePath()
        ctx.fillStyle=color+'45'
        ctx.fill()
        ctx.lineWidth=.85/z
        ctx.strokeStyle=color+'ba'
        ctx.stroke()
      }
      if(!v.lots) continue
      if(!thematic&&drawLandmark(ctx,zone,z))continue
      for(const lot of game.sim.demand.lots.get(zone.id)!) {
        if(lot.rank>zone.occupied/zone.capacity)continue
        if(Math.abs(lot.x-v.x)>v.width/2/z+60||Math.abs(lot.y-v.y)>v.height/2/z+60) continue
        const active=selected||v.selection?.type==='road'&&lot.road===v.selection.id
        drawLot(ctx,lot,zone.use,z,active?'#85b2c5':zoning?color+'ac':thematic?'#e7eaec':undefined)
      }
    }
    const chosen=v.selection, hover=v.hover
    const target=chosen?.type==='car'?game.sim.cars.get(chosen.id):undefined
    const highlight=new Set((target?.path??v.path).map(Math.abs))
    const visible=city.roads.length>500 ? v.nearby(city,v,Math.max(v.width,v.height)*.7/z+40).roads : undefined
    const roads=visible ? city.roads.filter(r=>visible.has(r)) : city.roads
    const ramps=new Map<Road,string>()
    for(const bridge of [false,true]) {
      for(const r of roads) {
        if (bridge!==r.bridge) continue
        const w=width(r,z,v.lanesVisible)
        if(bridge) {
          if(r.kind==='ramp') ctx.lineCap='butt'
          stroke(ctx,bridgeCasing(game.sim.graph,r,z),(w+Math.min(5,w*.55))/z,'#fff')
          ctx.lineCap='round'
        }
        if(highlight.has(r.id)||chosen?.type==='road'&&chosen.id===r.id)
          stroke(ctx,pavement(game.sim.graph,r),(w+6)/z,accent)
      }
      for(const r of roads) {
        if (bridge!==r.bridge) continue
        let color=r.kind==='street'?'#353a3f':'#171b20'
        const w=width(r,z,v.lanesVisible)
        if (thematic) {
          const m=roadMetrics(game,r)
          if(v.layer==='speed') color=m.count?speeds[m.ratio<.2?0:m.ratio<.45?1:m.ratio<.7?2:3]:'#c5cbcd'
          else color=flows[m.flow<5?0:m.flow<15?1:m.flow<30?2:3]
        }
        if(r.closed) {ctx.setLineDash([6/z,6/z]);color='#b94a33'}
        stroke(ctx,pavement(game.sim.graph,r),w/z,color)
        if(r.kind==='ramp'&&!r.closed)ramps.set(r,color)
        if(r.closed) ctx.setLineDash([])
      }
      if(bridge)for(const [road,color] of ramps)
        joinRamp(ctx,game.sim.graph,road,z,color,v.lanesVisible)
      for(const road of roads) if(bridge===road.bridge)
        markings(ctx,game.sim.graph,road,z,v.lanesVisible,thematic)
    }
    if(v.tool==='walk'&&z>1)drawCrossings(ctx,game.sim.transit.network.foot.crossings,z)
    drawPaths(ctx,city,z)
    const aggregate=v.vehicles&&!individual(z,v.detail)&&v.layer==='network'
    if(aggregate) drawQueues(ctx,game,v)
    const labels=v.labels && (v.tool!=='transit'||z>1.5)
    const tags:{x:number,y:number,w:number,h:number}[]=[]
    function room(p:Point,w:number,h:number) {
      if(tags.some(t=>Math.abs(t.x-p.x)*z<(t.w+w)/2 && Math.abs(t.y-p.y)*z<(t.h+h)/2)) return false
      tags.push({...p,w,h})
      return true
    }
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    for(const zone of city.zones) {
      const p=center(zone.polygon)
      if(chosen?.type==='zone' && chosen.id===zone.id) {
        stroke(ctx,[...zone.polygon,zone.polygon[0]],2/z,accent)
        for(const id of game.sim.demand.gates.get(zone.id)!) {
          const n=game.sim.graph.nodes.get(id)!
          ctx.setLineDash([4/z,4/z])
          stroke(ctx,[p,n],1.4/z,accent)
          ctx.setLineDash([])
          dot(ctx,n,5/z,accent)
        }
      }
      const size=Math.sqrt(area(zone.polygon))*z
      if(!labels||size<42 || zone.automatic && size<130) continue
      if(zone.name.startsWith('Block ')&&!zoning) continue
      const text=zone.name.toUpperCase()
      const tw=text.length*(/[^\x00-\x7F]/.test(text)?11:6.65)
      const th=zoning?26:14
      const xy=zone.polygon
      const spanX=Math.max(...xy.map(q=>q.x))-Math.min(...xy.map(q=>q.x))
      const spanY=Math.max(...xy.map(q=>q.y))-Math.min(...xy.map(q=>q.y))
      const candidates=[[0,0],[0,-.24],[0,.24],[-.24,0],[.24,0],[.22,.22],[-.22,-.22],[.22,-.22],[-.22,.22]]
      const label=candidates.map(([i,j])=>({x:p.x+spanX*i,y:p.y+spanY*j})).find(q=>{
        if(!inside(xy,q))return false
        for(const road of v.nearby(city,q,Math.max(30,tw/z)).roads) {
          const snap=project(road.points,q)
          if(Math.abs(snap.point.x-q.x)*z<(tw+width(road,z,v.lanesVisible))/2+2 && Math.abs(snap.point.y-q.y)*z<(th+width(road,z,v.lanesVisible))/2+1) return false
        }
        return room(q,tw,th)
      })
      if(!label) continue
      ctx.font=`500 ${10.5/z}px Arial`
      ctx.letterSpacing=`${.55/z}px`
      ctx.lineWidth=2.25/z
      ctx.strokeStyle='#fbfbfaeb'
      ctx.strokeText(text,label.x,label.y)
      ctx.fillStyle=landmarkInk[zone.use]??'#3c454c'
      ctx.fillText(text,label.x,label.y)
      ctx.letterSpacing='0px'
      if(zoning && size>73) {
        ctx.font=`${10/z}px Arial`
        ctx.fillText(uses[zone.use],label.x,label.y+13/z)
      }
    }
    for(const road of roads) {
      const line=pavement(game.sim.graph,road)
      const len=length(line), w=width(road,z,v.lanesVisible)
      if (len*z<25) continue
      const p=at(line,len/2), q=at(line,len/2+1)
      const a=Math.atan2(q.y-p.y,q.x-p.x)
      ctx.save()
      ctx.translate(p.x,p.y)
      ctx.rotate(a)
      if(road.oneWay && !road.closed && (z>.45||v.tool==='road') && (z<=1.4||thematic) && len*z>32) {
        stroke(ctx,[{x:-3/z,y:-2/z},{x:0,y:0},{x:-3/z,y:2/z}],1.3/z,'white')
      }
      const name=road.name
      if(labels && name && len*z>name.length*6+28 && (z>.55||road.kind!=='street')) {
        if(Math.cos(a)<0) ctx.rotate(Math.PI)
        const y=-(w/2+9)/z
        const sign=Math.cos(a)<0?-1:1
        const label={x:p.x-Math.sin(a)*y*sign,y:p.y+Math.cos(a)*y*sign}
        const half=name.length*3/z
        const nearby=v.nearby(city,label,half+24+8/z)
        let clear=true
        for(const other of nearby.roads) {
          if(other===road)continue
          const line=pavement(game.sim.graph,other)
          for(let d=-half;d<=half;d+=7/z) {
            const q={x:label.x+Math.cos(a)*d,y:label.y+Math.sin(a)*d}
            if(project(line,q).distance*z<width(other,z,v.lanesVisible)/2+7) {clear=false;break}
          }
          if(!clear)break
        }
        if(clear && room(label,name.length*6+24,32)) {
          ctx.font=`${11/z}px Arial`
          ctx.lineWidth=3/z
          ctx.strokeStyle='#f8f9f9'
          ctx.strokeText(name,0,y)
          ctx.fillStyle='#596064'
          ctx.fillText(name,0,y)
        }
      }
      ctx.restore()
    }
    for(const n of city.nodes) if(n.gateway) {
      const e=game.sim.graph.outgoing.get(n.id)?.[0]
      const angle=e?e.start+Math.PI:0
      ctx.save()
      ctx.translate(n.x,n.y)
      ctx.rotate(angle)
      ctx.scale(1/z,1/z)
      stroke(ctx,[{x:0,y:0},{x:13,y:0}],1.4,ink)
      stroke(ctx,[{x:8,y:-4},{x:13,y:0},{x:8,y:4}],1.4,ink)
      ctx.restore()
      if(labels) {
        ctx.font=`${11/z}px Arial`
        ctx.fillStyle='#31383d'
        ctx.fillText(n.gateway.name,n.x+Math.cos(angle)*13/z,n.y+(Math.sin(angle)*13-12)/z)
      }
    }
    if(v.nodes||v.tool==='road'||v.tool==='route') for(const n of city.nodes) {
      dot(ctx,n,4.2/z,ink)
      dot(ctx,n,2.5/z,'white')
    }
    const step=10**Math.floor(Math.log10(110/z))
    const d=[5,2,1].find(n=>n*step*z<=110)!*step
    el('scale').style.width=d*z+'px'
    el('scale').innerHTML=`<span>${metres(d)}</span>`
    const legend = v.layer==='speed'?speeds.map((c,i)=>[c,['<20%','20–45%','45–70%','>70% of limit'][i]]):
      v.layer==='flow'?flows.map((c,i)=>[c,['0–4','5–14','15–29','30+ veh/min'][i]]):
      aggregate ? [['#d9a540','Queued ≥4%'],['#da7027','>18%'],['#bd3a20','>40% of directional storage']]:
      zoning ? Object.entries(uses).map(([k,l])=>[colors[k as Use],l]):[]
    el('legend').innerHTML=legend.map(([color,title])=>`<span><i class="dot" style="background:${color}"></i>${title}</span>`).join('')
    el('extent').textContent=(v.width/z/1000).toFixed(2)+' × '+(v.height/z/1000).toFixed(2)+' km'
    v.dirty=false
  }

  private rulers(ctx:Context) {
    const v=this.view,z=v.zoom
    const step=10**Math.floor(Math.log10(110/z))
    const d=[5,2,1].find(n=>n*step*z<=110)!*step
    ctx.setTransform(this.ratio,0,0,this.ratio,0,0)
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.fillStyle='#f1f3f5'
    ctx.fillRect(0,0,v.width,17)
    ctx.fillRect(0,0,20,v.height)
    ctx.strokeStyle='#b8c1c6'
    ctx.lineWidth=1
    ctx.beginPath()
    ctx.moveTo(20.5,v.height)
    ctx.lineTo(20.5,16.5)
    ctx.lineTo(v.width,16.5)
    ctx.stroke()
    ctx.font='10px monospace'
    ctx.fillStyle='#606b71'
    const start=v.world({x:0,y:0})
    const tick=d*z<65?d*2:d
    for(const vertical of [false,true]) {
      const origin=vertical?start.y:start.x
      const max=vertical?v.height:v.width
      ctx.save()
      for(let j=Math.floor(origin*5/tick);j*tick/5<origin+max/z;j++) {
        const pos=Math.round((j*tick/5-origin)*z)
        if(pos<24) continue
        const major=j%5===0
        if(vertical) ctx.fillRect(major?14:17,pos,major?6:3,1)
        else ctx.fillRect(pos,major?11:14,1,major?5:2)
        if(!major) continue
        ctx.save()
        if(vertical){ctx.translate(8,pos);ctx.rotate(-Math.PI/2)}
        else ctx.translate(pos,6)
        ctx.fillText(String(Math.round(j*tick/5)),0,0)
        ctx.restore()
      }
      ctx.restore()
    }
    ctx.fillText('m',9,7)
  }

  draw(game:Game,fraction:number) {
    const ctx=this.ctx,v=this.view,z=v.zoom,sim=game.sim
    v.fraction=fraction
    const selected=v.selection
    const walker=selected?.type==='walker'?sim.walk.walkers.find(w=>w.id===selected.id):undefined
    if(v.follow&&walker)v.center(pedestrianPoint(walker,sim.time+fraction))
    const target=selected?.type==='car'?sim.cars.get(selected.id):undefined
    const highlighted=target?target.id+'/'+target.changed+'/'+target.path.length:undefined
    if(this.highlighted!==highlighted){
      this.highlighted=highlighted
      v.dirty=true
    }
    if(v.follow&&selected?.type==='car') {
      const car=sim.cars.get(selected.id)
      if(car) v.center(v.locate(game,car,fraction))
    }
    const dots=v.vehicles&&individual(z,v.detail)
    const period=Math.floor(sim.time/10)
    const now=performance.now()
    if(this.lastX!==v.x || this.lastY!==v.y || this.lastZoom!==z) this.moving=now
    this.lastX=v.x
    this.lastY=v.y
    this.lastZoom=z
    const base=this.cached
    const moving=now-this.moving<90 && base && individual(base.zoom,v.detail)===individual(z,v.detail) && z/base.zoom<1.65 && z/base.zoom>.76 &&
      Math.abs(base.x-v.x)*z<v.width*.15 && Math.abs(base.y-v.y)*z<v.height*.15
    if(!base || v.dirty&&!moving || period!==this.period && (!dots||v.layer!=='network'||period%30===0)) this.renderBase(game)
    this.period=period
    ctx.resetTransform()
    ctx.clearRect(0,0,this.canvas.width,this.canvas.height)
    const saved=this.cached!, scale=z/saved.zoom
    ctx.drawImage(this.background,Math.round(this.canvas.width*(.5-.7*scale)+(saved.x-v.x)*z*this.ratio),
      Math.round(this.canvas.height*(.5-.7*scale)+(saved.y-v.y)*z*this.ratio),
      this.background.width*scale,this.background.height*scale)
    this.rulers(ctx)
    this.transform(ctx)
    const x0=v.x-v.width/2/z-20, y0=v.y-v.height/2/z-20
    const x1=v.x+v.width/2/z+20, y1=v.y+v.height/2/z+20
    const useGpu=this.gpu && dots && z<1.25
    const visible=dots&&!useGpu&&sim.cars.size>1500 ?
      v.nearby(game.city,v,Math.max(v.width,v.height)/(2*z)+30).roads : undefined
    this.traffic.hidden=!useGpu
    if(useGpu) {
      this.gpu!.draw(sim,v,fraction,this.ratio)
      if(selected?.type==='car') {
        const car=sim.cars.get(selected.id)
        if(car) {
          const p=v.locate(game,car,fraction)
          dot(ctx,p,8/z,accent)
          dot(ctx,p,5/z,'white')
        }
      }
    } else if(dots) for(const car of sim.cars.values()) {
      if(visible&&!visible.has(sim.graph.edges.get(car.path[0])!.road))continue
      const pt=v.pose(game,car,fraction)
      if(pt.x<x0||pt.y<y0||pt.x>x1||pt.y>y1) continue
      if(v.underDeck(game,sim.graph.edges.get(car.path[0])!.road,pt))continue
      const {a,w,spacing,detailed}=pt
      const r=(detailed?Math.max(1.15,Math.min(spacing*.45,1.6+z*.5)):Math.min(2.3,1.2+z*1.85))/z
      const embedded=detailed||w>4.8
      const color=car.purpose==='Event'?'#009bc1':car.speed<1.4?'#ed712b':embedded?'#ffffff':'#1c2227'
      if(z>1.25) {
        const dx=Math.cos(a)*1.25,dy=Math.sin(a)*1.25
        stroke(ctx,[{x:pt.x-dx,y:pt.y-dy},{x:pt.x+dx,y:pt.y+dy}],1.85,color)
      } else {
        dot(ctx,pt,r+(embedded?.42:.72)/z,embedded?ink:'#fff')
        dot(ctx,pt,r,color)
      }
      if(selected?.type==='car'&&selected.id===car.id) {
        ctx.beginPath()
        ctx.arc(pt.x,pt.y,Math.max(8/z,3.5),0,2*Math.PI)
        ctx.strokeStyle=accent
        ctx.lineWidth=2.5/z
        ctx.stroke()
      }
    }
    const signals=z<.75?(selected?.type==='node'?sim.graph.incoming.get(selected.id)!:[]):sim.graph.edges.values()
    for(const edge of signals) {
      if(edge.to.x<x0||edge.to.x>x1||edge.to.y<y0||edge.to.y>y1)continue
      if(edge.control==='signal') {
        const p=signalPosition(sim.graph,edge,z,v.lanesVisible)
        dot(ctx,p,3.4/z,'#1f2729')
        dot(ctx,p,2.3/z,green(edge,sim.time)?'#6cdea0':'#ff715e')
      }
    }
    for(const hit of [selected,v.hover]) {
      if(!hit) continue
      const color=v.tool==='erase'?'#b03725':accent
      if(hit.type==='node') {
        const p=sim.graph.nodes.get(hit.id)
        if(p) {dot(ctx,p,6/z,color);dot(ctx,p,3/z,'white')}
      } else if(hit.type==='road' && hit!==selected) {
        const r=game.city.roads.find(r=>r.id===hit.id)
        if(r) stroke(ctx,pavement(sim.graph,r),(width(r,z,v.lanesVisible)+3)/z,color+'66')
      } else if(hit.type==='zone' && hit!==selected) {
        const zone=game.city.zones.find(s=>s.id===hit.id)
        if(zone) stroke(ctx,[...zone.polygon,zone.polygon[0]],1.5/z,color)
      }
    }
    if(v.vehicles)drawWalkers(ctx,sim.walk,sim.time+fraction,z)
    drawTransit(ctx,game,v,fraction)
    drawIntent(ctx,game,v)
    if(walker)traceWalk(ctx,walker,sim.time+fraction,z)
    if(selected?.type==='car'){
      const car=sim.cars.get(selected.id)
      if(car)transitHighlight(ctx,game,v,car)
    }
    drawIncidents(ctx,game,z)
    drawJunction(ctx,game,v)
    if(v.routeStart) dot(ctx,sim.graph.nodes.get(v.routeStart)!,6/z,accent)
    if(v.routeEnd) dot(ctx,sim.graph.nodes.get(v.routeEnd)!,6/z,'#ba4d25')
    if(v.dragging && v.pointer) {
      for (const r of game.city.roads) if(r.a===v.dragging||r.b===v.dragging)
        stroke(ctx,[v.pointer,sim.graph.nodes.get(r.a===v.dragging?r.b:r.a)!],2/z,accent)
    }
    if(v.points.length&&v.snap) {
      const preview=v.preview()
      if(v.tool==='zone') {
        path(ctx,preview)
        ctx.fillStyle=colors[v.use]+'70'
        ctx.fill()
      }
      if(v.shape==='curve' && v.tool==='road') {
        ctx.setLineDash([5/z,4/z])
        stroke(ctx,[...v.points,v.snap],1/z,ink)
        ctx.setLineDash([])
      }
      stroke(ctx,preview,(v.tool==='road'?4:2)/z,accent)
      for(const p of v.points) dot(ctx,p,4/z,accent)
    }
    if(v.snap&&(v.tool==='road'||v.points.length)) {
      dot(ctx,v.snap,5/z,accent)
      dot(ctx,v.snap,3/z,'white')
    }
  }
}
