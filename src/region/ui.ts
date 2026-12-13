import { acceptsVisitors } from './demand.ts'
import type { Game } from '../city/game.ts'
import { btn, el, esc, head, icon, input, num, select } from '../ui/html.ts'
import type { Market, MarketLink } from './model.ts'
import { options, suggest } from './options.ts'
import { demandReport } from './ui-report.ts'

type Endpoint = Omit<MarketLink, 'id'>
const key = (link: Endpoint) => [link.kind, link.ref, link.stop].join('-')

function settings(market: Market) {
  return `<div class="region-settings">
    ${input('region/name', 'Market name', market.name, 'maxlength="80" required pattern=".*\\S.*" title="Name of the city or area outside the map"')}
    ${select('region/profile', 'Profile', market.profile, { commuter: 'Commuter', intercity: 'Intercity' })}
    ${input('region/inbound', 'Visitors / day', market.inbound, 'min="0" max="100000" required title="Outside residents travelling into the city"')}
    ${input('region/outbound', 'Residents / day', market.outbound, 'min="0" max="100000" required title="City residents travelling to this market"')}
  </div>
  <p>Daily demand is set before the trip multiplier. Return trips are generated separately at the same daily rate. Choose Commuter for rush hours or Intercity for travel throughout the day.</p>`
}

function connection(link: MarketLink, label?: string) {
  const name =
    label ?? `Unavailable · ${link.kind} #${link.ref}${link.stop ? ' · stop #' + link.stop : ''}`
  return `<tr>
    <td class="${label ? '' : 'bad'}" title="${esc(name)}">${esc(name)}</td>
    <td><input type="number" required min="0" max="1440" value="${link.minutes}" data-field="region/minutes/${link.id}" aria-label="${esc(name)} outside minutes" title="One-way time outside the map, including time in terminals"></td>
    <td>${link.kind === 'air' ? `<input type="number" required min="1" max="100000" value="${link.seats ?? 1200}" data-field="region/seats/${link.id}" aria-label="${esc(name)} daily seats per direction" title="Available flight seats per day in each direction">` : '—'}</td>
    <td>${btn('region/unlink/' + link.id, icon('close', 14), 'clear', 'Remove link to ' + name)}</td>
  </tr>`
}

const assignment =
  'Regional demand replaces arrivals and departures at linked gateways and automatic flights at linked airports. Through traffic continues.'
const availability =
  'Use an external road connection, an airport district or either end of a non-looping rail or metro line. Each endpoint can serve one market.'

export class RegionPanel {
  private game: Game
  private markets: Market[]
  private selected?: Market
  private endpoints: Map<string, { link: Endpoint; label: string }>
  private next = -1
  private dirty = false
  private lastReport = ''

  constructor(game: Game, id: number) {
    this.game = game
    this.markets = structuredClone(game.city.markets ?? [])
    this.selected = this.markets.find((m) => m.id === id) ?? this.markets[0]
    this.endpoints = new Map(options(game.city).map((item) => [key(item.link), item]))
  }

  shell() {
    return head('Regional markets', 'close') + '<div id="region"></div>'
  }

  mount() {
    el('region').addEventListener('input', (event) => {
      if ((event.target as HTMLInputElement).dataset.field !== 'region/link') this.changed()
    })
    this.draw()
  }

  private changed() {
    this.dirty = true
    el('region-status').textContent = 'Closing will discard unapplied changes'
    el('region').querySelector<HTMLButtonElement>('[data-action="region/apply"]')!.disabled = false
  }

  private supply(market: Market) {
    const { city, sim } = this.game
    const issues: string[] = []
    if (market.outbound && !city.zones.some((z) => z.use === 'housing' && z.occupied > 0))
      issues.push('Residents need occupied housing.')
    if (
      market.inbound &&
      !city.zones.some((z) => acceptsVisitors(market.profile, z.use) && z.occupied > 0)
    )
      issues.push(
        market.profile === 'commuter'
          ? 'Commuters need occupied offices or industry.'
          : 'Visitors need occupied offices, shops, attractions or stadiums.',
      )
    for (const link of market.links) {
      if (!link.stop) continue
      const line = sim.transit.network.lines.get(link.ref)
      if (line && (!line.enabled || sim.transit.network.issues.has(line.id)))
        issues.push(esc(line.name) + ' is out of service.')
    }
    return issues.length ? '<p class="bad">' + issues.join(' ') + '</p>' : ''
  }

  private connections(market: Market) {
    const assigned = new Set(this.markets.flatMap((m) => m.links.map(key)))
    const free = Array.from(this.endpoints).filter(([id]) => !assigned.has(id))
    const add = free.length
      ? `<div class="region-link">${select('region/link', 'Available links', free[0][0], Object.fromEntries(free.map(([id, item]) => [id, item.label])))}${btn('region/link', 'Add link')}</div>`
      : this.endpoints.size
        ? '<p>All links are assigned. Remove a link from its current market to reassign it.</p>'
        : `<p>${availability}</p>`
    const rows = market.links
      .map((link) => connection(link, this.endpoints.get(key(link))?.label))
      .join('')
    return `<section>
      ${add}
      ${
        rows
          ? `<table class="region-links" aria-label="Connection settings"><thead><tr><th>Connection</th><th>Outside min</th><th>Seats / day / dir.</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      ${market.links.some((link) => !this.endpoints.has(key(link))) ? '<p class="bad">An endpoint has changed or been removed. Restore it on the map or remove the unavailable link here.</p>' : ''}
      <p>Outside minutes include terminal time in each direction. ${assignment}</p>`
          : '<p class="bad">Add a link so travellers can reach this market.</p>'
      }
    </section>`
  }

