import type { Game } from '../city/game.ts'
import { endpoint } from '../core/external.ts'
import { btn, clock, esc, head, icon, input, num, row, tabs } from '../ui/html.ts'
import type { View } from '../ui/view.ts'
import { editing, transitClick as place } from './editor.ts'
import { manifest, transitInspect, vehicleDetail } from './inspect.ts'
import { platform } from './rail.ts'
import type { Point } from '../core/model.ts'
import { counts, modes } from './model.ts'
import type { Line, Stop, TransitFrame } from './model.ts'
import { nextDeparture } from './network.ts'
import { colour } from './render.ts'

export { drawTransit } from './render.ts'
export { transitAction, transitChange } from './editor.ts'

export function transitClick(game:Game,v:View,p:Point) {
  const editor=editing(game)
  if(editor.draft||editor.placing||!transitInspect(game,v,p)) place(game,v,p)
}

const buttons=(...items:string[])=>`<div class="buttons">${items.join('')}</div>`
const block=(title:string,content:string)=>`<div class="dock">${head(title,'')}${content}</div>`
const ell=(text:string)=>`<span class="ell" title="${esc(text)}">${esc(text)}</span>`
const field=(key:string,label:string,value:number,min:number,max:number)=>
  input('tx/'+key,label,value,`min="${min}" max="${max}" step="1"`)
const time=(key:string,label:string,value:number)=>`<label class="row"><span>${label}</span>
  <input data-field="tx/${key}" type="time" value="${clock(value)}" required></label>`
const minutes=(seconds:number)=>`${(seconds/60).toFixed(1)} min`
const total=(items:Record<number,number>)=>Object.values(items).reduce((n,v)=>n+v,0)
function table(headings:string[], rows:string[][]) {
  return `<table><thead><tr>${headings.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(cells=>`<tr>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
}

function lineButton(line:Line) {
  const swatch=`<i style="display:inline-block;width:10px;height:4px;filter:var(--drawing,none);background:${colour(line)}"></i>`
  return btn('tx/line/'+line.id,swatch+ell(line.name),'flat',modes[line.mode]+' · '+line.name)
}

function stopButton(stop:Stop) {
  return btn('tx/stop/'+stop.id,ell(stop.name),'flat','Show '+stop.name)
}

function chart({history}:TransitFrame) {
  if(!history.length) return ''
  const maximum=Math.max(10,...history.flatMap(b=>[b.boarded,b.waiting,b.denied]))
  const scale=Math.ceil(maximum/10)*10
  const y=(value:number)=>85-74*value/scale
  const bins=history.length<=6?6:history.length<=12?12:history.length<=24?24:36
  const step=252/bins, width=Math.min(20,step*.72)
  const x=(i:number)=>33+(bins-history.length+i+.5)*step
  const grid=[0,.5,1].map(f=>`<path stroke="#d9dfe2" d="M33 ${y(scale*f)}H288"/>
    <text x="29" y="${y(scale*f)+3}" text-anchor="end">${scale*f}</text>`).join('')
  const bars=history.map((b,i)=>`<g><title>${clock(b.time)} · ${b.boarded} boardings · ${b.waiting} waiting · ${b.denied} left</title>
    <rect x="${x(i)-width/2}" y="${y(b.boarded)}" width="${width}" height="${85-y(b.boarded)}" fill="#4a758b"/>
    ${b.denied?`<circle cx="${x(i)}" cy="${y(b.denied)}" r="1.9" fill="#b94c27"/>`:''}</g>`).join('')
  const line=history.map((b,i)=>x(i)+','+y(b.waiting)).join(' ')
  const axis=[0,bins/3,2*bins/3,bins-1].map(i=>`<text x="${33+(i+.5)*step}" y="99" text-anchor="middle">${clock(history.at(-1)!.time+86400-(bins-1-i)*300)}</text>`).join('')
  return block('Platform counts · 5 min',`<div class="plots">
    <svg class="tx-plot" style="font:10.5px var(--mono);fill:#3c4448;display:block;filter:var(--drawing,none)" viewBox="0 0 302 104" width="100%" role="img" aria-label="Boardings, passengers waiting at the start of the interval and denied boardings">
      ${grid}${bars}<polyline points="${line}" fill="none" stroke="#15242c" stroke-width="1.3"/>${axis}
    </svg><div class="line" style="font-size:11px;justify-content:space-around"><span>▮ Boardings</span><span>— Waiting</span><span class="bad">● Denied</span></div>
    </div>`)
}

function overview(game:Game,frame:TransitFrame) {
  const {network}=game.sim.transit
  const lines=Array.from(network.lines.values())
  if(!lines.length) return ''
  const rows=lines.map(line=>{
    const c=frame.counts[line.id]??counts()
    const status=!line.enabled?'Off':network.issues.has(line.id)?'<span class="bad">Gap</span>':line.headway/60+' m'
    return [lineButton(line),status,num(frame.waiting[line.id]??0),num(c.boarded)]
  })
  const aboard=frame.runs.reduce((n,r)=>n+r.load,0)
  return block('Services · both directions',table(['Line','Every','Queue','Boards'],rows))+
    block('Live operation',`<div class="values">${row('Vehicles',frame.runs.length)}${row('On board',num(aboard))}
      ${row('Waiting',num(total(frame.queues)))}${row('Walking',num(frame.walking))}
      ${row('Driving',num(frame.driving))}${row('P+R used',num(total(frame.parking)))}</div>`)+chart(frame)
}

