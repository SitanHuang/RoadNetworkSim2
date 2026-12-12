import type { Wave } from './calendar.ts'

export type ReleaseGroups = 1 | 2 | 3
const spacing = 20 * 60
const baseDuration = 60 * 60

export function releaseMinutes(groups: ReleaseGroups) {
  return (baseDuration + spacing * (groups - 1)) / 60
}

type Timing = Pick<Wave, 'outbound' | 'start' | 'duration' | 'groups'>

// Late arrivals follow a beta(3,2) profile. Departures follow beta(2,4).
// Each additional group has the same distribution after its extra stay.
function cumulative(wave: Timing, time: number) {
  const groups = wave.groups ?? 1
  const duration = groups === 1 ? wave.duration : baseDuration
  let sum = 0
  for (let i = 0; i < groups; i++) {
    const x = Math.max(0, Math.min(1, (time - wave.start - i * spacing) / duration))
    sum += wave.outbound ? 1 - (1 - x) ** 4 * (1 + 4 * x) : x ** 3 * (4 - 3 * x)
  }
  return sum / groups
}

export function fraction(wave: Timing, time: number, dt: number) {
  return cumulative(wave, time + dt) - cumulative(wave, time)
}

// Overlapping groups can peak between their individual maxima. Measure
// the busiest second once for each pattern, independent of attendance.
function combinedPeak(groups: ReleaseGroups) {
  const profile = { groups, start: 0, outbound: true, duration: releaseMinutes(groups) * 60 }
  let peak = 0,
    offset = 0
  for (let second = 0; second < profile.duration; second++) {
    const mass = fraction(profile, second, 1)
    if (mass > peak) {
      peak = mass
      offset = second
    }
  }
  return { offset, peak }
}

const peaks = new Map<ReleaseGroups, ReturnType<typeof combinedPeak>>()

export function peakRate(wave: Timing & Pick<Wave, 'volume'>) {
  const { groups, volume, start, duration, outbound } = wave
  if (!groups || groups === 1)
    return {
      time: start + duration * (outbound ? 0.25 : 2 / 3),
      rate: ((volume * 3600) / duration) * (outbound ? 2.109375 : 16 / 9),
    }
  const result = peaks.get(groups) ?? combinedPeak(groups)
  peaks.set(groups, result)
  return { time: start + result.offset, rate: result.peak * volume * 3600 }
}
