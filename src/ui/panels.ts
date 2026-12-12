import { policyPanel } from './policies.ts'
import { names } from '../core/vehicles.ts'
import { endpoint } from '../core/external.ts'
import { classes, uses } from '../core/model.ts'
import type { Road, City } from '../core/model.ts'
import type { Game } from '../city/game.ts'
import { area, length } from '../core/geometry.ts'
import { green, turn } from '../core/routes.ts'
import { corridorIds } from '../city/game.ts'
import { roadMetrics } from './map.ts'
import { head, btn, select, row, input, metric, esc, num, metres, tabs, icon, clock } from './html.ts'
import type { View, Selection } from './view.ts'

const kinds=Object.fromEntries(Object.entries(classes).map(([k,v])=>[k,v.title]))
const name=(r:Road)=>r.name||classes[r.kind].title+' '+r.id
const numeric=(key:string,label:string,n:number,min:number,max:number)=>input(key,label,n,`min="${min}" max="${max}" step="1"`)
const remove=btn('remove','Remove','danger')
function roadFields(r:Pick<Road,'kind'|'speed'|'lanes'|'oneWay'|'bridge'>) {
  return `${select('kind','Road class',r.kind,kinds)}
    ${numeric('lanes','Lanes per way',r.lanes,1,6)}
    ${numeric('speed','Limit (km/h)',r.speed,10,160)}
    ${input('oneWay','One-way',r.oneWay)}
    ${input('bridge','Overpass',r.bridge)}`
}

export function search(city:City,q:string) {
  const match=(s:string)=>s.toLowerCase().includes(q.trim().toLowerCase())
  const zones=city.zones.filter(z=>match(z.name)).map(z=>btn('zone-id/'+z.id,icon('zone')+esc(z.name),'flat'))
  const roads=new Map<string,Road>()
  for(const r of city.roads) if(match(name(r))) roads.set(name(r),r)
  return [...zones,...[...roads.values()].map(r=>btn('focus/'+r.id,icon('road')+esc(name(r)),'flat'))].join('')||'<p>No matches</p>'
}

