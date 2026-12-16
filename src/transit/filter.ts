import { tabs } from '../ui/html.ts'
import type { Editor } from './editor.ts'
import { modes, type Mode, type TransitFrame } from './model.ts'
import type { TransitNetwork } from './network.ts'

export function modeTabs(action: string, mode?: Mode) {
  return tabs(
    action,
    { all: 'All modes', metro: modes.metro, rail: modes.rail, bus: modes.bus },
    mode ?? 'all',
  )
}

// Station inspections and route construction need every interchange. Keep
// the list filter so returning to the service list restores the same map.
export function mapMode(editor: Editor) {
  if (editor.draft || editor.placing || editor.stop || editor.page === 'journeys') return
  return editor.mode
}

export function services(network: TransitNetwork, mode?: Mode) {
  return [...network.lines.values()].filter((line) => !mode || line.mode === mode)
}

const stopsByNetwork = new WeakMap<TransitNetwork, Record<Mode, Set<number>>>()

export function modeStops(network: TransitNetwork, mode?: Mode) {
  if (!mode) return
  let stops = stopsByNetwork.get(network)
  if (!stops) {
    stops = { bus: new Set(), metro: new Set(), rail: new Set() }
    // Suspended lines stay visible so the player can repair them.
    for (const line of network.lines.values()) for (const id of line.stops) stops[line.mode].add(id)
    for (const stop of network.stops.values()) if (stop.platform) stops[stop.platform].add(stop.id)
    stopsByNetwork.set(network, stops)
  }
  return stops[mode]
}

const queuesByFrame = new WeakMap<TransitFrame, Map<Mode, Record<number, number>>>()

export function stopQueues(network: TransitNetwork, frame: TransitFrame, mode?: Mode) {
  if (!mode) return frame.queues
  let modes = queuesByFrame.get(frame)
  if (!modes) {
    modes = new Map()
    queuesByFrame.set(frame, modes)
  }
  const cached = modes.get(mode)
  if (cached) return cached
  const queues: Record<number, number> = {}
  for (const line of services(network, mode))
    for (const [id, n] of Object.entries(frame.lineQueues?.[line.id] ?? {}))
      queues[+id] = (queues[+id] ?? 0) + n
  modes.set(mode, queues)
  return queues
}
