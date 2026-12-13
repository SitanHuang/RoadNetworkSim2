import { distance } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import type { Edge } from '../core/routes.ts'
import type { TransitSystem } from '../transit/system.ts'
import { walkEnd } from '../transit/walking.ts'
import { speed, type WalkNetwork } from '../walk/network.ts'
import type { Walking } from '../walk/system.ts'

type Passage = { arm: number; start: number; end: number }

function key(a: Point, b: Point) {
  return [a.x, a.y, b.x, b.y].join('/')
}

// The signed arm is the road edge arriving at the crossing. Both sides
// of a one-way street have sidewalks, even without a reverse road edge.
export class Crosswalks {
  private foot?: WalkNetwork
  private arms = new Map<string, number>()
  private paths = new WeakMap<Point[], Passage[]>()
  private occupied = new Set<number>()
  private sampled = -1

  private index(foot: WalkNetwork) {
    this.foot = foot
    this.arms.clear()
    this.paths = new WeakMap()
    for (const { a, b, arm } of foot.crossings) {
      this.arms.set(key(a, b), arm)
      this.arms.set(key(b, a), arm)
    }
  }

  private passages(path: Point[]) {
    const cached = this.paths.get(path)
    if (cached) return cached
    const passages: Passage[] = []
    let elapsed = 0
    for (let i = path.length - 1; i > 0; i--) {
      const a = path[i],
        b = path[i - 1]
      const arm = this.arms.get(key(a, b))
      const duration = distance(a, b) / speed
      if (arm) passages.push({ arm, start: elapsed + duration, end: elapsed })
      elapsed += duration
    }
    this.paths.set(path, passages)
    return passages
  }

  private observe(path: Point[], remaining: number) {
    if (remaining < 0) return
    for (const { arm, start, end } of this.passages(path)) {
      if (remaining >= end && remaining <= start + 1) this.occupied.add(arm)
    }
  }

  conflict(from: Edge, to: Edge, now: number, walk: Walking, transit: TransitSystem) {
    const foot = transit.network.foot
    if (this.sampled !== now || this.foot !== foot) {
      this.sampled = now
      if (this.foot !== foot) this.index(foot)
      this.occupied.clear()
      for (const w of walk.walkers) this.observe(w.points, w.start + w.seconds - now)
      for (const r of transit.state.walking)
        if (r.footpath) this.observe(r.footpath, walkEnd(r) - now)
      for (const queue of Object.values(transit.state.queues)) {
        for (const r of queue)
          if (r.footpath && r.ready > now) this.observe(r.footpath, r.ready - now)
      }
    }
    return this.occupied.has(from.id) || this.occupied.has(-to.id)
  }
}
