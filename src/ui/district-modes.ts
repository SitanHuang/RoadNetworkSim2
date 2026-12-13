import { entryBreakdown } from './roads/entry-report.ts'
import type { Game } from '../city/game.ts'
import { clock, tabs } from './html.ts'
import { modeTable } from './mode-table.ts'
import type { Selection } from './view.ts'

export function districtId(game: Game, hit?: Selection) {
  if (hit?.type === 'zone') return hit.id
  if (hit?.type === 'node' && game.sim.graph.nodes.get(hit.id)?.gateway) return -hit.id
}

export function districtModesPanel(game: Game, id: number, minutes: number) {
  const controls = tabs(
    'district-window',
    { 0: 'Now', 15: '15m', 30: '30m', 60: '1h', 180: '3h', 360: '6h', 720: '12h', 1440: '24h' },
    String(minutes),
  )
  const history = minutes ? game.sim.districtTrips.totals(id, minutes) : undefined
  const live = game.journeysByEndpoint?.get(id) ?? game.activeJourneys
  const data = history ?? (live?.id === id ? live : undefined)
  const title = history ? 'Completed journeys' : 'Journeys in progress'
  const header = `<h3>${title}</h3>${controls}`
  if (!data) return header + '<p>Reading active journeys…</p>'
  if (history && history.until === history.since)
    return header + '<p>Counts start at the next minute.</p>'
  const { inbound, outbound } = data
  const columns =
    id < 0
      ? [
          { title: 'Into city', counts: outbound },
          { title: 'Out of city', counts: inbound },
        ]
      : [
          { title: 'Inbound', counts: inbound },
          { title: 'Outbound', counts: outbound },
        ]
  const note = history
    ? `Totals over ${+((history.until - history.since) / 60).toFixed(1)} min through ${clock(history.until)}. A trip counts at both ends in the minute it arrives.`
    : 'Includes trips awaiting road access and passengers walking or waiting for a connection.'
  return (
    header +
    modeTable(columns) +
    `<p>${note} Mixed covers park &amp; ride and trips that combine transit modes.</p>` +
    (minutes ? entryBreakdown(game, minutes, { origin: id }) : '')
  )
}
