import type { Game } from '../city/game.ts'
import type { Point } from '../core/model.ts'
import { length } from '../core/geometry.ts'
import { slice } from '../core/network.ts'
import type { View } from '../ui/view.ts'
import { btn, esc, head, metres, notify, row, tabs } from '../ui/html.ts'
import type { Paint, RoadProfile, TerrainData } from './model.ts'
import { anchor, location, paint, pointAt, profile, sample } from './model.ts'
import { downloadTerrain, importTerrain, region } from './import.ts'
import { waterSpans } from './crossing.ts'

export function terrainReadout(map:TerrainData|undefined,p:Point) {
  const value=sample(map,p)
  if(!value)return ''
  const geo=location(map,p)
  const coordinates=geo?' · '+geo.lat.toFixed(5)+', '+geo.lon.toFixed(5):''
  return value.elevation.toFixed(1)+' m'+(value.water?' · Water':'')+coordinates
}

export function roadReadout(map:TerrainData|undefined,path:Point[],bridge=false) {
  if(!map||path.length<2)return ''
  const spans=bridge?[]:waterSpans(map,path)
  if(!spans.length) {
    const road=profile(map,path,bridge)
    return road?'Max '+(road.maxGrade*100).toFixed(1)+'%'+(bridge?' · Bridge':''):''
  }
  let grade=0,deck=0,start=0
  function inspect(a:number,b:number,elevated:boolean) {
    if(b>a)grade=Math.max(grade,profile(map,slice(path,a,b),elevated)?.maxGrade??0)
  }
  for(const {from,to} of spans) {
    inspect(start,from,false)
    inspect(from,to,true)
    deck+=to-from
    start=to
  }
  inspect(start,length(path),false)
  return 'Max '+(grade*100).toFixed(1)+'% · Bridge '+metres(deck)
}

export function profileChart(road?:RoadProfile) {
  if(!road)return ''
  const {heights,wet}=road
  let high=-Infinity,low=Infinity
  for(const h of heights) {
    high=Math.max(high,h)
    low=Math.min(low,h)
  }
  const mid=Math.round((high+low)/2)
  const interval=Math.max(1,Math.ceil(high-mid),Math.ceil(mid-low))
  const y=(h:number)=>36-28*(h-mid)/interval
  const x=(i:number)=>42+244*i/wet.length
  let path='',water=''
  const stride=Math.max(1,Math.ceil(wet.length/488))
  function segment(i:number) {
    return x(i).toFixed(2)+' '+y(heights[i]).toFixed(2)
  }
  for(let i=0;i<wet.length;i+=stride)path+=(i?'L':'M')+segment(i)
  path+='L'+segment(wet.length)
  for(let i=0;i<wet.length;) {
    if(!wet[i]){i++;continue}
    const start=i
    while(wet[i])i++
    water+='<rect x="'+x(start)+'" width="'+Math.max(1,x(i)-x(start))+'" y="8" height="56" fill="#c1dce7"/>'
  }
  const ticks=[mid+interval,mid,mid-interval].map(h=>
    '<text x="38" y="'+(y(h)+3)+'" text-anchor="end">'+h+'</text>').join('')
  return `<section>
    <div class="row"><h3>Elevation (m)</h3><span>Max grade ${(100*road.maxGrade).toFixed(1)}%</span></div>
    <svg width="100%" viewBox="0 0 290 84" font-family="var(--mono)" font-size="10" fill="#3c4448" role="img" aria-label="Road elevation from start to end in metres">
      ${water}${ticks}
      <path d="M42 8H286M42 36H286M42 64H286M103 8V64M164 8V64M225 8V64" stroke="#d6dcde"/>
      <path d="M42 8V64H286V8" stroke="#87949a" fill="none"/>
      <path d="${path}" stroke="#284d60" stroke-width="1.6" fill="none"/>
      <text x="42" y="78">0</text><text x="164" y="78" text-anchor="middle">${metres(road.length/2)}</text>
      <text x="286" y="78" text-anchor="end">${metres(road.length)}</text>
    </svg>
    ${row('Ascent / descent',road.climb.toFixed(1)+' / '+road.descent.toFixed(1)+' m')}
    ${road.water?row('Water crossing',metres(road.water)):''}
  </section>`
}

type Mode='edit'|'align'|'world'|'image'|'flat'
type Job={id:number,controller:AbortController,done:number,total:number}
interface State {
  map?:TerrainData
  mode:Mode
  tool:Paint
  level:number
  world:{lat:number,lon:number,size:number,place:string}
  tie?:{lat:number,lon:number}
  job?:Job
  ready?:TerrainData
  error?:string
}
const panels=new WeakMap<Game,State>()
let jobId=0

