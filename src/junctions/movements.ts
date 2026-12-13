import type { Edge } from '../core/routes.ts'
import { minimumGreen } from './actuated.ts'
import { clearance } from './control.ts'

export function turn(a: Edge, b: Edge) {
  if (a.road === b.road) return 'u-turn'
  const d = b.start - a.end
  if (Math.cos(d) > 0.75) return 'straight'
  return Math.sin(d) > 0 ? 'right' : 'left'
}

export function rightOnRed(edge: Edge, exit: Edge) {
  return (
    edge.control === 'signal' &&
    !edge.to.noRightOnRed?.includes(edge.road.id) &&
    turn(edge, exit) === 'right' &&
    edge.next.includes(exit)
  )
}

export function redDuration(edge: Edge) {
  const { cycle, split, actuated } = edge.to
  if (actuated) return (edge.primary ? actuated.cross : actuated.main) + 2 * clearance
  return cycle * (edge.primary ? 1 - split : split) + clearance + (edge.greenDelay ?? 0)
}

const stopAllowance = 5

export function controlWait(edge: Edge) {
  if (edge.control === 'stop') return stopAllowance
  if (edge.control === 'priority' && !edge.primary) return 3
  if (edge.control !== 'signal') return 0
  // With uniformly distributed arrivals, R / C of drivers see red and
  // those drivers have R / 2 seconds left to wait on average.
  // For detectors, start with alternating minimum greens. Measured
  // approach delay accounts for longer holds under sustained traffic.
  if (edge.to.actuated) {
    const red = minimumGreen + 2 * clearance
    return (red * red) / (4 * (minimumGreen + clearance))
  }
  const red = redDuration(edge)
  return (red * red) / (2 * edge.to.cycle)
}

// Only arrivals during red need to stop. Use the same initial cycle
// estimate as controlWait for a detector-controlled junction.
export function redTurnWait(edge: Edge) {
  const share = edge.to.actuated
    ? (minimumGreen + 2 * clearance) / (2 * (minimumGreen + clearance))
    : redDuration(edge) / edge.to.cycle
  return stopAllowance * share
}

const turnSeconds = { straight: 0, right: 2, left: 5, 'u-turn': 8 }

export function penalty(a: Edge, b: Edge) {
  const movement = turn(a, b)
  const wait = rightOnRed(a, b) ? redTurnWait(a) : a.controlWait
  return wait + turnSeconds[movement]
}
