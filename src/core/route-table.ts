import { congestion } from './travel-time.ts'
import type { Edge, Graph } from './routes.ts'

// Each approach occupies a row of legal turns. A trip without an approach
// starts in a junction row where every departure has zero turn penalty.
// Keep the graph's iteration order so equal-cost paths retain their tie order.
export class RouteTable {
  readonly origins = new Map<number, number>()
  readonly offsets: Uint32Array
  readonly exits: Uint32Array
  readonly penalties: Float64Array
  readonly ids: Float64Array
  readonly destinations: Float64Array
  readonly forbidden: Uint32Array
  readonly disruptions: Float64Array
  readonly weights: Float64Array[]

  constructor(links: Edge[], outgoing: Graph['outgoing']) {
    const n = links.length
    const turns = links.reduce((sum, edge) => sum + edge.next.length, 0)
    this.offsets = new Uint32Array(n + outgoing.size + 1)
    this.exits = new Uint32Array(turns + n)
    this.penalties = new Float64Array(turns + n)
    this.ids = new Float64Array(n)
    this.destinations = new Float64Array(n)
    this.forbidden = new Uint32Array(n)
    this.disruptions = new Float64Array(n)
    this.weights = [new Float64Array(n), new Float64Array(n), new Float64Array(n)]

    let cursor = 0
    for (const edge of links) {
      this.ids[edge.index] = edge.id
      this.destinations[edge.index] = edge.to.id
      this.offsets[edge.index] = cursor
      for (let i = 0; i < edge.next.length; i++) {
        this.exits[cursor] = edge.next[i].index
        this.penalties[cursor++] = edge.penalty[i]
      }
    }
    let row = n
    for (const [node, exits] of outgoing) {
      this.origins.set(node, row)
      this.offsets[row++] = cursor
      for (const exit of exits) this.exits[cursor++] = exit.index
    }
    this.offsets[row] = cursor
  }

  // Delay and access rules stay fixed between graph refreshes. Perceived
  // travel time still varies by driver, and incidents add a separate cost.
  update(links: Edge[]) {
    const [normal, avoidStreets, lowDelayWeight] = this.weights
    for (const edge of links) {
      const k = edge.index
      this.forbidden[k] = edge.forbidden
      this.disruptions[k] = edge.disruption
      const delay = congestion(edge)
      normal[k] = edge.seconds + delay
      avoidStreets[k] = edge.seconds * (edge.road.kind === 'street' ? 1.35 : 1) + delay * 1.3
      lowDelayWeight[k] = edge.seconds + delay * 0.4
    }
  }
}