function state(game:Game) {
  const map=game.city.terrain
  let s=panels.get(game)
  if(!s) {
    const {lat,lon}=map?.location??{lat:39.915,lon:116.391}
    s={mode:map?'edit':'world',map,tool:'water',level:0,world:{lat,lon,size:12,place:'Beijing'}}
    panels.set(game,s)
  } else if(map!==s.map) {
    if(!map||s.mode!=='align')s.mode=map?'edit':'world'
    if(s.map?.location?.lat!==map?.location?.lat||s.map?.location?.lon!==map?.location?.lon)s.tie=undefined
    s.map=map
  }
  return s
}

// The inspector is replaced on every map click. Keep coordinate edits while
// choosing a point, changing tools or retrying a failed download.
const bindings=new WeakMap<HTMLElement,State>()
function rememberFields(state:State) {
  const host=document.getElementById('panel')
  if(!host)return
  if(!bindings.has(host))host.addEventListener('input',event=>{
    const input=event.target as HTMLInputElement
    const s=bindings.get(host)!
    const id=input.id.slice('terrain-'.length)
    if(!input.id.startsWith('terrain-')||!input.validity.valid)return
    if(id==='place')s.world.place=input.value
    if(id==='lat'||id==='lon'||id==='size'&&s.mode==='world')s.world[id]=input.valueAsNumber
    if(id==='level')s.level=input.valueAsNumber
    if(id==='tieLat'||id==='tieLon') {
      const {lat,lon}=s.map!.location!
      s.tie??={lat,lon}
      s.tie[id==='tieLat'?'lat':'lon']=input.valueAsNumber
    }
  })
  bindings.set(host,state)
}

const presets:Record<string,[number,number]>={
  Beijing:[39.915,116.391],Chongqing:[29.558,106.557],'Hong Kong':[22.302,114.171],
  'New York':[40.753,-73.983],'San Francisco':[37.774,-122.419],Zürich:[47.374,8.541]
}

const button=(action:string,label:string,style='')=>btn('terrain/'+action,label,style)
const number=(id:string,label:string,n:number,min:number,max:number)=>
  `<label class="row"><span>${label}</span><input type="number" id="terrain-${id}" value="${n}" min="${min}" max="${max}" step="any" required></label>`
const field=(id:string)=>document.getElementById('terrain-'+id) as HTMLInputElement
function value(id:string) {
  const input=field(id)
  if(!input.reportValidity())throw new Error('Check the highlighted field.')
  return input.valueAsNumber
}

function credits() {
  return `<details>
    <summary>Mapzen terrain · Source: EC JRC/Google</summary>
    <p>Water based on the 2024 Global Surface Water occurrence layer. Pekel et al., Nature 540, 418–422 (2016).</p>
    <p>Elevation data via Mapzen and AWS. Sources vary by region and include USGS (3DEP, SRTM, GMTED2010), NOAA (ETOPO1), ArcticDEM (NSF 1043681, 1559691 and 1542736, DigitalGlobe imagery), © Commonwealth of Australia (Geoscience Australia) 2017, data.gv.at, Canada (Open Government Licence), EU Copernicus EU-DEM, Mexico INEGI Continental Relief 2016, © Crown Copyright 2011 LINZ, © Kartverket and © Environment Agency copyright and/or database right 2015. All rights reserved where applicable.</p>
  </details>`
}

function importPanel({mode,map,world}:State) {
  const width=number('size','Width (km)',mode==='world'?world.size:12,1,200)
  const base=number('min','Base level (m)',0,-1024,10000)
  if(mode==='world') {
    const {lat,lon}=world
    return `<section><h3>World coordinates · WGS 84</h3>
      <div class="buttons"><select id="terrain-place" aria-label="Preset location">
        ${Object.keys(presets).map(name=>'<option '+(world.place===name?'selected':'')+'>'+name+'</option>').join('')}
      </select>${button('preset','Use coordinates')}</div>
      ${number('lat','Latitude (°)',+lat.toFixed(6),-85,85)}
      ${number('lon','Longitude (°)',+lon.toFixed(6),-180,180)}
      ${width}
      <p>A square region will be centred on the current view. The requested tile addresses are sent to AWS and Google Storage only when you download.</p>
      ${button('download',map?'Download and replace':'Download region','wide solid')}
      <p>Elevation and water are included in city saves for offline use. Small streams and recent shoreline changes may be missing.</p>
    </section><section>${credits()}</section>`
  }
  if(mode==='flat')return `<section><h3>Level surface</h3>
    ${width}${base}
    <p>Create a square surface at the view centre, then mark water or reshape the land with polygons.</p>
    ${button('create',map?'Replace terrain':'Create terrain','wide solid')}</section>`
  const image=(id:string,label:string)=>`<label>${label}<input type="file" id="terrain-${id}" class="wide" accept="image/png,image/jpeg,image/webp"></label>`
  return `<section><h3>Local images</h3>
    ${image('height','Height map')}
    ${image('mask','Water mask')}
    <p>Select either or both layers. Use greyscale images of the same dimensions. White represents high ground in the height map and water in the mask.</p>
    ${width}
    ${number('min','Black (m)',0,-1024,10000)}
    ${number('max','White (m)',500,-1024,10000)}
    <p>The image will be centred on the current view. The longer side is sampled at up to 1,024 pixels.</p>
    ${button('create',map?'Replace terrain':'Import terrain','wide solid')}</section>`
}

