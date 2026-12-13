import type { Game } from '../city/game.ts'
import type { Zone } from '../core/model.ts'
import { schedule } from '../freight/dispatch.ts'
import { business } from '../economy/enterprise.ts'
import { btn, clock, esc, num, row, select } from './html.ts'

export function terminalPicker(site: Zone) {
  if (site.use !== 'industry') return ''
  return (
    select('hub', 'Freight role', site.hub ?? 'factory', {
      factory: 'Factory',
      rail: 'Rail freight terminal',
      dock: 'Dock',
    }) + btn('help/freight', 'Terminal requirements', 'ref')
  )
}

export function terminalReport(game: Game, site: Zone) {
  const hub = game.sim.hubs.find((h) => h.id === site.id)
  if (!hub)
    return (
      '<h3>Awaiting a connection</h3><p>' +
      (site.hub === 'rail'
        ? 'A regional station must be within 220 m. Under Region, link a different stop at the end of its line to an outside market.'
        : 'Place the dock within 100 m of water connected to the map edge.') +
      '</p>'
    )
  const { queued, dispatched, exported, next, departures } = game.sim.dispatch.report(site.id)
  const { capacity, headway } = schedule[hub.kind]
  const stop = (id?: number) => esc(game.city.transit?.stops.find((s) => s.id === id)?.name)
  const via =
    hub.kind === 'rail' ? stop(hub.stop) + ' → ' + stop(hub.exit) : 'Port · outside market'
  const sources = game.city.zones.filter((z) => business(z)?.gateway === -site.id)
  const message = !game.sim.demand.gates.get(site.id)?.length
    ? 'Connect the terminal to a local street.'
    : game.policy.economy === false || !business(site)
      ? 'Exports need Regional competition and active access-based growth.'
      : !sources.length
        ? 'No factories route here. Check truck restrictions and travel times to other gateways.'
        : ''
  return `<h3>${via}</h3>
 ${row('Loads waiting', num(queued))}
 ${row('Next departure', next === undefined ? 'Waiting for freight' : clock(next))}
 ${row('Capacity', capacity + ' loads / ' + headway / 60 + ' min')}
 ${row('In transit', num(dispatched - exported))}
 ${row('Loads exported · since opening', num(exported))}
 ${row(hub.kind === 'rail' ? 'Trains dispatched' : 'Ships dispatched', num(departures))}
 ${message ? '<p>' + message + '</p>' : ''}
 ${sources.length ? '<h3>Supplying factories</h3>' : ''}
 ${sources.map((z) => row(btn('freight/' + z.id, esc(z.name), 'ref', 'Show the route from ' + z.name), business(z)!.orders.toFixed(1) + ' workdays/day')).join('')}`
}

export function terminalLinks(game: Game) {
  const hubs = game.city.zones.filter((z) => z.use === 'industry' && z.hub)
  return hubs
    .map((z) =>
      row(
        btn('zone-id/' + z.id, esc(z.name), 'ref'),
        game.sim.hubs.some((h) => h.id === z.id)
          ? num(game.sim.dispatch.report(z.id).queued) + ' waiting'
          : 'Disconnected',
      ),
    )
    .join('')
}
