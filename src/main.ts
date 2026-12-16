import { backButton, panelPosition, type Report } from './ui/inspection.ts'
import { firmReport } from './ui/enterprise.ts'
import { sitePanel } from './ui/land/inspector.ts'
import { walkStudyAction } from './transit/access-panel.ts'
import { updateTimelinePanel } from './ui/roads/timeline-panel.ts'
import { setTimeline } from './ui/map/timeline.ts'
import { demandAction, clearDemandMap } from './ui/roads/demand.ts'
import { trackEntry } from './ui/roads/entry-report.ts'
import { marketPreview } from './ui/market.ts'
import { demandDisplay } from './ui/demand-strip.ts'
import { demandPanel } from './ui/sector-demand.ts'
import { developmentOverview } from './ui/development-overview.ts'
import { mobilityOverview } from './ui/mobility/overview.ts'
import { accessAction } from './ui/catchment.ts'
import { bindPreviews, previewPlace } from './ui/preview.ts'
import { districtId } from './ui/district-modes.ts'
import { districtAction, districtChange } from './ui/districts/editor.ts'
import { updateDistricts } from './ui/districts/panel.ts'
import { estimates } from './ui/roads/road-edit.ts'
import { displayClock, demandClock } from './ui/demand-clock.ts'
import { residentAction, residentDetails, residentDirectory } from './ui/residents/panel.ts'
import { inheritance } from './ui/inherited/index.ts'
import { inheritedScenario } from './inherited/index.ts'
import { cityHistory, openHistory } from './ui/history/index.ts'
import { example, scenario } from './city/examples.ts'
import { checkpoint } from './city/checkpoint.ts'
import { populate } from './runtime/launch.ts'
import { Playback } from './ui/playback.ts'
import { hints, initBar, bindShortcuts } from './ui/toolbar.ts'
import { applySetting, restorePreferences } from './ui/settings.ts'
import { referenceImage } from './ui/reference-image.ts'
import { calendarAction, calendarChange, updateCalendar } from './events/ui.ts'
import { RegionPanel } from './region/ui.ts'
import { installTips } from './ui/tips.ts'
import { walkAction, updateWalk } from './walk/ui.ts'
import {
  selectTrialDistrict,
  selectTrialJunction,
  selectTrialLine,
  updateTrialSettings,
  selectTrialOrigin,
  disposeExperiment,
  experimentPanel,
  experimentAction,
} from './experiment/ui.ts'
import { incidentList } from './ui/incidents.ts'
import { intentDetail } from './ui/intent.ts'
import { terrainAction } from './terrain/ui.ts'
import type { Mode } from './transit/model.ts'
import { transitAction, transitChange, updateTransit } from './transit/ui.ts'
import { junctionAction, junctionChange } from './junctions/ui.ts'
import { updateLaneReport } from './junctions/lane-report.ts'
import { Clock } from './runtime/clock.ts'
import { Game } from './city/game.ts'

import { importMap } from './city/beijing.ts'
import { View, tools } from './ui/view.ts'
import type { Tool } from './ui/view.ts'
import { MapRenderer } from './ui/map.ts'
import { Editor, field } from './ui/editor.ts'
import { detail, panel, search } from './ui/panels.ts'
import { SignalTiming } from './ui/roads/timing.ts'
import { Corridor } from './ui/roads/corridor.ts'
import { recordRoadStats } from './ui/roads/history.ts'
import { setRoadStats } from './ui/roads/inspection.ts'
import { bindJourneyHighlight } from './ui/journey-plot.ts'
import { analytics, updateOverview, strip, track } from './ui/stats.ts'
import type { Series, JourneyMode, JourneyScope } from './ui/stats.ts'
import { manual, ManualReader } from './ui/manual.ts'
import { FloatingWindows } from './ui/floating/windows.ts'
import { CityFiles } from './ui/saves/controller.ts'
import { citySettings, newCities, events } from './ui/dialogs.ts'
import { btn, clock, el, esc, notify, report } from './ui/html.ts'
import { onStorageWarning, storageStatus, downloadRecovery, download } from './ui/storage.ts'
import { unpack, type Save } from './runtime/archive.ts'

const v = new View(),
  map = new MapRenderer(v)
const dialog = document.querySelector('dialog')!
let game: Game, editor: Editor, runtime: Clock
const playback = new Playback()
const floating = new FloatingWindows(dialog, v, render, (ids, passengers) =>
  runtime.watchComparisons(ids, passengers),
)
const cityFiles = new CityFiles(() => game, snapshot, load, show)
let serviceMode: Mode | undefined
let trend = 30,
  series: Series = 'speed',
  journeyScope: JourneyScope = 'all',
  journeyMode: JourneyMode = 'all',
  windowSize = 60
let corridor: Corridor | undefined
let timing: SignalTiming | undefined
let timingDrafts = new Map<string, SignalTiming>()
let previousReport: Report | undefined
let reader: ManualReader | undefined
let region: RegionPanel | undefined
let modal = '',
  lastSave = 0,
  frames = 0,
  accumulator = 0,
  previous = 0,
  lastUI = 0,
  lastCount = 0
