import { exportRoadHistory } from '../city/road-history.ts'
import type { Snapshot } from './archive.ts'
import { applyFrame } from './frames.ts'
import { dt } from '../core/simulation.ts'
import type { Game } from '../city/game.ts'
import type { Request } from './worker.ts'

import { startWorker } from './launch.ts'

type Pending = { resolve: (state: Snapshot) => void; reject: (reason: Error) => void }

export class Clock {
  private worker: Worker
  private game: Game
  private sentRevision = 0
  private district?: number
  private comparisons: number[] = []
  private passengers: number[] = []
  private watching?: number
  private settings = ''
  private pending = new Map<number, Pending>()
  private serial = 0
  private elapsed = 0
  private busy = false
  private edited = true
  private market?: string
  private buffer?: ArrayBuffer
  private failure?: Error

  constructor(game: Game, onError: (error: Error) => void, onFrame = () => {}) {
    this.game = game
    this.worker = startWorker()
    this.worker.onerror = (event) => {
      this.failure = new Error(event.message || 'Simulation worker stopped.')
      for (const promise of this.pending.values()) promise.reject(this.failure)
      this.pending.clear()
      onError(this.failure)
    }
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'snapshot') {
        const { state, id } = data
        this.pending.get(id)!.resolve(state)
        this.pending.delete(id)
        return
      }
      const { revision, frame } = data
      this.busy = false
      this.buffer = frame.positions.buffer
      if (revision !== game.revision) return
      this.elapsed = Math.max(0, this.elapsed - (frame.tick - game.sim.tick) * dt)
      applyFrame(game, frame)
      onFrame()
    }
    this.send({ type: 'init', state: { ...game.save(false), underlay: undefined } })
  }

  private send(request: Request, buffers: ArrayBuffer[] = []) {
    this.worker.postMessage(request, buffers)
  }

  watchDistrict(id?: number) {
    if (this.district === id) return
    this.district = id
    this.edited = true
  }

  watchComparisons(ids: number[], passengers: number[]) {
    if (passengers.join() !== this.passengers.join()) {
      this.passengers = passengers
      this.edited = true
    }
    if (ids.length === this.comparisons.length && ids.every((id, i) => id === this.comparisons[i]))
      return
    this.comparisons = ids
    this.edited = true
  }

  private sync() {
    const g = this.game
    if (this.market !== g.policy.market) {
      this.market = g.policy.market
      this.edited = true
    }
    if (g.revision !== this.sentRevision) {
      this.sentRevision = g.revision
      this.edited = true
      this.send({
        type: 'edit',
        city: g.city,
        settlement: g.settlement,
        revision: g.revision,
        lastTick: g.sim.tick,
      })
    }
    const changes = g.drainMetadata()
    if (changes.length) this.send({ type: 'metadata', changes })
    const transitWatch = g.sim.transit.watching
    if (this.watching !== transitWatch) {
      this.edited = true
      this.watching = transitWatch
    }
    const settings = {
      residentPins: g.sim.residents.pins,
      transitWatch,
      passengers: this.passengers,
      conditions: g.sim.conditions,
      name: g.city.name,
      policy: g.policy,
      scale: g.scale,
      events: g.sim.demand.events,
    }
    const signature = JSON.stringify(settings)
    if (this.settings !== signature) {
      this.settings = signature
      this.send({ type: 'settings', settings })
    }
  }

  block(edge: number, lane: number, x: number, seconds: number, kind: 'Crash' | 'Works') {
    this.sync()
    this.game.sim.block(edge, lane, x, seconds, kind)
    this.send({ type: 'block', edge, lane, x, seconds, kind })
  }

  clear(id: number) {
    this.sync()
    this.game.sim.clearIncident(id)
    this.send({ type: 'clear', id })
  }

  update(delta: number, speed = 1) {
    if (this.failure) return 0
    this.sync()
    // Carry at most one second of real time across slow frames.
    this.elapsed = Math.min(delta ? speed : dt, this.elapsed + delta * speed)
    if (!this.busy && (this.edited || (delta > 0 && this.elapsed >= dt))) {
      this.edited = false
      this.busy = true
      const buffer = this.buffer
      this.buffer = undefined
      this.send(
        {
          type: 'advance',
          district: !this.comparisons.length
            ? this.district
            : this.district === undefined
              ? this.comparisons
              : [this.district, ...this.comparisons],
          steps: delta ? Math.floor(this.elapsed / dt) : 0,
          buffer,
        },
        buffer ? [buffer] : [],
      )
    }
    return Math.min(dt, this.elapsed)
  }

  snapshot() {
    if (this.failure) return Promise.reject<Snapshot>(this.failure)
    this.sync()
    const id = ++this.serial
    const promise = new Promise<Snapshot>((resolve, reject) =>
      this.pending.set(id, { resolve, reject }),
    )
    this.send({ type: 'snapshot', id })
    const { underlay, baseline, baselineTrips } = this.game
    return promise.then((state) => ({
      ...state,
      underlay,
      baseline,
      baselineTrips,
      roadHistory: exportRoadHistory(this.game),
    }))
  }

  dispose() {
    this.worker.terminate()
    for (const promise of this.pending.values())
      promise.reject(new Error('The active city changed before the save finished.'))
    this.pending.clear()
  }
}
