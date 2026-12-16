import tables from './us-2023.json' with { type: 'json' }

export const workplaces = ['retail', 'office', 'industry'] as const
export type Workplace = (typeof workplaces)[number]
export type Payroll = Record<Workplace, number>

// NIPA 6.4D domestic payroll, population and Census household count, all in thousands.
// The three modelled uses cover only part of domestic payroll employment.
export const reference = {
  ...tables,
  employmentRate: 161446 / tables.population,
  headship: 131434 / tables.population,
}
export const direct = reference.direct

// Each column describes purchases by one occupied job in the buying industry.
// Purchases within a sector count once, alongside inter-industry purchases.
export function purchases(seller: Workplace, jobs: Payroll) {
  const row = direct[seller]
  return row.retail * jobs.retail + row.office * jobs.office + row.industry * jobs.industry
}
