import { at, distance, length, mix, project } from '../core/geometry.ts'
import type { City, Point } from '../core/model.ts'
import type { Mode, RunFrame, Stop } from './model.ts'
import type { Pattern } from './network.ts'

const acceleration = { metro:1, rail:.65, bus:.9 }
const limit = { metro:80/3.6, rail:120/3.6, bus:50/3.6 }

// The peak speed is limited by the distance required to brake to rest.
export function motion(mode: Mode, metres: number) {
  const a = acceleration[mode], v = Math.min(limit[mode], Math.sqrt(a*metres))
  return v ? v/a + metres/v : 0
}

export function progress(mode: Mode, metres: number, elapsed: number) {
  if (elapsed<=0) return 0
  const duration = motion(mode, metres)
  if (elapsed>=duration) return 1
  const t = Math.min(elapsed,duration-elapsed)
  const a = acceleration[mode], v = Math.min(limit[mode], Math.sqrt(a*metres))
  const d = (t<v/a ? .5*a*t*t : v*(t-.5*v/a))/metres
  return elapsed < duration/2 ? d : 1-d
}


export function platform(stop:Stop) {
  return {length:stop.platform==='rail'?154:112,width:stop.platform==='rail'?24:18}
}

export function platformHit(s:Stop,p:Point) {
  if(!s.platform)return false
  const a=(s.angle??0)*Math.PI/180, dx=p.x-s.x, dy=p.y-s.y
  const size=platform(s)
  return Math.abs(dx*Math.cos(a)+dy*Math.sin(a))<size.length/2 &&
    Math.abs(dy*Math.cos(a)-dx*Math.sin(a))<size.width/2
}

function offset(p:Point,angle:number,d:number) {
  return {x:p.x+Math.cos(angle)*d,y:p.y+Math.sin(angle)*d}
}

export function roadside(city:City,p:Point,mode:Mode) {
  let best=100, placement:Pick<Stop,'x'|'y'|'angle'|'entrance'>={x:p.x,y:p.y}
  for(const road of city.roads) {
    if(road.closed||road.bridge||road.kind==='ramp'||road.kind==='highway') continue
    const snap=project(road.points,p)
    if(snap.distance>=best) continue
    best=snap.distance
    const a=at(road.points,snap.along-3), b=at(road.points,snap.along+3)
    const heading=Math.atan2(b.y-a.y,b.x-a.x)
    const side=(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>=0?1:-1
    const normal=heading+side*Math.PI/2
    const curb=road.lanes*(road.oneWay?1.75:3.5)+3
    const centre=offset(snap.point,normal,curb+(mode==='rail'?18:15))
    placement={...centre,angle:Math.round(heading*180/Math.PI),entrance:offset(snap.point,normal,curb)}
  }
  return placement
}

function tangent(stop:Stop,heading:number) {
  if(stop.angle===undefined) return heading
  const angle=stop.angle*Math.PI/180
  return Math.cos(angle-heading)<0?angle+Math.PI:angle
}

// Use a straight platform throat at each end. Travel times are integrated
// along the same centreline that is used to place each individual car.
export function track(a:Stop,b:Stop):Point[] {
  if(a.angle===undefined && b.angle===undefined) return [a,b]
  const d=distance(a,b)
  const chord=Math.atan2(b.y-a.y,b.x-a.x)
  const a0=tangent(a,chord), a1=tangent(b,chord)
  const p=offset(a,a0,Math.min(d*.2,platform(a).length/2))
  const q=offset(b,a1,-Math.min(d*.2,platform(b).length/2))
  const arm=Math.min(d*.26,220)
  const c=offset(p,a0,arm), e=offset(q,a1,-arm)
  const result:Point[]=[a,p]
  for(let i=1;i<30;i++) {
    const t=i/30
    const middle=mix(c,e,t)
    result.push(mix(mix(mix(p,c,t),middle,t),mix(middle,mix(e,q,t),t),t))
  }
  return [...result,q,b]
}

export function trainCars(pattern:Pattern,run:RunFrame,time:number) {
  const path=pattern.tracks[run.index]
  const metres=length(path)
  const {mode}=pattern.line
  const u=run.status==='boarding'?0:progress(mode,metres,time-run.since)
  const count=mode==='rail'?6:5, spacing=mode==='rail'?23:19
  const pose=(d:number)=>{
    const along=d
    const pathEnd=path.length-1
    const tangent=d<0?[path[0],path[1]]:[path[pathEnd-1],path[pathEnd]]
    if(d<0 || d>metres) {
      const [p,q]=tangent
      return offset(d<0?p:q,Math.atan2(q.y-p.y,q.x-p.x),d<0?d:d-metres)
    }
    return at(path,along)
  }
  return Array.from({length:count},(_,i)=>{
    const d=metres*u+((count-1)/2-i)*spacing
    const nose=pose(d+spacing/2), tail=pose(d-spacing/2)
    const angle=Math.atan2(nose.y-tail.y,nose.x-tail.x)
    return {point:offset(mix(nose,tail,.5),angle+Math.PI/2,2.4),angle,length:spacing-1}
  })
}
