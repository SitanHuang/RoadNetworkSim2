import type { City, Zone } from '../core/model.ts'
import type { Trip } from '../core/demand.ts'
import { releaseMinutes } from '../events/profile.ts'

export type ChoiceMode = 'walk' | 'car' | 'taxi' | 'transit' | 'parkRide' | 'unserved'

const defaults = {
  availability: 85,
  taxiAccess: 15,
  taxiMinutes: 12,
  parkingRate: 40,
  parkingFee: 0,
  valueOfTime: 20,
  reliability: 1,
}

export type MobilitySettings = Partial<typeof defaults>

export function settings(city: City) {
  return { ...defaults, ...city.mobility }
}

export function availability(city: City, home: Zone) {
  return (
    (home.use === 'housing' ? home.carAvailability : undefined) ??
    city.mobility?.availability ??
    defaults.availability
  )
}

export function feeSeconds(city: City, zone: Zone) {
  if (!city.mobility || zone.use === 'housing') return 0
  const fee = zone.parkingFee ?? city.mobility.parkingFee ?? defaults.parkingFee
  return (3600 * fee) / (city.mobility.valueOfTime ?? defaults.valueOfTime)
}

const stayHours: Record<string, number> = {
  Work: 9,
  Shift: 8,
  School: 7,
  Match: 3,
  Event: 3,
  Flight: 12,
}

export function parkedUntil(trip: Pick<Trip, 'purpose' | 'fixture'>, arrival: number) {
  const end = arrival + 3600 * (stayHours[trip.purpose] ?? 2)
  return trip.fixture ? Math.max(end, trip.fixture.whistle + releaseMinutes(3) * 60) : end
}
