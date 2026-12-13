import { hasLaneChangeSpace } from '../junctions/lane-plan.ts'
import type { Edge, Graph } from './routes.ts'
import { RouteTable } from './route-table.ts'

// A single heap slot per directed link allows decrease-key without allocating
// a new path prefix. Only touched entries are cleared after each query.
export class OpenSet {
  private heap: Int32Array
  private positions: Int32Array
  private rank: Float64Array
  private touched: Int32Array
  private count = 0
  size = 0
  cost: Float64Array
  parent: Int32Array

  constructor(n: number) {
    this.heap = new Int32Array(n)
    this.positions = new Int32Array(n).fill(-1)
    this.rank = new Float64Array(n)
    this.touched = new Int32Array(n)
    this.parent = new Int32Array(n)
    this.cost = new Float64Array(n).fill(Infinity)
  }

  reset() {
    for (let i = 0; i < this.count; i++) {
      const k = this.touched[i]
      this.cost[k] = Infinity
      this.positions[k] = -1
    }
    this.size = this.count = 0
  }

  private place(i: number, k: number) {
    this.heap[i] = k
    this.positions[k] = i
  }

  offer(k: number, cost: number, estimate: number, parent: number) {
    if (this.cost[k] === Infinity) this.touched[this.count++] = k
    this.cost[k] = cost
    this.parent[k] = parent
    const rank = (this.rank[k] = cost + estimate)
    let i = this.positions[k]
    if (i < 0) i = this.size++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.rank[this.heap[p]] <= rank) break
      this.place(i, this.heap[p])
      i = p
    }
    this.place(i, k)
  }

  pop() {
    const first = this.heap[0]
    this.positions[first] = -1
    const last = this.heap[--this.size]
    if (!this.size) return first
    let i = 0
    while (i * 2 + 1 < this.size) {
      let j = i * 2 + 1
      if (j + 1 < this.size && this.rank[this.heap[j + 1]] < this.rank[this.heap[j]]) j++
      if (this.rank[this.heap[j]] >= this.rank[last]) break
      this.place(i, this.heap[j])
      i = j
    }
    this.place(i, last)
    return first
  }
}

// Fixed link errors keep the perceived cost stable during one driver's search.
// Nonnegative multipliers preserve the free-flow lower bound used by A*.
function perceived(edge: number, driver: number) {
  const x = Math.imul(edge ^ Math.imul(driver, 0x9e3779b9), 0x85ebca6b)
  const bits = Math.imul(x ^ (x >>> 16), 0xc2b2ae35) >>> 0
  return 1 + (0.14 * bits) / 4294967296
}

export class Search {
  graph: Graph
  private open: OpenSet
  private links: Edge[]
  private table: RouteTable
  private shortStart: Int32Array
  private stateEdge: Int32Array
  private stale = true
  private times: Float64Array
  private goals: Float64Array
  readonly count: number

  constructor(graph: Graph) {
    this.graph = graph
    this.links = [...graph.edges.values()]
    this.table = new RouteTable(this.links, graph.outgoing)
    // Only sections too short for a lane change require a separate search
    // state per lane. Landmark distances remain lower bounds on these paths.
    this.shortStart = new Int32Array(this.links.length)
    const states = this.links.map((e) => e.index)
    for (const e of this.links) {
      if (e.road.lanes === 1 || hasLaneChangeSpace(e)) continue
      this.shortStart[e.index] = states.length
      for (let lane = 0; lane < e.road.lanes; lane++) states.push(e.index)
    }
    this.stateEdge = Int32Array.from(states)
    this.open = new OpenSet(states.length)
    const corners = new Set<number>()
    if (this.links.length >= 750) {
      for (let k = 0; k < 8; k++) {
        const x = Math.cos((k * Math.PI) / 4),
          y = Math.sin((k * Math.PI) / 4)
        let best = -Infinity,
          id = 0
        for (const n of graph.nodes.values()) {
          const rank = n.x * x + n.y * y
          if (rank > best && graph.outgoing.get(n.id)!.length) {
            best = rank
            id = n.id
          }
        }
        corners.add(id)
      }
    }
    this.count = corners.size
    this.times = new Float64Array(this.links.length * this.count)
    this.goals = new Float64Array(this.count)
    let i = 0
    for (const id of corners) this.landmark(id, i++)
  }