function editPanel(s:State,map:TerrainData,v:View) {
  const p=v.points.at(-1)
  const reading=p&&sample(map,p)
  const coords=reading&&p&&location(map,p)
  return `<section><h3>Surface polygon</h3>
    ${tabs('terrain',{water:'Water',land:'Dry land',level:'Set height'},s.tool)}
    ${s.tool==='level'?number('level','Elevation (m)',s.level,-1024,10000):''}
    <p>Click the corners and press Enter to apply. Right-click to clear. Height and water can be changed independently.</p>
    ${row('Vertices',v.points.length)}
    ${p?row('Last point',reading?reading.elevation.toFixed(1)+' m · '+(reading.water?'water':'land'):'Outside region'):''}
    ${coords?row('Latitude / longitude',coords.lat.toFixed(5)+', '+coords.lon.toFixed(5)):''}
    <div class="buttons">${button('apply','Apply polygon','solid')}${button('back','Back')}${button('clear','Clear')}</div>
  </section>`
}

function tiePanel(s:State,map:TerrainData,v:View) {
  if(!map.location)return ''
  const {lat,lon}=s.tie??map.location
  const p=v.points.at(-1)
  return `<section><h3>Geographic anchor · WGS 84</h3>
    <p>Click a landmark on a road or reference image. Enter its coordinates to move the terrain under that point.</p>
    ${row('Map point',p?p.x.toFixed(1)+', '+p.y.toFixed(1)+' m':'Click on the map')}
    ${number('tieLat','Latitude (°)',+lat.toFixed(7),-85.051,85.051)}
    ${number('tieLon','Longitude (°)',+lon.toFixed(7),-180,180)}
    <div class="buttons">${button('locate','Go to coordinates')}${button('tie','Align to point','solid')}</div>
  </section>`
}

function alignPanel(map:TerrainData) {
  return `<section><h3>Northwest corner</h3>
    ${number('x','Left (m)',+map.x.toFixed(2),-1e7,1e7)}
    ${number('y','Top (m)',+map.y.toFixed(2),-1e7,1e7)}
    ${number('width','Width (m)',+(map.cell*map.cols).toFixed(2),1,1e6)}
    <div class="buttons">${button('centre','Centre on view')}${button('alignMap','Apply position','solid')}</div>
    <p>Changing the width changes road grades. Positive X runs east and positive Y runs south.</p>
  </section>`
}

function surfacePanel(map:TerrainData) {
  return `<section><h3>Display</h3>
    ${number('relief','Relief (%)',Math.round(map.relief*100),0,100)}
    <label class="row"><span>Contours</span><select id="terrain-contour">
      ${[0,10,20,50,100,250,500].map(m=>`<option value="${m}" ${map.contour===m?'selected':''}>${m?m+' m':'Off'}</option>`).join('')}
    </select></label>
    <div class="buttons">${button('display','Apply display')}${button('remove','Remove terrain','danger')}</div>
  </section>`
}

function progress(job:Job) {
  return `<progress class="wide" value="${job.done}" max="${job.total}"></progress>${row('Tiles',job.done+' / '+job.total)}`
}

export function terrainPanel(game:Game,v:View):string {
  const s=state(game),map=s.map
  rememberFields(s)
  const title=head('Terrain')
  if(s.job)return title+`<section><h3>Downloading terrain</h3>
    <div id="terrain-progress" data-job="${s.job.id}">${progress(s.job)}</div>
    <p>${button('cancel','Cancel','wide')}</p></section>`
  if(s.ready)return title+`<section><p>Download complete. Place the terrain at its original location?</p>
    <div class="buttons">${button('place','Place terrain','solid')}${button('discard','Discard')}</div></section>`
  const modes=map?{edit:'Edit',align:'Align',world:'World',image:'Image',flat:'Flat'}:{world:'World',image:'Image',flat:'Flat'}
  const menu='<section>'+tabs('terrain',modes as Record<string,string>,s.mode)+
    (s.error?'<p class="bad" role="alert">'+esc(s.error)+'</p>':'')+'</section>'
  if(!map||!(s.mode==='edit'||s.mode==='align')) return title+menu+importPanel(s)
  return title+menu+`<section>
    ${row('Region',metres(map.cols*map.cell)+' × '+metres(map.rows*map.cell))}
    ${row('Grid',map.cols+' × '+map.rows+' · '+map.cell.toFixed(1)+' m')}
    ${map.location?row('Centre',map.location.lat.toFixed(5)+', '+map.location.lon.toFixed(5)):''}
    <div class="buttons">${button('fit','Fit terrain')}</div>
  </section>`+(s.mode==='edit'?editPanel(s,map,v):tiePanel(s,map,v)+alignPanel(map))+surfacePanel(map)+
    (map.location?'<section>'+credits()+'</section>':'')
}

