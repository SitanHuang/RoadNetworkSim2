import { weekday } from '../events/calendar.ts'
import { modeRows } from './mode-results.ts'
import { lineRows, serviceChanges, startupGuide, startupTime } from './line-results.ts'
import { junctionRows } from './junction-results.ts'
import type { Game } from '../city/game.ts'
import type { Surge } from '../core/demand.ts'
import type { City } from '../core/model.ts'
import { Graph } from '../core/routes.ts'
import { dt } from '../core/simulation.ts'
import { bounds } from '../core/space.ts'
import { TransitNetwork } from '../transit/network.ts'
import type { Save } from '../runtime/archive.ts'
import type { Request } from '../runtime/worker.ts'
import { btn, clock, el, esc, head, num } from '../ui/html.ts'
import type { Comparison, TrialSpec } from './compare.ts'
import { results } from './results.ts'
import { districtRows } from './district-results.ts'

import { startWorker } from '../runtime/launch.ts'

type Settings = Required<
  Pick<TrialSpec, 'start' | 'minutes' | 'warmup' | 'limit' | 'seed' | 'multimodal'>
>
type Run = {
  settings: Settings
  revision?: number
  result: Comparison
  junction?: number
  origin?: number
  line?: number
  district?: number
}
type SavedPlan = { save: Save; label: string }
type Candidate = { city: City; label: string; startup: ReturnType<typeof startupTime> }
type State = {
  reference: City
  saved: boolean
  candidate?: Candidate
  events: Surge[]
  scale: number
  demandMinute?: number
  market?: TrialSpec['market']
  source: string
  settings: Settings
  previous?: Run
  improvements: boolean
  worker?: Worker
  progress: number
  error?: string
}

const sessions = new WeakMap<Game, State>()

function stop(state: State) {
  const active = state.worker
  state.worker = undefined
  active?.terminate()
}

export function disposeExperiment(game: Game) {
  const state = sessions.get(game)
  if (state) stop(state)
  sessions.delete(game)
}

function savedCandidate(plan: SavedPlan): Candidate {
  const city = structuredClone(plan.save.state.city)
  // Keep only the warm-up estimate. The trial worker builds its own graph.
  const network = city.transit?.lines.length ? new TransitNetwork(city, new Graph(city)) : undefined
  return { city, label: plan.label, startup: startupTime(network) }
}

export function loadTrialPlans(game: Game, reference: SavedPlan, alternative?: SavedPlan) {
  pin(game, reference, alternative && savedCandidate(alternative))
}

function pin(game: Game, reference: 'pin' | 'previous' | SavedPlan, candidate?: Candidate) {
  const saved = typeof reference === 'object' ? reference.save.state : undefined
  const { scale, policy } = saved ?? game
  const city = reference === 'previous' ? game.previousLayout! : (saved?.city ?? game.city)
  const time = saved ? saved.simulation.tick * dt : game.sim.time
  const start = Math.max(1, Math.floor(time / 86400)) * 86400
  const source =
    typeof reference === 'object'
      ? 'Saved · ' + reference.label
      : reference === 'previous'
        ? 'Layout before revision ' + game.revision
        : 'Revision ' + game.revision
  disposeExperiment(game)
  sessions.set(game, {
    reference: structuredClone(city),
    saved: !!saved,
    candidate,
    scale,
    demandMinute: policy.demandMinute,
    market: policy.market,
    events: structuredClone(saved ? (saved.simulation.events ?? []) : game.sim.demand.events),
    source,
    settings: { start, minutes: 1440, warmup: 60, limit: 90, seed: 1729, multimodal: true },
    improvements: false,
    progress: 0,
  })
}

function startup(game: Game, state: State) {
  return state.candidate?.startup ?? startupTime(game.sim.transit.network)
}

const day = (s: number) => Math.floor(s / 86400) + 1
const timestamp = (s: number) => `Day ${day(s)} (${weekday(s)}) ${clock(s)}`