function updateToolbar() {
  document.title = game.city.name + ' · Road Network Sim'
  el('name').textContent = game.city.name
  const tunnelButton = el('zoom').querySelector<HTMLButtonElement>('[data-action="underground"]')!
  tunnelButton.classList.toggle('on', v.underground)
  tunnelButton.setAttribute('aria-pressed', String(v.underground))
  const studying = v.stationWalk && v.tool === 'transit'
  el('mode').textContent =
    (v.underground ? 'Underground · ' : '') + (studying ? 'Walk access' : tools[v.tool])
  el('hint').textContent = studying
    ? 'Click an entrance to trace the walk   ·   Esc returns to the stop'
    : v.laneEdit
      ? 'Click an incoming circle, then toggle exit squares   ·   Esc cancels'
      : v.roadEdit
        ? 'Click to toggle a section   ·   Shift-click adds an alignment   ·   Esc cancels'
        : v.section
          ? 'Click the road to move the cut   ·   Enter applies   ·   Esc cancels'
          : v.catchment
            ? 'Select an origin to compare travel costs   ·   Esc returns to the zone'
            : hints[v.tool]
  document
    .querySelectorAll<HTMLButtonElement>('#tools button,#layers button,#edit button')
    .forEach((b) => {
      const action = b.dataset.action
      b.classList.toggle(
        'on',
        action === 'tool/' + v.tool || (!v.catchment && action === 'layer/' + v.layer),
      )
      if (action === 'undo') b.disabled = !(v.boundary ?? v.laneEdit ?? game).past.length
      if (action === 'redo') b.disabled = !(v.boundary ?? v.laneEdit ?? game).future.length
    })
}

function render() {
  cityHistory(game).recordOpening(game)?.catch(report)
  updateToolbar()
  runtime.watchDistrict(v.districtMinutes ? undefined : districtId(game, v.selection))
  if (v.timeline !== undefined && v.tool === 'inspect') updateTimelinePanel(game, v)
  else el('panel').innerHTML = panel(game, v)
  editor.trail.update(game, v)
  floating.decorate(game)
  update()
}

// A paused inspection can refresh several times without a new reading.
// Keep its buttons and text selection in place until the report changes.
const reports = new WeakMap<HTMLElement, string>()
function updateReport(container: HTMLElement, content: string) {
  if (reports.get(container) === content) return
  container.innerHTML = content
  reports.set(container, content)
}

function update(refreshStats = true) {
  floating.refresh(playback.paused)
  displayClock(game)
  const home = v.tool === 'inspect' && !v.selection
  if (home && v.layer === 'mobility') {
    const root = el('panel')
    const stamp = [
      game.revision,
      Math.floor(game.sim.time / 10),
      v.mobilityMetric,
      v.mobilityDirection,
      v.mobilityMeasure,
    ].join('/')
    if (
      !root.firstElementChild ||
      (root.dataset.mobility !== stamp && !root.querySelector('button:hover,button:focus-visible'))
    ) {
      root.innerHTML = mobilityOverview(
        game,
        v.mobilityMetric,
        v.mobilityDirection,
        v.mobilityMeasure,
      )
      root.dataset.mobility = stamp
    }
  } else if (home && v.layer === 'growth') {
    const root = el('panel')
    const stamp = [
      game.revision,
      v.growthMetric,
      v.demandSector,
      game.policy.localMarkets,
      game.policy.housingCost,
      game.policy.investmentScale,
      game.policy.competition,
      game.development.at(-1)!.time,
      game.land.at,
      game.land.market,
      game.policy.economy,
      game.policy.settlement,
      game.policy.mode,
      game.policy.pace,
      v.growthMetric === 'orders'
        ? game.sim.hubs.map((h) => game.sim.dispatch.report(h.id).queued).join(',')
        : '',
    ].join('/')
    if (
      !root.firstElementChild ||
      (root.dataset.sample !== String(stamp) &&
        !root.querySelector('button:active, svg:hover,select:focus-visible'))
    ) {
      root.innerHTML = v.demandSector
        ? demandPanel(game, v.demandSector)
        : developmentOverview(game, v.growthMetric)
      root.dataset.sample = String(stamp)
    }
  } else if (home && v.timeline === undefined) updateOverview(el('panel'), game, trend)
  const markets = el('sector-strip')
  updateReport(markets, v.timeline === undefined ? (demandDisplay(game)?.strip ?? '') : '')
  const sector = v.demandSector ?? ''
  if (markets.dataset.sector !== sector) markets.dataset.sector = sector
  el('summary').innerHTML = home || v.timeline !== undefined ? '' : strip(game)
  if (
    v.selection &&
    el('detail') &&
    !el('detail').querySelector(
      'button:not([data-action^="roadstats/"],[data-action^="road-window/"],[data-action^="district-window/"]):hover, .road-chart:hover, .entry-plot:hover',
    )
  ) {
    updateReport(el('detail'), detail(game, v.selection, v))
  }
  if (v.selection?.type === 'zone' && el('detail')) {
    const zone = game.city.zones.find((z) => z.id === v.selection!.id)!
    const firm = el('firm')
    if (firm) {
      const content = firmReport(game, zone)
      firm.hidden = !content
      updateReport(firm, content)
    }
    const site = el('site-study')
    if (site) updateReport(site, sitePanel(game, zone))
    const capacity = field('capacity')
    const occupied = field('occupied')
    const parking = field('parkingSpaces')
    if (parking && zone.parkingSpaces === undefined)
      parking.placeholder = String(game.sim.mobility.spaces(game.city, zone))
    if (capacity && capacity !== document.activeElement) capacity.value = String(zone.capacity)
    if (occupied !== document.activeElement) {
      occupied.max = String(zone.capacity)
      occupied.value = String(Math.round(zone.occupied))
    }
  }
  if (el('closures') && !el('closures').matches(':hover'))
    el('closures').innerHTML = incidentList(game, v.selection?.id)
  if (el('intent') && !el('intent').matches(':hover'))
    el('intent').innerHTML = intentDetail(game, v)
  if (v.roadEdit && el('road-estimates') && !el('road-estimates').matches(':has(button:hover)'))
    el('road-estimates').innerHTML = estimates(game, v.roadEdit)
  if (v.laneEdit && el('lane-report'))
    updateLaneReport(game, game.sim.graph.edges.get(v.approach!)!)
  if (v.tool === 'walk') updateWalk(game)
  if (v.tool === 'districts') updateDistricts(game, v)
  if (v.tool === 'transit') updateTransit(game, v)
  if (
    modal === 'residents' &&
    dialog.open &&
    !dialog.querySelector('button:hover,button:focus-visible')
  ) {
    const root = el('modal')
    const p = game.sim.residents.people.get(Number(root.dataset.resident))
    const position = dialog.scrollTop
    updateReport(
      root,
      p ? residentDetails(game, p) : residentDirectory(game, Number(root.dataset.neighborhood)),
    )
    dialog.scrollTop = position
  }
  if (modal === 'events' && dialog.open) updateCalendar(game)
  if (modal === 'region' && dialog.open) region?.update()
  if (modal === 'corridor-view' && dialog.open) corridor?.refresh(el('modal'))
  if (
    refreshStats &&
    modal === 'stats' &&
    dialog.open &&
    !dialog.querySelector('.plots:hover,tr[data-road]:hover,.entry-history:hover')
  )
    el('modal').innerHTML = analytics(
      game,
      windowSize,
      series,
      journeyMode,
      journeyScope,
      serviceMode,
    )
}

