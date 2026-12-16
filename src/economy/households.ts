import { reference } from './accounts.ts'

export type HouseholdState = {
  headship: number
  formed: number
  migration: number
}
type HousingMarket = {
  residents: number
  capacity: number
  jobs: number
  access: number
  cost: number
}

const normalVacancy = 0.066
export const referenceBurden = 31

// Housing capacity is in residents. Keep the number of households separate
// so that residents sharing a home need not leave the city to reduce costs.
export function households(market: HousingMarket, state?: HouseholdState) {
  const { residents, capacity, jobs, access, cost } = market
  const headship = state?.headship ?? reference.headship
  const count = residents * headship
  const dwellings = capacity * reference.headship
  const vacancy = dwellings ? 1 - count / dwellings : normalVacancy
  const tightness = Math.tanh((normalVacancy - vacancy) / 0.16)
  const burden = cost * Math.exp(0.28 * tightness)
  const relativeCost = burden / referenceBurden
  const headshipTarget = reference.headship * relativeCost ** -0.18
  // Most spending varies with people. Shared purchases vary with households.
  const consumers = 0.75 * residents + (0.25 * count) / reference.headship
  const attraction = (0.75 + 0.3 * access) * relativeCost ** -0.42
  const residentsPerJob = attraction / reference.employmentRate
  return {
    count,
    consumers,
    burden,
    headship,
    headshipTarget,
    attraction,
    residentsPerJob,
    target: jobs * residentsPerJob,
  }
}

export function advanceHouseholds(
  market: ReturnType<typeof households>,
  before: number,
  after: number,
  seconds: number,
): HouseholdState {
  const fraction = -Math.expm1(-seconds / (2 * 86400))
  const headship = market.headship + (market.headshipTarget - market.headship) * fraction
  return { headship, formed: before * (headship - market.headship), migration: after - before }
}
