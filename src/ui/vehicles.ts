import { lateralPosition } from '../core/driving.ts'
import { at } from '../core/geometry.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Road } from '../core/model.ts'
import type { View } from './view.ts'

const vertex=`#version 300 es
layout(location=0) in vec4 motion;
layout(location=1) in vec4 lane;
uniform vec2 center;
uniform vec2 scale;
uniform float elapsed;
uniform float zoom;
uniform float ratio;
uniform float emphasis;
out vec4 fill;
out float radius;
out float embedded;
void main() {
  vec2 direction=motion.zw;
  float width=lane.y*min(1.45,pow(zoom/.3,.42));
  float metric=(lane.x*3.5+1.2)*zoom;
  width=emphasis>0.0?max(metric,lane.y*1.85):mix(width,metric,clamp((zoom-.46)/.8,0.,1.));
  bool detail=emphasis>0.||zoom>.8;
  float spacing=width/lane.x;
  float offset=lane.z*spacing*(detail?1.:lane.y<2.?.26:.68);
  vec2 p=(motion.xy-center)*zoom+direction*elapsed*zoom*abs(lane.w)+vec2(-direction.y,direction.x)*offset;
  gl_Position=vec4(p*scale,0.,1.);
  embedded=detail||width>4.8?1.:0.;
  radius=ratio*(detail?max(1.15,min(spacing*.45,1.6+zoom*.5)):min(2.3,1.2+zoom*1.85));
  gl_PointSize=ceil(2.*radius+2.5*ratio);
  fill=lane.w<0.?vec4(0,.59,.75,1):lane.w<1.4?vec4(.91,.4,.13,1):
    mix(vec4(.1,.13,.15,1),vec4(1),embedded);
}`
const fragment=`#version 300 es
precision highp float;
in vec4 fill;
in float radius;
in float embedded;
uniform float ratio;
out vec4 pixel;
void main() {
  float d=length(gl_PointCoord-.5)*ceil(2.*radius+2.5*ratio)-radius;
  vec3 outline=mix(vec3(1),vec3(.12,.14,.15),embedded);
  float alpha=1.-smoothstep(-.5,.5,d-ratio*mix(.72,.42,embedded));
  vec3 color=mix(fill.rgb,outline,smoothstep(-.45,.45,d));
  pixel=vec4(color*alpha,alpha);
}`

function shader(gl:WebGL2RenderingContext,kind:number,source:string) {
  const stage=gl.createShader(kind)!
  gl.shaderSource(stage,source)
  gl.compileShader(stage)
  if(!gl.getShaderParameter(stage,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(stage)!)
  return stage
}

export class Vehicles {
  private gl:WebGL2RenderingContext
  private program:WebGLProgram
  private locations:Record<string,WebGLUniformLocation>={}
  private buffer:WebGLBuffer
  private data=new Float32Array(0)
  private tick=-1
  private graph?:Simulation['graph']
  private count=0

  constructor(gl:WebGL2RenderingContext) {
    this.gl=gl
    const program=this.program=gl.createProgram()!
    gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,vertex))
    gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,fragment))
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)!)
    gl.useProgram(program)
    for(const key of ['center','scale','zoom','elapsed','ratio','emphasis']) this.locations[key]=gl.getUniformLocation(program,key)!
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    this.buffer=gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer)
    for(let i=0;i<2;i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,i*16)
    }
  }

  private upload(sim:Simulation) {
    const gl=this.gl
    const size=sim.cars.size*8
    if(this.data.length<size) this.data=new Float32Array(Math.ceil(size*1.2))
    const data=this.data
    let i=0
    for(const car of sim.cars.values()){
      const e=sim.graph.edges.get(car.path[0])!,r=e.road
      const d=e.id>0?car.x:e.length-car.x
      const p=at(r.points,d)
      const q=at(r.points,d+(e.id>0?1:-1))
      const dx=q.x-p.x,dy=q.y-p.y
      const norm=Math.sqrt(dx*dx+dy*dy)||1
      const lanes=r.lanes*(r.oneWay?1:2)
      data[i++]=p.x
      data[i++]=p.y
      data[i++]=dx/norm
      data[i++]=dy/norm
      data[i++]=lanes
      data[i++]=baseWidth(r.kind,lanes)
      data[i++]=lateralPosition(car,sim.time)+.5-(r.oneWay?r.lanes/2:0)
      data[i++]=car.purpose==='Event'?-Math.max(.001,car.speed):car.speed
    }
    if(size) gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,size),gl.DYNAMIC_DRAW)
    this.count=i/8
    this.tick=sim.tick
    this.graph=sim.graph
  }

  draw(sim:Simulation,v:View,time:number,ratio:number) {
    const gl=this.gl, u=this.locations
    if(sim.tick!==this.tick||this.graph!==sim.graph) this.upload(sim)
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(u.center,v.x,v.y)
    gl.uniform2f(u.scale,2/v.width,-2/v.height)
    gl.uniform1f(u.elapsed,time)
    gl.uniform1f(u.zoom,v.zoom)
    gl.uniform1f(u.ratio,ratio)
    gl.uniform1f(u.emphasis,v.lanesVisible?1:0)
    gl.drawArrays(gl.POINTS,0,this.count)
  }
}

export function baseWidth(kind:string, lanes:number) {
  const base=kind==='highway'?3.8:kind==='avenue'?2.2:kind==='street'?1:1.25
  return base+lanes*(kind==='street'?.33:.46)
}
export function width(road:Road,z:number,lanesVisible=false) {
  const lanes=road.lanes*(road.oneWay?1:2)
  const w=baseWidth(road.kind,lanes)
  const metric=(lanes*3.5+1.2)*z
  const overview=w*Math.min(1.45,Math.pow(z/.3,.42))
  if(lanesVisible) return Math.max(metric,w*1.85)
  const detail=Math.min(1,Math.max(0,(z-.46)/.8))
  return Math.max(road.kind==='highway'?1.3:road.kind==='avenue'?.8:.42,overview+(metric-overview)*detail)
}
