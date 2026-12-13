import type { Point } from '../core/model.ts'
import { OpenSet } from '../core/search.ts'

// Compile the sidewalk graph once per network revision. Each vertex owns
// a contiguous range of links in the order in which they were connected.
export class WalkSearch {
  readonly open: OpenSet
  private readonly first: Int32Array
  private readonly neighbour: Int32Array
  private readonly metres: Float64Array
  private readonly x: Float64Array
  private readonly y: Float64Array
  private readonly exit: Float64Array

  constructor(nodes: { p: Point }[], links: number[][]) {
    const n = nodes.length
    const count = links.reduce((total, row) => total + row.length, 0)
    this.open = new OpenSet(n)
    this.first = new Int32Array(n + 1)
    this.neighbour = new Int32Array(count)
    this.metres = new Float64Array(count)
    this.x = new Float64Array(n)
    this.y = new Float64Array(n)
    this.exit = new Float64Array(n).fill(Infinity)
    let index = 0
    for (let id = 0; id < n; id++) {
      const { x, y } = nodes[id].p
      this.x[id] = x
      this.y[id] = y
      this.first[id] = index
      for (const to of links[id]) {
        this.neighbour[index] = to
        const p = nodes[to].p
        this.metres[index++] = Math.hypot(p.x - x, p.y - y)
      }
    }
    this.first[n] = index
  }

  // Only the A* estimate uses the cheaper square root. The original link
  // lengths determine the reported distance and the walking budget.
  private estimate(id: number, goal: Point) {
    const dx = this.x[id] - goal.x
    const dy = this.y[id] - goal.y
    return Math.sqrt(dx * dx + dy * dy)
  }

  // Initial costs from the origin have already been offered to the heap.
  // Preserve a direct route on the same link if there is a tie.
  find(goal: Point, targets: ReadonlyMap<number, { cost: number }>, best: number, direct: boolean) {
    const { open, exit, first, neighbour, metres } = this
    for (const [id, target] of targets) exit[id] = target.cost
    let end = -1
    while (open.size) {
      const id = open.pop()
      const cost = open.cost[id]
      // Allow for rounding in the estimate alone. A diagonal can be a few
      // ulps longer than the sum of its links at the walking limit.
      if (cost + this.estimate(id, goal) > best + 1e-9) break
      const result = cost + exit[id]
      if (result < best || (result === best && !direct && exit[id] !== Infinity)) {
        best = result
        end = id
      }
      for (let i = first[id]; i < first[id + 1]; i++) {
        const to = neighbour[i]
        const next = cost + metres[i]
        if (next < open.cost[to] && next <= best) open.offer(to, next, this.estimate(to, goal), id)
      }
    }
    for (const id of targets.keys()) exit[id] = Infinity
    return end
  }

  catchment(limit: number) {
    const { open, first, neighbour, metres } = this
    const distances = new Map<number, number>()
    while (open.size) {
      const id = open.pop()
      const cost = open.cost[id]
      distances.set(id, cost)
      for (let i = first[id]; i < first[id + 1]; i++) {
        const to = neighbour[i]
        const next = cost + metres[i]
        if (next <= limit && next < open.cost[to]) open.offer(to, next, 0, id)
      }
    }
    return distances
  }
}
