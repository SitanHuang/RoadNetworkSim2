import { vehiclePose } from './trajectory.ts'
import { dt } from '../core/simulation.ts'
import { lateralPosition } from '../core/driving.ts'
import type { Simulation } from '../core/simulation.ts'
import { baseWidth } from './scale.ts'
import type { View } from './view.ts'

const vertex = `#version 300 es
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
  float width=lane.y*min(1.45,pow(zoom/.3,.42));
  float metric=(lane.x*3.5+1.2)*zoom;
  width=emphasis>0.0?max(metric,lane.y*1.85):mix(width,metric,clamp((zoom-.46)/.8,0.,1.));
  bool detail=emphasis>0.||zoom>.8;
  float spacing=width/lane.x;
  float offset=lane.z*spacing*(detail?1.:lane.y<2.?.26:.68);
  vec2 p=(motion.xy-center+motion.zw*elapsed*abs(lane.w))*zoom+vec2(-motion.w,motion.z)*offset;
  gl_Position=vec4(p*scale,0.,1.);
  embedded=detail||width>4.8?1.:0.;
  radius=ratio*(detail?max(1.15,min(spacing*.45,1.6+zoom*.5)):min(2.3,1.2+zoom*1.85));
  gl_PointSize=ceil(2.*radius+2.5*ratio);
  fill=lane.w<0.?vec4(0,.59,.75,1):lane.w<1.4?vec4(.91,.4,.13,1):
    mix(vec4(.1,.13,.15,1),vec4(1),embedded);
}`
const fragment = `#version 300 es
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

function shader(gl: WebGL2RenderingContext, kind: number, source: string) {
  const stage = gl.createShader(kind)!
  gl.shaderSource(stage, source)
  gl.compileShader(stage)
  if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(stage)!)
  return stage
}

// Compositing another full-size transparent surface in software costs more
// than drawing the visible vehicles on the existing map canvas.
export function softwareRenderer(name: string) {
  return /SwiftShader|llvmpipe|softpipe|lavapipe|Microsoft Basic Render Driver/i.test(name)
}

export function vehicleLayer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
  })
  if (!gl) return
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  if (info && softwareRenderer(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) return
  return new Vehicles(gl)
}

export class Vehicles {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private locations: Record<string, WebGLUniformLocation> = {}
  private buffer: WebGLBuffer
  private data = new Float32Array(0)
  private tick = -1
  private graph?: Simulation['graph']
  private count = 0
  private zoom = 0
  private emphasis = false
  private underground = false

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    const program = (this.program = gl.createProgram()!)
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, vertex))
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program)!)
    gl.useProgram(program)
    for (const key of ['center', 'scale', 'zoom', 'elapsed', 'ratio', 'emphasis'])
      this.locations[key] = gl.getUniformLocation(program, key)!
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.buffer = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16)
    }
  }

  private upload(sim: Simulation, v: View) {
    this.zoom = v.zoom
    this.emphasis = v.lanesVisible
    this.underground = v.underground
    const gl = this.gl
    const size = sim.cars.size * 8
    if (this.data.length < size) this.data = new Float32Array(Math.ceil(size * 1.2))
    const data = this.data
    let i = 0
    for (const car of sim.cars.values()) {
      const e = sim.graph.edges.get(car.path[0])!,
        r = e.road
      if (!v.onLevel(r)) continue
      const travel = dt * car.speed
      const through =
        r.points.length === 2 &&
        r.kind !== 'ramp' &&
        car.x > Math.max(15, sim.graph.edges.get(-e.id)?.setback ?? 0) &&
        car.x + travel < e.length - Math.max(e.setback, 15)
      let lateral = 0
      if (through) {
        const dx = (e.to.x - e.from.x) / e.length,
          dy = (e.to.y - e.from.y) / e.length
        data[i++] = e.from.x + dx * car.x
        data[i++] = e.from.y + dy * car.x
        data[i++] = dx
        data[i++] = dy
        lateral = lateralPosition(car, sim.time) + 0.5 - (r.oneWay ? r.lanes / 2 : 0)
      } else {
        const p = vehiclePose(sim.graph, car, sim.time, 0, v.zoom, v.lanesVisible)
        const q = travel ? vehiclePose(sim.graph, car, sim.time, dt, v.zoom, v.lanesVisible) : p
        data[i++] = p.x
        data[i++] = p.y
        data[i++] = (q.x - p.x) / (travel || 1)
        data[i++] = (q.y - p.y) / (travel || 1)
      }
      const lanes = r.lanes * (r.oneWay ? 1 : 2)
      data[i++] = lanes
      data[i++] = baseWidth(r.kind, lanes)
      data[i++] = lateral
      data[i++] = car.purpose === 'Event' ? -Math.max(0.001, car.speed) : car.speed
    }
    if (i) gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, i), gl.DYNAMIC_DRAW)
    this.count = i / 8
    this.tick = sim.tick
    this.graph = sim.graph
  }

  draw(sim: Simulation, v: View, time: number, ratio: number) {
    const gl = this.gl,
      u = this.locations
    if (
      sim.tick !== this.tick ||
      this.graph !== sim.graph ||
      this.emphasis !== v.lanesVisible ||
      this.underground !== v.underground ||
      v.zoom > 0.8 !== this.zoom > 0.8 ||
      Math.abs(this.zoom / v.zoom - 1) > 0.09
    )
      this.upload(sim, v)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(u.center, v.x, v.y)
    gl.uniform2f(u.scale, 2 / v.width, -2 / v.height)
    gl.uniform1f(u.elapsed, time)
    gl.uniform1f(u.zoom, v.zoom)
    gl.uniform1f(u.ratio, ratio)
    gl.uniform1f(u.emphasis, v.lanesVisible ? 1 : 0)
    gl.drawArrays(gl.POINTS, 0, this.count)
  }
}

export { width, baseWidth } from './scale.ts'
