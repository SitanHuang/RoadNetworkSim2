import { shipments } from '../../economy/enterprise.ts'
import { placesPerHectare } from '../../city/density.ts'
import { phaseSeconds } from '../../city/development.ts'
import { area } from '../../core/geometry.ts'
import type { Zone } from '../../core/model.ts'

// Scale the original footprint from the capacity at placement. New floor
// area changes the roof treatment while the kerb and driveway stay fixed.
export function buildingProfile(zone: Zone) {
  const built = (zone.capacity * 10000) / Math.max(area(zone.polygon), 1)
  const relative = built / placesPerHectare(zone.use, 'low')
  const floors = zone.floorRatio ?? 1
  const fill = Math.min(1, zone.occupied / zone.capacity)
  return {
    loading: Math.min(1, shipments(zone) / Math.max(1, zone.capacity / 12)),
    fill,
    coverage: Math.min(1, fill * floors),
    scale: Math.min(1, 0.56 + Math.log2(1 + relative / floors) * 0.14),
    height: Math.log2(1 + relative),
    progress: (zone.construction ?? 0) / phaseSeconds,
    abandoned: !!zone.abandoned,
  }
}

export type BuildingProfile = ReturnType<typeof buildingProfile>

export function lotOccupied(profile: BuildingProfile, rank: number) {
  return rank < profile.coverage
}

export function projectLabel(profile: BuildingProfile) {
  const percent = Math.floor(100 * profile.progress)
  if (profile.abandoned) return profile.progress ? 'Restoration ' + percent + '%' : 'Abandoned'
  return profile.progress ? 'Expansion ' + percent + '%' : ''
}
