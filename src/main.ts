import { renameGenerated } from './city/names.ts'
import type { Naming } from './city/names.ts'
import { preset } from './presets/index.ts'
import type { Region } from './presets/index.ts'
import { calendarAction,calendarChange,updateCalendar } from './events/ui.ts'
import { controls } from './ui/navigation.ts'
import { installTips } from './ui/tips.ts'
import { walkAction, updateWalk } from './walk/ui.ts'
import { disposeExperiment, experimentPanel, experimentAction } from './experiment/ui.ts'
import { incidentList } from './ui/incidents.ts'
import { intentDetail } from './ui/intent.ts'
import { terrainAction } from './terrain/ui.ts'
import { transitAction, transitChange, updateTransit } from './transit/ui.ts'
import { installTransit } from './transit/scenario.ts'
import { junctionAction, junctionChange } from './junctions/ui.ts'
import { emptyCity } from './core/model.ts'
import { Clock } from './runtime/clock.ts'
import { dt } from './core/simulation.ts'
import { Game } from './city/game.ts'
import { starter,metropolis } from './city/scenarios.ts'
import { linton } from './city/linton.ts'
import { beijing, importMap } from './city/beijing.ts'
import { View, layers, tools } from './ui/view.ts'
import type { Tool } from './ui/view.ts'
import { MapRenderer } from './ui/map.ts'
import { Editor, field } from './ui/editor.ts'
import { detail, panel, search } from './ui/panels.ts'
import { analytics, overview, strip, track } from './ui/stats.ts'
import type { Series } from './ui/stats.ts'
import { manual } from './ui/manual.ts'
import { citySettings, files, events } from './ui/dialogs.ts'
import { btn, clock, el, icon, notify, report } from './ui/html.ts'
import { preferences } from './ui/preferences.ts'
import { restoreAuto,onStorageWarning,storageStatus,downloadRecovery,download, entries, read, store } from './ui/storage.ts'
import type { Save } from './ui/storage.ts'

const v=new View(), map=new MapRenderer(v)
const dialog=document.querySelector('dialog')!
let game:Game, editor:Editor, runtime:Clock
let paused=false, speed=5, trend=30, series:Series='speed', windowSize=60
let modal='', lastSave=0, frames=0, accumulator=0, previous=0, lastUI=0, lastCount=0
const speeds=[1,2,5,10,20,60,120,300]
const hints:Record<Tool,string>={
  inspect:'Click to inspect   ·   Drag to pan or move a junction   ·   Wheel to zoom',
  road:'Click to build   ·   Shift locks angle   ·   Alt releases snap   ·   Right-click ends a road',
  zone:'Click to assign land use   ·   Enter finishes a district',
  route:'Select two junctions to compare distance and delay',
  walk:'Click a path or trace a walk   ·   Enter applies   ·   Right-click clears',
  transit:'Add stops or select a line   ·   Enter saves   ·   Backspace removes the last stop',
  terrain:'Download a region or draw a polygon   ·   Enter applies   ·   Right-click clears',
  measure:'Click points to measure   ·   Right-click to clear',
  trace:'Drag to position the image   ·   Middle-drag to pan',
  erase:'Click a road or district to remove it   ·   Ctrl + Z to undo',
  search:'Find a road or district by name'
}
const hotkeys:Record<string,Tool>={v:'inspect',r:'road',z:'zone',d:'erase',p:'route',m:'measure',i:'trace',w:'walk',u:'transit',g:'terrain'}