export function panel(game:Game,v:View) {
  const {city,sim}=game
  if(v.tool==='road') return `${head('Build roads')}
    <section>${tabs('shape',{line:'Straight',curve:'Bézier',arc:'Tangent arc'},v.shape)}
    <p>${v.shape==='line'?'Click successive endpoints.':v.shape==='curve'?'Click the start, a control point and the endpoint.':'Draw a first segment or start on an existing road. Each arc continues the previous heading.'} Right-click ends the chain.</p>
    ${select('angle','Shift angle',v.angle,{5:'5°',15:'15°',30:'30°',45:'45°',90:'90°'})}
    ${numeric('length','Length (m)',0,0,50000)}
    ${numeric('bearing','Angle (°)',0,-360,360)}
    <div class="buttons">${btn('extend','Add by length and angle')}</div>
    </section>
    <section>${input('roadName','Name',v.roadName,'placeholder="Optional" maxlength="80"')}
    ${roadFields(v)}<p>Overpasses connect at their ends. The other crossings stay separate.</p>
    ${input('auto','Automatic frontage',game.policy.auto)}</section>
    <section><p><kbd>Shift</kbd> Lock angle &nbsp; <kbd>Alt</kbd> Freehand<br><kbd>C</kbd> Change curve &nbsp; <kbd>B</kbd> Overpass</p></section>`
  if(v.tool==='zone') return `${head('Land use')}<section>
    ${tabs('zoneStyle',{district:'District',frontage:'Street side'},v.zoneStyle)}
    ${select('use','Use',v.use,uses)}
    ${select('density','Density',v.density,{1:'Low',2:'Medium',3:'High'})}
    <p>${v.zoneStyle==='district'?'Click the corners of a district. Click the first corner or press Enter to finish.':'Click beside a road to assign that side. A new use replaces the existing frontage.'}</p>
    ${v.zoneStyle==='district'?`<div class="buttons">${btn('finish','Finish district','solid')}${btn('back','Back')}</div>`:''}
    </section><section>${input('auto','Automatic frontage',game.policy.auto)}
    <p>New streets and avenues can attract housing, shops and offices. Districts use nearby street and avenue junctions within 320 m.</p></section>`
  if(v.tool==='erase')return head('Demolish')+'<section>Click a road or district to remove it. Undo restores the layout. Trips left without a route are counted as failed.</section>'
  if(v.tool==='measure')return `${head('Measure')}<section><p>Click successive points to measure a route. Right-click to start again.</p>${row('Length',metres(length(v.points)))}${row('Enclosed area',(area(v.points)/10000).toFixed(2)+' ha')}</section>`
  if(v.tool==='trace') {
    const bg=game.underlay
    return `${head('Reference image')}<section>
      ${btn('image',bg?'Replace image':'Open local image','wide solid')}
      <p>PNG, JPEG or WebP. The image is included in city saves.</p></section>${bg?`<section>
      ${numeric('opacity','Opacity (%)',Math.round(bg.opacity*100),0,100)}
      ${numeric('bgwidth','Width (m)',Math.round(bg.width),1,1000000)}
      ${numeric('bgx','Left (m)',Math.round(bg.x),-1000000,1000000)}
      ${numeric('bgy','Top (m)',Math.round(bg.y),-1000000,1000000)}
      <p>Drag with the left button to move the image. Use the middle button to pan.</p>
      <div class="buttons">${btn('calibrate',v.calibrate?'Cancel':'Calibrate scale')}${btn('removeImage','Remove','danger')}</div>
      ${v.calibrate?`<p>Mark two points on the image and enter their distance.</p>${numeric('real','Distance (m)',1000,1,1000000)}<div class="buttons">${btn('applyScale','Apply scale','solid')}</div>`:''}</section>`:''}`
  }
  if(v.tool==='search') return `${head('Find')}<section><input id="query" class="wide" placeholder="Road or district" aria-label="Find a road or district"><div id="results">${search(city,'')}</div></section>`
  if(v.tool==='route') {
    const edges=v.path.map(id=>sim.graph.edges.get(id)!)
    const total=edges.reduce((s,e)=>s+e.length,0)
    const free=edges.reduce((s,e)=>s+e.length/e.limit,0)
    const delay=edges.reduce((s,e)=>s+e.delay,0)
    return `${head('Route planner')}<section><p>Choose the start and end junctions. The route accounts for turn rules and current delays.</p>
      ${row('From',v.routeStart??'—')}${row('To',v.routeEnd??'—')}
      <div class="buttons">${btn('swap','Reverse')}${btn('replan','Recalculate')}</div>
      </section>${v.routeEnd?edges.length?`<section>${row('Length',metres(total))}${row('Free flow',num(free)+' s')}${row('Current delay',num(delay)+' s')}</section>
      <section>${edges.map(e=>btn('focus/'+e.road.id,esc(name(e.road))+' · '+metres(e.length),'flat')).join('')}</section>`:'<section>No drivable route.</section>':''}`
  }
  const hit=v.selection
  if (!hit) return ''
  if (hit.type==='road') {
    const r=city.roads.find(r=>r.id===hit.id)!
    const n=corridorIds(city,r.id).size
    return `${head(name(r))}<section>${input('name','Name',r.name,'maxlength="80"')}
      <div class="buttons">${btn('corridor','Use name on '+n+' sections')}</div></section>
      <section id="detail">${detail(game,hit)}</section>
      <section>${roadFields(r)}${input('closed','Close to traffic',r.closed)}
      <div class="buttons">${btn('reverse','Reverse direction')}${remove}</div></section>
      ${policyPanel(r)}
      <section><h3>Junctions</h3><div class="buttons">${btn('node-id/'+r.a,'Start · '+r.a)}${btn('node-id/'+r.b,'End · '+r.b)}</div></section>`
  }
  if(hit.type==='zone') {
    const z=city.zones.find(z=>z.id===hit.id)!
    return `${head(z.name)}<section>${input('name','Name',z.name,'maxlength="80"')}
      ${select('use','Use',z.use,uses)}${numeric('capacity','Capacity',z.capacity,1,1000000)}
      ${numeric('occupied','In use',Math.round(z.occupied),0,z.capacity)}</section>
      <section id="detail">${detail(game,hit)}</section>
      ${policyPanel(z)}
      <section><div class="buttons">${z.use!=='housing'?btn('events/'+z.id,'Create event'):''}${remove}</div></section>`
  }
  if(hit.type==='car') return head('Vehicle '+hit.id)+
    `<section id="detail">${detail(game,hit)}</section><section>${btn('follow',v.follow?'Stop following':'Follow vehicle','wide')}</section>`
  const n=sim.graph.nodes.get(hit.id)!
  const incoming=sim.graph.incoming.get(n.id)!, outgoing=sim.graph.outgoing.get(n.id)!
  const approach=incoming.find(e=>e.id===v.approach)??incoming[0]
  const control=incoming[0]?.control
  const options=(edges:typeof incoming)=>Object.fromEntries(edges.map(e=>[e.id,name(e.road)+' · '+e.road.id]))
  const arms=city.roads.filter(r=>r.a===n.id||r.b===n.id)
  return `${head('Junction '+n.id)}<section>
    ${select('control','Control',n.control,{auto:'Auto · '+(control??'free'),signal:'Signal',priority:'Yield',stop:'All-way stop',free:'Uncontrolled'})}
    ${['signal','priority'].includes(control)?select('priority','Main axis',n.priority??0,{0:'Automatic',...Object.fromEntries(arms.map(r=>[r.id,name(r)+' · '+r.id]))}):''}
    ${control==='signal'?numeric('cycle','Cycle (s)',n.cycle,30,240)+numeric('split','Main share (%)',Math.round(n.split*100),20,80)+numeric('offset','Offset (s)',n.offset,0,240):''}
    </section><section id="detail">${detail(game,hit)}</section>
    <section>${input('external','External connection',!!n.gateway)}
    ${n.gateway?input('gateway/name','Name',n.gateway.name)+
      numeric('gateway/inbound','Inbound (veh/h)',n.gateway.inbound,0,12000)+
      numeric('gateway/outbound','Outbound (veh/h)',n.gateway.outbound,0,12000)+
      numeric('gateway/through','Through (veh/h)',n.gateway.through,0,12000)+
      '<p>Set morning peak demand. Inbound and outbound flows reverse in the evening. Through traffic needs a second connection.</p>':''}
    </section>
    ${approach?`<section><h3>Permitted turns</h3>
      ${select('approach','From',approach.id,options(incoming))}
      ${outgoing.filter(e=>e.road!==approach.road).map(e=>{
        const allowed=approach.next.includes(e)
        return input('turn/'+approach.road.id+'/'+e.road.id,
          esc(name(e.road))+' · '+turn(approach,e),allowed)
      }).join('')}<p>Choose the incoming road, then check each permitted exit. A change applies to drivers already on the network.</p></section>`:''}`
}

