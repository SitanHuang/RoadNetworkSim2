import { themes } from './appearance.ts'
import { appearance } from './settings.ts'
import { streetPolicy } from './settlement.ts'
import { marketSettings } from './market.ts'
import { mobilitySettings } from './mobility/controls.ts'
import type { Game } from '../city/game.ts'
import { calendarPanel, selectedVenue } from '../events/ui.ts'
import { controls } from './navigation.ts'
import { incidentList } from './incidents.ts'
import { finances, value } from '../city/growth.ts'
import { length } from '../core/geometry.ts'
import type { View } from './view.ts'
import { storageStatus } from './storage.ts'
import type { Entry } from './storage.ts'
import { btn, clock, esc, head, input, num, row, select, icon } from './html.ts'

export function files(game: Game, saves: Entry[]) {
  return `${head('City files', 'close')}
  <section>${storageStatus.warning ? `<p class="bad">${esc(storageStatus.warning)}</p>` : ''}${storageStatus.recovery ? btn('recovery', 'Export unreadable autosave') : ''}${input('cityName', 'City name', game.city.name, 'maxlength="80"')}
    <div class="buttons">${btn('save', 'Save snapshot', 'solid')}${btn('export', 'Export JSON')}${btn('open', 'Open file')}</div><div class="buttons">${btn('history', 'City history', '', 'Replay old layouts, compare streets or start a branch')}</div>
    <p>${storageStatus.temporary || storageStatus.recovery ? '' : 'Autosaves and snapshots are stored in this browser. '}Export a file for a portable copy. Original RoadNetworkSim files can also be opened.</p></section>
  <section><h3>Start another city</h3>
    <div class="buttons">${btn('inherit', 'Inherited cities…', 'solid', 'Choose a town shaped by its railway, river, coast or ring road')}</div>
    <div class="buttons">${btn('new/empty', 'Blank map')}${btn('new/linton', 'Linton')}${btn('new/beijing', 'Beijing · original')}</div>
    <div class="buttons">${btn('new/millbrook', 'Millbrook')}${btn('new/northmoor', 'Northmoor')}</div>
    <p>In Millbrook, new streets grow automatically. Your current city will be saved before switching.</p>
  </section><section><h3>Urban morning · 07:45</h3>
    <div class="buttons">${btn('new/beijing-urban', 'Beijing · Urban', '', 'Inspect the Second Ring interchanges and regional traffic')}${btn('new/chicago-urban', 'Chicago · Urban', '', 'Compare seven metro services with travel by road')}</div>
    <div class="buttons">${btn('new/beijing-inner', 'Beijing · Inner city', '', 'Follow both directions of the Second Ring and four metro lines')}</div>
    <p>Beijing · Urban has 97,000 residents and Chicago · Urban has over 180,000. Beijing · Inner city has 230,000 residents, a complete Second Ring and four metro lines. Each map opens after half an hour of simulated traffic.</p>
  </section><section><h3>Geographic maps · offline</h3>
    ${Object.entries({
      sf: 'San Francisco',
      vegas: 'Las Vegas',
      capital: 'Beijing · terrain',
      chicago: 'Chicago',
    })
      .map(
        ([id, label]) =>
          `<div class="row"><span>${label}</span><div class="line">${btn('new/' + id, 'Starter network')}${btn('new/' + id + '-terrain', 'Terrain only')}</div></div>`,
      )
      .join('')}
    <p>The starter roads are schematic. The elevation and water layers are stored locally.</p>
  </section><section><h3>Chicago · Friday</h3>
    <div class="buttons">${btn('new/chicago-noon', '12:00 · Lunch', '', 'Explore the network between the two commute peaks')}
    ${btn('new/chicago-rush', '18:30 · Rush hour', '', 'Inspect the evening commute and spectators arriving at stadiums')}
    ${btn('new/chicago-match', '20:45 · Match end', '', 'Prepare for stadium departures near Museum Campus')}</div>
    <p>Resume the same day at three different times. Trips and statistics begin at 07:15. The starter network above generates a fresh morning.</p>
  </section><section><h3>Local saves</h3>
    ${saves.map((s) => `<div class="row">${btn('load/' + s.id, `<span class="ell">${s.temporary ? 'Tab only · ' : ''}${s.id === 'auto' ? 'Auto · ' : ''}${esc(s.name)} · ${clock(s.time)}<br><small>${new Date(s.when).toLocaleString()}</small></span>`, 'flat')}${s.id !== 'auto' ? btn('delete/' + s.id, icon('close'), 'clear', 'Delete snapshot') : ''}</div>`).join('') || '<p>No saved cities yet.</p>'}
  </section>`
}

