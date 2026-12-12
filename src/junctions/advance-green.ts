import type { Edge } from '../core/routes.ts'
import { minimumGreen } from './actuated.ts'
import { clearance } from './control.ts'

// Both approaches still end green together. Retain a shared interval
// after a shorter cycle or a change to the main axis.
export function maximumLead(edge: Edge) {
  const { cycle, split } = edge.to
  const seconds = edge.primary ? cycle * split : cycle - cycle * split
  // A percentage split can put a whole second just below the integer.
  return Math.max(0, Math.floor(seconds - clearance - minimumGreen + 1e-9))
}

export function applyAdvanceGreen(incoming: Edge[], road: number, seconds: number) {
  const lead = incoming.find((edge) => edge.road.id === road)
  if (!lead) return
  const delay = Math.min(seconds, maximumLead(lead))
  for (const edge of incoming) {
    if (edge !== lead && edge.primary === lead.primary) edge.greenDelay = delay
  }
}