function show(key: string, html: string) {
  modal = key
  backButton('report-back', previousReport?.name)
  reports.delete(el('modal'))
  el('modal').innerHTML = html
  dialog.classList.toggle(
    'large',
    key === 'files' ||
      key === 'history' ||
      key === 'stats' ||
      key === 'region' ||
      key === 'trial' ||
      key === 'help' ||
      key === 'timing' ||
      key === 'corridor-view',
  )
  if (!dialog.open) {
    dialog.showModal()
    dialog.scrollTop = 0
  }
}

function load(next: Game, camera?: Save['camera'], history?: Save['history']) {
  if (game) disposeExperiment(game)
  floating.clear()
  runtime?.dispose()
  game = next
  cityHistory(game).start(game, history)
  recordRoadStats(game)
  let readings = game.land.readings
  runtime = new Clock(game, report, () => {
    if (readings !== game.land.readings) {
      readings = game.land.readings
      v.dirty = true
    }
    recordRoadStats(game)
    el('clock').dataset.tick = String(game.sim.tick)
    if (playback.paused) update()
  })
  playback.refresh(game.sim.time)
  if (!editor) editor = new Editor(game, v, render)
  editor.game = game
  v.underground = false
  if (camera) Object.assign(v, camera)
  else v.fit(game)
  accumulator = 0
  v.layer = 'network'
  v.mobilityMetric = 'parking'
  v.mobilityDirection = 'both'
  v.mobilityMeasure = 'share'
  v.timeline = undefined
  v.mapMinutes = 0
  v.trafficMetric = 'speed'
  v.districtMinutes = 0
  editor.tool('inspect')
  dialog.close()
  lastSave = performance.now()
}

async function snapshot() {
  const { x, y, zoom } = v
  const [state, history] = await Promise.all([runtime.snapshot(), cityHistory(game).capture(game)])
  return { state, history, camera: { x, y, zoom } }
}

function setRoadPeriod(minutes: number) {
  v.roadMinutes = minutes
  if (v.mapMinutes && (v.layer === 'speed' || v.layer === 'flow')) {
    v.mapMinutes = minutes
    v.dirty = true
  }
}

function syncRoadPeriod() {
  if (v.layer !== 'speed' && v.layer !== 'flow') return
  if (
    !v.mapMinutes &&
    v.layer === 'speed' &&
    (v.trafficMetric === 'frequency' ||
      v.trafficMetric === 'signals' ||
      v.trafficMetric === 'progression' ||
      v.trafficMetric === 'spillback')
  )
    v.mapMinutes = 15
  if (!v.mapMinutes) return
  v.roadMinutes = v.mapMinutes
  if ((v.selection?.type === 'road' || v.selection?.type === 'node') && el('detail'))
    updateReport(el('detail'), detail(game, v.selection, v))
}

function layer(key: typeof v.layer) {
  v.catchment = undefined
  v.demandSector = undefined
  v.stationWalk = undefined
  if (key !== 'speed' && key !== 'flow') v.timeline = undefined
  v.layer = key
  if (!['network', 'speed', 'flow'].includes(key)) v.underground = false
  if (key === 'mobility' && (v.selection || v.tool !== 'inspect')) return editor.tool('inspect')
  syncRoadPeriod()
  if (key === 'growth' && (v.tool !== 'inspect' || v.selection)) return editor.tool('inspect')
  v.dirty = true
  render()
}

