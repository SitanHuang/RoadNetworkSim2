import { loseRider } from './model.ts'
import { recordBoardings } from './boarding.ts'
import type { Trip } from '../core/demand.ts'
import type { Direction, Line, Rider, ServiceRun, TransitState } from './model.ts'
import type { Pattern, TransitNetwork } from './network.ts'
import { busRunningTime, circuit, nextDeparture } from './network.ts'
import { observeDeparture, observeTiming } from './survey.ts'
import { holdApproach, holdDeparture, platformFree } from './signals.ts'
import { beginWalk } from './walking.ts'
import { observeArrival } from './reliability.ts'

const serviceId = (run: ServiceRun) => run.line * run.direction

// Buses arrive via the road simulation. Trains arrive on the service
// clock, subject to the section and platform reservations.
export class ServiceOperations {
  private readonly state: TransitState
  private readonly network: TransitNetwork

  constructor(state: TransitState, network: TransitNetwork) {
    this.state = state
    this.network = network
  }

  approach(rider: Rider, time: number) {
    const leg = rider.legs[rider.leg]
    if (!beginWalk(this.network, rider, time)) {
      loseRider(this.state, rider)
      return
    }
    const queue = (this.state.queues[leg.from] ??= [])
    // Order by arrival at the platform, since access walks have different lengths.
    let pos = queue.length
    while (pos > 0 && queue[pos - 1].ready > rider.ready) pos--
    queue.splice(pos, 0, rider)
  }

  private unload(run: ServiceRun, stop: number, time: number) {
    const before = run.riders.length
    run.riders = run.riders.filter((r) => {
      if (r.legs[r.leg].to !== stop) return true
      if (++r.leg === r.legs.length) {
        if (beginWalk(this.network, r, time)) this.state.walking.push(r)
        else loseRider(this.state, r)
      } else this.approach(r, time)
      return false
    })
    run.alighted = before - run.riders.length
  }

  arrive(run: ServiceRun, time: number) {
    const p = this.network.patterns.get(serviceId(run))!
    if (run.expectedArrival !== undefined) {
      if (this.network.city.mobility) observeArrival(this.state, run, time - run.expectedArrival)
      delete run.expectedArrival
    }
    this.unload(run, p.stops[++run.index], time)
    if (run.retiring && !run.riders.length) return false
    delete run.signal
    run.status = 'boarding'
    run.since = time
    run.until = time + p.line.dwell
    if (run.index === p.stops.length - 1) {
      if (!p.line.loop) return false
      run.index = 0
      const { fleet, period } = circuit(p)
      const slot = run.slot! + period
      if (nextDeparture(p.line, slot) !== slot || this.fleet(p) > fleet) {
        // Finish through journeys, even if their destination comes after
        // the last scheduled departure from the first station.
        if (!run.riders.length) return false
        run.retiring = true
      } else {
        run.slot = slot
        run.timetable = p.offsets.map((offset) => slot + offset)
        run.until = Math.max(run.until, slot)
      }
    } else if (run.slot !== undefined && !run.retiring)
      run.until = Math.max(run.until, run.slot + p.offsets[run.index])
    return true
  }

  private doorsOpen(run: ServiceRun, time: number, line: Line, stop: number) {
    const queue = run.retiring ? undefined : this.state.queues[stop]
    let boarding = 0
    if (queue)
      for (const rider of queue) {
        if (rider.ready > time || boarding >= line.capacity - run.riders.length) break
        const leg = rider.legs[rider.leg]
        if (leg.line === run.line && leg.direction === run.direction) boarding++
      }
    const doors =
      line.mode === 'bus'
        ? 4 + Math.max(1.5 * run.alighted, 2 * boarding)
        : 10 + (run.alighted + boarding) / 8
    run.until = run.since + Math.max(line.dwell, doors)
    return time < run.until
  }

  private held(run: ServiceRun, time: number, line: Line) {
    const calls = (this.state.lastCall[serviceId(run)] ??= [])
    const last = calls[run.index]
    const stats = this.state.counts[line.id]
    let short: boolean | undefined
    if (last !== undefined && run.index > 0) {
      const gap = time - last
      const hold = Math.min(last + 0.8 * line.headway, run.since + line.dwell + 120) - time
      if (line.mode === 'bus' && line.hold && hold > 0) {
        stats.held += hold
        run.until = time + hold
        return true
      }
      if (gap <= 4 * line.headway) {
        short = gap < 0.5 * line.headway
        if (short) stats.short++
        stats.gaps++
        const relative = gap / line.headway
        stats.gapSum += relative
        stats.gapSquares += relative * relative
      }
    }
    if (run.index > 0 && !run.retiring)
      observeTiming(this.state, line.id, run.timetable?.[run.index], short)
    calls[run.index] = time
    return false
  }