function initBar() {
  for(const i of document.querySelectorAll<HTMLElement>('[data-icon]')) i.innerHTML=icon(i.dataset.icon!)
  el('nav').innerHTML=Object.entries({city:'City',events:'Events',stats:'Statistics',help:'Help'})
    .map(([key,title])=>btn(key,`<i>${icon(key)}</i>${title}`,'',title)).join('')
  el('edit').innerHTML=btn('undo',icon('undo',16),'','Undo (Ctrl+Z)')+btn('redo',icon('redo',16),'','Redo (Ctrl+Y)')
  el('tools').innerHTML=Object.entries(tools).map(([key,title],i)=>{
    const hot=Object.keys(hotkeys).find(k=>hotkeys[k]===key)?.toUpperCase()??'Ctrl+F'
    const short:Record<string,string>={inspect:'Select',road:'Road',zone:'Zone',erase:'Erase',route:'Route',measure:'Measure',terrain:'Terrain',walk:'Walk',transit:'Transit',trace:'Trace',search:'Find'}
    return (i===4?'<div class="divider"></div>':'')+btn('tool/'+key,icon(key,17)+'<span>'+short[key]+'</span>','',title+' ('+hot+')')
  }).join('')
  el('layers').innerHTML=Object.entries(layers).map(([k,l])=>btn('layer/'+k,l)).join('')
  el('zoom').innerHTML=btn('fit',icon('fit'),'','Fit map (F)')+btn('out',icon('minus'),'','Zoom out')+btn('in',icon('plus'),'','Zoom in')
}

let sampleStart=0, sampleTime=0
function transport() {
  el('transport').innerHTML=btn('pause',icon(paused?'play':'pause'),paused?'on':'',paused?'Play (Space)':'Pause (Space)')+
    speeds.map(n=>btn('rate/'+n,n+'×',speed===n&&!paused?'on':'',n===1?'Resume in real time':'Resume at '+n+' simulated seconds per second')).join('')
  sampleStart=performance.now()
  sampleTime=game.sim.time
  el('pace').classList.remove('bad')
  el('pace').textContent=paused?'Paused':''
}

function render() {
  if(!el('transport').children.length)transport()
  document.title=game.city.name+' · Road Network Sim'
  el('name').textContent=game.city.name
  el('mode').textContent=tools[v.tool]
  el('hint').textContent=hints[v.tool]
  document.querySelectorAll<HTMLButtonElement>('#tools button,#layers button,#edit button').forEach(b=>{
    const action=b.dataset.action
    b.classList.toggle('on',action==='tool/'+v.tool||action==='layer/'+v.layer)
    if(action==='undo') b.disabled=!game.past.length
    if(action==='redo') b.disabled=!game.future.length
  })
  el('panel').innerHTML=panel(game,v)
  if(v.selection && editor.trail.length)el('panel').querySelector('.head')?.insertAdjacentHTML('afterbegin',
    btn('previous','←','clear','Back to previous selection (Backspace)'))
  update()
}

function update() {
  const sim=game.sim
  el('day').textContent='Day '+(1+Math.floor(sim.time/86400))
  el('clock').textContent=clock(sim.time)
  el('clock').dataset.tick=String(sim.tick)
  const home=v.tool==='inspect'&&!v.selection
  if(home && !el('panel').querySelector('.plots:hover,tr[data-road]:hover,select:focus')) el('panel').innerHTML=overview(game,trend)
  el('summary').innerHTML=home?'':strip(game)
  if(v.selection&&el('detail')&&!el('detail').querySelector('button:hover')) el('detail').innerHTML=detail(game,v.selection,v)
  if(el('closures')&&!el('closures').matches(':hover'))el('closures').innerHTML=incidentList(game,v.selection?.id)
  if(el('intent')&&!el('intent').matches(':hover'))el('intent').innerHTML=intentDetail(game,v)
  if(v.tool==='walk')updateWalk(game)
  if(v.tool==='transit')updateTransit(game,v)
  if(modal==='events'&&dialog.open)updateCalendar(game)
  if(modal==='stats'&&dialog.open&&!dialog.querySelector('.plots:hover,tr[data-road]:hover')) el('modal').innerHTML=analytics(game,windowSize,series)
}

function show(key:string,html:string) {
  modal=key
  el('modal').innerHTML=html
  dialog.classList.toggle('large',key==='stats'||key==='trial'||key==='help')
  if(!dialog.open) {dialog.showModal();dialog.scrollTop=0}
}

