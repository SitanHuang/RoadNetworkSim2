import type { Edge } from './routes.ts'

// For a divided two-way centreline each carriageway is reached from the
// outside. A separate one-way carriageway can have a median-side ramp.
export function mergeLane(edge: Edge, exit: Edge) {
  const entering = edge.road.kind === 'ramp' && exit.road.kind === 'highway'
  const leaving = edge.road.kind === 'highway' && exit.road.kind === 'ramp'
  if (!entering && !leaving) return
  const road = entering ? exit.road : edge.road
  const side = Math.sin(exit.start - edge.end) * (entering ? -1 : 1)
  return road.oneWay && side < 0 ? 0 : road.lanes - 1
}

export function reverseRamp(edge: Edge, exit: Edge) {
  return mergeLane(edge, exit) !== undefined && Math.cos(exit.start - edge.end) < -0.01
}