async function startExample(key: string) {
  const friday = ['chicago-noon', 'chicago-rush', 'chicago-match']
  const index = friday.indexOf(key)
  if (index >= 0) {
    const demand = friday
      .slice(0, index + 1)
      .map((id) => el(id.replace('chicago-', 'chicago-demand-')).textContent!)
    return checkpoint(el(key).textContent!, demand)
  }
  const inherited = key.startsWith('inherit-')
  if (!inherited && key !== 'chicago' && key !== 'beijing-inner' && !key.endsWith('-urban'))
    return example(key)
  const setup = inherited ? inheritedScenario(key) : scenario(key)
  show(
    'prepare',
    `<div class="head"><h1>${esc(setup.city.name)}</h1></div>
  <section><p>Running the morning commute from 07:15 to 07:45.</p>
  <label class="row"><progress max="${setup.minutes}" value="0"></progress><span id="preparing">07:15</span></label>
  <div class="buttons">${btn('close', 'Cancel')}</div></section>`,
  )
  try {
    return await populate(setup, dialog, (minute) => {
      dialog.querySelector('progress')!.value = minute
      el('preparing').textContent = clock(7.25 * 3600 + 60 * minute)
    })
  } catch (error) {
    dialog.close()
    throw error
  }
}

function reportBookmark(): Report {
  const key = modal
  const name = el('modal').querySelector('h1')!.textContent || key
  const parent = previousReport
  const drafts = timingDrafts
  const position = panelPosition(dialog)
  const { resident, neighborhood } = el('modal').dataset
  const previousTiming = timing
  const previousCorridor = corridor
  const filters = { windowSize, series, journeyMode, journeyScope, serviceMode }
  function open() {
    previousReport = parent
    timingDrafts = drafts
    if (key === 'stats') {
      ;({ windowSize, series, journeyMode, journeyScope, serviceMode } = filters)
      show(key, analytics(game, windowSize, series, journeyMode, journeyScope, serviceMode))
    } else if (key === 'corridor-view') {
      corridor = previousCorridor
      show(key, corridor!.html())
    } else if (key === 'timing') {
      timing = previousTiming
      show(key, timing!.html())
    } else if (key === 'residents') {
      const person = game.sim.residents.people.get(Number(resident))
      el('modal').dataset.resident = resident ?? ''
      el('modal').dataset.neighborhood = neighborhood ?? ''
      show(
        key,
        person ? residentDetails(game, person) : residentDirectory(game, Number(neighborhood)),
      )
    } else if (key === 'trial') show(key, experimentPanel(game))
    else if (key === 'events') show(key, events(game))
    else if (key === 'city') show(key, citySettings(game, v))
    position()
  }
  return { name, open }
}

function remember() {
  editor.trail.remember(game, v, dialog.open ? reportBookmark() : undefined)
  dialog.close()
}

