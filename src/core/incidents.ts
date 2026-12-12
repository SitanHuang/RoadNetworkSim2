export interface Incident {
  id: number
  edge: number
  x: number
  lane: number
  start: number
  end: number
  kind: 'Crash' | 'Works'
  cause: string
  vehicle?: number
}

export interface IncidentLog {
  next: number
  active: Incident[]
  past: Incident[]
  exposure: number
}

export const baseline = 6_180_241 / (3_294_031 * 1e6 * 1609.344)

// The national distance rate sets the order of magnitude. Local multipliers
// are scenario parameters, since crash records do not identify IDM states.
export function risk(
  speed: number,
  limit: number,
  radius: number,
  ramp: boolean,
  crossing: boolean,
  braking: number,
  ttc: number,
  rain: number,
) {
  const lateral = (speed * speed) / (9.81 * radius)
  const bend = Math.max(0, lateral - 0.08)
  const excess = Math.max(0, speed / limit - 1)
  return (
    (1 +
      6 * bend +
      12 * excess +
      Number(ramp) +
      Number(crossing) * 1.5 +
      Math.max(0, braking - 3) * 2 +
      (ttc < 1.5 ? 10 : 0)) *
    (1 + 0.8 * rain)
  )
}

export function cause(
  speed: number,
  limit: number,
  radius: number,
  ramp: boolean,
  crossing: boolean,
  braking: number,
  ttc: number,
) {
  if (ttc < 1.5) return 'Short following gap'
  if (braking > 3) return 'Hard braking'
  if (speed * speed > radius * 1.2) return 'Tight bend'
  if (speed > limit) return 'Excess speed'
  if (ramp) return 'Ramp merge'
  if (crossing) return 'Junction approach'
  return 'On road'
}