function period({ start, minutes }: Settings) {
  const hours = Math.floor(minutes / 60)
  const remaining = minutes % 60
  const duration = [hours && hours + ' h', remaining && remaining + ' min']
    .filter(Boolean)
    .join(' ')
  return `${duration} · ${timestamp(start)} → ${timestamp(start + minutes * 60)}`
}

function schedule(settings: Settings) {
  const { start, minutes, warmup, limit } = settings
  const begin = Math.max(0, start - warmup * 60)
  const setup = begin < start ? 'Warm-up starts ' + timestamp(begin) + '.' : 'No warm-up.'
  return `${period(settings)}. Trips requested during this period count. ${setup} Trips requested near the end may continue until ${timestamp(start + (minutes + limit) * 60)}.`
}

function parameters(state: State, game: Game) {
  const { settings } = state
  const field = (name: string, label: string, value: number, min: number, max: number) =>
    `<label class="row"><span>${label}</span><input required type="number" name="${name}" min="${min}" max="${max}" value="${value}"></label>`
  const { start, minutes, warmup, limit, seed } = settings
  return `<section id="trial-options"><div class="grid">
    <div>${field('day', 'Simulation day', day(start), 1, 100000)}
      <label class="row"><span>Start time</span><input required type="time" step="60" name="start" value="${clock(start)}"></label>
      ${field('minutes', 'Simulation duration (min)', minutes, 1, 1440)}</div>
    <div>${field('warmup', 'Warm-up (min)', warmup, 0, 60)}
      ${field('limit', 'Time limit per trip (min)', limit, 1, 120)}
      ${field('seed', 'Random seed', seed, 0, 4294967295)}</div>
    </div><p id="trial-schedule">${schedule(settings)}</p>
    <label class="line" title="Apply car availability, parking, walking settings and scheduled services in each plan to the same travellers. Longer runs may be needed for transfers.">
    <input type="checkbox" name="multimodal" ${settings.multimodal ? 'checked' : ''}> Include walking and scheduled transit</label>
    <p class="trial-all">All modes · Each plan uses its own services, walking links and parking rules.${startupGuide(startup(game, state))}</p>
    <p class="trial-roads bad"><strong>Roads only</strong> · Changes to line headways, stations, walking links and local parking rules are excluded. District impacts require all modes.</p></section>`
}

function readSettings(validate = true): Settings | undefined {
  let multimodal = true
  const values: Record<string, number> = {}
  for (const input of el('trial-options').querySelectorAll('input')) {
    if (validate ? !input.reportValidity() : !input.validity.valid) return
    if (input.type === 'checkbox') multimodal = input.checked
    else values[input.name] = input.valueAsNumber
  }
  const { day, start, minutes, warmup, limit, seed } = values
  return { multimodal, start: (day - 1) * 86400 + start / 1000, minutes, warmup, limit, seed }
}

function edited(previous: Run, game: Game) {
  return previous.revision !== undefined && previous.revision !== game.revision
}

function changed(previous: Run, settings: Settings) {
  return (Object.keys(settings) as (keyof Settings)[]).some(
    (key) => settings[key] !== previous.settings[key],
  )
}

// Keep valid settings when the dialog closes or a result filter changes.
export function updateTrialSettings(game: Game) {
  const state = sessions.get(game)
  if (!state || state.worker) return
  const settings = readSettings(false)
  if (settings) state.settings = settings
  el('trial-schedule').textContent = settings ? schedule(settings) : ''
  if (!state.previous || edited(state.previous, game)) return
  const stale = !settings || changed(state.previous, settings)
  el('trial-changed').hidden = !stale
  el('trial-output').hidden = stale
}