function load(next:Game,camera?:Save['camera']) {
  if(game)disposeExperiment(game)
  runtime?.dispose()
  game=next
  runtime=new Clock(game,report,()=>{if(paused)update()})
  transport()
  if(!editor) editor=new Editor(game,v,render)
  editor.game=game
  if(camera) Object.assign(v,camera)
  else v.fit(game)
  accumulator=0
  v.layer='network'
  editor.tool('inspect')
  dialog.close()
  lastSave=performance.now()
}

async function snapshot() {
  const {x,y,zoom}=v
  return {state:await runtime.snapshot(),camera:{x,y,zoom}}
}

async function save(id=String(Date.now())) {
  const save=await snapshot()
  await store(id,save)
  if(id!=='auto')await store('auto',save)
  lastSave=performance.now()
  if(id!=='auto') notify(storageStatus.temporary?'Saved in this tab only. Export JSON before closing.':'Snapshot saved in this browser.')
}

function example(key:string) {
  const [region,kind]=key.split('-')
  const geographic=['sf','vegas','capital'].includes(region)
  const city=geographic?preset(region as Region,kind==='terrain'):key==='linton'?linton():key==='beijing'?beijing():key==='millbrook'?starter():key==='northmoor'?installTransit(metropolis()):emptyCity()
  if(key!=='beijing')city.boundary=1
  city.naming=region==='capital'||region==='beijing'?'zh':'en'
  city.walk={enabled:true,share:.6,paths:[]}
  const g=new Game(city,7.25*3600)
  if(key!=='empty'&&kind!=='terrain') {
    g.scale=geographic?.7:key==='linton'?1.45:key==='northmoor'?.4:1
    for(let i=0;i<30*60/dt;i++)g.step()
  }
  return g
}

function setSpeed(index:number) {
  speed=speeds[Math.max(0,Math.min(speeds.length-1,index))]
  paused=false
  transport()
}
function layer(key:typeof v.layer) {
  v.layer=key
  v.dirty=true
  render()
}