async function action(command: string) {
  const [key, arg, context, period] = command.split('/')
  const id = Number(arg)
  switch (key) {
    case 'reach':
    case 'reach-mode':
    case 'reach-minutes':
    case 'reach-origin':
      accessAction(game, v, key, arg)
      render()
      if (key === 'reach') el('panel').scrollTop = 0
      break
    case 'study':
      walkStudyAction(game, v, editor, arg, Number(context))
      render()
      if (arg !== 'entrance') el('panel').scrollTop = 0
      break
    case 'walk':
      walkAction(arg, game, v, render)
      break
    case 'terrain':
      await terrainAction(arg, game, v, render)
      break
    case 'tx':
      if (['stop', 'line', 'run', 'passenger'].includes(arg)) remember()
      transitAction(game, v, command)
      render()
      if (['tab', 'section', 'stop', 'line', 'run', 'passenger'].includes(arg))
        el('panel').scrollTop = 0
      break
    case 'junction':
      junctionAction(arg, game, v, render)
      if (['lanes', 'lane-apply', 'lane-cancel'].includes(arg)) el('panel').scrollTop = 0
      break
    case 'tool':
      editor.tool(arg as Tool)
      break
    case 'district-id':
      remember()
      if (v.tool !== 'districts') editor.open('districts')
      districtAction(game, v, 'open', id)
      render()
      el('panel').scrollTop = 0
      break
    case 'district':
      districtAction(game, v, arg, Number(context))
      render()
      if (arg !== 'period') el('panel').scrollTop = 0
      break
    case 'inspect':
      editor.tool('inspect')
      break
    case 'freight':
      remember()
      v.growthMetric = 'orders'
      v.layer = 'growth'
      v.underground = false
      editor.inspect({ type: 'zone', id }, true)
      break
    case 'sector-demand':
      if (!v.demandSector) remember()
      editor.open('inspect')
      v.layer = 'growth'
      v.underground = false
      v.timeline = undefined
      v.demandSector = arg as NonNullable<typeof v.demandSector>
      v.growthMetric = v.demandSector
      render()
      el('panel').scrollTop = 0
      break
    case 'land-map':
    case 'mobility-map':
      remember()
      if (key === 'land-map') v.growthMetric = arg as typeof v.growthMetric
      v.layer = key === 'land-map' ? 'growth' : 'mobility'
      v.underground = false
      v.timeline = undefined
      editor.open('inspect')
      render()
      el('panel').scrollTop = 0
      break
    case 'growth-metric':
      v.demandSector = undefined
      v.growthMetric = arg as typeof v.growthMetric
      v.dirty = true
      render()
      break
    case 'mobility-direction':
    case 'mobility-measure':
    case 'mobility-metric':
      if (key === 'mobility-direction') v.mobilityDirection = arg as typeof v.mobilityDirection
      else if (key === 'mobility-measure') v.mobilityMeasure = arg as typeof v.mobilityMeasure
      else v.mobilityMetric = arg as typeof v.mobilityMetric
      v.dirty = true
      render()
      break
    case 'layer':
      layer(arg as typeof v.layer)
      break
    case 'underground':
      if (!v.canViewTunnels) {
        notify('Switch to Select or Road to inspect tunnels.')
        break
      }
      if (!['network', 'flow', 'speed'].includes(v.layer)) v.layer = 'network'
      v.underground = !v.underground
      v.dirty = true
      v.hover = undefined
      render()
      break
    case 'fit':
      v.follow = false
      v.fit(game)
      break
    case 'in':
      v.zoomBy(1.4)
      break
    case 'out':
      v.zoomBy(1 / 1.4)
      break
    case 'demand-clock':
      show(key, demandClock(game))
      break
    case 'demand': {
      const custom = el('demand-at') as HTMLInputElement
      if (arg === 'custom' && !custom.reportValidity()) return
      if (arg === 'now' || arg === 'live') applySetting(game, v, 'holdDemand', arg === 'now')
      else applySetting(game, v, 'demandTime', arg === 'custom' ? custom.value : arg)
      displayClock(game)
      dialog.close()
      break
    }
    case 'pause':
      playback.toggle(game.sim.time)
      break
    case 'rate':
      playback.select(id, game.sim.time)
      break
    case 'shift':
      playback.shift(id, game.sim.time)
      break

    case 'journey-scope':
      journeyScope = arg as JourneyScope
      update()
      break
    case 'service-mode':
      serviceMode = arg === 'all' ? undefined : (arg as Mode)
      update()
      break
    case 'journey-mode':
      journeyMode = arg as JourneyMode
      update()
      break
    case 'series':
      series = arg as Series
      update()
      break
    case 'window':
      windowSize = id
      update()
      break
    case 'undo':
    case 'redo':
      if (v.boundary) {
        districtAction(game, v, key)
        render()
        break
      }
      if (v.laneEdit) {
        junctionAction('lane-' + key, game, v, render)
        break
      }
      game.undo(key === 'redo')
      editor.tool(v.tool, v.stationWalk)
      break
    case 'follow':
      v.follow = !v.follow
      render()
      break
    case 'vehicle':
      if (game.sim.cars.has(id)) {
        remember()
        editor.inspect({ type: 'car', id }, true)
      } else notify('This vehicle has left the network.')
      break
    case 'driveway': {
      const site = previewPlace(game, v, command)
      if (site) {
        v.center(site.point)
        v.zoom = Math.max(3, v.zoom)
      }
      break
    }
    case 'previous-report':
      previousReport?.open()
      break
    case 'previous':
      editor.back()
      break
    case 'focus':
    case 'node-id':
    case 'zone-id':
      remember()
      if (context === 'entry') {
        if (key === 'focus') setRoadPeriod(Number(period))
        else v.districtMinutes = Number(period)
      } else if ((key === 'focus' || key === 'node-id') && modal === 'stats')
        setRoadPeriod(windowSize)
      editor.inspect(
        { type: key === 'focus' ? 'road' : key === 'zone-id' ? 'zone' : 'node', id },
        true,
      )
      if (context === 'entry')
        el('panel').querySelector('.entry-detail')?.scrollIntoView({ block: 'center' })
      break
    case 'queue-history':
      previousReport = reportBookmark()
      corridor = new Corridor(game, Math.abs(id), windowSize)
      corridor.select('corridor-mode', 'queue')
      corridor.select('corridor-direction', id < 0 ? 'reverse' : 'forward')
      show('corridor-view', corridor.html())
      dialog.scrollTop = 0
      corridor.center(el('modal'))
      break
    case 'timing':
      if (arg === 'open' || arg === 'profile') {
        if (dialog.open) previousReport = reportBookmark()
        timing =
          timingDrafts.get(command) ??
          new SignalTiming(
            game,
            Number(context),
            Number(period) || v.roadMinutes,
            arg === 'profile',
          )
        timingDrafts.set(command, timing)
        show('timing', timing.html())
        dialog.scrollTop = 0
      } else if (timing?.action(arg)) {
        dialog.close()
        v.dirty = true
        render()
        notify('Signal offsets applied. Ctrl+Z restores the previous settings.')
      }
      break
    case 'corridor-view':
      corridor = new Corridor(game, id, v.roadMinutes)
      show(key, corridor.html())
      corridor.center(el('modal'))
      break
    case 'corridor-mode':
    case 'corridor-window':
    case 'corridor-direction':
      corridor!.select(key, arg)
      show('corridor-view', corridor!.html())
      corridor!.center(el('modal'))
      break
    case 'road-edit':
      if (arg === 'find') remember()
      editor.editRoads(arg, Number(context))
      break
    case 'section':
      editor.sectionAction(arg)
      break
    case 'reverse':
    case 'corridor':
      editor.roadAction(key)
      break
    case 'remove':
      editor.remove(v.selection)
      break
    case 'route-choice':
      v.comparison!.action(v, arg, Number(context))
      render()
      break
    case 'swap':
    case 'replan': {
      const inputs = [el('route-0'), el('route-1')] as HTMLInputElement[]
      for (const input of inputs) {
        if (!input.reportValidity()) return
        if (!game.sim.graph.nodes.has(input.valueAsNumber))
          throw new Error('Junction ' + input.value + ' does not exist in this city.')
      }
      if (key === 'swap') inputs.reverse()
      const [from, to] = inputs.map((input) => input.valueAsNumber)
      const fit = key !== 'swap' && (from !== v.routeStart || to !== v.routeEnd)
      v.routeStart = from
      v.routeEnd = to
      editor.plan(fit)
      break
    }
    case 'timeline':
      v.roadEdit = undefined
      v.section = undefined
      if (arg === 'open' && (v.tool !== 'inspect' || (v.selection && v.selection.type !== 'road')))
        editor.tool('inspect')
      setTimeline(game, v, arg)
      render()
      break
    case 'directions':
      v.byDirection = !v.byDirection
      v.dirty = true
      break
    case 'traffic-metric':
      v.trafficMetric = arg as typeof v.trafficMetric
      syncRoadPeriod()
      v.dirty = true
      break
    case 'map-window':
      v.mapMinutes = id
      syncRoadPeriod()
      v.dirty = true
      break
    case 'district-window':
      v.districtMinutes = id
      runtime.watchDistrict(id ? undefined : districtId(game, v.selection))
      updateReport(el('detail'), detail(game, v.selection!, v))
      break
    case 'od-view':
    case 'od-mode':
    case 'od-purpose':
    case 'od-pair':
    case 'od-back':
      demandAction(game, v, key, arg, context, period)
      if (key === 'od-pair') render()
      else updateReport(el('detail'), detail(game, v.selection!, v))
      break
    case 'road-window':
    case 'roadstats':
      if (key === 'road-window') setRoadPeriod(id)
      else setRoadStats(v, arg)
      updateReport(el('detail'), detail(game, v.selection!, v))
      break
    case 'intent':
      clearDemandMap(v)
      v.intent = arg as typeof v.intent
      render()
      break
    case 'shape':
      v.shape = arg
      v.points = v.points.slice(0, 1)
      render()
      break
    case 'zoneStyle':
      v.zoneStyle = arg
      v.points = []
      render()
      break
    case 'finish':
      editor.finish()
      break
    case 'extend':
      editor.extend()
      break
    case 'back':
      v.points.pop()
      break
    case 'image':
      el('image').click()
      break
    case 'calibrate':
      v.points = []
      v.calibrate = !v.calibrate
      render()
      break
    case 'applyScale':
      editor.applyScale()
      break
    case 'removeImage':
      game.underlay = undefined
      editor.tool('trace')
      break
    case 'recovery':
      downloadRecovery()
      break
    case 'residents':
      if (arg === 'open' && dialog.open) previousReport = reportBookmark()
      if (!arg) previousReport = undefined
      residentAction(command, game, v, editor, dialog, show, render, remember)
      el('modal').dataset.resident = ['open', 'pin'].includes(arg) ? context : ''
      el('modal').dataset.neighborhood = arg === 'zone' ? context : ''
      break
    case 'inherit':
      show(
        key,
        inheritance(
          arg,
          context === 'enter' ? (el('inherit-seed') as HTMLInputElement).value : context,
        ),
      )
      dialog.scrollTop = 0
      break
    case 'history':
      show(key, '')
      await openHistory(
        el('modal'),
        game,
        (next, history) => cityFiles.switchTo(next, undefined, history),
        report,
      )
      break
    case 'files':
      await cityFiles.browse(arg)
      break
    case 'examples':
      show(key, newCities())
      break
    case 'save':
      await cityFiles.save(false)
      lastSave = performance.now()
      break
    case 'new': {
      const next = await startExample(arg)
      if (next) await cityFiles.switchTo(next)
      break
    }
    case 'open':
      el('open').click()
      break
    case 'export':
      download(
        game.city.name + '.json',
        JSON.stringify(await unpack(await snapshot())),
        'application/json',
      )
      break
    case 'csv': {
      const samples = game.sim.history.samples
      if (!samples.length) throw new Error('The first minute has not finished yet.')
      const data = [Object.keys(samples[0]), ...samples.map((s) => Object.values(s))]
        .map((r) => r.join(','))
        .join('\n')
      download(game.city.name + '-traffic.csv', data, 'text/csv')
      break
    }
    case 'baseline':
      game.pinBaseline(windowSize)
      update()
      break
    case 'unpin':
      game.baseline = undefined
      game.baselineTrips = undefined
      update()
      break
    case 'help':
      if (reader && dialog.open && modal === 'help') reader.open(arg)
      else {
        show(key, manual())
        reader = new ManualReader(arg)
      }
      break
    case 'city':
      show(key, citySettings(game, v))
      if (arg === 'mobility') field('mobility/enabled').scrollIntoView({ block: 'center' })
      break
    case 'trial':
      if (arg === 'saved') await cityFiles.browse('compare')
      else if (arg === 'open') show('trial', experimentPanel(game))
      else
        experimentAction(command, game, () => {
          if (dialog.open && modal === 'trial') el('modal').innerHTML = experimentPanel(game)
        })
      break
    case 'block': {
      const edge = Number(field('edge').value)
      if (!field('percent').reportValidity() || !field('clearance').reportValidity()) return
      const x = (game.sim.graph.edges.get(edge)!.length * Number(field('percent').value)) / 100
      runtime.block(
        edge,
        Number(field('lane').value),
        x,
        60 * Number(field('clearance').value),
        arg as 'Crash' | 'Works',
      )
      render()
      break
    }
    case 'clearIncident':
      runtime.clear(id)
      if (dialog.open) await action('events')
      else render()
      break
    case 'stats':
      if (arg === 'trend') windowSize = trend
      show(key, analytics(game, windowSize, series, journeyMode, journeyScope, serviceMode))
      break
    case 'cal':
      calendarAction(game, command)
      await action('events')
      break
    case 'events':
      show(key, events(game, id))
      break
    case 'region':
      if (!arg || Number.isFinite(id)) {
        region = new RegionPanel(game, id)
        show(key, region.shell())
        region.mount()
      } else region?.action(arg, Number(context))
      break
    case 'cancel':
      game.sim.demand.events.splice(id, 1)
      await action('events')
      break
    case 'schedule': {
      for (const input of dialog.querySelectorAll<HTMLInputElement>(
        'input[data-field=volume],input[data-field=wait],input[data-field=duration],input[data-field=stay]',
      ))
        if (!input.reportValidity()) return
      const type = field('type').value
      const start = game.sim.time + 60 * Number(field('wait').value)
      const wave = {
        zone: Number(field('venue').value),
        duration: 60 * Number(field('duration').value),
        volume: Number(field('volume').value),
      }
      if (type !== 'out') game.sim.demand.events.push({ ...wave, start, outbound: false })
      if (type !== 'in')
        game.sim.demand.events.push({
          ...wave,
          outbound: true,
          start: type === 'both' ? start + wave.duration + 60 * Number(field('stay').value) : start,
        })
      await action('events/' + wave.zone)
      break
    }
    case 'close':
      dialog.close()
      break
  }
}

