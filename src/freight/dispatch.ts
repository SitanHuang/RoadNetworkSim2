import type { City } from '../core/model.ts'
import type { Hub } from './hubs.ts'
import { freightCars, freightRoute } from './rail.ts'

export const schedule = {
  rail: { headway: 900, capacity: 10 },
  dock: { headway: 1800, capacity: 40 },
}

export type DispatchReport = {
  queued: number
  dispatched: number
  departures: number
  exported: number
  next?: number
}

type HubState = DispatchReport & {
  id: number
  kind: Hub['kind']
  slot?: number
  since?: number
  until?: number
}
export type DispatchState = HubState[]
type Terminal = {
  hub: Hub
  route?: ReturnType<typeof freightRoute>
  state: HubState
}

function empty(hub: Hub): HubState {
  return { id: hub.id, kind: hub.kind, queued: 0, dispatched: 0, departures: 0, exported: 0 }
}

function book(state: HubState, time: number) {
  const { headway } = schedule[state.kind]
  state.slot = (Math.floor(time / headway) + 1) * headway
  state.next = state.slot
}

function depart({ state, route }: Terminal, time: number) {
  const load = Math.min(state.queued, schedule[state.kind].capacity)
  state.queued -= load
  state.dispatched += load
  state.departures++
  if (route) {
    state.since = time
    state.until = time + route.seconds
  } else state.exported += load
  if (state.queued) book(state, time)
  else {
    delete state.slot
    delete state.next
  }
}

export class Dispatch {
  private terminals = new Map<number, Terminal>()
  private nextEvent = Infinity

  configure(city: City, hubs: Hub[]) {
    const previous = this.terminals
    this.terminals = new Map()
    for (const hub of hubs) {
      const route = hub.kind === 'rail' ? freightRoute(city.transit!, hub) : undefined
      const prior = previous.get(hub.id)?.state
      const state = prior?.kind === hub.kind ? prior : empty(hub)
      this.terminals.set(hub.id, { hub, route, state })
    }
    this.reschedule()
  }

  arrive(hubId: number, time: number) {
    const terminal = this.terminals.get(hubId)
    if (!terminal) return
    this.step(time)
    const { state } = terminal
    if (!state.queued) {
      book(state, time)
      this.nextEvent = Math.min(this.nextEvent, state.next!)
    }
    state.queued++
  }

  private reschedule() {
    this.nextEvent = Infinity
    for (const { state } of this.terminals.values())
      this.nextEvent = Math.min(this.nextEvent, state.next ?? Infinity, state.until ?? Infinity)
  }

  step(time: number) {
    while (this.nextEvent <= time) {
      const now = this.nextEvent
      const busy = new Map<number, number>()
      const due: Terminal[] = []
      for (const terminal of this.terminals.values()) {
        const { state, route } = terminal
        if (state.until === now) {
          state.exported = state.dispatched
          delete state.since
          delete state.until
        }
        if (route && state.until !== undefined) busy.set(route.direction, state.until)
        if (state.next === now) due.push(terminal)
      }
      // Preserve the original slot when the line is occupied, so a busy
      // terminal cannot repeatedly take another terminal's turn.
      due.sort((a, b) => a.state.slot! - b.state.slot! || a.hub.id - b.hub.id)
      for (const terminal of due) {
        const { route, state } = terminal
        const clear = route && busy.get(route.direction)
        if (clear !== undefined) state.next = clear
        else {
          depart(terminal, now)
          if (route) busy.set(route.direction, state.until!)
        }
      }
      this.reschedule()
    }
  }

  report(hubId: number): DispatchReport {
    const state = this.terminals.get(hubId)?.state
    if (!state) return { queued: 0, dispatched: 0, departures: 0, exported: 0 }
    const { queued, dispatched, departures, exported, next } = state
    return { queued, dispatched, departures, exported, next }
  }

  track(id: number) {
    return this.terminals.get(id)?.route?.track
  }

  trains(time: number) {
    const trains = []
    for (const { route, state } of this.terminals.values()) {
      const { since, until } = state
      if (!route || since === undefined || until === undefined || time >= until) continue
      const cars = freightCars(route.track, (time - since) / (until - since))
      trains.push({ id: state.id, cars, until, load: state.dispatched - state.exported })
    }
    return trains
  }

  ships() {
    const ships = []
    for (const { hub, state } of this.terminals.values()) {
      const { berth, point } = hub
      if (!berth || !state.queued) continue
      const angle = Math.atan2(berth.y - point.y, berth.x - point.x) - Math.PI / 2
      ships.push({
        id: state.id,
        point: berth,
        angle,
        load: Math.min(state.queued, schedule.dock.capacity),
      })
    }
    return ships
  }

  save(): DispatchState {
    return Array.from(this.terminals.values(), ({ state }) => ({ ...state }))
  }

  restore(data: DispatchState = []) {
    for (const terminal of this.terminals.values()) terminal.state = empty(terminal.hub)
    for (const state of data) {
      const terminal = this.terminals.get(state.id)
      if (terminal?.hub.kind === state.kind) terminal.state = { ...state }
    }
    this.reschedule()
  }
}