async function action(command:string) {
  const [key,arg]=command.split('/')
  const id=Number(arg)
  switch(key) {
    case 'walk':walkAction(arg,game,v,render);break
    case 'terrain':await terrainAction(arg,game,v,render);break
    case 'tx':transitAction(game,v,command);render();break
    case 'junction':junctionAction(arg,game,v,render);break
    case 'tool':editor.tool(arg as Tool);break
    case 'inspect':editor.tool('inspect');break
    case 'layer':layer(arg as typeof v.layer);break
    case 'fit':editor.coast=undefined;v.follow=false;v.fit(game);break
    case 'in':v.zoomBy(1.4);break
    case 'out':v.zoomBy(1/1.4);break
    case 'pause':paused=!paused;transport();break
    case 'rate':setSpeed(speeds.indexOf(id));break

    case 'series':series=arg as Series;update();break
    case 'window':windowSize=id;update();break
    case 'undo':case 'redo':game.undo(key==='redo');editor.tool(v.tool);break
    case 'follow':v.follow=!v.follow;render();break
    case 'vehicle':
      if(game.sim.cars.has(id))editor.inspect({type:'car',id},true)
      else notify('This vehicle has left the network.')
      break
    case 'previous':editor.back();break
    case 'focus':case 'node-id':case 'zone-id':
      dialog.close()
      editor.inspect({type:key==='focus'?'road':key==='zone-id'?'zone':'node',id},true)
      break
    case 'reverse':case 'corridor':editor.roadAction(key);break
    case 'remove':editor.remove(v.selection);break
    case 'swap':[v.routeStart,v.routeEnd]=[v.routeEnd,v.routeStart];editor.plan();break
    case 'replan':editor.plan();break
    case 'intent':v.intent=arg as typeof v.intent;render();break
    case 'shape':v.shape=arg;v.points=v.points.slice(0,1);render();break
    case 'zoneStyle':v.zoneStyle=arg;v.points=[];render();break
    case 'finish':editor.finish();break
    case 'extend':editor.extend();break
    case 'back':v.points.pop();break
    case 'image':el('image').click();break
    case 'calibrate':v.points=[];v.calibrate=!v.calibrate;render();break
    case 'applyScale':editor.applyScale();break
    case 'removeImage':game.underlay=undefined;editor.tool('trace');break
    case 'recovery':downloadRecovery();break
    case 'files':show(key,files(game,await entries()));break
    case 'save':await save();if(dialog.open) await action('files');break
    case 'new':case 'load':{
      const data=key==='load'?await read(arg):undefined
      const next=data?Game.load(data.state):example(arg)
      await save()
      load(next,data?.camera)
      await save('auto')
      break
    }
    case 'delete':
      if(confirm('Delete this saved snapshot?')) {await store(arg);await action('files')}
      break
    case 'open':el('open').click();break
    case 'export':download(game.city.name+'.json',JSON.stringify(await snapshot()),'application/json');break
    case 'csv':{
      const samples=game.sim.history.samples
      if(!samples.length) throw new Error('The first minute has not finished yet.')
      const data=[Object.keys(samples[0]),...samples.map(s=>Object.values(s))].map(r=>r.join(',')).join('\n')
      download(game.city.name+'-traffic.csv',data,'text/csv')
      break
    }
    case 'baseline':game.baseline=game.sim.history.samples.slice(-windowSize);update();break
    case 'unpin':game.baseline=undefined;update();break
    case 'help':show(key,manual(arg));break
    case 'city':show(key,citySettings(game,v));break
    case 'trial':
      if(arg==='open')show('trial',experimentPanel(game))
      else experimentAction(command,game,()=>{
        if(dialog.open&&modal==='trial')el('modal').innerHTML=experimentPanel(game)
      })
      break
    case 'block':{
      const edge=Number(field('edge').value)
      if(!field('percent').reportValidity()||!field('clearance').reportValidity())return
      const x=game.sim.graph.edges.get(edge)!.length*Number(field('percent').value)/100
      runtime.block(edge,Number(field('lane').value),x,60*Number(field('clearance').value),arg as 'Crash'|'Works')
      render()
      break
    }
    case 'clearIncident':runtime.clear(id);if(dialog.open)await action('events');else render();break
    case 'stats':show(key,analytics(game,windowSize,series));break
    case 'cal':calendarAction(game,command);await action('events');break
    case 'events':show(key,events(game,id));break
    case 'cancel':game.sim.demand.events.splice(id,1);await action('events');break
    case 'schedule':{
      for(const input of dialog.querySelectorAll<HTMLInputElement>('input[data-field=volume],input[data-field=wait],input[data-field=duration],input[data-field=stay]')) if(!input.reportValidity()) return
      const type=field('type').value
      const start=game.sim.time+60*Number(field('wait').value)
      const wave={zone:Number(field('venue').value),duration:60*Number(field('duration').value),volume:Number(field('volume').value)}
      if(type!=='out') game.sim.demand.events.push({...wave,start,outbound:false})
      if(type!=='in') game.sim.demand.events.push({...wave,outbound:true,
        start:type==='both'?start+wave.duration+60*Number(field('stay').value):start})
      await action('events/'+wave.zone)
      break
    }
    case 'close':dialog.close();break
  }
}