async function change(target: HTMLInputElement) {
  const key = target.dataset.field
  if (target.id === 'open' || target.id === 'image') {
    const file = target.files?.[0]
    target.value = ''
    if (!file) return
    if (target.id === 'open') {
      const data = JSON.parse(await file.text())
      const next = data.state ? Game.load(data.state) : new Game(importMap(data))
      await cityFiles.switchTo(next, data.camera, data.history)
    } else {
      const active = game
      const underlay = await referenceImage(file, v)
      if (game === active) {
        game.underlay = underlay
        editor.tool('trace')
      }
    }
    return
  }
  if (key === 'hub' && v.selection?.type === 'zone') {
    const id = v.selection.id
    game.edit((city) => {
      const site = city.zones.find((z) => z.id === id)!
      if (target.value === 'factory') delete site.hub
      else site.hub = target.value as 'rail' | 'dock'
      delete site.enterprise
    })
    render()
    return
  }
  if (key?.startsWith('road-edit/')) {
    if (target.type === 'checkbox' || target.tagName === 'SELECT') {
      v.roadEdit?.update(key.slice(10), target)
      v.dirty = true
      render()
    }
    return
  }
  if (!key || key.startsWith('section/')) return
  if (
    (key === 'carAvailability' || key === 'parkingFee' || key === 'parkingSpaces') &&
    target.value === '' &&
    target.validity.valid
  )
    return editor.change(key, '')
  if (!target.reportValidity() || (target.type === 'number' && !target.value)) return
  const value =
    target.type === 'checkbox'
      ? target.checked
      : target.type === 'number'
        ? Number(target.value)
        : target.value
  if (key === 'landMetric') {
    if (value) await action('growth-metric/' + value)
    return
  }
  if (key === 'trend') {
    trend = Number(value)
    updateOverview(el('panel'), game, trend, true)
    return
  }
  if (key === 'cityName') {
    game.city.name = String(value).trim() || 'New town'
    render()
    return
  }
  if (key === 'auto') {
    game.policy.auto = !!value
    return
  }
  if (dialog.open) {
    if (key.startsWith('timing/') && target.tagName === 'SELECT')
      return timing?.change(key.slice(7), Number(value))
    if (key === 'trial-origin') return selectTrialOrigin(game, Number(value))
    if (key === 'trial-line') return selectTrialLine(game, Number(value))
    if (key === 'trial-district') return selectTrialDistrict(game, Number(value))
    if (key === 'trial-junction') return selectTrialJunction(game, Number(value))
    if (key.startsWith('cal/')) {
      if (calendarChange(game, key, value)) await action('events')
      return
    }
    if (modal !== 'city') return
    applySetting(game, v, key, value)
    if (v.layer === 'growth') v.dirty = true
    const preview = document.getElementById('market-preview')
    if (
      preview &&
      [
        'market',
        'pace',
        'densify',
        'boundary',
        'competition',
        'economy',
        'localMarkets',
        'housingCost',
        'investmentScale',
      ].includes(key)
    )
      preview.innerHTML = marketPreview(game)
    if (
      key === 'settlement' ||
      key === 'localMarkets' ||
      key === 'economy' ||
      key === 'mode' ||
      key === 'holdDemand' ||
      key === 'mobility/enabled'
    )
      await action('city')
    if (key === 'holdDemand' || key === 'demandTime') displayClock(game)
    return
  }
  if (key.startsWith('district/')) {
    districtChange(game, v, key.slice(9), String(value))
    render()
    return
  }
  if (key.startsWith('junction/')) return junctionChange(key.slice(9), value, game, v, render)
  if (key.startsWith('tx/')) {
    transitChange(game, v, key, value)
    render()
    return
  }
  try {
    editor.change(key, value)
  } catch (error) {
    if (key === 'bridge' || key === 'tunnel') render()
    throw error
  }
}

