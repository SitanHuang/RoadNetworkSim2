import type { Junction } from '../core/model.ts'
import type { Edge } from '../core/routes.ts'
import type { Car, Traffic } from '../core/driving.ts'

export function applyRules(edge: Edge) {
  if (edge.control !== 'priority') return
  const rule = edge.to.rules?.[edge.road.id]
  if (rule) {
    edge.primary = rule === 'priority'
    if (rule === 'stop') edge.control = 'stop'
  }
}

export const clearance = 3

export function signalState(node: Junction, time: number) {
  const { cycle, offset, split } = node
  const phase = (time + offset) % cycle
  const boundary = cycle * split
  const change = phase < boundary ? boundary : cycle
  const clearing = phase >= change - clearance
  const active: 'clear' | 'main' | 'cross' = clearing
    ? 'clear'
    : phase < boundary
      ? 'main'
      : 'cross'
  return { phase, boundary, active, remaining: change - phase - (clearing ? 0 : clearance) }
}

// A vehicle may be several short arcs away while still within the critical
// headway. Follow the ring upstream and exclude drivers taking earlier exits.
export function canJoinRing(
  car: Car,
  edge: Edge,
  incoming: Map<number, Edge[]>,
  traffic: Map<number, Traffic>,
) {
  const group = edge.road.roundabout
  let node = edge.to.id
  let separation = 0,
    steps = 0,
    finalArc = 0,
    critical = 0
  do {
    const arc = incoming
      .get(node)!
      .find((e) => e.road.roundabout === group && e.road.kind !== 'ramp')
    if (!arc) break
    if (!steps) {
      finalArc = arc.id
      const mean =
        arc.road.lanes === 1 ? 4.7 : edge.road.lanes === 1 ? 5.2 : car.lane === 0 ? 5.5 : 4.9
      critical = mean + (car.gap - 1.35) * 1.3
    }
    separation += arc.length
    for (const lane of traffic.get(arc.id)!.lanes) {
      for (const driver of lane) {
        if (driver.path[steps] !== finalArc) continue
        const gap = separation - driver.x
        if (gap < 6 || gap < driver.speed * critical) return false
      }
    }
    steps++
    node = arc.from.id
  } while (node !== edge.to.id && separation < 100)
  return true
}
