import type { Game } from '../city/game.ts'
import { distance, inside, project } from '../core/geometry.ts'
import type { City, Point } from '../core/model.ts'
import type { View } from '../ui/view.ts'
import { notify } from '../ui/html.ts'
import { service } from './model.ts'
import { passengerPosition } from './position.ts'
import { alignment, platformHit, railWarnings, roadside } from './rail.ts'
import type { Line, Mode, Stop } from './model.ts'

export type Draft = {
  mode:Mode, existing?:number, stops:Stop[], at:number, next:number
  loop:boolean, enforce?:boolean, guides:Point[][], guide?:number
}

interface Editor {
  page:'lines'|'stops'|'journeys'
  line?:number
  stop?:number
  run?:number
  destination?:number
  placing?:'new'|'move'|'rail'|'metro'
  draft?: Draft
  revision:number
  catchment:boolean
  warning?:string
}

const editors=new WeakMap<Game,Editor>()

export function editing(game:Game) {
  let editor=editors.get(game)
  if(!editor) {
    editor={page:'lines',catchment:true,revision:game.revision}
    editors.set(game,editor)
  }
  if(editor.revision!==game.revision) {
    editor.revision=game.revision
    editor.warning=undefined
    editor.draft=editor.placing=undefined
    const {network}=game.sim.transit
    if(editor.line&&!network.lines.has(editor.line)) editor.line=undefined
    if(editor.stop&&!network.stops.has(editor.stop)) editor.stop=undefined
  }
  return editor
}

export function snapStop(game:Game,v:View,p:Point) {
  const editor=editing(game)
  const {draft}=editor
  if(draft?.guide!==undefined) return {point:p}
  let best=Math.min(220,12/v.zoom), match:Stop|undefined
  if(draft && draft.stops.length>=3 && draft.at===draft.stops.length && !draft.loop) {
    const first=draft.stops[0]
    if(distance(first,p)<best) return {existing:first,point:first}
  }
  for(const stop of game.sim.transit.network.stops.values()) {
    if(stop.id===editor.stop&&editor.placing==='move') continue
    const gap=v.zoom>.24&&platformHit(stop,p,game.sim.transit.network.serves.get(stop.id))?0:distance(p,stop)
    if(gap<best) {match=stop;best=gap}
  }
  if(match) return {existing:match,point:match}
  const mode=editor.placing==='move'&&editor.stop?game.sim.transit.network.stops.get(editor.stop)?.platform:editor.placing
  if(mode==='metro'||mode==='rail') return {point:roadside(game.city,p,mode)}
  best=editor.draft?.mode==='bus'?180:Math.min(120,10/v.zoom)
  let point=p
  for(const node of game.sim.graph.nodes.values()) {
    const gap=distance(p,node)
    if(gap<best && game.sim.graph.outgoing.get(node.id)!.some(e=>e.road.kind==='street'||e.road.kind==='avenue')) {
      best=gap
      point=node
    }
  }
  return {point}
}

// A guide belongs to the section after its stop. When a new stop divides
// that section, split its guides at the closest segment of the polyline.
export function insertStop(draft:Draft,stop:Stop) {
  const {at,stops,guides,loop}=draft
  const before=at===0&&loop?stops.length-1:at-1
  const after=at===stops.length&&loop?0:at
  let rest:Point[]=[]
  if(stops[before]&&stops[after]&&guides[before].length) {
    const points=[stops[before],...guides[before],stops[after]]
    let best=Infinity, split=0
    for(let i=1;i<points.length;i++) {
      const gap=project([points[i-1],points[i]],stop).distance
      if(gap<best) {best=gap;split=i-1}
    }
    rest=guides[before].splice(split)
  }
  stops.splice(at,0,stop)
  guides.splice(at,0,rest)
  draft.at++
}

function cut(draft:Draft,index:number) {
  const {stops,guides}=draft
  if(draft.loop || index>0&&index<stops.length-1) {
    const before=index===0?stops.length-1:index-1
    guides[before].push(...guides[index])
  }
  stops.splice(index,1)
  guides.splice(index,1)
  if(stops.length<3) draft.loop=false
  if(!draft.loop&&stops.length) guides[stops.length-1]=[]
  if(draft.at>index) draft.at--
  draft.guide=undefined
}

function newStop(city:City, p:Point, id:number, count:number) {
  const zone=city.zones.find(z=>inside(z.polygon,p))
  const crossing=city.nodes.find(n=>n.x===p.x&&n.y===p.y)
  const road=crossing&&city.roads.find(r=>(r.a===crossing.id||r.b===crossing.id)&&r.name)
  const name=zone?.name || road?.name || 'Stop '+count
  return {id,x:p.x,y:p.y,name,parking:0}
}

function lineWarning(game:Game,line:Line,change?:Stop) {
  const stops=line.stops.map(id=>change?.id===id?change:game.sim.transit.network.stops.get(id)!)
  const tracks=alignment(stops,line.mode,line.guides,line.loop)
  const first=railWarnings(line.mode,stops,tracks)[0]
  return first&&line.name+' · '+first
}

