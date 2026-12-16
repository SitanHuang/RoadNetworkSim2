import { buildingPicker } from './building.ts'
import { terminalPicker } from './freight.ts'
import { tradeMap } from './map/exports.ts'
import { residentLink } from './residents/link.ts'
import { draftPanel, editButton } from './roads/road-edit.ts'
import { sectionTool } from './roads/section.ts'
import { catchmentPanel } from './catchment.ts'
import { connectionsPanel } from './market.ts'
import { densityPicker, densityReading, planPicker } from './density.ts'
import { growthPanel } from './growth.ts'
import { develops } from '../city/development.ts'
import { routePanel } from './route-panel.ts'
import { districtModesPanel } from './district-modes.ts'
import { districtOf } from '../districts/model.ts'
import { districtsPanel } from './districts/panel.ts'
import { districtControls } from './mobility/controls.ts'
import { districtReport } from './mobility/overview.ts'
import { walkerDetail } from '../walk/inspect.ts'
import { walkPanel } from '../walk/ui.ts'
import { incidentTools } from './incidents.ts'
import { transitItinerary } from '../transit/inspect.ts'
import { intentPanel } from './intent.ts'
import { policyPanel } from './policies.ts'
import { names } from '../core/vehicles.ts'
import { endpoint } from '../core/external.ts'
import { classes, uses, hasSidewalks } from '../core/model.ts'
import type { Road, City } from '../core/model.ts'
import type { Game } from '../city/game.ts'
import { area, length } from '../core/geometry.ts'
import { waitReason } from '../junctions/queues.ts'
import { junctionPanel, junctionDetail } from '../junctions/ui.ts'
import { transitPanel } from '../transit/ui.ts'
import { terrainPanel, profileChart } from '../terrain/ui.ts'
import { corridorIds } from '../city/game.ts'
import { entryDetail } from './roads/entries.ts'
import { roadDetail } from './roads/inspection.ts'
import {
  head,
  btn,
  select,
  row,
  input,
  metric,
  esc,
  num,
  metres,
  tabs,
  icon,
  clock,
} from './html.ts'
import type { View, Selection } from './view.ts'

const kinds = Object.fromEntries(Object.entries(classes).map(([k, v]) => [k, v.title]))
const name = (r: Road) => r.name || classes[r.kind].title + ' ' + r.id
const numeric = (key: string, label: string, n: number, min: number, max: number) =>
  input(key, label, n, `min="${min}" max="${max}" step="1"`)
const nodeLink = (id: number) => btn('node-id/' + id, 'Junction ' + id, 'ref')
const remove = btn('remove', 'Remove', 'danger')
function roadFields(
  r: Pick<Road, 'kind' | 'speed' | 'lanes' | 'oneWay' | 'pedestrians' | 'bridge' | 'tunnel'>,
  v: View,
) {
  const automatic = hasSidewalks({ ...r, pedestrians: 'auto' })
  return `${select('kind', 'Road class', r.kind, kinds)}
    ${numeric('lanes', 'Lanes per direction', r.lanes, 1, 6)}
    ${numeric('speed', 'Speed limit (km/h)', r.speed, 10, 160)}
    ${r.tunnel ? row('Pedestrians', 'Blocked in tunnels') : select('pedestrians', 'Pedestrians', r.pedestrians ?? 'auto', { auto: automatic ? 'Auto · Allow' : 'Auto · Block', allow: 'Allow', block: 'Block' })}
    ${input('oneWay', 'One-way', r.oneWay)}
    ${input('bridge', 'Overpass', r.bridge)}
    ${input('tunnel', 'Tunnel', !!r.tunnel)}
    <div class="buttons">${btn('underground', v.underground ? 'Surface view (H)' : 'Underground view (H)')}</div>`
}

