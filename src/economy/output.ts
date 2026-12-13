import type { Zone } from '../core/model.ts'
import { business } from './enterprise.ts'

// One worker-day is the value added by one filled job at reference productivity.
// Regional orders are part of this output.
export function valueAdded(zone: Zone) {
  const firm = business(zone)
  if (firm) return zone.occupied * firm.productivity
}

export function outputSummary(zones: Zone[]) {
  let jobs = 0,
    output = 0
  for (const zone of zones) {
    const added = valueAdded(zone)
    if (added === undefined) continue
    jobs += zone.occupied
    output += added
  }
  return { jobs, output, productivity: jobs ? output / jobs : undefined }
}
