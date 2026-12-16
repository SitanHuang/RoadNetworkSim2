import type { Game } from '../city/game.ts'
import { uses } from '../core/model.ts'
import { marketStudy, sectors, type MarketStudy, type SectorUse } from '../economy/markets.ts'
import { btn, num } from './html.ts'

export const labels = { housing: 'Homes', retail: 'Shops', office: 'Offices', industry: 'Industry' }
export const unit = (use: SectorUse) => (use === 'housing' ? 'residents' : 'jobs')
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
})

// Use the survey already received from the simulation worker. Reading access
// while a revision is pending would run routing on the display thread.
const cache = new WeakMap<Game, { stamp: string; study: MarketStudy; strip: string }>()
export function demandDisplay(game: Game) {
  if (game.land.at < 0) return
  const { policy } = game
  const stamp = [
    game.revision,
    game.land.at,
    game.land.market,
    game.development.at(-1)!.time,
    policy.mode,
    policy.pace,
    policy.economy,
    policy.competition,
    policy.localMarkets,
    policy.housingCost,
    policy.investmentScale,
    policy.market,
  ].join('/')
  const previous = cache.get(game)
  if (previous?.stamp === stamp) return previous
  const study = marketStudy(game)
  const first = game.development[game.development.findLastIndex((s) => !s.gap) + 1]
  const latest = game.development.at(-1)!
  const legend =
    '<div class="sector-key"><b>Demand gap</b><span>− surplus</span><span>+ shortage</span></div>'
  const strip =
    legend +
    sectors
      .map((use) => {
        const { capacity, expected, gap } = study.rows[use]
        const difference = Math.round(gap)
        const width = (50 * Math.abs(difference)) / Math.max(1, expected, capacity)
        const label =
          difference === 0
            ? 'Balanced'
            : (difference > 0 ? 'Shortage of ' : 'Surplus of ') +
              num(Math.abs(difference)) +
              ' places'
        const trend =
          first?.gap && latest.gap && latest.time > first.time
            ? '\nGap change over ' +
              Math.round((latest.time - first.time) / 60) +
              ' min · ' +
              compact.format(latest.gap[use] - first.gap[use])
            : ''
        const title =
          uses[use] +
          ' · ' +
          label +
          '\nDemand ' +
          num(expected) +
          ' · Built ' +
          num(capacity) +
          ' · ' +
          unit(use) +
          trend +
          '\nOpen demand and site suitability'
        return btn(
          'sector-demand/' + use,
          `<span>${labels[use]}</span><b>${compact.format(difference)}</b><i><em style="width:${width.toFixed(1)}%"></em></i>`,
          difference > 0 ? 'shortage' : 'surplus',
          title,
        )
      })
      .join('')
  const result = { stamp, study, strip }
  cache.set(game, result)
  return result
}
