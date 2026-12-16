import type { City, Zone } from '../core/model.ts'
import { area } from '../core/geometry.ts'
import { placesPerHectare } from '../city/density.ts'
import {
  direct,
  purchases,
  reference,
  workplaces,
  type Payroll,
  type Workplace,
} from './accounts.ts'

// Anchor omitted final buyers and inherited specialisation at scenario opening.
// New streets can extend the serviced area. Repeated construction on the same
// footprint cannot continually raise the pool of outside buyers.
export function residentialLand(zone: Zone) {
  return (area(zone.polygon) * placesPerHectare('housing', 'medium')) / 10000
}

export function openingBase(city: City) {
  let residents = 0
  const land: Record<number, number> = {}
  const jobs: Payroll = { retail: 0, office: 0, industry: 0 }
  for (const zone of city.zones) {
    if (zone.use === 'housing') {
      residents += zone.occupied
      land[zone.id] = residentialLand(zone)
    } else if (zone.use === 'retail' || zone.use === 'office' || zone.use === 'industry')
      jobs[zone.use] += zone.occupied
  }
  const established = { ...jobs }
  for (const use of workplaces) {
    const row = direct[use]
    const supported = residents * (row.households + row.other + row.exports) + purchases(use, jobs)
    established[use] = Math.max(0, jobs[use] - supported)
  }
  const omittedRate =
    reference.employmentRate -
    (reference.jobs.retail + reference.jobs.office + reference.jobs.industry) / reference.population
  // Some scenarios include government and service employment in office zones.
  const unrepresented = Math.min(
    omittedRate * residents,
    Math.max(0, residents * reference.employmentRate - jobs.retail - jobs.office - jobs.industry),
  )
  return { land, residents, established, unrepresented, omittedRate }
}

export type MarketBase = ReturnType<typeof openingBase>

// Binary location choice against an outside site of unit weight. Access is
// discounted travel utility. Land values are indexed to a city mean of 100.
export function locationShare(access: number, productivity: number, value: number) {
  const odds = (access / 0.8) ** 2 * productivity ** 2 * Math.exp((100 - value) / 200)
  return odds / (1 + odds)
}

export function investment(use: Workplace, base: MarketBase, marketSize: number, share: number) {
  const row = direct[use]
  const other = marketSize * row.other
  const contestable = marketSize * row.exports + base.established[use]
  // Half the non-household final demand is mobile. At the reference site
  // half of the regional investment pool is won by local employers.
  const fixed = other * 0.5
  const pool = 2 * (contestable + other * 0.5)
  return { fixed, pool, won: pool * share }
}