export function search(city: City, q: string) {
  const query = q.trim().toLowerCase()
  const id = Number(query.replace(/^#/, ''))
  const match = (s: string) => s.toLowerCase().includes(query)
  const rows = city.zones
    .filter((z) => z.id === id || match(z.name))
    .map((z) => btn('zone-id/' + z.id, icon('zone') + esc(z.name), 'flat'))
  for (const district of city.districts ?? [])
    if (district.id === id || match(district.name))
      rows.unshift(
        btn(
          'district-id/' + district.id,
          icon('districts') + esc(district.name) + ' · District',
          'flat',
        ),
      )
  if (query)
    for (const group of city.corridors ?? []) {
      if (!match(group.name)) continue
      const roads = city.roads.filter((r) => r.corridor === group.id)
      if (roads.length)
        rows.unshift(
          btn(
            'road-edit/find/' + roads[0].id,
            icon('road') + esc(group.name) + ' · Corridor · ' + roads.length,
            'flat',
          ),
        )
    }
  if (query) {
    for (const node of city.nodes) {
      const label = node.name || node.gateway?.name || ''
      if (node.id !== id && query !== 'junction ' + node.id && !match(label)) continue
      rows.push(
        btn(
          'node-id/' + node.id,
          esc(label ? label + ' · Junction ' + node.id : 'Junction ' + node.id),
          'flat',
        ),
      )
    }
  }
  const groups = new Map<string, Road[]>()
  for (const road of city.roads) {
    const label = name(road)
    if (road.id !== id && query !== 'road ' + road.id && !match(label)) continue
    const group = groups.get(label)
    if (group) group.push(road)
    else groups.set(label, [road])
  }
  for (const [label, roads] of groups) {
    const list = roads.map((road) => {
      const suffix = roads.length > 1 ? ' · #' + road.id : ''
      const tip = 'Road ' + road.id + ' · ' + road.a + (road.oneWay ? ' → ' : ' ↔ ') + road.b
      return btn('focus/' + road.id, icon('road') + esc(label + suffix), 'flat', tip)
    })
    if (roads.length > 1 && query !== label.toLowerCase()) {
      rows.push(
        `<details><summary>${esc(label)} · ${roads.length} sections</summary>${list.join('')}</details>`,
      )
    } else rows.push(...list)
  }
  return rows.join('') || '<p>No matches</p>'
}

export function panel(game: Game, v: View) {
  const { city, sim } = game
  if (v.roadEdit) return draftPanel(v.roadEdit, game)
  if (v.section) return v.section.panel(game)
  if (v.catchment) return catchmentPanel(v.catchment)
  if (v.tool === 'walk') return walkPanel(game, v)
  if (v.tool === 'districts') return districtsPanel(game, v)
  if (v.tool === 'terrain') return terrainPanel(game, v)
  if (v.tool === 'transit') return transitPanel(game, v)
  if (v.tool === 'road')
    return `${head('Build roads')}
    <section>${tabs('shape', { line: 'Straight', curve: 'Bézier', arc: 'Tangent arc' }, v.shape)}
    <p>${v.shape === 'line' ? 'Click successive endpoints.' : v.shape === 'curve' ? 'Click the start, a control point and the endpoint.' : 'Draw a first segment or start on an existing road. Each arc continues the previous heading.'} Right-click ends the chain.</p>
    ${select('angle', 'Snap angle (Shift)', v.angle, { 5: '5°', 15: '15°', 30: '30°', 45: '45°', 90: '90°' })}
    ${numeric('length', 'Length (m)', 0, 0, 50000)}
    ${numeric('bearing', 'Angle (°)', 0, -360, 360)}
    <div class="buttons">${btn('extend', 'Add by length and angle')}</div>
    </section>
    <section>${input('roadName', 'Name', v.roadName, 'placeholder="Auto" maxlength="80"')}
    ${v.roadName ? '' : input('freshName', 'New name for next section', v.freshName)}
    ${roadFields(v, v)}<p>Overpasses and tunnels connect only at their ends. Press H to inspect tunnel traffic.</p>
    ${input('auto', 'Automatic frontage', game.policy.auto)}</section>
    <section><p><kbd>Shift</kbd> Lock angle &nbsp; <kbd>Alt</kbd> Freehand<br><kbd>C</kbd> Change curve &nbsp; <kbd>B</kbd> Overpass &nbsp; <kbd>N</kbd> Tunnel</p></section>`
  if (v.tool === 'zone')
    return `${head('Land use')}<section>
    ${tabs('zoneStyle', { district: 'Polygon', frontage: 'Street side' }, v.zoneStyle)}
    ${select('use', 'Use', v.use, uses)}
    ${densityPicker(v.use, v.density)}
    <p>${v.zoneStyle === 'district' ? 'Click the corners and press Enter. Select the zone to choose a building or an industrial freight terminal.' : 'Click beside a road to assign that side. A new use replaces the existing frontage.'}</p>
    ${v.zoneStyle === 'district' ? `<div class="buttons">${btn('finish', 'Finish zone', 'solid')}${btn('back', 'Back')}</div>` : ''}
    </section><section>${input('auto', 'Automatic frontage', game.policy.auto)}
    <p>New streets and avenues can attract housing, shops and offices. Zones use nearby street and avenue junctions within 320 m.</p></section>`
  if (v.tool === 'erase')
    return (
      head('Demolish') +
      '<section>Click a road or zone to remove it. Undo restores the layout. Trips left without a route are counted as failed.</section>'
    )
  if (v.tool === 'measure')
    return `${head('Measure')}<section><p>Click successive points to measure a route. Right-click to start again.</p>${row('Length', metres(length(v.points)))}${row('Enclosed area', (area(v.points) / 10000).toFixed(2) + ' ha')}</section>`
  if (v.tool === 'trace') {
    const bg = game.underlay
    return `${head('Reference image')}<section>
      ${btn('image', bg ? 'Replace image' : 'Open local image', 'wide solid')}
      <p>PNG, JPEG or WebP. The image is included in city saves.</p></section>${
        bg
          ? `<section>
      ${numeric('opacity', 'Opacity (%)', Math.round(bg.opacity * 100), 0, 100)}
      ${numeric('bgwidth', 'Width (m)', Math.round(bg.width), 1, 1000000)}
      ${numeric('bgx', 'Left (m)', Math.round(bg.x), -1000000, 1000000)}
      ${numeric('bgy', 'Top (m)', Math.round(bg.y), -1000000, 1000000)}
      <p>Drag with the left button to move the image. Use the middle button to pan.</p>
      <div class="buttons">${btn('calibrate', v.calibrate ? 'Cancel' : 'Calibrate scale')}${btn('removeImage', 'Remove', 'danger')}</div>
      ${v.calibrate ? `<p>Mark two points on the image and enter their distance.</p>${numeric('real', 'Distance (m)', 1000, 1, 1000000)}<div class="buttons">${btn('applyScale', 'Apply scale', 'solid')}</div>` : ''}</section>`
          : ''
      }`
  }
  if (v.tool === 'search')
    return `${head('Find')}<section><input id="query" class="wide" placeholder="Name, Road 42 or Junction 15" aria-label="Find a road, junction, zone or district"><div id="results">${search(city, '')}</div></section>`
  if (v.tool === 'route') return routePanel(game, v)
  const hit = v.selection
  if (!hit) return ''
  if (hit.type === 'road') {
    const r = city.roads.find((r) => r.id === hit.id)!
    const n = corridorIds(city, r.id).size
    // The first update fills the live section before the inspector is painted.
    return `${head(name(r))}${editButton(game, r)}<section id="detail"></section>
      <div class="buttons">${btn('corridor-view/' + r.id, 'Corridor history…', '', 'Compare queues and speeds along adjoining road sections over time')}${r.closed ? '' : btn('timing/open/' + r.id, 'Signal timing…', '', 'Plot fixed signals along this road and edit offsets')}</div>
      ${intentPanel(game, v)}
      <section>${input('name', 'Name', r.name, 'maxlength="80"')}
      <div class="buttons">${btn('corridor', 'Use name on ' + n + ' sections')}</div></section>
      <section>${sectionTool(r)}${roadFields(r, v)}
      ${city.zones.some((zone) => zone.frontage === r.id) ? '<p>After conversion to a tunnel or overpass, adjoining zones will need another street for access.</p>' : ''}
      ${input('closed', 'Close to traffic', r.closed)}
      <div class="buttons">${btn('reverse', 'Reverse direction')}${remove}</div></section>
      ${incidentTools(game, r)}
      ${profileChart(sim.graph.edges.get(r.id)?.profile)}
      ${policyPanel(r)}
      <section><h3>Junctions</h3><div class="buttons">${btn('node-id/' + r.a, 'Start · ' + r.a)}${btn('node-id/' + r.b, 'End · ' + r.b)}</div></section>`
  }
  if (hit.type === 'zone') {
    const z = city.zones.find((z) => z.id === hit.id)!
    const district = districtOf(city, z)
    const market =
      z.use === 'airport' &&
      city.markets?.find((m) => m.links.some((l) => l.kind === 'air' && l.ref === z.id))
    const firm =
      z.use === 'industry' || z.use === 'office' || z.use === 'retail'
        ? '<section id="firm"></section>'
        : ''
    const controls = z.building
      ? ''
      : planPicker(city, z) +
        numeric('capacity', 'Capacity', z.capacity, 1, 1000000) +
        (develops(z.use) ? input('capacityLocked', 'Lock capacity', !!z.capacityLocked) : '')
    return `${head(z.name)}${tradeMap(v) || z.hub ? firm : ''}<section>${btn('reach/open', 'Destination access…', 'wide', 'Compare travel to this zone by car, transit and walking')}</section><section>${input('name', 'Name', z.name, 'maxlength="80"')}
      ${select('use', 'Use', z.use, uses)}${buildingPicker(z)}${terminalPicker(z)}${controls}
      ${district ? row('District', btn('district-id/' + district.id, esc(district.name), 'ref')) : ''}
      ${market ? row('Flight market', btn('region/' + market.id, esc(market.name), 'ref')) : ''}
      ${numeric('occupied', 'In use', Math.round(z.occupied), 0, z.capacity)}
      ${numeric('parkingSeconds', 'Parking penalty (s)', z.parkingSeconds ?? (z.use === 'airport' ? 420 : 210), 0, 7200)}</section>
      ${districtControls(game, z)}
      ${z.use === 'housing' || z.use === 'office' || z.use === 'industry' ? `<section>${btn('residents/zone/' + z.id, 'Residents and regular visitors…', 'wide')}</section>` : ''}
      <section id="detail">${detail(game, hit, v)}</section>
      ${tradeMap(v) || z.hub ? '' : firm}
      ${develops(z.use) ? '<section id="site-study"></section>' : ''}
      ${intentPanel(game, v)}
      ${policyPanel(z)}
      <section><div class="buttons">${z.use !== 'housing' ? btn('events/' + z.id, 'Create event') : ''}${remove}</div></section>`
  }
  if (hit.type === 'walker')
    return (
      head('Pedestrian ' + hit.id) +
      `<section id="detail">${walkerDetail(game, hit.id)}</section><section>${residentLink(game, 'walker', hit.id)}${btn('follow', v.follow ? 'Stop following' : 'Follow pedestrian', 'wide', 'Keep this pedestrian centred on the map')}</section>`
    )
  if (hit.type === 'car')
    return (
      head('Vehicle ' + hit.id) +
      `<section id="detail">${detail(game, hit, v)}</section><section>${residentLink(game, 'car', hit.id)}${btn('follow', v.follow ? 'Stop following' : 'Follow vehicle', 'wide')}</section>`
    )
  return junctionPanel(game, v)
}

export function detail(game: Game, hit: Selection, v: View) {
  const { sim, city } = game
  if (hit.type === 'walker') return walkerDetail(game, hit.id)
  if (hit.type === 'zone') {
    const z = city.zones.find((z) => z.id === hit.id)!
    const gates = sim.demand.gates.get(z.id)!
    return (
      row('Area', (area(z.polygon) / 10000).toFixed(2) + ' ha') +
      row(
        'Nearby junctions',
        gates.length
          ? gates
              .map((id) => btn('node-id/' + id, String(id), 'ref', 'Inspect junction ' + id))
              .join(' ')
          : 'Disconnected',
      ) +
      row('Street entrances', sim.demand.driveways.get(z.id)!.length) +
      densityReading(game.city, z) +
      entryDetail(sim, z.id) +
      districtReport(
        game,
        z,
        v.layer === 'mobility' && v.mobilityMetric !== 'parking' ? v.mobilityDirection : 'both',
      ) +
      growthPanel(game, z) +
      connectionsPanel(game, z.id) +
      districtModesPanel(game, z.id, v.districtMinutes)
    )
  }
  if (hit.type === 'car') {
    const c = sim.cars.get(hit.id)
    if (!c) return '<p>This vehicle has left the road network.</p>'
    const zone = (id: number) => {
      if (id < 0 && sim.graph.nodes.has(-id))
        return btn('node-id/' + -id, esc(endpoint(city, id) ?? 'Junction ' + -id), 'ref')
      const label = endpoint(city, id)
      if (id < 0 && label && city.markets?.some((m) => m.id === -id))
        return btn('region/' + -id, esc(label), 'ref')
      return label === undefined ? 'Former zone' : btn('zone-id/' + id, esc(label), 'ref')
    }
    const legs = c.path.map((id) => sim.graph.edges.get(id)!)
    const route = legs
      .map((edge, i) => {
        const road = btn('focus/' + edge.road.id, esc(name(edge.road)), 'ref')
        return i === legs.length - 1 && c.exit ? road : road + ' → ' + nodeLink(edge.to.id)
      })
      .join('<br>')
    return `<h3>${esc(c.purpose)}</h3>${row('A · From', zone(c.source))}${row('B · To', zone(c.destination))}
      ${c.market ? row('Market', zone(-c.market)) : ''}${row('Vehicle', names[c.vehicle ?? 'car'])}${row('Departed', clock(c.start))}${row('Elapsed', num(sim.time - c.start) + ' s')}
      ${row('Distance', metres(c.distance))}${row('Speed', num(c.speed * 3.6) + ' km/h')}
      ${waitReason(c, legs[0]) ? row('Waiting', waitReason(c, legs[0])) : ''}
      ${row('Delay', num(c.delay) + ' s')}${row('Route changes', c.changed)}
      ${row('Preference', ['Travel time', 'Main roads', 'Familiar route'][c.profile])}
      ${transitItinerary(game, c)}
      <h3 class="journey">Remaining route</h3>${route}`
  }
  if (hit.type === 'road') {
    const r = city.roads.find((r) => r.id === hit.id)!
    return roadDetail(game, r, v)
  }
  return junctionDetail(game, v)
}