function startTrial(game: Game, state: State, settings: Settings, render: () => void) {
  const worker = startWorker()
  state.worker = worker
  state.progress = 0
  state.settings = settings
  state.error = undefined
  const revision = state.candidate ? undefined : game.revision
  const fail = (error: string) => {
    if (state.worker !== worker) return
    stop(state)
    state.error = error
    render()
  }
  worker.onerror = (event) => fail(event.message || 'The comparison worker stopped.')
  worker.onmessageerror = () => fail('The comparison result could not be read.')
  worker.onmessage = ({ data }) => {
    if (state.worker !== worker) return
    if (data.type === 'trial-progress') state.progress = data.fraction
    if (data.type === 'trial-result') {
      state.previous = { settings, revision, result: data.result }
      state.improvements = false
      stop(state)
    }
    render()
  }
  const spec: TrialSpec = {
    ...settings,
    before: state.reference,
    after: state.candidate?.city ?? game.city,
    scale: state.scale,
    demandMinute: state.demandMinute,
    market: state.market,
    events: state.events,
  }
  try {
    worker.postMessage({ type: 'compare', spec } satisfies Request)
  } catch (error) {
    stop(state)
    throw error
  }
}

function summary(settings: Settings) {
  const { start, seed, warmup, limit } = settings
  return `${period(settings)} · ${Math.min(start / 60, warmup)} min warm-up · ${limit} min limit · Seed ${seed} · ${settings.multimodal ? 'All modes' : 'Roads only'}`
}

export function selectTrialOrigin(game: Game, id: number) {
  const run = sessions.get(game)?.previous
  if (!run?.result.modes) return
  run.origin = id
  el('trial-mode-results').innerHTML = modeRows(run.result, id)
}

export function selectTrialLine(game: Game, id: number) {
  const run = sessions.get(game)?.previous
  const line = run?.result.lines?.find((l) => l.id === id)
  if (!run || !line) return
  run.line = id
  el('trial-line-results').innerHTML = lineRows(line)
}

export function selectTrialDistrict(game: Game, id: number) {
  const run = sessions.get(game)?.previous
  const area = run?.result.districts?.find((d) => d.id === id)
  if (!run || !area) return
  run.district = id
  el('trial-district-results').innerHTML = districtRows(area)
}

export function selectTrialJunction(game: Game, id: number) {
  const state = sessions.get(game)
  const run = state?.previous
  const junction = run?.result.junctions.find((j) => j.id === id)
  if (!run || !junction) return
  run.junction = id
  el('trial-junction-results').innerHTML = junctionRows(
    state?.candidate ? undefined : game,
    junction,
  )
}

function identityWarning(a: City, b: City) {
  const nodes = new Map(b.nodes.map((n) => [n.id, n]))
  const zones = new Map(b.zones.map((z) => [z.id, z]))
  const warn = (reason: string) =>
    `<p class="bad"><strong>Check the maps.</strong> ${reason} Zones, junctions and lines are paired by ID, so unrelated cities can give misleading results.</p>`
  if (a.nodes.length && !a.nodes.some((n) => nodes.has(n.id)))
    return warn('B has none of the junction IDs from A.')
  if (a.zones.length && !a.zones.some((z) => zones.has(z.id)))
    return warn('B has none of the zone IDs from A.')
  for (const node of a.nodes) {
    const other = nodes.get(node.id)
    if (other && (other.x !== node.x || other.y !== node.y))
      return warn(`Junction ${esc(node.id)} is in different locations in A and B.`)
  }
  for (const zone of a.zones) {
    const other = zones.get(zone.id)
    if (!other) continue
    // The largest part of a divided zone retains its ID.
    const p = bounds(zone.polygon),
      q = bounds(other.polygon)
    if (p.right < q.left || q.right < p.left || p.bottom < q.top || q.bottom < p.top)
      return warn(`Zone ${esc(zone.id)} is in different locations in A and B.`)
  }
  return ''
}

