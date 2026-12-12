import type { Game } from '../city/game.ts'
import type { Summary } from '../core/history.ts'
import { btn,clock,esc,head,metric,num,row,tabs,icon } from './html.ts'
import { roadMetrics } from './map.ts'

export const series={active:'Vehicles',speed:'Mean speed',stopped:'Queued',arrivals:'Arrivals',delay:'Delay',p90:'P90 trip',failed:'Failed',pending:'Waiting'}
export type Series = keyof typeof series
const units:Record<Series,string>={active:'',speed:'km/h',stopped:'',arrivals:'/min',delay:'s',p90:'s',failed:'/min',pending:''}

export function chart(samples:Summary[], key:Series, width:number, height:number, baseline?:Summary[]) {
  if (!samples.length) return '<p>History begins at the next full minute.</p>'
  const data=samples.map(s=>s[key])
  const before=baseline?.slice(-data.length).map(s=>s[key])??[]
  const high=Math.max(...data,...before,1)
  const factor=10**Math.floor(Math.log10(high))/2
  const max=Math.ceil(high/factor)*factor
  const x=(i:number)=>Math.round((width-34)*i/Math.max(data.length-1,1))
  const y=(v:number)=>Math.round(8+(height-32)*(1-v/max))
  const line=(d:number[])=>d.map((v,i)=>(i?'L':'M')+x(i)+' '+y(v)).join('')
  const marks=[max,max/2,0].map(n=>`<path d="M0 ${y(n)}H${width-34}" stroke="#dfe4e4"/><text text-anchor="end" x="${width}" y="${y(n)+3}">${+n.toFixed(1)}</text>`).join('')
  const label=[0,.5,1].map((t,i)=>{
    const j=Math.round(t*(data.length-1))
    return `<text text-anchor="${['start','middle','end'][i]}" x="${x(j)}" y="${height-6}">${clock(samples[j].time)}</text>`
  }).join('')
  return `<svg class="plot" viewBox="0 0 ${width} ${height}">${marks}
    <path d="${line(data)}L${x(data.length-1)} ${y(0)}H0Z" fill="#457c7d17"/>
    <path d="${line(before)}" fill="none" stroke="#a86c44" stroke-width="1.5" stroke-dasharray="5 3"/>
    <path d="${line(data)}" fill="none" stroke="#236960" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="${x(data.length-1)}" cy="${y(data.at(-1)!)}" r="3" fill="#236960"/>
    ${data.length>2?label:''}${samples.map((s,i)=>`<rect x="${x(i)-Math.max(.5,x(1)/2)}" y="0" width="${Math.max(1,x(1))}" height="${height-14}" fill="transparent"><title>${clock(s.time)}   ${series[key]}  ${+s[key].toFixed(1)} ${units[key]}</title></rect>`).join('')}</svg>`
}

export function snapshot(game:Game) {
  let speed=0,queue=0,population=0
  for(const car of game.sim.cars.values()) {
    speed+=car.speed
    if(car.speed<1.4) queue++
  }
  for(const z of game.city.zones) if(z.use==='housing') population+=z.occupied
  const count=game.sim.cars.size
  return {speed:speed*3.6/Math.max(count,1),count,queue,population}
}

export function strip(game:Game) {
  const {speed,count,queue}=snapshot(game)
  return `<div class="stats">${metric('On road',num(count))}${metric('Queued',num(queue))}${metric('Mean speed',speed.toFixed(1),'km/h')}</div>`
}

export function bottlenecks(game:Game,n=5) {
  const busy=game.city.roads.map(r=>({r,...roadMetrics(game,r)})).filter(m=>m.queue)
    .sort((a,b)=>b.queue-a.queue||a.ratio-b.ratio).slice(0,n)
  return busy.map(({r,queue,ratio})=>btn('focus/'+r.id,
    `<span class="ell">${esc(r.name||'Road '+r.id)}</span><span class="bar"><b style="width:${100*queue/busy[0].queue}%;background:${ratio<.35?'#b95c38':'#808c91'}"></b></span><span class="mono">${queue}</span>${icon('next',13)}`,'flat','Inspect this section')).join('')||'<p>No queues in the latest sample.</p>'
}