function stopWarning(game:Game,stop:Stop) {
  for(const line of game.sim.transit.network.lines.values()) {
    if(!line.enforce||!line.stops.includes(stop.id))continue
    const warning=lineWarning(game,line,stop)
    if(warning)return warning
  }
}

function saveLine(game:Game,editor:Editor,draft:Draft) {
  if(draft.stops.length<2) return notify('Select at least two stops.')
  const {mode}=draft
  if(draft.enforce) {
    const tracks=alignment(draft.stops,mode,draft.guides,draft.loop)
    if(railWarnings(mode,draft.stops,tracks).length) {
      editor.warning='Cannot save until the sections below meet the rail limits.'
      return
    }
  }
  game.edit(city=>{
    const {stops,lines}=city.transit??={stops:[],lines:[]}
    const sequence=draft.stops.map(stop=>{
      if(stop.id>0) return stop.id
      const id=city.next++
      stops.push({...stop,id})
      return id
    })
    let line:Line
    if(draft.existing) {
      line=lines.find(l=>l.id===draft.existing)!
      line.stops=sequence
    } else {
      const prefix={bus:'B',metro:'M',rail:'R'}[mode]
      let n=1
      while(lines.some(l=>l.name===prefix+n)) n++
      line=service(city.next++,prefix+n,mode,sequence)
      lines.push(line)
    }
    editor.line=line.id
    if(draft.enforce) line.enforce=true
    else delete line.enforce
    if(draft.loop) line.loop=true
    else delete line.loop
    const guides=draft.guides.slice(0,draft.loop?sequence.length:sequence.length-1)
    if(guides.some(points=>points.length)) line.guides=guides
    else delete line.guides
  })
  editor.page='lines'
  editor.draft=undefined
}

export function transitClick(game:Game,v:View,p:Point) {
  game.sim.transit.watch()
  const editor=editing(game)
  editor.warning=undefined
  const {draft,placing}=editor
  const {point,existing}=snapStop(game,v,p)
  if(draft) {
    if(draft.guide!==undefined) {
      const guides=draft.guides[draft.guide]
      const prior=guides.at(-1)??draft.stops[draft.guide]
      const next=draft.stops[(draft.guide+1)%draft.stops.length]
      if(distance(prior,p)<12||distance(next,p)<12) return notify('Space track points at least 12 m apart.')
      guides.push({x:p.x,y:p.y})
      v.dirty=true
      return
    }
    if(existing===draft.stops[0]&&draft.stops.length>=3&&draft.at===draft.stops.length) {
      draft.loop=true
      v.dirty=true
      return
    }
    if(existing&&draft.stops.some(s=>s.id===existing.id)) return notify('Each stop can appear once per line.')
    if(draft.stops.some(s=>distance(s,point)<12)) return notify('Move at least 12 m from the other stops.')
    if(draft.mode==='bus'&&!existing&&point===p) return notify('Choose a street or avenue junction within 180 m.')
    const count=(game.city.transit?.stops.length??0)-draft.next
    const stop=existing??newStop(game.city,point,draft.next--,count)
    insertStop(draft,stop)
  } else if(placing) {
    if(existing) return notify('There is already a stop here.')
    let moved:Stop|undefined
    if(placing==='move') {
      const stop=game.sim.transit.network.stops.get(editor.stop!)!
      moved={...stop,x:point.x,y:point.y}
      if(stop.platform&&stop.platform!=='bus') {
        delete moved.entrance
        Object.assign(moved,point)
      }
      editor.warning=stopWarning(game,moved)
      if(editor.warning)return
    }
    game.edit(city=>{
      const plan=city.transit??={stops:[],lines:[]}
      if(placing!=='move') {
        editor.stop=city.next++
        const base=newStop(city,point,editor.stop,plan.stops.length+1)
        plan.stops.push(placing==='new'?base:{...base,...roadside(city,p,placing),platform:placing})
      } else plan.stops[plan.stops.findIndex(s=>s.id===editor.stop)]=moved!
    })
    editor.placing=undefined
    editor.page='stops'
  } else if(existing) {
    editor.run=editor.destination=undefined
    editor.page='stops'
    editor.stop=existing.id
    editor.line=undefined
  } else {
    editor.run=editor.destination=undefined
    editor.stop=editor.line=undefined
    editor.page='lines'
  }
  v.dirty=true
}

export function selectPassenger(game:Game,v:View,id:number) {
  if(v.tool!=='transit') {v.reset();v.tool='transit'}
  const editor=editing(game)
  editor.page='journeys'
  editor.stop=editor.line=editor.run=editor.destination=editor.draft=editor.placing=undefined
  game.sim.transit.watch(id)
  v.dirty=true
}