export function experimentPanel(game: Game) {
  const state = sessions.get(game)
  const title = head('Compare plans', 'close')
  const back = btn('stats', 'Statistics')
  const saved = btn('trial/saved', 'Choose saved plans')
  if (!state)
    return `${title}<section>
    <h3>Reference plan A</h3>
    <p>Pin the current layout and demand. Edit roads, signals, walking links or transit services, then return here to compare the two plans with the same trips.</p>
    <p>By default, both plans run for a full day with walking and scheduled transit. Growth and incidents are off.</p>
    ${game.previousLayout ? '<p>To test the last layout or service edit, choose <b>Use previous layout</b>. Name and colour changes are skipped.</p>' : ''}
    <p>You can also compare a saved version of a city with the current map or another save.</p>
    <div class="line">${back}${btn('trial/pin', 'Pin current plan', 'solid')}
    ${game.previousLayout ? btn('trial/previous', 'Use previous layout') : ''}${saved}</div>
  </section>`
  if (state.worker) {
    const done = Math.floor(state.progress * 100)
    return `${title}<section><h3>Running both plans · ${done}%</h3>
      <progress class="wide" value="${done}" max="100" aria-label="Comparison progress"></progress>
      <p>${summary(state.settings)}</p>
      <p>The comparison continues in the background if you close this window.</p>
      <div class="line">${back}${btn('trial/cancel', 'Cancel run')}</div></section>`
  }
  const previous = state.previous
  const candidate = state.candidate?.city ?? game.city
  const source = state.candidate
    ? 'Saved · ' + esc(state.candidate.label)
    : 'Current map · Revision ' + game.revision
  const layoutChanged = previous && edited(previous, game)
  const stale = previous && changed(previous, state.settings)
  return `${title}<section><div class="grid">
    <div><h3 style="overflow-wrap:anywhere">A · ${esc(state.reference.name)} · ${esc(state.source)}</h3>
      <small>${num(state.reference.roads.length)} roads · ${num(state.reference.zones.length)} zones · ${esc(state.scale)}× demand · ${state.events.length} event waves</small></div>
    <div><h3 style="overflow-wrap:anywhere">B · ${esc(candidate.name)} · ${source}</h3>
      <small>${num(candidate.roads.length)} roads · ${num(candidate.zones.length)} zones · Same requests as A</small></div>
    </div>
    ${state.saved ? identityWarning(state.reference, candidate) : ''}
    ${state.demandMinute === undefined ? '' : `<p>Routine and gateway demand held at ${clock(state.demandMinute * 60)} in both plans. Events follow the selected day and time.</p>`}
    ${serviceChanges(state.reference, candidate)}
    <p>Both plans start empty with demand from A. Growth and incidents are off. The ${esc(state.market ?? 'local')} market is used for both expansion estimates. A full day can take several minutes.</p>
    </section>
    ${parameters(state, game)}
    <section><div class="line">${back}${saved}${btn('trial/clear', state.candidate ? 'Clear plans' : 'Clear reference')}
      ${btn('close', 'Return to map')}<span class="space"></span>${btn('trial/run', 'Run comparison', 'solid')}</div>
      ${state.error ? `<p class="bad">${esc(state.error)}</p>` : ''}
      ${previous ? `<p>Last result · ${previous.revision === undefined ? 'Saved plans' : 'Revision ' + previous.revision} · ${summary(previous.settings)}</p>` : ''}
      ${layoutChanged ? '<p class="bad">Plan B has changed. Run again to include the edits.</p>' : ''}
      ${previous && !layoutChanged ? `<p id="trial-changed" class="bad" ${stale ? '' : 'hidden'}>The comparison settings have changed. Run again or restore the previous settings to see the results.</p>` : ''}
    </section>
    ${previous && !layoutChanged ? `<div id="trial-output" ${stale ? 'hidden' : ''}>${results(state.candidate ? undefined : game, previous.result, state.improvements, previous.junction, previous.origin, previous.line, previous.district, timestamp(previous.settings.start + previous.settings.minutes * 60))}</div>` : ''}`
}

export function experimentAction(command: string, game: Game, render: () => void) {
  const key = command.split('/')[1]
  const state = sessions.get(game)
  if (key === 'pin' || key === 'previous') pin(game, key)
  else if (key === 'clear') disposeExperiment(game)
  else if (state) {
    if (key === 'cancel') stop(state)
    if (key === 'best' || key === 'worst') state.improvements = key === 'best'
    if (key === 'warmup') {
      const settings = readSettings()
      if (!settings) return
      state.settings = { ...settings, warmup: startup(game, state).warmup }
    }
    if (key === 'run' && !state.worker) {
      const settings = readSettings()
      if (!settings) return
      startTrial(game, state, settings, render)
    }
  }
  render()
}