async function change(target:HTMLInputElement) {
  const key=target.dataset.field
  if(target.id==='open'||target.id==='image') {
    const file=target.files?.[0]
    target.value=''
    if(!file) return
    if(target.id==='open') {
      const data=JSON.parse(await file.text())
      const next=data.state?Game.load(data.state):new Game(importMap(data))
      await save()
      load(next,data.camera)
      await save('auto')
    } else {
      const reader=new FileReader()
      reader.onload=()=>{
        const width=v.width*.88/v.zoom
        const image=new Image()
        image.onload=()=>{
          game.underlay={src:image.src,width,opacity:.5,x:v.x-width/2,y:v.y-width*image.naturalHeight/image.naturalWidth/2}
          editor.tool('trace')
        }
        image.onerror=()=>notify('Choose a PNG, JPEG or WebP image.')
        image.src=String(reader.result)
      }
      reader.onerror=()=>report(reader.error)
      reader.readAsDataURL(file)
    }
    return
  }
  if(!key)return
  if(!target.reportValidity()||target.type==='number'&&!target.value) return
  const value=target.type==='checkbox'?target.checked:target.type==='number'?Number(target.value):target.value
  if(key==='trend') {trend=Number(value);update();return}
  if(key==='cityName') {game.city.name=String(value).trim()||'New town';render();return}
  if(key==='auto') {game.policy.auto=!!value;return}
  if(dialog.open) {
    if(key.startsWith('cal/')) {if(calendarChange(game,key,value))await action('events');return}
    if(modal!=='city') return
    if(key==='naming'){
      game.edit(city=>{city.naming=value as Naming;renameGenerated(city)})
      v.dirty=true
    }
    if(key==='boundary'){game.edit(city=>city.boundary=Number(value));v.dirty=true}
    if(key==='sensitivity'||key==='momentum') {
      controls[key]=Number(value)
      preferences.setItem(key,String(value))
    }
    if(key==='theme') {
      preferences.setItem('theme',String(value))
      document.documentElement.dataset.theme=String(value)
    }
    if(key==='mode') {game.policy.mode=value as typeof game.policy.mode;await action('city')}
    if(key==='rain'||key==='frequency')game.sim.conditions[key]=Number(value)
    if(key==='pace') game.policy.pace=Number(value)
    if(key==='scale') game.scale=Number(value)
    if(key==='detail') {v.detail=value as typeof v.detail;v.dirty=true}
    if(key==='labels'||key==='vehicles'||key==='nodes'||key==='lots'||key==='lanesVisible') {v[key]=!!value;v.dirty=true}
    return
  }
  if(key.startsWith('junction/'))return junctionChange(key.slice(9),value,game,v,render)
  if(key.startsWith('tx/')) {transitChange(game,v,key,value);render();return}
  editor.change(key,value)
}

