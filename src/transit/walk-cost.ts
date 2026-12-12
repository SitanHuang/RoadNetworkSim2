import { speed } from '../walk/network.ts'
import type { Mode } from './model.ts'

export const choiceScale = 270

// Rounded upper-tail distances from Montréal. See docs/transit.md for the
// distinction between measured walks and the assumed extra effort.
const reference = { bus: 500, metro: 875, rail: 1250 }

function excess(metres: number, mode: Mode) {
  return Math.max(0, metres / reference[mode] - 1)
}

// Relative transit odds at equal time cost, also used for venue supply.
export function distanceFactor(metres: number, mode: Mode) {
  return 2 ** -(excess(metres, mode) ** 2)
}

// Apply the penalty in utility only. The traveller still reaches the
// platform in time for the same departure.
export function accessCost(seconds: number, mode: Mode, weight = 1.7) {
  const extra = choiceScale * Math.LN2 * excess(seconds * speed, mode) ** 2
  return weight * (seconds + extra / 1.7)
}
