import type { Game } from '../city/game.ts'
import { distance, inside } from '../core/geometry.ts'
import type { City, Point } from '../core/model.ts'
import type { View } from '../ui/view.ts'
import { notify } from '../ui/html.ts'
import { service } from './model.ts'
import { platformHit, roadside } from './rail.ts'
import type { Line, Mode, Stop } from './model.ts'

type Draft = { mode:Mode, existing?:number, stops:Stop[], at:number, next:number }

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
    editor.draft=editor.placing=undefined
    const {network}=game.sim.transit
    if(editor.line&&!network.lines.has(editor.line)) editor.line=undefined
    if(editor.stop&&!network.stops.has(editor.stop)) editor.stop=undefined
  }
  return editor
}

export function snapStop(game:Game,v:View,p:Point) {
  const editor=editing(game)
  let best=Math.min(220,12/v.zoom), match:Stop|undefined
  for(const stop of game.sim.transit.network.stops.values()) {
    if(stop.id===editor.stop&&editor.placing==='move') continue
    const gap=v.zoom>.24&&platformHit(stop,p)?0:distance(p,stop)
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

function newStop(city:City, p:Point, id:number, count:number) {
  const zone=city.zones.find(z=>inside(z.polygon,p))
  const crossing=city.nodes.find(n=>n.x===p.x&&n.y===p.y)
  const road=crossing&&city.roads.find(r=>(r.a===crossing.id||r.b===crossing.id)&&r.name)
  const name=zone?.name || road?.name || 'Stop '+count
  return {id,x:p.x,y:p.y,name,parking:0}
}

function saveLine(game:Game,editor:Editor,draft:Draft) {
  if(draft.stops.length<2) return notify('Select at least two stops.')
  const {mode}=draft
  game.edit(city=>{
    const {stops,lines}=city.transit??={stops:[],lines:[]}
    const sequence=draft.stops.map(stop=>{
      if(stop.id>0) return stop.id
      const id=city.next++
      stops.push({...stop,id})
      return id
    })
    if(draft.existing) {
      lines.find(l=>l.id===draft.existing)!.stops=sequence
      editor.line=draft.existing
    } else {
      const prefix={bus:'B',metro:'M',rail:'R'}[mode]
      let n=1
      while(lines.some(l=>l.name===prefix+n)) n++
      editor.line=city.next++
      lines.push(service(editor.line,prefix+n,mode,sequence))
    }
  })
  editor.page='lines'
  editor.draft=undefined
}

export function transitClick(game:Game,v:View,p:Point) {
  const editor=editing(game)
  const {draft,placing}=editor
  const {point,existing}=snapStop(game,v,p)
  if(draft) {
    if(existing&&draft.stops.some(s=>s.id===existing.id)) return notify('Each stop can appear once per line.')
    if(draft.stops.some(s=>distance(s,point)<12)) return notify('Move at least 12 m from the other stops.')
    if(draft.mode==='bus'&&!existing&&point===p) return notify('Choose a street or avenue junction within 180 m.')
    const count=(game.city.transit?.stops.length??0)-draft.next
    const stop=existing??newStop(game.city,point,draft.next--,count)
    draft.stops.splice(draft.at++,0,stop)
  } else if(placing) {
    if(existing) return notify('There is already a stop here.')
    game.edit(city=>{
      const plan=city.transit??={stops:[],lines:[]}
      if(placing!=='move') {
        editor.stop=city.next++
        const base=newStop(city,point,editor.stop,plan.stops.length+1)
        plan.stops.push(placing==='new'?base:{...base,...roadside(city,p,placing),platform:placing})
      } else {
        const stop=plan.stops.find(s=>s.id===editor.stop)!
        stop.x=point.x
        stop.y=point.y
        if(stop.platform && stop.platform!=='bus') {
          delete stop.entrance
          Object.assign(stop,roadside(city,p,stop.platform))
        }
      }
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

export function transitAction(game:Game,v:View,command:string) {
  const [,key,arg]=command.split('/')
  const editor=editing(game)
  const {draft}=editor, id=Number(arg)
  const {network}=game.sim.transit
  v.dirty=true
  if(key==='run'&&v.tool!=='transit') {v.reset();v.tool='transit'}
  if(['line','stop','tab','run'].includes(key)) editor.run=editor.destination=undefined
  switch(key) {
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
      editor.draft={mode:arg as Mode,stops:[],at:0,next:-1}
      break
    case 'edit': {
      const line=network.lines.get(id)!
      const stops=line.stops.map(k=>network.stops.get(k)!)
      editor.draft={mode:line.mode,existing:id,stops,at:stops.length,next:-1}
      break
    }
    case 'insert':
      if(draft) draft.at=id
      break
    case 'cut':
      if(draft) {
        draft.stops.splice(id,1)
        if(draft.at>id) draft.at--
      }
      break
    case 'back':
      if(draft && draft.at>0) draft.stops.splice(--draft.at,1)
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
  if(field==='catchment') editor.catchment=Boolean(value)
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
