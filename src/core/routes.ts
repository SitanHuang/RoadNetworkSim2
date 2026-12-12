import { distance, length } from './geometry.ts'
import type { City, Junction, Road } from './model.ts'

export interface Edge {
  id: number
  road: Road
  from: Junction
  to: Junction
  length: number
  limit: number
  start: number
  end: number
  control: Exclude<Junction['control'], 'auto'>
  primary: boolean
  delay: number
  next: Edge[]
  penalty: number[]
}

function angle(road: Road, reverse: boolean) {
  const p = road.points
  const first = reverse ? p.at(-1)! : p[0], second = reverse ? p.at(-2)! : p[1]
  return Math.atan2(second.y-first.y, second.x-first.x)
}

export function turn(a: Edge, b: Edge) {
  const d = b.start-a.end
  if (Math.cos(d) > 0.75) return 'straight'
  return Math.sin(d) > 0 ? 'right' : 'left'
}

export function green(edge: Edge, time: number) {
  if (edge.control !== 'signal') return true
  const {cycle, split, offset} = edge.to
  const phase = (time + offset) % cycle
  return edge.primary ? phase < cycle*split - 3 : phase >= cycle*split && phase < cycle - 3
}

function penalty(a: Edge, b: Edge) {
  const movement = turn(a,b)
  const control = a.control
  const stop = control === 'stop' ? 5 : control === 'priority' && !a.primary ? 3 : 0
  const red = a.primary ? 1-a.to.split : a.to.split
  return stop + (control === 'signal' ? a.to.cycle*red*red/2 : 0)
    + (movement === 'straight' ? 0 : movement === 'left' ? 5 : 2)
}

type Visit = { edge: Edge, cost: number, rank: number, parent?: Visit }

// Each arrival direction is a separate state since a turn may be prohibited
// from one approach but allowed from another.
export class Graph {
  nodes = new Map<number,Junction>()
  edges = new Map<number, Edge>()
  outgoing = new Map<number,Edge[]>()
  incoming = new Map<number,Edge[]>()
  private cache = new Map<string, number[] | undefined>()
  private maxSpeed = 1

  constructor(city: City) {
    const arms = new Map<number,Road[]>()
    for (const n of city.nodes) {
      this.nodes.set(n.id,n)
      this.outgoing.set(n.id,[])
      this.incoming.set(n.id,[])
      arms.set(n.id,[])
    }
    for (const road of city.roads) {
      if (road.closed) continue
      arms.get(road.a)!.push(road)
      arms.get(road.b)!.push(road)
      this.maxSpeed = Math.max(this.maxSpeed, road.speed/3.6)
      for (const reverse of road.oneWay ? [false] : [false,true]) {
        const from = this.nodes.get(reverse ? road.b : road.a)!
        const to = this.nodes.get(reverse ? road.a : road.b)!
        const edge: Edge = {
          id: reverse ? -road.id : road.id, road, from, to, length:length(road.points),
          limit:road.speed/3.6, start: angle(road,reverse), end: angle(road,!reverse)+Math.PI,
          control:'free', primary:true, delay:0, next:[], penalty:[]
        }
        this.edges.set(edge.id,edge)
        this.outgoing.get(from.id)!.push(edge)
        this.incoming.get(to.id)!.push(edge)
      }
    }
    for (const [id, incoming] of this.incoming) {
      const node = this.nodes.get(id)!
      const roads = arms.get(id)!
      if (!roads.length) continue
      const main = roads.find(r => r.id === node.priority) ??
        roads.reduce((a,b) => a.lanes*a.speed >= b.lanes*b.speed ? a : b)
      const axis = angle(main,main.b === id)
      const automatic = roads.length < 3 ? 'free' :
        main.kind === 'highway' || roads.length === 3 ? 'priority' : 'signal'
      for (const edge of incoming) {
        edge.control = node.control === 'auto' ? automatic : node.control
        edge.primary = Math.abs(Math.cos(edge.end-axis)) > Math.SQRT1_2
        for (const exit of this.outgoing.get(id)!) {
          if (edge.road === exit.road || node.banned.some(([a,b]) => a === edge.road.id && b === exit.road.id)) continue
          edge.next.push(exit)
          edge.penalty.push(penalty(edge,exit))
        }
      }
    }
  }

  refresh() { this.cache.clear() }

  route(origin: number, target: number, profile = 0, approach = 0): number[] | undefined {
    if (origin === target) return []
    const key = origin+'/'+target+'/'+profile+'/'+approach
    if (!this.cache.has(key)) this.cache.set(key, this.search(origin,target,profile,approach))
    return this.cache.get(key)
  }

  private search(origin: number, target: number, profile: number, approach: number) {
    const goal = this.nodes.get(target)!
    const best = new Map<number, number>()
    const heap: Visit[] = []
    const offer = (edge: Edge, parent?: Visit, extra = 0) => {
      const local = profile === 1 && edge.road.kind === 'street' ? 1.35 : 1
      const cost = (parent?.cost ?? 0) + extra + edge.length/edge.limit*local
        + edge.delay * (profile === 2 ? 0.4 : profile === 1 ? 1.3 : 1)
      if ((best.get(edge.id) ?? Infinity) <= cost) return
      best.set(edge.id,cost)
      const rank = cost + distance(edge.to,goal)/this.maxSpeed
      let i = heap.length
      while (i && heap[(i-1)>>1].rank > rank) {
        heap[i] = heap[(i-1)>>1]
        i = (i-1)>>1
      }
      heap[i] = { edge,cost,rank,parent }
    }
    const entry = this.edges.get(approach)
    if (entry) entry.next.forEach((e,i) => offer(e, undefined, entry.penalty[i]))
    else for (const edge of this.outgoing.get(origin)!) offer(edge)
    while (heap.length) {
      const first = heap[0], last = heap.pop()!
      if (heap.length) {
        let i = 0
        while (2*i+1 < heap.length) {
          let j = 2*i+1
          if (j+1 < heap.length && heap[j+1].rank < heap[j].rank) j++
          if (heap[j].rank >= last.rank) break
          heap[i] = heap[j]
          i = j
        }
        heap[i] = last
      }
      if (first.edge.to === goal) {
        const path: number[] = []
        for (let v: Visit | undefined = first; v; v = v.parent) path.push(v.edge.id)
        return path.reverse()
      }
      if (first.cost === best.get(first.edge.id)) {
        first.edge.next.forEach((e,i) => offer(e,first,first.edge.penalty[i]))
      }
    }
  }
}
