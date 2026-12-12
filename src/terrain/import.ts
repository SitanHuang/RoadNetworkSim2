import type { Point } from '../core/model.ts'
import { radius, raster } from './model.ts'
import type { TerrainData } from './model.ts'

const sideLimit=1024
const tileSize=256
const sources={
  height:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/',
  water:'https://storage.googleapis.com/water-world/tiles2024/occurrence/'
}
type Layer=keyof typeof sources
type Tile={x:number,y:number,left:number,top:number}
type ReadTile=(layer:Layer,tile:Tile)=>Promise<Uint8ClampedArray>
type Progress=(done:number,total:number)=>void

// Local distances in a Web Mercator crop use the scale at its centre.
// Snap the crop boundary to source pixels so that no resampling is needed.
export function region(point:{lat:number,lon:number},metres:number) {
  const rad=Math.PI/180
  const parallel=2*Math.PI*radius*Math.cos(point.lat*rad)
  const zoom=Math.min(13,Math.floor(Math.log2(sideLimit*parallel/(metres*tileSize))))
  const count=2**zoom,size=tileSize*count
  const side=Math.round(metres*size/parallel)
  const x0=Math.round(size*(point.lon+180)/360-side/2)
  const y0=Math.round(size*(1-Math.asinh(Math.tan(point.lat*rad))/Math.PI)/2-side/2)
  if(y0<0||y0+side>size) throw new Error('Move the centre away from the pole or choose a smaller area.')
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y0+side/2)/size)))/rad
  const lon=((x0+side/2)/size*360+360)%360-180
  const cell=parallel/size
  const tiles:Tile[]=[]
  for(let y=Math.floor(y0/tileSize);y*tileSize<y0+side;y++) {
    for(let x=Math.floor(x0/tileSize);x*tileSize<x0+side;x++) {
      tiles.push({x:(x+count)%count,y,left:x*tileSize-x0,top:y*tileSize-y0})
    }
  }
  return {zoom,lat,lon,cell,side,tiles}
}

type Region=ReturnType<typeof region>

// Elevated structures in a surface model can create fictitious short climbs.
// Smooth online heights within each bank so that bathymetry stays out of roads.
function filter(heights:Float32Array,water:Uint8Array,side:number,cell:number) {
  const r=Math.min(side-1,Math.round(45/cell))
  if(!r)return
  const temp=new Float32Array(heights.length)
  function pass(input:Float32Array,output:Float32Array,stride:number) {
    for(let j=0;j<side;j++) {
      let start=0
      const base=stride===1?j*side:j
      while(start<side) {
        let end=start+1
        while(end<side&&water[base+stride*start]===water[base+stride*end])end++
        let sum=0,left=start,right=start
        for(let i=start;i<end;i++) {
          while(right<=i+r&&right<end)sum+=input[base+stride*right++]
          while(left<i-r)sum-=input[base+stride*left++]
          output[base+stride*i]=sum/(right-left)
        }
        start=end
      }
    }
  }
  for(let i=0;i<2;i++) {
    pass(heights,temp,1)
    pass(temp,heights,side)
  }
}

export async function assemble(plan:Region,centre:Point,read:ReadTile,progress:Progress) {
  const {zoom,lat,lon,side,cell,tiles}=plan
  const water=new Uint8Array(side*side),heights=new Float32Array(water.length)
  let next=0,done=0
  const total=tiles.length*2
  progress(done,total)
  async function worker() {
    while(next<total) {
      const job=next++,layer=job%2?'water':'height'
      const tile=tiles[job>>1]
      const rgba=await read(layer,tile)
      const {left,top}=tile
      for(let j=Math.max(0,-top);j<Math.min(tileSize,side-top);j++) {
        for(let i=Math.max(0,-left);i<Math.min(tileSize,side-left);i++) {
          const k=4*(j*tileSize+i),index=(j+top)*side+i+left
          if(layer==='height') {
            heights[index]=rgba[k]*256+rgba[k+1]+rgba[k+2]/256-32768
          } else {
            // Keep the blue, high-opacity part of JRC's occurrence palette.
            water[index]=Number(rgba[k+3]>=150&&rgba[k+2]>rgba[k])
          }
        }
      }
      progress(++done,total)
    }
  }
  await Promise.all(Array.from({length:Math.min(4,total)},worker))
  const half=cell*side/2
  filter(heights,water,side,cell)
  const terrain=raster({x:centre.x-half,y:centre.y-half,cols:side,rows:side,cell},heights,water)
  terrain.location={zoom,lat,lon,sourceCell:cell}
  return terrain
}

function pixels(bitmap:ImageBitmap,w:number,h:number) {
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d')!
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(bitmap,0,0,w,h)
  return ctx.getImageData(0,0,w,h).data
}

export async function downloadTerrain(plan:Region,centre:Point,abort:AbortController,progress:Progress) {
  async function read(layer:Layer,tile:Tile) {
    const url=sources[layer]+plan.zoom+'/'+tile.x+'/'+tile.y+'.png'
    const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(20000)])
    const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
    if(!response.ok)throw new Error((layer==='water'?'JRC water':'Mapzen elevation')+' tile unavailable (HTTP '+response.status+').')
    const bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'})
    try {
      return pixels(bitmap,tileSize,tileSize)
    } finally {
      bitmap.close()
    }
  }
  try {
    return await assemble(plan,centre,read,progress)
  } finally {
    abort.abort()
  }
}

export function fromPixels(centre:Point,width:number,cols:number,rows:number,min:number,max:number,
    height?:Uint8ClampedArray,mask?:Uint8ClampedArray):TerrainData {
  const heights=new Float32Array(cols*rows),water=new Uint8Array(heights.length)
  const cell=width/cols
  for(let i=0;i<heights.length;i++) {
    heights[i]=height?min+height[i*4]*(max-min)/255:min
    if(mask)water[i]=Number(mask[i*4]>=128&&mask[i*4+3]>=128)
  }
  return raster({x:centre.x-width/2,y:centre.y-rows*cell/2,cols,rows,cell},heights,water)
}

export async function importTerrain(centre:Point,width:number,min:number,max:number,height?:File,mask?:File) {
  const elevation=height&&await createImageBitmap(height,{colorSpaceConversion:'none'})
  let water:ImageBitmap|undefined
  try {
    water=mask&&await createImageBitmap(mask,{colorSpaceConversion:'none'})
    if(elevation&&water&&(elevation.width!==water.width||elevation.height!==water.height))
      throw new Error('Use images with the same pixel dimensions for elevation and water.')
    const source=elevation??water
    const scale=source?Math.min(1,sideLimit/Math.max(source.width,source.height)):1
    const cols=source?Math.max(1,Math.round(source.width*scale)):512
    const rows=source?Math.max(1,Math.round(source.height*scale)):512
    return fromPixels(centre,width,cols,rows,min,max,
      elevation&&pixels(elevation,cols,rows),water&&pixels(water,cols,rows))
  } finally {
    elevation?.close()
    water?.close()
  }
}