  invalidate() {
    this.stale = true
  }

  private landmark(origin: number, column: number) {
    const q = this.open
    q.reset()
    for (const e of this.graph.outgoing.get(origin)!) q.offer(e.index, e.seconds, 0, -1)
    while (q.size) {
      const k = q.pop(),
        e = this.links[k]
      for (let j = 0; j < e.next.length; j++) {
        const exit = e.next[j]
        const cost = q.cost[k] + e.penalty[j] + exit.seconds
        if (cost < q.cost[exit.index]) q.offer(exit.index, cost, 0, k)
      }
    }
    for (let i = 0; i < this.links.length; i++) this.times[i * this.count + column] = q.cost[i]
  }

  // A detour via the current approach cannot be faster than the shortest
  // free-flow path from the same landmark to any arrival at the target.
  private bound(k: number) {
    let best = 0
    for (let j = 0; j < this.count; j++) {
      const delta = this.goals[j] - this.times[k * this.count + j]
      if (delta > best) best = delta
    }
    return best
  }

  find(
    origin: number,
    target: number,
    profile: number,
    approach: number,
    last: number,
    mask: number,
    perception = 0,
    lane = -1,
  ) {
    const q = this.open
    q.reset()
    this.goals.fill(Infinity)
    for (const e of this.graph.incoming.get(target)!) {
      for (let j = 0; j < this.count; j++) {
        this.goals[j] = Math.min(this.goals[j], this.times[e.index * this.count + j])
      }
    }
    for (let j = 0; j < this.count; j++) if (!isFinite(this.goals[j])) this.goals[j] = 0
    const table = this.table
    if (this.stale) {
      table.update(this.links)
      this.stale = false
    }
    const weights = table.weights[profile] ?? table.weights[0]
    let row = this.graph.edges.get(approach)?.index ?? table.origins.get(origin)!
    let parent = -1
    for (;;) {
      const base = parent === -1 ? 0 : q.cost[parent]
      for (let j = table.offsets[row]; j < table.offsets[row + 1]; j++) {
        const k = table.exits[j]
        if (table.forbidden[k] & mask) continue
        const weight = weights[k]
        const cost =
          base +
          table.penalties[j] +
          (perception ? perceived(table.ids[k], perception) * weight : weight) +
          table.disruptions[k]
        const start = this.shortStart[k]
        if (!start && !(cost < q.cost[k])) continue
        if (lane >= 0 || start) {
          const rows = this.links[row]?.connections.get(table.ids[k])
          let available = 0
          if (!rows) available = (1 << this.links[k].road.lanes) - 1
          else if (lane >= 0) available = rows[lane]
          else for (const lanes of rows) available |= lanes
          if (!available) continue
          if (start) {
            for (let bits = available; bits; bits &= bits - 1) {
              const state = start + 31 - Math.clz32(bits & -bits)
              if (cost < q.cost[state]) q.offer(state, cost, this.bound(k), parent)
            }
            continue
          }
        }
        q.offer(k, cost, this.bound(k), parent)
      }
      if (!q.size) return
      parent = q.pop()
      row = this.stateEdge[parent]
      lane = this.shortStart[row] ? parent - this.shortStart[row] : -1
      if (last ? table.ids[row] === last : table.destinations[row] === target) {
        const path: number[] = []
        for (let k = parent; k >= 0; k = q.parent[k]) path.push(table.ids[this.stateEdge[k]])
        return path.reverse()
      }
    }
  }
}
