import type { Point } from '../core/model.ts'
import { distance, inside, length } from '../core/geometry.ts'

export interface Extent extends Point {
  cols:number
  rows:number
  cell:number
}

export interface TerrainData extends Extent {
  elevation:string
  water:string
  location?:{lat:number,lon:number,zoom:number,sourceCell?:number}
  relief:number
  contour:number
}

export interface RoadProfile {
  rise:number
  climb:number
  descent:number
  maxGrade:number
  water:number
  length:number
  heights:Float32Array
  grades:Float32Array
  wet:Uint8Array
}

export type Paint='water'|'land'|'level'
export const radius=6378137
const rad=Math.PI/180

export function location(map:TerrainData|undefined,p:Point) {
  if(!map?.location)return
  const {lat,lon,sourceCell=map.cell}=map.location
  const factor=sourceCell/(map.cell*radius*Math.cos(lat*rad))
  const dx=(p.x-map.x-map.cell*map.cols/2)*factor
  const dy=(p.y-map.y-map.cell*map.rows/2)*factor
  return {
    lon:(lon+dx/rad+540)%360-180,
    lat:Math.atan(Math.sinh(Math.asinh(Math.tan(lat*rad))-dy))/rad
  }
}

type Geographic={lat:number,lon:number}

export function pointAt(map:TerrainData,geo:Geographic) {
  if(!map.location)throw new Error('Choose a georeferenced region first.')
  const {lat,lon,sourceCell=map.cell}=map.location
  const scale=radius*Math.cos(lat*rad)*map.cell/sourceCell
  const mercator=(degrees:number)=>Math.asinh(Math.tan(degrees*rad))
  return {
    x:map.x+map.cols*map.cell/2+((geo.lon-lon+540)%360-180)*rad*scale,
    y:map.y+map.rows*map.cell/2+(mercator(lat)-mercator(geo.lat))*scale
  }
}

export function anchor(map:TerrainData,geo:Geographic,p:Point) {
  const current=pointAt(map,geo)
  if(!sample(map,current))throw new Error('These coordinates are outside the terrain region.')
  return {...map,x:map.x+p.x-current.x,y:map.y+p.y-current.y}
}

function encode(bytes:Uint8Array) {
  const chunks=[]
  for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)))
  return btoa(chunks.join(''))
}

// Heights are stored in quarter metres with an offset for land below sea level.
// Plain strings survive JSON and structured cloning without a custom save codec.
export function raster(box:Extent,heights:Float32Array,water:Uint8Array):TerrainData {
  const n=box.cols*box.rows
  const levels=new Uint8Array(2*n)
  const mask=new Uint8Array(Math.ceil(n/8))
  for(let i=0;i<n;i++) {
    const h=Math.max(0,Math.min(65535,4096+Math.round(heights[i]*4)))
    levels[2*i]=h&255
    levels[2*i+1]=h>>8
    if(water[i]) mask[i>>3]|=1<<(i&7)
  }
  return {relief:.6,contour:50,...box,elevation:encode(levels),water:encode(mask)}
}

const cache=new WeakMap<TerrainData,{heights:Float32Array,water:Uint8Array}>()

export function grid(map:TerrainData) {
  const known=cache.get(map)
  if(known)return known
  const n=map.cols*map.rows
  const heights=new Float32Array(n),water=new Uint8Array(n)
  const terrain=atob(map.elevation),mask=atob(map.water)
  for(let i=0;i<n;i++) {
    heights[i]=(terrain.charCodeAt(2*i)+terrain.charCodeAt(2*i+1)*256-4096)/4
    water[i]=(mask.charCodeAt(i>>3)>>(i&7))&1
  }
  const samples={heights,water}
  cache.set(map,samples)
  return samples
}

export function sample(map:TerrainData|undefined,p:Point) {
  if(!map)return
  const {cols,rows,cell}=map
  const u=(p.x-map.x)/cell,v=(p.y-map.y)/cell
  if(u<0||u>=cols||v<0||v>=rows)return
  const {heights,water}=grid(map)
  const x=Math.max(0,u-.5),y=Math.max(0,v-.5)
  const i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j
  const a=j*cols+i, b=i+1<cols?a+1:a, below=j+1<rows?cols:0
  const top=heights[a]*(1-fx)+heights[b]*fx
  const bottom=heights[a+below]*(1-fx)+heights[b+below]*fx
  return {elevation:top*(1-fy)+bottom*fy,water:!!water[Math.floor(v)*cols+Math.floor(u)]}
}

// Walk the water mask from one cell boundary to the next. A line touching a
// single corner of a wet cell without crossing its interior stays dry.
export function dryConnection(map:TerrainData|undefined,a:Point,b:Point) {
  if(!map)return true
  return visitWater(map,a,b)
}

