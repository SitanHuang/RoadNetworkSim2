import type { City, Point, Road, Zone } from '../core/model.ts'
import type { Driveway } from '../core/frontage.ts'
import { at, center, distance, inside, length, mix, project } from '../core/geometry.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { OpenSet } from '../core/search.ts'
import { dryConnection } from '../terrain/model.ts'
import type { WalkRoute } from './model.ts'

type Barrier={a:Point,b:Point}
type Vertex={id:number,p:Point,links:{to:Vertex,metres:number}[]}

export const speed=1.35

function route(points:Point[]):WalkRoute {
  const metres=length(points)
  return {points,metres,seconds:metres/speed}
}

function intersects(a:Point,b:Point,c:Point,d:Point) {
  const side=(p:Point,q:Point,r:Point)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x)
  const separated=(x:number,y:number,u:number,v:number)=>Math.max(x,y)<Math.min(u,v)||Math.max(u,v)<Math.min(x,y)
  return !separated(a.x,b.x,c.x,d.x)&&!separated(a.y,b.y,c.y,d.y)&&
    side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0
}

function join(a:Vertex,b:Vertex) {
  if(a===b)return
  const metres=distance(a.p,b.p)
  a.links.push({to:b,metres})
  b.links.push({to:a,metres})
}

export class WalkNetwork {
  private city:City
  private roads?:Map<number,Road>
  private curbs=new WeakMap<Point,number>()
  private barriers?:SpatialIndex<Barrier>
  private index=new SpatialIndex<Vertex>(120)
  private nodes:Vertex[]=[]
  private open?:OpenSet

  constructor(city:City) {
    this.city=city
  }

  doorway(door:Driveway):Point|undefined {
    this.roads??=new Map(this.city.roads.map(r=>[r.id,r]))
    const r=this.roads.get(Math.abs(door.edge))
    if(!r)return
    const d=door.edge>0?door.x:length(r.points)-door.x
    const p=at(r.points,d)
    return this.offset(p,at(r.points,d-.5),at(r.points,d+.5),
      ((r.oneWay?1:2)*r.lanes*1.75+1.5)*Math.sign(door.edge))
  }

  private offset(p:Point,a:Point,b:Point,metres:number) {
    const span=distance(a,b)
    if(!span)return p
    const q={x:p.x-(b.y-a.y)*metres/span,y:p.y+(b.x-a.x)*metres/span}
    return this.clear(p,q)?q:p
  }

  sidewalk(walk:WalkRoute) {
    const points=walk.points.map((p,i,all)=>{
      const width=this.curbs.get(p)
      return width&&i&&i<all.length-1?this.offset(p,all[i-1],all[i+1],width):p
    })
    return route(points)
  }

  clear(a:Point,b:Point) {
    if(!dryConnection(this.city.terrain,a,b))return false
    if(!this.barriers) {
      this.barriers=new SpatialIndex(160)
      for(const r of this.city.roads)if(!r.bridge&&(r.kind==='highway'||r.kind==='ramp')) {
        for(let i=1;i<r.points.length;i++) {
          const a=r.points[i-1],b=r.points[i]
          this.barriers.insert({a,b},bounds([a,b]))
        }
      }
    }
    for(const wall of this.barriers.within(bounds([a,b])))if(intersects(a,b,wall.a,wall.b))return false
    return true
  }

  private nearby(p:Point,radius:number) {
    const anchors=[]
    for(const v of this.index.within(bounds([p],radius))) {
      const gap=distance(v.p,p)
      if(gap<=radius&&this.clear(v.p,p))anchors.push({v,gap})
    }
    return anchors
  }

  // Ordinary sidewalks follow a street in both directions. A bridge can be
  // entered only at its ends, even when another path crosses below it.
  private build() {
    const endpoints=new Map<string,Vertex>()
    const vertex=(p:Point,endpoint:boolean,accessible:boolean)=>{
      const key=p.x+','+p.y
      if(endpoint&&endpoints.has(key))return endpoints.get(key)!
      const node={id:this.nodes.length,p,links:[]}
      this.nodes.push(node)
      if(accessible)this.index.insert(node,bounds([p]))
      if(endpoint)endpoints.set(key,node)
      return node
    }
    const add=(points:Point[],bridge:boolean,manual:boolean,curb=0)=>{
      let previous=vertex(points[0],true,true)
      const first=previous
      for(let i=1;i<points.length;i++) {
        const a=points[i-1],b=points[i]
        const count=bridge?1:Math.max(1,Math.ceil(distance(a,b)/40))
        for(let j=1;j<=count;j++) {
          const p=j===count?b:mix(a,b,j/count)
          const end=i===points.length-1&&j===count
          const node=vertex(p,end,!bridge||end)
          if(curb&&!end&&!bridge)this.curbs.set(p,curb)
          if(bridge||this.clear(previous.p,node.p))join(previous,node)
          previous=node
        }
      }
      if(manual)for(const node of [first,previous])
        for(const {v} of this.nearby(node.p,35))join(node,v)
    }
    for(const r of this.city.roads)if(r.kind==='street'||r.kind==='avenue')
      add(r.points,r.bridge,false,(r.oneWay?1:2)*r.lanes*1.75+1.5)
    for(const path of this.city.walk?.paths??[])add(path.points,path.bridge,true)
    this.open=new OpenSet(this.nodes.length)
    return this.open
  }

  approach(zone:Zone|Point,stop:Point,limit:number):WalkRoute|undefined {
    if(!('polygon' in zone))return this.route(zone,stop,limit)
    const p=zone.polygon
    const end=inside(p,stop)?stop:project([...p,p[0]],stop).point
    return this.route(mix(center(p),end,.75),stop,limit)
  }

  route(a:Point,b:Point,limit:number):WalkRoute|undefined {
    const gap=distance(a,b)
    if(gap>limit)return
    const direct=this.clear(a,b)
    if(direct&&gap<=120)return route([a,b])
    const open=this.open??this.build()
    const entrances=this.nearby(a,100),exits=this.nearby(b,100)
    if(!entrances.length||!exits.length)return direct?route([a,b]):undefined
    open.reset()
    for(const {v,gap} of entrances)open.offer(v.id,gap,distance(v.p,b),-1)
    const targets=new Map(exits.map(({v,gap})=>[v.id,gap]))
    let best=limit,end=-1
    while(open.size) {
      const id=open.pop(),current=this.nodes[id],cost=open.cost[id]
      if(cost+distance(current.p,b)>best)break
      const result=cost+(targets.get(id)??Infinity)
      if(result<=best){best=result;end=id}
      for(const {to,metres} of current.links) {
        const next=cost+metres
        if(next<open.cost[to.id]&&next<=best)open.offer(to.id,next,distance(to.p,b),id)
      }
    }
    if(end<0)return
    const points=[b]
    for(let i=end;i!==-1;i=open.parent[i])points.push(this.nodes[i].p)
    points.push(a)
    return route(points.reverse())
  }
}