function lineDetail(game:Game,line:Line,frame:TransitFrame) {
  const {network}=game.sim.transit
  const stats=frame.counts[line.id]??counts()
  const pattern=network.patterns.get(line.id), time=game.sim.time
  const stops=line.stops.map((id,i)=>{
    const stop=network.stops.get(id)!
    const offset=pattern?.offsets[i]??0
    const next=nextDeparture(line,time-offset)+offset
    return [stopButton(stop),num(frame.queues[id]??0),!pattern||i===line.stops.length-1?'—':clock(next)]
  })
  const vehicles=frame.runs.filter(r=>r.line===line.id).map(r=>{
    const index=r.index+(r.status==='moving'?1:0)
    const id=r.direction===1?line.stops[index]:line.stops[line.stops.length-index-1]
    const stop=network.stops.get(id)!
    return [btn('tx/run/'+r.id,(r.direction===1?'↓ ':'↑ ')+ell(stop.name),'flat','Inspect vehicle '+r.id),
      r.status==='boarding'?'Dwell':line.mode==='bus'?'On road':clock(r.until),num(r.load)+' / '+num(line.capacity)]
  })
  const issue=network.issues.get(line.id)
  return (issue?`<section class="bad">${esc(issue)}. Service suspended.</section>`:'')+
    block('Stops · scheduled departure ↓',table(['Stop','All queues','Next'],stops))+
    (vehicles.length?block('Vehicles · next stop',table(['Stop','Arrival','Load'],vehicles)):'')+
    block('Line totals',`<div class="values">
    ${row('Boarded',num(stats.boarded))}${row('Denied',num(stats.denied))}
    ${row('Mean wait',stats.boarded?minutes(stats.wait/stats.boarded):'—')}${row('Peak load',num(stats.peak))}
    ${row('Departures',num(stats.departures))}${row('Waiting',num(frame.waiting[line.id]??0))}</div>`)
}

function stopDetail(game:Game,stop:Stop,frame:TransitFrame) {
  const {network}=game.sim.transit
  const rows=[]
  for(const p of network.serves.get(stop.id)??[]) {
    const index=p.stops.indexOf(stop.id)
    const offset=p.offsets[index]
    const next=nextDeparture(p.line,game.sim.time-offset)+offset
    rows.push([lineButton(p.line),stopButton(network.stops.get(p.stops.at(-1)!)!),clock(next)])
  }
  const links=[...network.connections.get(stop.id)!].filter(([id])=>id!==stop.id)
  return block('Station',`<section>${row('Waiting',num(frame.queues[stop.id]??0))}
      ${row('Parking · incl. reservations',num(frame.parking[stop.id]??0)+' / '+num(stop.parking))}
      ${row('Street access',network.nodes.has(stop.id)?'Junction '+network.nodes.get(stop.id):'No junction')}</section>`)+
    (frame.platforms[stop.id]?manifest(game,frame.platforms[stop.id],editing(game).destination):'')+
    (rows.length?block('Scheduled departures',table(['Line','To','Next'],rows)):'')+
    (links.length?block('Walking transfers',table(['Stop','Time'],links.map(([id,seconds])=>
      [stopButton(network.stops.get(id)!),minutes(seconds)]))):'')
}

function journeys(game:Game,frame:TransitFrame) {
  const {totals}=frame
  const {network}=game.sim.transit
  const name=(id:number)=>esc(endpoint(game.city,id)??'Removed')
  const lines=frame.samples.map(r=>{
    const chain=r.legs.map(l=>esc(network.lines.get(l.line)?.name??'Removed')).join(' → ')
    return `<section><h3>${name(r.source)} → ${name(r.destination)}</h3>
    ${row(esc(r.purpose)+' · '+clock(r.start),minutes(r.ready-r.start))}
    <p>${r.parkingNode?'Drive':'Walk'} → ${chain} → Walk</p></section>`
  }).join('')
  return block('Passenger journeys',`<section>${row('Started',num(totals.chosen))}
    ${row('With car access',num(totals.drive))}${row('Transfers made',num(totals.transfers))}
    ${row('Completed',num(totals.completed))}${row('Mean door to door',totals.completed?minutes(totals.elapsed/totals.completed):'—')}
    ${row('Cancelled or stranded',num(totals.lost))}</section>`)+
    block('Recent arrivals',lines||'<section>No completed journeys yet.</section>')
}