export function visitWater(map:TerrainData,a:Point,b:Point,onWater?:(start:number,end:number)=>void) {
  const {cols,rows,cell}=map
  const x=(a.x-map.x)/cell,y=(a.y-map.y)/cell
  const dx=(b.x-a.x)/cell,dy=(b.y-a.y)/cell
  let start=0,end=1
  if(dx) {
    start=Math.max(start,((dx>0?0:cols)-x)/dx)
    end=Math.min(end,((dx>0?cols:0)-x)/dx)
  }
  if(dy) {
    start=Math.max(start,((dy>0?0:rows)-y)/dy)
    end=Math.min(end,((dy>0?rows:0)-y)/dy)
  }
  if(start>end)return true
  const {water}=grid(map)
  let i=Math.floor(x+dx*start),j=Math.floor(y+dy*start)
  const sx=Math.sign(dx),sy=Math.sign(dy)
  let dry=true
  for(;;) {
    const nextX=dx?(i+(dx>0?1:0)-x)/dx:Infinity
    const nextY=dy?(j+(dy>0?1:0)-y)/dy:Infinity
    const until=Math.min(nextX,nextY,end)
    if(until>start&&i>=0&&i<cols&&j>=0&&j<rows&&water[j*cols+i]) {
      if(!onWater)return false
      onWater(start,until)
      dry=false
    }
    if(until>=end)return dry
    start=until
    if(nextX<=nextY)i+=sx
    if(nextY<=nextX)j+=sy
  }
}

export function paint(map:TerrainData,polygon:Point[],kind:Paint,height=0) {
  const layer=grid(map)
  const heights=layer.heights.slice(),water=layer.water.slice()
  const pixels=polygon.map(p=>({x:(p.x-map.x)/map.cell,y:(p.y-map.y)/map.cell}))
  const xs=pixels.map(p=>p.x),ys=pixels.map(p=>p.y)
  const startX=Math.max(0,Math.floor(Math.min(...xs))),endX=Math.min(map.cols,Math.ceil(Math.max(...xs)))
  const startY=Math.max(0,Math.floor(Math.min(...ys))),endY=Math.min(map.rows,Math.ceil(Math.max(...ys)))
  let changed=false
  for(let j=startY;j<endY;j++) for(let i=startX;i<endX;i++) {
    if(!inside(pixels,{x:i+.5,y:j+.5}))continue
    const k=j*map.cols+i
    if(kind==='level') heights[k]=height
    else water[k]=kind==='water'?1:0
    changed=true
  }
  if(!changed)throw new Error('Draw a larger polygon inside the terrain boundary.')
  return raster(map,heights,water)
}

export function profile(map:TerrainData|undefined,points:Point[],bridge=false):RoadProfile|undefined {
  if(!map)return
  const total=length(points)
  if(!total)return
  const n=Math.max(1,Math.ceil(total/Math.max(1,Math.min(20,map.cell/2))))
  const step=total/n
  const h=new Float32Array(n+1),wet=new Uint8Array(n)
  let segment=1,start=0,span=distance(points[0],points[1])
  function read(d:number) {
    while(d>start+span && segment<points.length-1) {
      start+=span
      segment++
      span=distance(points[segment-1],points[segment])
    }
    const a=points[segment-1],b=points[segment],t=span?(d-start)/span:0
    return sample(map!,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
  }
  let first=-1,water=0
  for(let i=0;i<=n;i++) {
    const value=read(step*i)
    if(value&&first<0)first=i
    h[i]=value?.elevation??h[Math.max(0,i-1)]
    if(i<n && read(step*(i+.5))?.water) {
      wet[i]=1
      water+=step
    }
  }
  if(first<0 && !water)return
  if(first>0)h.fill(h[first],0,first)
  const rise=h[n]-h[0]
  // The approach levels determine the deck grade. Ground samples under
  // the span still count toward the length of water crossed.
  if(bridge) for(let i=1;i<n;i++)h[i]=h[0]+rise*i/n
  const grades=new Float32Array(n)
  let climb=0,descent=0,maxGrade=0
  const half=Math.floor(30/step)
  for(let i=0;i<n;i++) {
    const from=Math.max(0,i-half),to=Math.min(n,i+1+half)
    grades[i]=(h[to]-h[from])/((to-from)*step)
    const diff=h[i+1]-h[i]
    if(diff>0)climb+=diff
    else descent-=diff
    maxGrade=Math.max(maxGrade,Math.abs(grades[i]))
  }
  return {rise,climb,descent,maxGrade,water,length:total,heights:h,grades,wet}
}

export function gradeAt(road:RoadProfile|undefined,metres:number,reverse=false) {
  if(!road)return 0
  const n=road.grades.length
  const i=Math.min(n-1,Math.max(0,Math.floor(n*metres/road.length)))
  return reverse?-road.grades[n-1-i]:road.grades[i]
}