  private board(run: ServiceRun, line: Line, stop: number, time: number) {
    const stats = this.state.counts[run.line]
    const { boarded, denied, wait } = stats
    const first = run.riders.length
    const bin = this.state.history.at(-1)!
    const queue = run.retiring ? undefined : this.state.queues[stop]
    if (queue)
      this.state.queues[stop] = queue.filter((r) => {
        if (r.ready > time) return true
        const leg = r.legs[r.leg]
        if (leg.line !== run.line || leg.direction !== run.direction) return true
        if (run.riders.length >= line.capacity) {
          stats.denied++
          bin.denied++
          return true
        }
        delete r.footpath
        run.riders.push(r)
        stats.boarded++
        bin.boarded++
        stats.wait += time - r.ready
        r.wait += time - r.ready
        if (r.leg) this.state.totals.transfers++
        return false
      })
    if (stats.boarded !== boarded || stats.denied !== denied) {
      const mode = bin.byMode?.[line.mode]
      if (mode) {
        mode.boarded += stats.boarded - boarded
        mode.denied += stats.denied - denied
      }
      this.state.activity[line.id].samples.push([time, boarded, denied, wait])
    }
    if (run.riders.length > first)
      recordBoardings(this.state.boardings!, time, line.id, stop, run.riders, first)
    stats.peak = Math.max(stats.peak, run.riders.length)
  }

  private depart(run: ServiceRun, time: number, pending: Trip[]) {
    const p = this.network.patterns.get(serviceId(run))!
    if (p.line.mode !== 'bus') {
      const busy = this.state.runs.some(
        (other) =>
          other !== run &&
          serviceId(other) === serviceId(run) &&
          other.index === run.index &&
          other.status === 'moving',
      )
      if (busy || holdDeparture(p, this.state.runs, run.index, time)) return
    }
    const stop = p.stops[run.index],
      next = p.stops[run.index + 1]
    if (this.doorsOpen(run, time, p.line, stop) || this.held(run, time, p.line)) return
    if (!run.index && !run.retiring) this.state.counts[run.line].departures++
    this.board(run, p.line, stop, time)
    observeDeparture(this.state, run, p.line, stop)
    run.status = 'moving'
    run.since = time
    run.until = time + p.duration[run.index]
    if (this.network.city.mobility)
      run.expectedArrival =
        p.line.mode === 'bus'
          ? time + busRunningTime(this.network.graph, p.paths[run.index])
          : run.until
    if (p.line.mode === 'bus') {
      const origin = this.network.nodes.get(stop)!,
        target = this.network.nodes.get(next)!
      pending.push({
        origin,
        target,
        source: -origin,
        destination: -target,
        vehicle: 'bus',
        purpose: p.line.name,
        start: time,
        busRun: run.id,
      })
    }
  }

  private fleet(pattern: Pattern) {
    let active = 0
    for (const r of this.state.runs)
      if (!r.retiring && r.line === pattern.line.id && r.direction === pattern.direction) active++
    return active
  }

  private launch(line: Line, time: number) {
    const { state } = this
    const departure = (state.departures[line.id] ??= nextDeparture(line, time))
    if (departure > time) return false
    state.departures[line.id] = nextDeparture(line, time + 0.01)
    for (const direction of [1, -1] as Direction[]) {
      const pattern = this.network.patterns.get(line.id * direction)!
      if (line.loop && this.fleet(pattern) >= circuit(pattern).fleet) continue
      // A blocked platform can hold one train. Drop further slots until it clears.
      if (line.mode !== 'bus' && !platformFree(pattern, state.runs, time)) continue
      state.runs.push({
        id: state.next++,
        line: line.id,
        direction,
        status: 'boarding',
        index: 0,
        timetable: pattern.offsets.map((offset) => departure + offset),
        ...(line.loop ? { slot: departure } : {}),
        since: time - line.dwell,
        until: time,
        alighted: 0,
        riders: [],
      })
    }
    return true
  }

  step(time: number, pending: Trip[]) {
    const { state, network } = this
    let changed = false
    for (const line of network.lines.values()) {
      if (network.patterns.has(line.id) && this.launch(line, time)) changed = true
    }
    for (let i = 0; i < state.runs.length; i++) {
      const run = state.runs[i]
      if (run.status === 'moving') {
        const p = this.network.patterns.get(serviceId(run))!
        if (p.line.mode === 'bus' || holdApproach(p, state.runs, run, time)) continue
      }
      if (run.until > time) continue
      if (run.status === 'boarding') this.depart(run, time, pending)
      else if (!this.arrive(run, time)) state.runs.splice(i--, 1)
      changed = true
    }
    return changed
  }
}