function bind() {
  const execute=(s:string)=>action(s).catch(report)
  document.addEventListener('pointermove',e=>{
    const target=e.target as Element
    const plot=target.closest<SVGSVGElement>('.plot')
    if(plot) track(plot,e.clientX,game)
    const link=target.closest<HTMLElement>('[data-action^="node-id/"],[data-action^="focus/"],[data-action^="zone-id/"]')
    if(link) {
      const [cmd,id]=link.dataset.action!.split('/')
      v.hover={type:cmd==='focus'?'road':cmd==='node-id'?'node':'zone',id:Number(id)}
    }
    else if(target!==map.canvas) v.hover=undefined
  })
  // A focus change can rebuild the inspector between pointerdown and click.
  // Keep the intended command if its original button was removed by blur.
  let pressed:HTMLElement|undefined,origin={x:0,y:0}
  document.addEventListener('pointerdown',e=>{
    pressed=(e.target as Element).closest<HTMLElement>('[data-action]:not(:disabled)')??undefined
    origin={x:e.clientX,y:e.clientY}
  },true)
  document.addEventListener('pointercancel',()=>pressed=undefined)
  document.addEventListener('click',e=>{
    const replaced=e.detail&&pressed&&!pressed.isConnected&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)<5
    const b=replaced?pressed:(e.target as Element).closest<HTMLElement>('[data-action]')
    pressed=undefined
    if(b) execute(b.dataset.action!)
    if(e.target===dialog)dialog.close()
  })
  document.addEventListener('change',e=>change(e.target as HTMLInputElement).catch(report))
  document.addEventListener('input',e=>{
    const target=e.target as HTMLInputElement
    if(target.id==='query') el('results').innerHTML=search(game.city,target.value)
  })
  dialog.addEventListener('close',()=>{modal='';render()})
  new ResizeObserver(()=>map.resize()).observe(map.canvas)
  window.addEventListener('resize',()=>map.resize())
  window.addEventListener('keydown',e=>{
    const key=e.key.toLowerCase()
    if(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
      if(key==='enter'||key==='escape') e.target.blur()
      return
    }
    if(dialog.open) return
    if(e.ctrlKey||e.metaKey) {
      const cmd:Record<string,string>={s:'save',z:e.shiftKey?'redo':'undo',y:'redo',f:'tool/search',o:'open'}
      if(cmd[key]) {e.preventDefault();execute(cmd[key])}
      return
    }
    if(key===' ') {e.preventDefault();if(!e.repeat)execute('pause');return}
    if(v.tool==='transit' && (key==='backspace'||key==='enter')) {e.preventDefault();execute(key==='enter'?'tx/save':'tx/back');return}
    if(key==='escape') {editor.tool(v.points.length?v.tool:'inspect');return}
    if(key==='enter'&&v.points.length) {e.preventDefault();execute(v.tool==='terrain'||v.tool==='walk'?v.tool+'/apply':'finish');return}
    if(key==='backspace'&&v.points.length) {e.preventDefault();v.points.pop();render();return}
    if(key==='backspace'&&v.tool==='inspect'&&v.selection&&editor.trail.length){e.preventDefault();editor.back();return}
    if(key==='delete') execute('remove')
    if(key==='f') execute('fit')
    if(key==='t') layer(v.layer==='speed'?'network':'speed')
    if(key==='['||key===']') setSpeed(speeds.indexOf(speed)+(key===']'?1:-1))
    if(key==='b'&&v.tool==='road'){v.bridge=!v.bridge;render()}
    if(key==='c'&&v.tool==='road') execute('shape/'+({line:'curve',curve:'arc',arc:'line'} as Record<string,string>)[v.shape])
    if(hotkeys[key]) editor.tool(hotkeys[key])
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) save('auto').catch(report)
    previous=performance.now()
    transport()
  })
}

function frame(now:number) {
  const delta=previous?Math.max(0,(now-previous)/1000):0
  previous=now
  accumulator=runtime.update(paused||document.hidden?0:delta,speed)
  editor.animate(delta)
  map.draw(game,accumulator)
  if(!paused&&now-lastUI>=650&&!document.querySelector('button:active,tr:active')) {update();lastUI=now}
  if(!paused && now-sampleStart>=4000) {
    const actual=1000*(game.sim.time-sampleTime)/(now-sampleStart)
    el('pace').textContent=actual.toFixed(actual<10?1:0)+'×'
    el('pace').classList.toggle('bad',actual<speed*.8)
    sampleStart=now
    sampleTime=game.sim.time
  }
  frames++
  if(now-lastCount>=1000) {
    el('fps').textContent=Math.round(frames*1000/(now-lastCount))+' fps'
    frames=0
    lastCount=now
  }
  if(now-lastSave>45000){lastSave=now;save('auto').catch(report)}
  requestAnimationFrame(frame)
}

async function start() {
  onStorageWarning(message=>{
    const indicator=el('storage')
    indicator.hidden=false
    indicator.title=message
    indicator.textContent=storageStatus.recovery?'Recovery':storageStatus.temporary?'Tab only':'Storage'
    notify(message)
  })
  controls.momentum=Number(preferences.getItem('momentum')??1)
  controls.sensitivity=Number(preferences.getItem('sensitivity')??1)
  document.documentElement.dataset.theme=preferences.getItem('theme')??'light'
  initBar()
  installTips()
  const saved=await restoreAuto()
  if(saved)load(saved.game,saved.camera)
  else load(example('linton'))
  bind()
  requestAnimationFrame(frame)
}
start().catch(report)
