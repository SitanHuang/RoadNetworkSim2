import type { Game } from '../city/game.ts'
import type { Car } from '../core/driving.ts'
import { at } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import type { View } from '../ui/view.ts'
import { editing, snapStop } from './editor.ts'
import type { Line, Mode, RunFrame, Stop } from './model.ts'
import { radius } from './network.ts'
import { platform, trainCars } from './rail.ts'
import { drawIntent } from './overlay.ts'

const tones={
  bus:['#9b4e20','#994331','#92561a'],
  metro:['#116394','#1f4f84','#177390'],
  rail:['#176558','#276246','#326652']
}
export function colour(line:Pick<Line,'id'|'mode'>) { return tones[line.mode][line.id%3] }

const buses=new WeakMap<Game,Map<number,Car>>()
export function busCars(game:Game,runs:RunFrame[]) {
  const {cars,transit}=game.sim
  let current=buses.get(game)
  if(!current) buses.set(game,current=new Map())
  for(const [id,car] of current) if(cars.get(car.id)!==car) current.delete(id)
  if(runs.some(r=>transit.network.lines.get(r.line)?.mode==='bus' && r.status==='moving' && !current.has(r.id)))
    for(const car of cars.values()) if(car.busRun) current.set(car.busRun,car)
  return current
}

type Pose = { point:Point, angle:number }
function position(game:Game,v:View,run:RunFrame,line:Line,car:Car|undefined,fraction:number):Pose {
  const {network}=game.sim.transit
  const i=run.direction===1?run.index:line.stops.length-run.index-1
  const a=network.stops.get(line.stops[i])!, b=network.stops.get(line.stops[i+run.direction])!
  const angle=Math.atan2(b.y-a.y,b.x-a.x)
  if(run.status==='boarding') return {point:a,angle}
  if(!car) return {point:a,angle}
  const edge=game.sim.graph.edges.get(car.path[0])!
  const point=v.locate(game,car,fraction)
  const d=Math.min(edge.length,car.x+fraction*car.speed)
  const ahead=at(edge.road.points,edge.id>0?Math.min(d+2,edge.length):Math.max(0,edge.length-d-2))
  return {point,angle:Math.atan2(ahead.y-point.y,ahead.x-point.x)}
}

function vehicle(ctx:CanvasRenderingContext2D,mode:Mode,tint:string,zoom:number,load:number,show:boolean,size:number,head:boolean) {
  const bus=mode==='bus'
  const length=Math.max(bus?10:2,size*zoom)
  const height=Math.max(show?5:4,zoom*3)
  ctx.translate(0,bus?2:Math.max(0,2-2.4*zoom))
  ctx.beginPath()
  ctx.roundRect(-length/2,-height/2,length,height,head?[.5,3,3,.5]:.5)
  ctx.strokeStyle='#fff'
  ctx.lineWidth=zoom>.4?1.5:.6
  ctx.stroke()
  ctx.fillStyle=tint
  ctx.fill()
  ctx.fillStyle='#fff'
  if(head&&length>=6) ctx.fillRect(length/2-3,-1.5,1,3)
  if(length>28) {
    for(let i=0;i<4;i++) ctx.fillRect(-length*.43+i*length*.22,-height*.33,length*.13,height*.18)
  }
  if(show&&load>0&&length>=8) {
    ctx.fillStyle=load>=.9?'#ffbe65':'#fff'
    ctx.fillRect(-length/2+1.5,-1,Math.max(1,(length-6)*Math.min(1,load)),2)
  }
}

function building(ctx:CanvasRenderingContext2D,s:Stop,z:number,tint:string) {
  const {length,width}=platform(s)
  ctx.save()
  ctx.rotate((s.angle??0)*Math.PI/180)
  ctx.scale(z,z)
  ctx.fillStyle='#f2f5f4'
  ctx.strokeStyle=tint
  ctx.lineWidth=1/z
  ctx.fillRect(-length/2,-width/2,length,width)
  ctx.strokeRect(-length/2,-width/2,length,width)
  ctx.fillStyle='#bdc9cd'
  for(const sign of [-1,1]) {
    ctx.fillRect(4-length/2,sign*width*.34-1.6,length-8,3.2)
    ctx.fillStyle='#778994'
    ctx.fillRect(-length/2,sign*2.4-.65,length,1.3)
    ctx.fillStyle='#bdc9cd'
  }
  if(z>.8) {
    ctx.fillStyle=tint
    for(const sign of [-1,1]) for(let i=-1;i<=1;i++)
      ctx.fillRect(length*i/3-4,sign*width*.34-1.6,8,3.2)
  }
  ctx.restore()
}

