import { business, shipments } from '../economy/enterprise.ts'
import type { Game } from '../city/game.ts'
import type { Zone } from '../core/model.ts'
import { btn, clock, esc, num, row } from './html.ts'

export function firmReport(game: Game, z: Zone) {
  const firm = business(z)
  if (!firm || game.policy.economy === false) return ''
  const route = game.city.nodes.find((n) => n.id === firm.gateway)
  const freight = firm.sector === 'industry'
  const link = route?.gateway
    ? btn('node-id/' + route.id, esc(route.gateway.name), 'ref')
    : 'No truck route'
  const loss = game.land.readings.get(z.id)?.bottleneck
  const road = loss && game.sim.graph.edges.get(loss.road)?.road
  const evidence =
    firm.delivered || firm.failed
      ? row('Delivered / failed · up to 2 h', num(firm.delivered) + ' / ' + num(firm.failed)) +
        (firm.observedSeconds
          ? row('Actual mean', (firm.observedSeconds / 60).toFixed(1) + ' min')
          : '')
      : '<p>No delivery observations in the last eight quarter hours. The bid uses the route estimate.</p>'
  const deliveries =
    freight && route
      ? row(
          'Bid time · mean ± SD',
          (firm.mean / 60).toFixed(1) + ' ± ' + (Math.sqrt(firm.variance) / 60).toFixed(1) + ' min',
        ) +
        row('Planned trucks/day', (shipments(z) * game.scale).toFixed(1)) +
        evidence +
        btn(
          'freight/' + z.id,
          'Show export route',
          'wide',
          'Fit the route measured at the latest survey',
        ) +
        (loss && road
          ? row(
              'Largest delay · ' + Math.round(loss.seconds) + ' s',
              btn(
                'focus/' + road.id,
                esc(road.name || 'Road ' + road.id),
                'ref',
                'Orange section. Includes the exit movement.',
              ),
            )
          : '')
      : ''
  const tip =
    firm.awarded > firm.orders + 1
      ? 'Current staff cannot fill all the orders won. Improve access from residential areas.'
      : freight
        ? !route
          ? 'Connect this site to a road gateway and check truck restrictions.'
          : firm.variance > 3600
            ? 'Delivery times vary. Try a second route around the queue.'
            : 'Faster, steadier deliveries help win orders.'
        : firm.sector === 'office'
          ? 'Better access to workers and other employers helps attract clients.'
          : 'A wider customer catchment helps local shops compete.'
  return `<h3>Regional business · ${clock(firm.sampled)}</h3>${row('Output per worker · reference 100', (100 * firm.productivity).toFixed(1))}
  ${row('Orders won · worker-days/day', firm.awarded.toFixed(1))}
  ${row('Filled by current staff', firm.orders.toFixed(1))}
  ${row('Share of market served', (firm.share * 100).toFixed(1) + '%')}
  ${row('Regional effect on job demand', ((firm.demand - 1) * 100 > 0 ? '+' : '') + ((firm.demand - 1) * 100).toFixed(1) + '%')}
  ${freight ? row('Export route', link) + deliveries : ''}
  <p>${tip}</p>${btn('land-map/orders', 'Compare regional orders', 'ref')}`
}

export function tradeOverview(game: Game) {
  let orders = 0,
    loads = 0,
    sites = 0,
    missing = 0
  for (const z of game.city.zones) {
    const firm = business(z)
    if (!firm) continue
    orders += firm.orders
    loads += shipments(z)
    if (firm.sector === 'industry' && !firm.gateway) missing++
    if (firm.orders > 0) sites++
  }
  if (!sites && !missing)
    return '<section>Regional business is assessed every 15 minutes during access-based development. Connect an outside market to attract orders.</section>'
  return `<section>${row('Sites serving outside buyers', num(sites))}
  ${row('Workdays sold per day', num(orders))}
  ${row('Export trucks/day at current demand', num(loads * game.scale))}
  ${missing ? row('Factories without a truck route', num(missing)) : ''}
  ${btn('help/enterprise', 'Regional competition', 'ref')}</section>`
}
