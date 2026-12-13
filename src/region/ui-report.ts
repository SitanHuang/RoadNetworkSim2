import { clock, esc, num } from '../ui/html.ts'
import type { Market, MarketFlow, MarketLink, MarketReport } from './model.ts'

function stamp(t: number, seconds: boolean) {
  const suffix = seconds ? ':' + String(Math.floor(t) % 60).padStart(2, '0') : ''
  return 'Day ' + (Math.floor(t / 86400) + 1) + ' ' + clock(t) + suffix
}

function row(name: string, total: number, flow?: MarketFlow) {
  const count = flow ? flow.inbound + flow.outbound : 0
  const share = total ? (count * 100) / total : 0
  return `<tr>
    <td title="${esc(name)}">${esc(name)}</td>
    <td>${num(flow?.inbound ?? 0)}</td><td>${num(flow?.outbound ?? 0)}</td>
    <td><span class="region-share"><span style="width:${share}%"></span></span>${total ? num(share) + '%' : '—'}</td>
    <td>${num(flow?.transit ?? 0)}</td><td>${num(flow?.completed ?? 0)}</td>
    <td>${flow && count ? (flow.cost / 60 / count).toFixed(1) : '—'}</td>
  </tr>`
}

export function demandReport(
  market: Market,
  report: MarketReport | undefined,
  time: number,
  label: (link: MarketLink) => string | undefined,
) {
  const links = report?.links ?? {}
  const assigned = Object.values(links).reduce((sum, flow) => sum + flow.inbound + flow.outbound, 0)
  const names = new Map(
    market.links.map((link) => [link.id, label(link) ?? 'Unavailable · #' + link.id]),
  )
  for (const id of Object.keys(links).map(Number))
    if (!names.has(id)) names.set(id, 'Removed link #' + id)
  const rows = Array.from(names, ([id, name]) => row(name, assigned, links[id])).join('')
  const brief = !!report && time - report.since < 60
  const period = report
    ? stamp(report.since, brief) + ' – ' + stamp(time, brief)
    : 'Awaiting requests'
  return `<div class="row"><strong>Trips · current and previous 23 clock hours</strong><span>${period}</span></div>
    <div class="region-summary">
      <span>Requests <b>${num(report?.requests ?? 0)}</b></span>
      <span>Assigned <b>${num(assigned)}</b></span>
      <span>No route <b>${num(report?.unavailable ?? 0)}</b></span>
      <span>No seats <b>${num(report?.full ?? 0)}</b></span>
    </div>
    ${
      rows
        ? `<table class="region-flows" aria-label="Assigned trips by connection"><thead><tr><th>Connection</th><th>Into city</th><th>Out</th><th>Share</th><th>Transit</th><th>Completed</th><th>Cost min</th></tr></thead><tbody>${rows}</tbody></table>
    <p>Shares include return trips and are based on assignments. Transit includes any trip with a transit leg. Cost is the mean generalised time including outside minutes. Completions are counted on arrival.</p>`
        : ''
    }`
}