function bind() {
  bindJourneyHighlight(dialog)
  bindPreviews(el('panel'), () => game, v, render)
  const execute = (s: string) => action(s).catch(report)
  document.addEventListener('pointermove', (e) => {
    const target = e.target as Element
    if (modal === 'corridor-view') corridor?.track(e)
    const entry = target.closest<SVGSVGElement>('.entry-plot')
    if (entry) trackEntry(entry, e.clientX)
    const plot = target.closest<SVGSVGElement>('.plot')
    if (plot) track(plot, e.clientX, game)
    if (target !== map.canvas) v.hover = undefined
  })
  // A focus change can rebuild the inspector between pointerdown and click.
  // Keep the intended command if its original button was removed by blur.
  let pressed: HTMLElement | undefined,
    origin = { x: 0, y: 0 }
  document.addEventListener(
    'pointerdown',
    (e) => {
      pressed =
        (e.target as Element).closest<HTMLElement>('[data-action]:not(:disabled)') ?? undefined
      origin = { x: e.clientX, y: e.clientY }
    },
    true,
  )
  document.addEventListener('pointercancel', () => (pressed = undefined))
  document.addEventListener('click', (e) => {
    const replaced =
      e.detail &&
      pressed &&
      !pressed.isConnected &&
      Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 5
    const b = replaced ? pressed : (e.target as Element).closest<HTMLElement>('[data-action]')
    pressed = undefined
    if (b && !floating.handle(game, b.dataset.action!, e.shiftKey)) execute(b.dataset.action!)
    if (e.target === dialog) dialog.close()
  })
  document.addEventListener('change', (e) => change(e.target as HTMLInputElement).catch(report))
  document.addEventListener('input', (e) => {
    const target = e.target as HTMLInputElement
    if (modal === 'trial' && target.closest('#trial-options')) return updateTrialSettings(game)
    if (
      target.dataset.field?.startsWith('timing/') &&
      target.type === 'number' &&
      target.validity.valid
    )
      timing?.change(target.dataset.field.slice(7), target.valueAsNumber)
    if (
      v.roadEdit &&
      target.dataset.field?.startsWith('road-edit/') &&
      (target.type === 'text' || target.type === 'number')
    ) {
      v.roadEdit.update(target.dataset.field.slice(10), target)
      if (el('bulk-cost'))
        el('bulk-cost').textContent = v.roadEdit.charge.toLocaleString('en-US', {
          maximumFractionDigits: 0,
        })
    }
    if (target.dataset.field?.startsWith('section/')) v.section?.update(game)
    if (target.id === 'query') el('results').innerHTML = search(game.city, target.value)
  })
  dialog.addEventListener('close', () => {
    // The close event arrives on a later frame. Another dialog may already
    // be open, or focus may have returned to the time series selector.
    if (dialog.open) return
    timing = undefined
    timingDrafts = new Map()
    previousReport = undefined
    corridor = undefined
    reader = undefined
    region = undefined
    modal = ''
    if (v.tool === 'search' || (v.tool === 'inspect' && !v.selection && v.layer !== 'growth')) {
      updateToolbar()
      update()
    } else {
      const position = panelPosition(el('panel'))
      render()
      position()
    }
  })
  new ResizeObserver(() => map.resize()).observe(map.canvas)
  window.addEventListener('resize', () => map.resize())
  bindShortcuts(editor, dialog, execute, render)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cityFiles.save().catch(report)
    previous = performance.now()
    playback.refresh(game.sim.time)
  })
}