export function overview(game:Game,key:Series) {
  const {speed,count,queue,population}=snapshot(game)
  const sim=game.sim, h=sim.history.samples
  const last=h.at(-1)
  const events=sim.demand.events.filter(e=>e.start<=sim.time&&e.start+e.duration>sim.time)
  return `<div class="head"><h1>Network</h1>${btn('stats',icon('stats')+' Statistics','clear')}</div>
  <section><div class="grid">
    ${metric('Residents',num(population))}${metric('On road',num(count))}
    ${metric('Mean speed',speed.toFixed(1),'km/h')}${metric('Queued',num(queue),'vehicles')}
  </div></section>
  ${events.length?`<section>${btn('events',events.length+' active event'+(events.length===1?'':'s')+icon('next'),'wide')}</section>`:''}
  <section>
    ${tabs('trend',{active:'Vehicles',speed:'Speed',stopped:'Queues'},key)}
    ${chart(h.slice(-60),key,278,120)}
    ${row('Arrivals',num(last?.arrivals??0)+' / min')}
    ${row('Mean trip',((last?.mean??0)/60).toFixed(1)+' min')}
    ${row('Mean delay',num(last?.delay??0)+' s')}
    ${sim.pending.length?row('Waiting to enter',num(sim.pending.length)):''}
    ${last?.failed?row('Failed trips',num(last.failed)+' / min'):''}
  </section>
  <section><div class="row"><h3>Longest queues</h3><h3>Veh</h3></div>${bottlenecks(game)}</section>
  ${game.policy.mode==='budget'?`<section>${row('Balance',num(game.policy.balance)+' cr')}</section>`:''}
  <section>${row('Completed trips',num(sim.completed))}${row('Failed trips',num(sim.failed))}</section>`
}

export function analytics(game:Game,windowSize:number,key:Series) {
  const h=game.sim.history, samples=h.samples.slice(-windowSize), base=game.baseline?.slice(-windowSize)
  const zone=(id:string)=>esc(game.city.zones.find(z=>z.id===Number(id))?.name??'Removed')
  function average(s:Summary[],k:Series) {
    return s.reduce((sum,v)=>sum+v[k],0)/(s.length||1)
  }
  function comparison(k:Series) {
    const avg=average(samples,k)
    const delta=base?avg-average(base,k):0
    const gain=['speed','arrivals'].includes(k)?delta>0:delta<0
    return metric(series[k],+avg.toFixed(1),units[k],base?`<em class="${gain?'good':'bad'}">${delta>=0?'+':''}${delta.toFixed(1)}</em>`:'')
  }
  const top=(pairs:Record<string,number>)=>Object.entries(pairs).sort((a,b)=>b[1]-a[1]).slice(0,8)
  return `${head('Traffic statistics','close')}
  <section>
    <div class="row">${tabs('window',{'15':'15 min','60':'1 hour','360':'6 hours','1440':'24 hours'},String(windowSize))}
    <div class="line">${btn('baseline',base?'Replace baseline':'Pin baseline')}${base?btn('unpin','Clear'):''}${btn('csv','Export CSV')}</div></div>
    <p>Averages over ${samples.length} one-minute samples. ${base?.length?`Changes use the ${base.length} samples ending at ${clock(base.at(-1)!.time)}. The dashed line is the baseline.`:'Pin the current period to compare it with a later one.'}</p>
    <div class="stats">${(Object.keys(series) as Series[]).map(comparison).join('')}</div>
  </section>
  <section>${tabs('series',series,key)}${chart(samples,key,910,180,base)}</section>
  <section><div class="grid">
    <div><h3>Completed trips by purpose · all time</h3>${top(h.purposes).map(([p,n])=>row(esc(p),num(n))).join('')}</div>
    <div><h3>Busiest district pairs · all time</h3>${top(h.pairs).map(([pair,n])=>{
      const [a,b]=pair.split('/')
      return row(zone(a)+' → '+zone(b),num(n))
    }).join('')}</div>
    <div><h3>Current queues</h3>${bottlenecks(game,6)}</div>
    <div><h3>Trip accounting</h3>${row('Arrived',num(game.sim.completed))}${row('Unable to complete',num(game.sim.failed))}
    ${row('Waiting for space',num(game.sim.pending.length))}${row('Route changes in period',num(samples.reduce((a,b)=>a+b.rerouted,0)))}
    <p>Queued vehicles travel below 5 km/h. Delay includes time waiting to enter and time lost below the speed limit. P90 is the 90th percentile of completed trip times per minute.</p></div>
  </div></section>`
}
