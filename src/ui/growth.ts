import { developmentBalance } from '../economy/markets.ts'
import { densityPlan } from '../city/density.ts'
import { growthTarget, phaseSeconds, projectedChange } from '../city/development.ts'
import type { Game } from '../city/game.ts'
import type { Zone } from '../core/model.ts'
import { demandDisplay } from './demand-strip.ts'
import { num, row } from './html.ts'

export function signed(n: number) {
  if (Math.abs(n) < 0.01) return '0'
  return (n > 0 ? '+' : '−') + (Math.abs(n) < 0.5 ? '&lt;1' : num(Math.abs(n)))
}

export function growthPanel(game: Game, zone: Zone) {
  const { policy } = game
  const labour = developmentBalance(game, demandDisplay(game)?.study)
  const reach = game.access.get(zone.id)
  const zoning = densityPlan(game.city, zone)
  const bid = game.land.readings.get(zone.id)?.bid
  const plan = growthTarget(zone, policy, labour, reach, zoning, bid)
  if (!plan) return ''
  if (plan.status === 'held') return row('Development', 'Held by district')
  if (policy.mode === 'fixed' || !policy.pace)
    return row('Development', policy.mode === 'fixed' ? 'Held' : 'Paused at 0×')

  const jobs = zone.use === 'housing' ? 'Jobs' : 'Workers'
  const progress = Math.floor(((zone.construction ?? 0) * 100) / phaseSeconds)
  const status = {
    abandoned: 'Vacant · needs 50% demand',
    restoring: progress + '% reopened',
    competition: 'Competing locations',
    market: 'Weak sector demand',
    locked: 'Locked',
    disabled: policy.mode === 'planned' ? 'Planned growth' : 'Off',
    paused: 'Paused',
    debt: 'In debt',
    access: 'Needs 80% access',
    balance: jobs + ' limit demand',
    occupancy: 'Needs 80% occupancy',
    ceiling: 'At density limit',
    building: progress + '% built',
  }
  const change = projectedChange(zone, policy, labour, reach, zoning, bid)
  const losses = [
    ['Access', plan.accessLoss],
    [jobs, plan.balanceLoss],
    ['Location', plan.locationLoss],
    ['Market', plan.marketLoss],
    ['Debt', plan.budgetLoss],
  ] as const
  const limits = losses
    .filter(([, n]) => Math.abs(n) >= 0.5)
    .map(([label, n]) => label + ' ' + signed(-n))
    .join(' · ')
  const showLimit = ['building', 'occupancy', 'balance'].includes(plan.status)
  const ceiling = showLimit ? ' · max ' + num(plan.limit) : ''
  return (
    '<h3 class="journey">Development</h3>' +
    row('Occupancy target', num(plan.target) + ' / ' + num(zone.capacity)) +
    row(
      'Next hour',
      `<span title="Projected with current access, employment and budget">${signed(change)}</span>`,
    ) +
    (limits ? row('Constraints', limits) : '') +
    row('Construction', status[plan.status] + ceiling)
  )
}