export function transitAction(game:Game,v:View,command:string) {
  const [,key,arg]=command.split('/')
  const editor=editing(game)
  editor.warning=undefined
  const {draft}=editor, id=Number(arg)
  const {network}=game.sim.transit
  v.dirty=true
  if(key==='run'&&v.tool!=='transit') {v.reset();v.tool='transit'}
  if(['line','stop','tab','run'].includes(key)) {
    editor.run=editor.destination=undefined
    game.sim.transit.watch()
  }
  switch(key) {
    case 'passenger':
      selectPassenger(game,v,id)
      break
    case 'find-passenger': {
      const point=passengerPosition(game,v,game.sim.transit.frame())
      if(point) v.center(point)
      break
    }
    case 'tab':
      editor.page=arg as Editor['page']
      editor.stop=editor.line=editor.draft=editor.placing=undefined
      break
    case 'stop':
      editor.stop=id
      editor.line=editor.placing=undefined
      editor.page='stops'
      v.center(network.stops.get(id)!)
      break
    case 'line':
      editor.line=id
      editor.stop=editor.placing=undefined
      editor.page='lines'
      break
    case 'run':
      editor.run=id
      editor.line=editor.stop=editor.placing=editor.draft=undefined
      editor.page='lines'
      break
    case 'destination':
      editor.destination=editor.destination===id?undefined:id
      break
    case 'locate':
      v.center(network.stops.get(id)!)
      break
    case 'place':
      editor.placing=arg as Editor['placing']
      break
    case 'new':
      editor.draft={mode:arg as Mode,stops:[],at:0,next:-1,guides:[],loop:false}
      break
    case 'edit': {
      const line=network.lines.get(id)!
      const stops=line.stops.map(k=>network.stops.get(k)!)
      const guides=stops.map((_,i)=>line.guides?.[i]?.slice()??[])
      editor.draft={mode:line.mode,existing:id,stops,at:stops.length,next:-1,guides,loop:!!line.loop,enforce:line.enforce}
      break
    }
    case 'insert':
      if(draft) {draft.guide=undefined;draft.at=id}
      break
    case 'loop':
      if(draft && draft.stops.length>=3) {
        draft.loop=!draft.loop
        draft.guide=undefined
      }
      break
    case 'guide':
      if(draft) draft.guide=draft.guide===id?undefined:id
      break
    case 'straight':
      if(draft?.guide!==undefined) draft.guides[draft.guide]=[]
      break
    case 'cut':
      if(draft) cut(draft,id)
      break
    case 'back':
      if(draft?.guide!==undefined) draft.guides[draft.guide].pop()
      else if(draft && draft.at>0) cut(draft,draft.at-1)
      break
    case 'save':
      if(draft) saveLine(game,editor,draft)
      break
    case 'cancel':
      editor.placing=editor.draft=undefined
      break
    case 'delete':
      game.edit(city=>{
        const plan=city.transit!
        if(editor.line) plan.lines=plan.lines.filter(l=>l.id!==editor.line)
        if(editor.stop&&!plan.lines.some(l=>l.stops.includes(editor.stop!)))
          plan.stops=plan.stops.filter(s=>s.id!==editor.stop)
      })
      editor.stop=editor.line=undefined
      break
  }
}

const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(n)))
function setLine(line:Line,key:string,value:number|string|boolean) {
  switch(key) {
    case 'name': line.name=String(value).trim()||line.name; break
    case 'enabled': line.enabled=Boolean(value); break
    case 'enforce': line.enforce=Boolean(value); break
    case 'hold': line.hold=Boolean(value); break
    case 'headway': line.headway=clamp(Number(value),1,120)*60; break
    case 'capacity': line.capacity=clamp(Number(value),1,3000); break
    case 'dwell': line.dwell=clamp(Number(value),5,180); break
    case 'first': case 'last': {
      const [h,m]=String(value).split(':').map(Number)
      if(Number.isFinite(h+m)) line[key]=h*3600+m*60
      break
    }
  }
}

export function transitChange(game:Game,v:View,key:string,value:string|number|boolean) {
  const editor=editing(game)
  const field=key.split('/')[1]
  editor.warning=undefined
  if(field==='angle'&&editor.stop) {
    const stop=game.sim.transit.network.stops.get(editor.stop)!
    editor.warning=stopWarning(game,{...stop,angle:clamp(Number(value),-180,180)})
    if(editor.warning)return
  }
  if(field==='enforce'&&editor.line&&!editor.draft&&value) {
    editor.warning=lineWarning(game,game.sim.transit.network.lines.get(editor.line)!)
    if(editor.warning)return
  }
  if(field==='enforce'&&editor.draft)editor.draft.enforce=Boolean(value)
  else if(field==='catchment') editor.catchment=Boolean(value)
  else game.edit(city=>{
    const plan=city.transit!
    if(editor.line) setLine(plan.lines.find(l=>l.id===editor.line)!,field,value)
    if(editor.stop) {
      const stop=plan.stops.find(s=>s.id===editor.stop)!
      if(field==='name') stop.name=String(value).trim()||stop.name
      if(field==='parking') stop.parking=clamp(Number(value),0,10000)
      if(field==='angle') stop.angle=clamp(Number(value),-180,180)
    }
  })
  v.dirty=true
}