export function citySettings(game: Game, v: View) {
  const { city, policy } = game
  const funds = finances(city)
  return `${head('City settings', 'close')}<section>
    ${input('cityName', 'Name', city.name, 'maxlength="80"')}
    ${select('mode', 'Development', policy.mode, { access: 'Access and jobs', planned: 'Planned growth', fixed: 'Hold occupancy', budget: 'Access with budget' })}
    ${input('pace', 'Development pace', policy.pace, 'min="0" max="48" step=".1"')}
    ${streetPolicy(game)}
    ${input('densify', 'Allow denser development', !!policy.densify)}
    ${policy.mode === 'access' || policy.mode === 'budget' ? input('competition', 'Compete for locations', policy.competition !== false) : ''}
    ${policy.mode === 'access' || policy.mode === 'budget' ? input('economy', 'Regional competition', policy.economy !== false) : ''}
    ${marketSettings(game)}
    ${input('scale', 'Trip multiplier', game.scale, 'min="0" max="8" step=".1"')}
    ${input('holdDemand', 'Hold demand time', policy.demandMinute !== undefined)}
    ${
      policy.demandMinute === undefined
        ? ''
        : `<label class="row"><span>Demand time</span><input data-field="demandTime" type="time" required step="60" value="${clock(policy.demandMinute * 60)}"></label>
        <p>Routine trips and gateway flows use this time of day. Events, restrictions and transit schedules follow the city clock.</p>`
    }
    ${select('naming', 'Automatic names', city.naming ?? 'off', { en: 'English', zh: '中文', off: 'Off' })}
    ${select('boundary', 'Expressway gateways', city.boundary ?? 0, { 0: 'Manual only', 0.5: 'Automatic · low', 1: 'Automatic', 2: 'Automatic · high' })}
    ${select('rain', 'Weather', game.sim.conditions.rain, { 0: 'Dry', 0.5: 'Light rain', 1: 'Heavy rain' })}
    ${select('frequency', 'Crash exposure', game.sim.conditions.frequency, { 0: 'Off', 1: 'Base', 10: 'Elevated ×10', 100: 'Stress test ×100' })}
    ${input('auto', 'Develop new roads', policy.auto)}
    <p>Access depends on travel time to homes and destinations. Planned growth fills zones at the selected pace regardless of access. Hold occupancy to isolate the effects of a road edit.</p>
    ${
      policy.mode === 'budget'
        ? `<p>Construction and upgrades cost credits. Taxes and upkeep accrue throughout the day. Growth stops in debt.</p>
      ${row('Balance', num(policy.balance) + ' cr')}${row('Daily tax', num(funds.income) + ' cr')}${row('Daily upkeep', num(funds.maintenance) + ' cr')}`
        : ''
    }
  </section>${mobilitySettings(game)}<section><h3>Map</h3>${select('theme', 'Appearance', appearance.choice, themes)}${select('sensitivity', 'Zoom sensitivity', controls.sensitivity, { 0.6: 'Fine', 1: 'Standard', 1.6: 'Fast', 2.3: 'Very fast' })}
    ${select('momentum', 'Pan momentum', controls.momentum, { 0: 'None', 0.5: 'Low', 1: 'Standard', 1.6: 'High' })}
    ${input('labels', 'Names', v.labels)}${input('vehicles', 'Traffic overlay', v.vehicles)}${select('detail', 'Traffic detail', v.detail, { auto: 'By scale', individual: 'Individual vehicles', roads: 'Queues only' })}${input('nodes', 'Junction markers', v.nodes)}${input('lots', 'Buildings and lots', v.lots)}${input('lanesVisible', 'Emphasise lanes', v.lanesVisible)}
    ${row('Road length', (city.roads.reduce((sum, r) => sum + length(r.points), 0) / 1000).toFixed(2) + ' km')}
    ${row('Replacement cost', num(value(city)) + ' cr')}
    ${row('Junctions and ends', num(city.nodes.length))}
    ${row('Zones and frontages', num(city.zones.length))}
    ${row('Districts', num(city.districts?.length ?? 0))}
    <p>White vehicles are moving, orange vehicles are queued and blue vehicles belong to a scheduled event.</p>
  </section>`
}

export function events(game: Game, id?: number) {
  const { city, sim } = game
  const sites = city.zones.filter((z) => z.use !== 'housing')
  const calendar = calendarPanel(game, id)
  const current = id || selectedVenue(game)
  const site = sites.find((z) => z.id === current) ?? sites[0]
  const destinations = Object.fromEntries(sites.map((z) => [z.id, z.name]))
  return `${head('Events', 'close')}${calendar}<section><h3>One-time waves</h3>
    ${
      !site || !city.zones.some((z) => z.use === 'housing')
        ? '<p>Add housing and a destination to schedule event traffic.</p>'
        : `
    ${select('venue', 'Destination', site.id, destinations)}
    ${select('type', 'Travel pattern', site.use === 'airport' ? 'out' : 'both', { both: 'Arrival and departure', in: 'Arrivals only', out: 'Departures only' })}
    ${input('volume', 'Vehicles per wave', site.use === 'airport' ? 240 : 650, 'min="1" max="20000"')}
    ${input('wait', 'Start in (min)', 0, 'min="0" max="1440"')}
    ${input('duration', 'Wave length (min)', 15, 'min="1" max="180"')}
    ${input('stay', 'Stay between waves (min)', 90, 'min="0" max="1440"')}
    <p>Trips are added to normal daily traffic. For a flight landing, choose departures from the airport. A stadium event can use both waves.</p>
    <div class="buttons">${btn('schedule', 'Schedule traffic', 'solid')}</div>`
    }
    </section><section><h3>Scheduled waves</h3>
    ${sim.demand.events.map((e, i) => `<div class="row"><div>${esc(destinations[e.zone])} · ${e.outbound ? 'Out' : 'In'}<br><small>Day ${Math.floor(e.start / 86400) + 1} · ${clock(e.start)}–${clock(e.start + e.duration)} · ${num(e.volume)} vehicles</small></div>${btn('cancel/' + i, 'Cancel')}</div>`).join('') || '<p>No extra trips scheduled.</p>'}
    </section>${incidentList(game)}`
}