function fit(map:TerrainData,v:View) {
  const w=map.cols*map.cell,h=map.rows*map.cell
  v.zoom=Math.max(.003,Math.min(16,(v.width-100)/w,(v.height-100)/h))
  v.center({x:map.x+w/2,y:map.y+h/2})
}

export async function terrainAction(arg:string,game:Game,v:View,render:()=>void) {
  const s=state(game),map=s.map
  s.error=undefined
  if(arg==='apply'&&s.mode==='align'&&map?.location)arg='tie'
  function install(next?:TerrainData,zoom=false) {
    game.edit(city=>{city.terrain=next})
    v.points=[]
    v.dirty=true
    if(next&&zoom)fit(next,v)
  }
  switch(arg) {
    case 'world':case 'image':case 'flat':case 'edit':case 'align':
      s.mode=arg
      v.points=[]
      break
    case 'water':case 'land':case 'level':s.tool=arg;break
    case 'back':v.points.pop();break
    case 'clear':v.points=[];break
    case 'fit':fit(map!,v);break
    case 'remove':install();break
    case 'apply':
      if(!map||s.mode!=='edit'||s.job)throw new Error('Choose Edit on a terrain layer first.')
      if(v.points.length<3)throw new Error('Choose at least three polygon corners.')
      if(s.tool==='level')s.level=value('level')
      install(paint(map,v.points,s.tool,s.level))
      break
    case 'centre': {
      const width=value('width')
      field('x').value=(v.x-width/2).toFixed(2)
      field('y').value=(v.y-width*map!.rows/map!.cols/2).toFixed(2)
      return
    }
    case 'alignMap':install({...map!,x:value('x'),y:value('y'),cell:value('width')/map!.cols});break
    case 'locate':case 'tie': {
      const geo={lat:value('tieLat'),lon:value('tieLon')}
      if(arg==='locate') {
        const point=pointAt(map!,geo)
        if(!sample(map,point))throw new Error('These coordinates are outside the terrain region.')
        v.center(point)
        v.zoom=Math.max(.5,v.zoom)
      } else {
        const p=v.points.at(-1)
        if(!p)throw new Error('Choose a landmark on the map first.')
        install(anchor(map!,geo,p))
        notify('Terrain aligned to the selected point.')
      }
      break
    }
    case 'display':install({...map!,relief:value('relief')/100,contour:Number(field('contour').value)});break
    case 'preset': {
      const [lat,lon]=presets[field('place').value]
      Object.assign(s.world,{lat,lon})
      field('lat').value=String(lat)
      field('lon').value=String(lon)
      return
    }
    case 'create': {
      const height=field('height')?.files?.[0],mask=field('mask')?.files?.[0]
      if(s.mode==='image'&&!height&&!mask)throw new Error('Choose a height map or a water mask.')
      const centre={x:v.x,y:v.y}
      install(await importTerrain(centre,value('size')*1000,value('min'),s.mode==='image'?value('max'):0,height,mask),true)
      break
    }
    case 'cancel':s.job?.controller.abort();s.job=undefined;break
    case 'place':install(s.ready,true);s.ready=undefined;break
    case 'discard':s.ready=undefined;break
    case 'download': {
      const point={lat:value('lat'),lon:value('lon')}
      const plan=region(point,value('size')*1000)
      const job={id:++jobId,controller:new AbortController(),done:0,total:plan.tiles.length*2}
      s.job=job
      render()
      const panel=()=>document.querySelector(`[data-job="${job.id}"]`)
      try {
        const next=await downloadTerrain(plan,{x:v.x,y:v.y},job.controller,(done,total)=>{
          job.done=done
          job.total=total
          const node=panel()
          if(node)node.innerHTML=progress(job)
        })
        if(s.job!==job)return
        if(panel()&&game.city.terrain===map) {
          install(next,true)
          notify('Terrain added. Save the city for offline use.')
        } else s.ready=next
      } catch(error) {
        if(s.job!==job)return
        s.error=(error instanceof Error?error.message:String(error))+' Terrain was kept. Check the connection or import local images.'
        throw error
      } finally {
        if(s.job===job) {
          s.job=undefined
          if(panel())render()
        }
      }
      return
    }
  }
  render()
}
