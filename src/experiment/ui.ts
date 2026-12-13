import { modeRows } from './mode-results.ts'
import { junctionRows } from './junction-results.ts'
import type { Game } from '../city/game.ts'
import type { Surge } from '../core/demand.ts'
import type { City } from '../core/model.ts'
import type { Request } from '../runtime/worker.ts'
import { btn, clock, el, esc, head, num } from '../ui/html.ts'
import type { Comparison, TrialSpec } from './compare.ts'
import { results } from './results.ts'

import { startWorker } from '../runtime/launch.ts'

type Settings = Required<
  Pick<TrialSpec, 'start' | 'minutes' | 'warmup' | 'limit' | 'seed' | 'multimodal'>
>
type Run = {
  settings: Settings
  revision: number
  result: Comparison
  junction?: number
  origin?: number
}
type State = {
  reference: City
  events: Surge[]
  scale: number
  demandMinute?: number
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

function pin(game: Game, previous: boolean) {
  disposeExperiment(game)
  const city = previous ? game.previousLayout! : game.city
  const start = Math.floor(game.sim.time / 60) * 60
  sessions.set(game, {
    reference: structuredClone(city),
    scale: game.scale,
    demandMinute: game.policy.demandMinute,
    events: structuredClone(game.sim.demand.events),
    source: previous ? 'Previous layout' : 'Revision ' + game.revision,
    settings: { start, minutes: 15, warmup: 5, limit: 30, seed: 1729, multimodal: false },
    improvements: false,
    progress: 0,
  })
}

const day = (s: number) => Math.floor(s / 86400) + 1
function parameters(settings: Settings) {
  const field = (name: string, label: string, value: number, min: number, max: number) =>
    `<label class="row"><span>${label}</span><input required type="number" name="${name}" min="${min}" max="${max}" value="${value}"></label>`
  const { start, minutes, warmup, limit, seed } = settings
  return `<section id="trial-options"><div class="grid">
    <div>${field('day', 'Simulation day', day(start), 1, 100000)}
      <label class="row"><span>From</span><input required type="time" step="60" name="start" value="${clock(start)}"></label>
      ${field('minutes', 'Departure window (min)', minutes, 1, 1440)}</div>
    <div>${field('warmup', 'Warm-up (min)', warmup, 0, 60)}
      ${field('limit', 'Time limit per trip (min)', limit, 1, 120)}
      ${field('seed', 'Random seed', seed, 0, 4294967295)}</div>
    </div><label class="line" title="Apply car availability, parking, walking settings and scheduled services in each plan to the same travellers. Longer runs may be needed for transfers.">
    <input type="checkbox" name="multimodal" ${settings.multimodal ? 'checked' : ''}> Include walking and scheduled transit</label><p>Enable this option to compare car availability and parking. Up to 1,440 minutes of departures can be tested. A full day on a large network can take several minutes.</p></section>`
}

function readSettings(): Settings | undefined {
  let multimodal = false
  const values: Record<string, number> = {}
  for (const input of el('trial-options').querySelectorAll('input')) {
    if (!input.reportValidity()) return
    if (input.type === 'checkbox') multimodal = input.checked
    else values[input.name] = input.valueAsNumber
  }
  const { day, start, minutes, warmup, limit, seed } = values
  return { multimodal, start: (day - 1) * 86400 + start / 1000, minutes, warmup, limit, seed }
}

function startTrial(game: Game, state: State, settings: Settings, render: () => void) {
  const worker = startWorker()
  state.worker = worker
  state.progress = 0
  state.settings = settings
  state.error = undefined
  const revision = game.revision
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
    after: game.city,
    scale: state.scale,
    demandMinute: state.demandMinute,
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
  const { start, minutes, seed, warmup, limit } = settings
  return `Day ${day(start)} · ${clock(start)}–${clock(start + minutes * 60)}${day(start + minutes * 60) > day(start) ? ' (+1 day)' : ''} · ${Math.min(start / 60, warmup)} min warm-up · ${limit} min limit · Seed ${seed} · ${settings.multimodal ? 'All modes' : 'Roads only'}`
}

export function selectTrialOrigin(game: Game, id: number) {
  const run = sessions.get(game)?.previous
  if (!run?.result.modes) return
  run.origin = id
  el('trial-mode-results').innerHTML = modeRows(run.result, id)
}

export function selectTrialJunction(game: Game, id: number) {
  const run = sessions.get(game)?.previous
  const junction = run?.result.junctions.find((j) => j.id === id)
  if (!run || !junction) return
  run.junction = id
  el('trial-junction-results').innerHTML = junctionRows(game, junction)
}

export function experimentPanel(game: Game) {
  const state = sessions.get(game)
  const title = head('Compare plans', 'close')
  const back = btn('stats', 'Statistics')
  if (!state)
    return `${title}<section>
    <h3>Reference plan A</h3>
    <p>Pin the current layout and demand. Edit roads, signals, walking links or transit services, then return here to compare the two plans with the same trips.</p>
    <p>Both runs start with empty roads. Growth and incidents are off. Walking and scheduled transit are optional. The reference and results stay available until you switch cities or reload.</p>
    <div class="line">${back}${btn('trial/pin', 'Pin current plan', 'solid')}
    ${game.previousLayout ? btn('trial/previous', 'Use previous layout') : ''}</div>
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
  return `${title}<section><div class="grid">
    <div><h3>A · ${esc(state.reference.name)} · ${state.source}</h3>
      <small>${num(state.reference.roads.length)} roads · ${num(state.reference.zones.length)} districts · ${state.scale}× demand · ${state.events.length} event waves</small></div>
    <div><h3>B · ${esc(game.city.name)} · Revision ${game.revision}</h3>
      <small>${num(game.city.roads.length)} roads · ${num(game.city.zones.length)} districts · Same requests as A</small></div>
    </div>
    ${state.demandMinute === undefined ? '' : `<p>Routine and gateway demand held at ${clock(state.demandMinute * 60)} in both plans. Events follow the selected day and time.</p>`}
    <p>Both runs start with empty roads. Demand comes from A. Growth and incidents are off. Repeat with another seed to check sensitivity.</p>
    </section>
    ${parameters(state.settings)}
    <section><div class="line">${back}${btn('trial/clear', 'Clear reference')}
      ${btn('close', 'Return to map')}<span class="space"></span>${btn('trial/run', 'Run comparison', 'solid')}</div>
      ${state.error ? `<p class="bad">${esc(state.error)}</p>` : ''}
      ${previous ? `<p>Last result · Revision ${previous.revision} · ${summary(previous.settings)}</p>` : ''}
      ${previous && previous.revision !== game.revision ? '<p class="bad">The plan has changed since this run. Run again to include the edits.</p>' : ''}
    </section>
    ${previous ? results(game, previous.result, state.improvements, previous.junction, previous.origin) : ''}`
}

export function experimentAction(command: string, game: Game, render: () => void) {
  const key = command.split('/')[1]
  const state = sessions.get(game)
  if (key === 'pin' || key === 'previous') pin(game, key === 'previous')
  else if (key === 'clear') disposeExperiment(game)
  else if (state) {
    if (key === 'cancel') stop(state)
    if (key === 'best' || key === 'worst') state.improvements = key === 'best'
    if (key === 'run' && !state.worker) {
      const settings = readSettings()
      if (!settings) return
      startTrial(game, state, settings, render)
    }
  }
  render()
}