export function detail(game:Game,hit:Selection) {
  const {sim,city}=game
  if(hit.type==='zone') {
    const z=city.zones.find(z=>z.id===hit.id)!
    const n=sim.demand.gates.get(z.id)!.length
    let arrivals=0,departures=0
    for(const c of sim.cars.values()){if(c.source===z.id)departures++;if(c.destination===z.id)arrivals++}
    return row('Area',(area(z.polygon)/10000).toFixed(2)+' ha')+row('Nearby junctions',n||'Disconnected')+row('Street entrances',sim.demand.driveways.get(z.id)!.length)+
      row('Access score',num((game.access.get(z.id)??0)*100)+'%')+row('Inbound now',arrivals)+row('Outbound now',departures)
  }
  if(hit.type==='car') {
    const c=sim.cars.get(hit.id)
    if(!c) return '<p>This vehicle has left the road network.</p>'
    const zone=(id:number)=>esc(endpoint(city,id)??'Former district')
    return `<h3>${esc(c.purpose)}</h3>${row('From',zone(c.source))}${row('To',zone(c.destination))}
      ${row('Vehicle',names[c.vehicle??'car'])}${row('Departed',clock(c.start))}${row('Elapsed',num(sim.time-c.start)+' s')}
      ${row('Distance',metres(c.distance))}${row('Speed',num(c.speed*3.6)+' km/h')}
      ${row('Delay',num(c.delay)+' s')}${row('Route changes',c.changed)}
      ${row('Preference',['Travel time','Main roads','Familiar route'][c.profile])}
      <p>${[...new Set(c.path.map(id=>esc(name(sim.graph.edges.get(id)!.road))))].join(' → ')}</p>`
  }
  if(hit.type==='road') {
    const r=city.roads.find(r=>r.id===hit.id)!
    const m=roadMetrics(game,r)
    return row('Length',metres(length(r.points)))+row('On road',m.count)+row('Queued',m.queue)+row('Mean speed',m.count?num(m.speed)+' km/h':'—')+
      row('Last minute',m.flow+' exits')+[r.id,-r.id].map(id=>{
        const t=sim.traffic.get(id)
        return t?btn('node-id/'+t.edge.to.id,`To ${t.edge.to.id} · ${t.queue} queued · +${num(t.edge.delay)} s ${icon('next',13)}`,'flat'):''
      }).join('')
  }
  const incoming=sim.graph.incoming.get(hit.id)!
  return '<h3>Approaches</h3>'+incoming.map(e=>{
    const t=sim.traffic.get(e.id)!
    const signal=e.control==='signal'?`<i class="dot" style="background:${green(e,sim.time)?'#328471':'#c84735'}"></i>`:''
    return btn('focus/'+e.road.id,`${signal}<span class="ell">${esc(name(e.road))} · ${e.road.id}</span>${t.queue} queued`,'flat')
  }).join('')
}