function live(game:Game) {
  const {line,stop,page,draft,run}=editing(game)
  const frame=game.sim.transit.frame()
  const {network}=game.sim.transit
  if(draft) return ''
  if(run) {
    const current=frame.runs.find(r=>r.id===run)
    return current?vehicleDetail(game,current):'<section>This vehicle has finished its run. Select another vehicle on the map.</section>'
  }
  if(line) return lineDetail(game,network.lines.get(line)!,frame)
  if(stop) return stopDetail(game,network.stops.get(stop)!,frame)
  if(page==='journeys') return journeys(game,frame)
  if(page==='stops') {
    const rows=Array.from(network.stops.values(),s=>[
      stopButton(s),num(frame.queues[s.id]??0),s.parking?num(frame.parking[s.id]??0)+' / '+num(s.parking):'—'])
    return rows.length?table(['Stop','Waiting','P+R'],rows):''
  }
  return overview(game,frame)
}

function controls(game:Game) {
  const {page,draft,line,stop,placing,catchment,run}=editing(game)
  const {network}=game.sim.transit
  if(run) return ''
  if(draft) {
    const items=draft.stops.map((s,i)=>[String(i+1),ell(s.name),
      btn('tx/insert/'+(i+1),'After',draft.at===i+1?'on':'','Insert after this stop'),
      btn('tx/cut/'+i,icon('close',13),'clear','Remove stop from line')])
    return `<section><h2>${modes[draft.mode]} · ${draft.existing?'Edit stops':'New line'}</h2>
      <p>Click in sequence to add stops. Click an existing stop to share it between lines.
      ${draft.mode==='bus'?'Choose street junctions. Both directions must be connected.':'Trains run in both directions on separate tracks.'}</p>
      ${buttons(btn('tx/save','Save line','solid'),btn('tx/back','Back'),btn('tx/cancel','Cancel'))}
      ${buttons(btn('tx/insert/0','Insert at start',draft.at===0?'on':''),btn('tx/insert/'+draft.stops.length,'Append',draft.at===draft.stops.length?'on':''))}</section>
      ${items.length?table(['#','Stop','Insert',''],items):''}`
  }
  if(placing) return `<section><p>Click the new stop position. A nearby street junction can be used for buses and parking.</p>
    ${btn('tx/cancel','Cancel placement','wide')}</section>`
  if(line) {
    const l=network.lines.get(line)!
    return `<section><h3>${modes[l.mode]}</h3>
      ${input('tx/name','Line name',l.name,'maxlength="40"')}
      ${field('headway','Headway (min)',l.headway/60,1,120)}
      ${field('capacity','Passengers',l.capacity,1,3000)}
      ${field('dwell','Min. dwell (s)',l.dwell,5,180)}
      ${time('first','First departure',l.first)}${time('last','End of service',l.last)}
      ${input('tx/enabled','In service',l.enabled)}
      ${l.mode==='bus'?input('tx/hold','Hold bunched buses',l.hold??false):''}
      ${buttons(btn('tx/edit/'+l.id,'Edit stops'),btn('tx/delete','Remove line','danger'))}
      <p>Both terminals share the schedule. Equal times give 24-hour service. Changing the stop sequence cancels active trips on this line.</p>
      </section>`
  }
  if(stop) {
    const s=network.stops.get(stop)!
    const lines=[...network.lines.values()].filter(l=>l.stops.includes(stop))
    const station=s.platform&&s.platform!=='bus'?
      row(modes[s.platform],platform(s).length+' × '+platform(s).width+' m')+
      field('angle','Heading (°)',s.angle??0,-180,180)+
      row('Entrance',s.entrance?'Street side':'At platform'):''
    return `<section>${input('tx/name','Stop name',s.name,'maxlength="40"')}
      ${station}
      ${field('parking','P+R spaces',s.parking,0,10000)}
      ${input('tx/catchment','Walk radius',catchment)}
      ${buttons(btn('tx/place/move','Move stop'),lines.length?'':btn('tx/delete','Remove stop','danger'))}
      <p>${lines.length?'Remove this stop from each line before deleting it. ':''}Walking transfers are available within 220 m. Parking needs a street junction within 180 m.</p></section>`
  }
  if(page==='journeys') return ''
  if(page==='stops') return `<section><h3>Place a stop or station</h3>
    ${buttons(btn('tx/place/new','Stop'),btn('tx/place/metro','Metro'),btn('tx/place/rail','Rail'))}
    <p>Place a station within 100 m of a street to align the platform with the curb. Include the station when drawing a line.</p></section>`
  return `<section><h3>New line</h3>${buttons(btn('tx/new/bus','Bus'),btn('tx/new/metro','Metro'),btn('tx/new/rail','Rail'))}
    <p>Choose a mode and click the map to place stops. Reuse a stop to make an interchange. Click a line below to change its service.</p></section>`
}

export function transitPanel(game:Game,_v:View) {
  const {page,draft}=editing(game)
  return head('Public transport')+(draft?'':tabs('tx/tab',{lines:'Lines',stops:'Stops',journeys:'Journeys'},page))+
    controls(game)+`<div id="tx-live">${live(game)}</div>`
}

export function updateTransit(game:Game,_v:View) {
  const panel=document.getElementById('tx-live')
  if(panel && !panel.querySelector('button:hover,button:focus,.tx-plot:hover')) panel.innerHTML=live(game)
}