export function drawTransit(ctx:CanvasRenderingContext2D,game:Game,v:View,fraction=0) {
  const active=v.tool==='transit'
  if(!game.city.transit&&!active) return
  if(!active && (v.layer!=='network'||!v.vehicles)) return
  const {network}=game.sim.transit, frame=game.sim.transit.frame()
  const editor=editing(game), draft=active?editor.draft:undefined
  const selectedRun=active&&editor.run?frame.runs.find(r=>r.id===editor.run):undefined
  const intent=selectedRun?.intent??(active&&editor.stop?frame.platforms[editor.stop]:undefined)
  if(intent) drawIntent(ctx,game,v,intent,editor.destination)
  const z=v.zoom
  const x=(p:Point)=>(p.x-v.x)*z, y=(p:Point)=>(p.y-v.y)*z
  const inside=(p:Point)=>Math.abs(x(p))<v.width/2+64 && Math.abs(y(p))<v.height/2+64
  ctx.save()
  ctx.translate(v.x,v.y)
  ctx.scale(1/z,1/z)
  ctx.lineJoin=ctx.lineCap='round'

  function path(points:Point[],tint:string,width:number,dash=false) {
    if(points.length<2) return
    ctx.beginPath()
    ctx.moveTo(x(points[0]),y(points[0]))
    for(let i=1;i<points.length;i++) ctx.lineTo(x(points[i]),y(points[i]))
    if(dash) ctx.setLineDash([5,4])
    if(active) {
      ctx.strokeStyle='rgba(255,255,255,.9)'
      ctx.lineWidth=width+2
      ctx.stroke()
    }
    ctx.strokeStyle=tint
    ctx.lineWidth=width
    ctx.stroke()
    if(dash) ctx.setLineDash([])
  }

  function circle(stop:Point,r:number,fill:string,stroke:string,width:number) {
    ctx.beginPath()
    ctx.arc(x(stop),y(stop),r,0,2*Math.PI)
    ctx.fillStyle=fill
    ctx.strokeStyle=stroke
    ctx.lineWidth=width
    ctx.fill()
    ctx.stroke()
  }

  const chosen=active&&editor.stop?network.stops.get(editor.stop):undefined
  if(chosen&&editor.catchment) {
    const serves=network.serves.get(chosen.id)??[]
    const dist=chosen.platform||serves.some(p=>p.line.mode!=='bus')?800:400
    ctx.setLineDash([4,3])
    circle(chosen,dist*z,'rgba(10,85,110,.06)','#46788c',1)
    ctx.setLineDash([])
    for(const [id] of network.connections.get(chosen.id)!) {
      if(id!==chosen.id) path(network.transfers.get(chosen.id)!.get(id)!,'#2b454b',1.4,true)
    }
  }

  for(const line of network.lines.values()) {
    if(!active && (line.mode==='bus'||!line.enabled)) continue
    if(draft?.existing===line.id) continue
    const selected=active && (editor.line===line.id || selectedRun?.line===line.id)
    ctx.globalAlpha=active ? (draft || (editor.line||selectedRun)&&!selected ? .36 : 1) : .52
    const tint=network.issues.has(line.id)?'#b14e26':line.enabled?colour(line):'#828b90'
    const width=selected?4:active?2.8:1.2
    if(line.mode==='bus'&&network.patterns.has(line.id)) {
      const painted=new Set<number>()
      for(const id of [line.id,-line.id]) {
        for(const route of network.patterns.get(id)!.paths) for(const edge of route) {
          if(painted.has(Math.abs(edge))) continue
          painted.add(Math.abs(edge))
          path(game.sim.graph.edges.get(edge)!.road.points,tint,width)
        }
      }
    } else if(network.patterns.has(line.id)) {
      for(const track of network.patterns.get(line.id)!.tracks) path(track,tint,width)
    } else path(line.stops.map(id=>network.stops.get(id)!),tint,width,true)
  }
  ctx.globalAlpha=1

  const drawing=active&&(draft||editor.placing)
  const snap=drawing&&v.pointer?snapStop(game,v,v.pointer):undefined
  if(snap&&!snap.existing&&(editor.placing==='rail'||editor.placing==='metro')) {
    ctx.save()
    ctx.translate(x(snap.point),y(snap.point))
    building(ctx,{...snap.point,platform:editor.placing,name:'',id:0,parking:0},z,'#14577e')
    ctx.restore()
  }
  if(draft) {
    const tint=tones[draft.mode][0]
    const preview:Point[]=[...draft.stops]
    if(snap) preview.splice(draft.at,0,snap.point)
    path(preview,tint,2.5,true)
    if(snap&&editor.catchment) {
      ctx.setLineDash([3,4])
      circle(snap.point,z*radius(draft.mode),'rgba(55,85,114,.05)',tint,1)
      ctx.setLineDash([])
    }
  }

  const labels:{x:number,y:number,right:number}[]=[]
  ctx.font='500 11px "Segoe UI",Arial,sans-serif'
  ctx.textBaseline='middle'
  const station=(stop:Stop,draftIndex?:number)=>{
    if(!inside(stop)) return
    const lines=network.serves.get(stop.id)??[]
    if(!active&&!stop.platform&&!lines.some(p=>p.line.mode!=='bus')) return
    const hub=lines.some(p=>p.line.id!==lines[0].line.id)
    const selected=chosen===stop||snap?.existing===stop
    const r=active?(hub?6:4):2.1
    const tint=lines.length?colour(lines[0].line):'#41494f'
    if(stop.platform&&z>.24) {
      ctx.save()
      ctx.translate(x(stop),y(stop))
      building(ctx,stop,z,tint)
      ctx.restore()
      if(stop.entrance) {
        path([stop,stop.entrance],tint,1.5,true)
        circle(stop.entrance,3,tint,'#fff',1)
      }
    }
    if(selected) circle(stop,r+4,'#ffffffb0','#164968',1.5)
    circle(stop,r,'white',hub?'#162832':tint,active?2:1.2)
    if(hub) circle(stop,1.8,'#162832','#162832',.5)
    if(!active) return
    const queue=frame.queues[stop.id]??0
    const prefix=draftIndex!==undefined?(draftIndex+1)+' · ':''
    const name=stop.name.length>23?stop.name.slice(0,22)+'…':stop.name
    const text=prefix+name+(stop.parking?'  P':'')+(queue?'  ['+queue+']':'')
    const w=ctx.measureText(text).width, left=x(stop)+r+5, top=y(stop)-9
    if(!selected && !draft && labels.some(l=>l.right>left&&l.x<left+w&&Math.abs(l.y-top)<13)) return
    labels.push({x:left,right:left+w,y:top})
    ctx.strokeStyle='#fffffff0'
    ctx.lineWidth=3
    ctx.strokeText(text,left,top)
    ctx.fillStyle=queue>=100?'#a03e15':'#132833'
    ctx.fillText(text,left,top)
  }
  for(const stop of network.stops.values()) if(!draft?.stops.includes(stop)) station(stop)
  if(draft) draft.stops.forEach(station)
  if(snap&&!snap.existing) circle(snap.point,5,'#fff','#164968',2)
  if(v.vehicles) {
    if(z>=.2) {
      const p=frame.walkers, elapsed=Math.min(1,game.sim.time+fraction-frame.time)
      for(let i=0;i<p.length;i+=4) {
        const point={x:p[i]+p[i+2]*elapsed,y:p[i+1]+p[i+3]*elapsed}
        if(inside(point)) circle(point,Math.min(2.5,1.15+z*.8),'#0e7466','#fff',.8)
      }
    }
    const cars=active?busCars(game,frame.runs):undefined
    for(const run of frame.runs) {
      const line=network.lines.get(run.line)
      if(!line || (!active&&line.mode==='bus')) continue
      const pattern=network.patterns.get(line.id*run.direction)
      if(!pattern) continue
      const train=line.mode==='bus'?[{...position(game,v,run,line,cars?.get(run.id),fraction),length:11}]:
        trainCars(pattern,run,game.sim.time+fraction)
      const middle=train[Math.floor(train.length/2)]
      if(selectedRun===run) circle(middle.point,Math.max(12,z*7),'#2181b426','#14749a',1.5)
      if(z<.085&&train.length>1) {
        ctx.save()
        ctx.translate(x(middle.point),y(middle.point))
        ctx.rotate(middle.angle)
        vehicle(ctx,line.mode,colour(line),z,run.load/line.capacity,active,11/z,true)
        ctx.restore()
        continue
      }
      for(const car of train) {
        if(!inside(car.point)) continue
        ctx.save()
        ctx.translate(x(car.point),y(car.point))
        ctx.rotate(car.angle)
        vehicle(ctx,line.mode,colour(line),z,run.load/line.capacity,active,car.length,car===train[0])
        ctx.restore()
      }
    }
  }
  ctx.restore()
}
