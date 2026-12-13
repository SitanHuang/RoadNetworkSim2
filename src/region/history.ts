import type { TransitState } from '../transit/model.ts'
import type { MarketFlow, MarketReport } from './model.ts'

function empty(since: number): MarketReport {
  return { since, requests: 0, full: 0, unavailable: 0, links: {} }
}

export function flow(report: MarketReport, id: number): MarketFlow {
  return (report.links[id] ??= { inbound: 0, outbound: 0, transit: 0, completed: 0, cost: 0 })
}

const hour = (t: number) => Math.floor(t / 3600)

export function current(state: TransitState, id: number, time: number) {
  const history = (state.markets ??= {})
  const entries = (history[id] ??= [])
  const last = entries.at(-1)
  if (last && hour(last.since) === hour(time)) return last
  while (entries.length && hour(entries[0].since) <= hour(time) - 24) entries.shift()
  const item = empty(time)
  entries.push(item)
  return item
}

export function booked(
  state: TransitState,
  market: number,
  link: number,
  inbound: boolean,
  time: number,
) {
  let seats = 0
  for (const item of state.markets?.[market] ?? []) {
    if (Math.floor(time / 86400) !== Math.floor(item.since / 86400)) continue
    seats += item.links[link]?.[inbound ? 'inbound' : 'outbound'] ?? 0
  }
  return seats
}

export function completeMarket(
  state: TransitState,
  trip: { market?: number; marketLink?: number },
  time: number,
) {
  if (trip.market && trip.marketLink)
    flow(current(state, trip.market, time), trip.marketLink).completed++
}

export function marketReports(state: TransitState) {
  if (!state.markets) return
  const totals: Record<number, MarketReport> = {}
  for (const [id, entries] of Object.entries(state.markets)) {
    for (const item of entries) {
      if (hour(item.since) <= hour(state.now) - 24) continue
      const total = (totals[+id] ??= empty(item.since))
      total.requests += item.requests
      total.unavailable += item.unavailable
      total.full += item.full
      for (const [link, sample] of Object.entries(item.links)) {
        const sum = flow(total, +link)
        sum.inbound += sample.inbound
        sum.outbound += sample.outbound
        sum.transit += sample.transit
        sum.cost += sample.cost
        sum.completed += sample.completed
      }
    }
  }
  return totals
}