function frame(now: number) {
  const delta = previous ? Math.max(0, (now - previous) / 1000) : 0
  previous = now
  accumulator = runtime.update(playback.paused || document.hidden ? 0 : delta, playback.speed)
  editor.animate(delta)
  map.draw(game, accumulator)
  if (v.timeline !== undefined) updateTimelinePanel(game, v)
  if (
    !playback.paused &&
    now - lastUI >= 650 &&
    !document.querySelector('button:active,tr:active')
  ) {
    update(!dialog.querySelector('.journey-key:hover,.journey-key :focus-visible'))
    lastUI = now
  }
  playback.measure(now, game.sim.time)
  frames++
  if (now - lastCount >= 1000) {
    el('fps').textContent = Math.round((frames * 1000) / (now - lastCount)) + ' fps'
    frames = 0
    lastCount = now
  }
  if (now - lastSave > 45000 && modal !== 'files') {
    lastSave = now
    cityFiles.save().catch(report)
  }
  requestAnimationFrame(frame)
}

async function start() {
  onStorageWarning((message) => {
    const indicator = el('storage')
    indicator.hidden = false
    indicator.title = message
    indicator.textContent = storageStatus.recovery
      ? 'Recovery'
      : storageStatus.temporary
        ? 'Tab only'
        : 'Storage'
    notify(message)
  })
  restorePreferences()
  initBar()
  installTips()
  await cityFiles.start(() => example('linton'))
  bind()
  requestAnimationFrame(frame)
}
start().catch(report)
