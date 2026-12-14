import { dt } from '../core/simulation.ts'
import { archive } from './archive.ts'
import { prepare, type Scenario } from '../city/prepare.ts'
import { applyMetadata, type Metadata } from '../city/metadata.ts'
import { Game } from '../city/game.ts'
import type { City } from '../core/model.ts'
import type { Policy } from '../city/growth.ts'
import type { Surge } from '../core/demand.ts'
import { compare } from '../experiment/compare.ts'
import type { TrialSpec } from '../experiment/compare.ts'
import { FrameWriter } from './frames.ts'

type Settings = {
  residentPins?: number[]
  transitWatch?: number
  passengers?: number[]
  conditions: { rain: number; frequency: number }
  name: string
  scale: number
  policy: Policy
  events: Surge[]
}
export type Request =
  | { type: 'prepare'; scenario: Scenario }
  | { type: 'compare'; spec: TrialSpec }
  | { type: 'metadata'; changes: Metadata[] }
  | { type: 'init'; state: ReturnType<Game['save']> }
  | {
      type: 'block'
      edge: number
      lane: number
      x: number
      seconds: number
      kind: 'Crash' | 'Works'
    }
  | { type: 'clear'; id: number }
  | {
      type: 'edit'
      city: City
      settlement?: Game['settlement']
      revision: number
      lastTick?: number
    }
  | { type: 'settings'; settings: Settings }
  | { type: 'advance'; district?: number | number[]; steps: number; buffer?: ArrayBuffer }
  | { type: 'snapshot'; id: number }

let game: Game,
  revision = 0
let writer = new FrameWriter()
const scope = self as unknown as { postMessage: (value: unknown, transfer?: ArrayBuffer[]) => void }

self.onmessage = ({ data }: MessageEvent<Request>) => {
  switch (data.type) {
    case 'prepare': {
      const city = prepare(data.scenario, (minute) =>
        scope.postMessage({ type: 'progress', minute }),
      )
      scope.postMessage({ type: 'ready', state: city.save() })
      break
    }
    case 'compare': {
      const result = compare(data.spec, (fraction) =>
        scope.postMessage({ type: 'trial-progress', fraction }),
      )
      scope.postMessage({ type: 'trial-result', result })
      break
    }
    case 'init':
      game = Game.load(data.state)
      game.deferConstruction = true
      writer = new FrameWriter(game)
      break
    case 'block':
      if (!game.sim.traffic.get(data.edge)?.block)
        game.sim.block(data.edge, data.lane, data.x, data.seconds, data.kind)
      break
    case 'clear':
      game.sim.clearIncident(data.id)
      break
    case 'metadata':
      applyMetadata(game.city, data.changes)
      break
    case 'edit':
      game.land.invalidate()
      game.city = data.city
      if (data.settlement) game.settlement = data.settlement
      game.sim.replace(game.city)
      game.refreshAccess()
      revision = data.revision
      writer = FrameWriter.afterEdit(data.lastTick)
      break
    case 'settings': {
      const { policy, events, name, scale } = data.settings
      game.sim.residents.pins = data.settings.residentPins ?? []
      game.sim.transit.watch(data.settings.transitWatch, data.settings.passengers)
      game.sim.conditions = data.settings.conditions
      const changed =
        game.policy.economy !== policy.economy ||
        game.policy.mode !== policy.mode ||
        game.policy.pace !== policy.pace
      game.policy = policy
      if (changed) game.updateMarkets()
      game.scale = scale
      game.city.name = name
      game.sim.demand.events = events
      break
    }
    case 'advance': {
      const start = performance.now()
      for (let i = 0; i < data.steps; i++) {
        game.step()
        // Publish the completed minute before its exit counts and road
        // observations can be overwritten by another high-speed step.
        if (game.sim.tick % (60 / dt) === 0 || performance.now() - start > 25) break
      }
      const frame = writer.write(game, data.buffer, data.district)
      const buffers = [
        frame.positions.buffer as ArrayBuffer,
        frame.walk.positions.buffer as ArrayBuffer,
        frame.walk.ids.buffer as ArrayBuffer,
      ]
      if (frame.links) buffers.push(frame.links.buffer as ArrayBuffer)
      if (frame.mobility) buffers.push(frame.mobility.buffer as ArrayBuffer)
      scope.postMessage({ type: 'frame', revision, frame }, buffers)
      break
    }
    case 'snapshot': {
      const state = game.save(false)
      scope.postMessage({
        type: 'snapshot',
        id: data.id,
        state: archive(state),
      })
      break
    }
  }
}