  private empty() {
    return `<section>
      <h2>Trips beyond the map</h2>
      <p>Add a market for a nearby town or a distant city. Travellers choose among its links according to the cost of the whole trip.</p>
      <p>${availability}</p>
      <p>${assignment}</p>
      ${this.endpoints.size && !this.dirty ? btn('region/suggest', 'Use suggestions', 'solid', 'Apply suggested markets and connections now. Undo restores your previous settings.') : ''}
    </section>`
  }

  private draw() {
    const market = this.selected
    const list = this.markets
      .map(
        (m) =>
          `<button data-market="${m.id}" data-action="region/select/${m.id}" ${m === market ? 'aria-current="true"' : ''}>
        <span>${esc(m.name)}</span><small>${num(m.inbound + m.outbound)} / day · ${m.links.length} ${m.links.length === 1 ? 'link' : 'links'}</small>
      </button>`,
      )
      .join('')
    el('region').innerHTML = `
    <div class="region-list">
      ${btn('region/add', icon('plus', 14) + 'Add market')}
      ${list}
    </div>
    <div class="region-detail">
      ${market ? `<section>${settings(market)}</section>${this.connections(market)}<section id="region-report"></section>` : this.empty()}
    </div>
    <div class="region-footer">
      ${market ? btn('region/delete', 'Delete market', 'danger') : ''}
      <span id="region-status" role="status"></span>
      <button data-action="region/apply" class="solid" ${this.dirty ? '' : 'disabled'}>Apply changes</button>
    </div>`
    if (this.dirty) this.changed()
    el('region').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    this.lastReport = ''
    this.update()
  }

  update() {
    const selected = this.selected
    if (!selected) return
    const market = this.game.city.markets?.find((m) => m.id === selected.id)
    const content = market
      ? this.supply(market) +
        demandReport(
          market,
          this.game.sim.transit.frame().markets?.[market.id],
          this.game.sim.time,
          (link) => this.endpoints.get(key(link))?.label,
        )
      : '<span class="muted">Apply changes to start recording trips.</span>'
    if (content !== this.lastReport) {
      el('region-report').innerHTML = content
      this.lastReport = content
    }
  }

  private field(name: string) {
    return el('region').querySelector<HTMLInputElement>(`[data-field="region/${name}"]`)!
  }

  private read() {
    const market = this.selected
    if (!market) return true
    for (const control of el('region').querySelectorAll<HTMLInputElement>('input'))
      if (!control.reportValidity()) return false
    market.name = this.field('name').value.trim()
    market.profile = this.field('profile').value as Market['profile']
    market.inbound = this.field('inbound').valueAsNumber
    market.outbound = this.field('outbound').valueAsNumber
    for (const link of market.links) {
      link.minutes = this.field('minutes/' + link.id).valueAsNumber
      if (link.kind === 'air') link.seats = this.field('seats/' + link.id).valueAsNumber
    }
    return true
  }

  private apply(suggestions: boolean) {
    const index = this.markets.indexOf(this.selected!)
    this.game.edit((city) => {
      if (suggestions) city.markets = suggest(city)
      else {
        city.markets = structuredClone(this.markets)
        for (const market of city.markets) {
          if (market.id < 0) market.id = city.next++
          for (const link of market.links) if (link.id < 0) link.id = city.next++
        }
      }
    })
    this.markets = structuredClone(this.game.city.markets!)
    this.selected = this.markets[index] ?? this.markets[0]
    this.dirty = false
  }

  action(command: string, id: number) {
    if (command !== 'delete' && !this.read()) return
    switch (command) {
      case 'select':
        this.selected = this.markets.find((m) => m.id === id)
        break
      case 'add':
        this.selected = {
          id: this.next--,
          name: 'Market ' + (this.markets.length + 1),
          profile: 'commuter',
          inbound: 300,
          outbound: 150,
          links: [],
        }
        this.markets.push(this.selected)
        this.dirty = true
        break
      case 'delete':
        this.markets.splice(this.markets.indexOf(this.selected!), 1)
        this.selected = this.markets[0]
        this.dirty = true
        break
      case 'link':
        this.selected!.links.push({
          ...this.endpoints.get(this.field('link').value)!.link,
          id: this.next--,
        })
        this.dirty = true
        break
      case 'unlink':
        this.selected!.links = this.selected!.links.filter((link) => link.id !== id)
        this.dirty = true
        break
      case 'suggest':
      case 'apply':
        this.apply(command === 'suggest')
        break
    }
    this.draw()
    if (command === 'add') this.field('name').select()
    else if (command === 'link') this.field('minutes/' + this.selected!.links.at(-1)!.id).focus()
    else el('region').querySelector<HTMLButtonElement>('[aria-current]')?.focus()
    if (command === 'apply' || command === 'suggest')
      el('region-status').textContent = 'Changes applied'
  }
}
