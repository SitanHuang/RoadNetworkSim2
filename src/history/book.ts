import { viewport, type Extent } from './extent.ts'
import { Game } from '../city/game.ts'
import type { Policy } from '../city/growth.ts'
import type { City } from '../core/model.ts'

type Plan = { city: City; policy: Policy; scale: number }
type Capture = { opening?: string; opened?: number[]; extent: Extent; time: number; plan: string }
export type Frame = Capture & { number: number }
export type Archive = readonly Frame[]

function sample(game: Game): Capture {
  const { city, policy, scale } = game
  return {
    extent: viewport([city]),
    time: game.sim.time,
    plan: JSON.stringify({ city, policy, scale }),
  }
}

// Keep the same representation in JSON exports and browser saves. The string
// chunks keep large maps below the argument limit of String.fromCharCode.
async function compress(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(binary)
}

export async function openPlan(frame: Frame): Promise<Plan> {
  const bytes = Uint8Array.from(atob(frame.plan), (c) => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).json()
}

// Keep the first and most recent layouts. Removing the interior frame with
// the closest neighbours spreads the remainder across the whole playthrough.
// Sequence numbers distinguish multiple edits at the same simulation time.
function thin(frames: Frame[], count: number, bytes: number) {
  let size = frames.reduce((n, f) => n + f.plan.length, 0)
  while (frames.length > 2 && (frames.length > count || size > bytes)) {
    let drop = 1
    let gap = Infinity
    for (let i = 1; i < frames.length - 1; i++) {
      const span = (frames[i + 1].number - frames[i - 1].number) * (frames[i].opening ? 4 : 1)
      if (span < gap) {
        drop = i
        gap = span
      }
    }
    size -= frames[drop].plan.length
    frames.splice(drop, 1)
  }
}

function services(city: City) {
  return new Map(
    city.transit?.lines
      .filter((l) => l.enabled && l.mode !== 'bus')
      .map((l) => [l.id, l.stops.length]),
  )
}

export class Book {
  private revision = -1
  private stops = new Map<number, number>()

  private frames: Frame[] = []
  private initial?: Capture
  private queue: Promise<void> = Promise.resolve()
  private count: number
  private bytes: number

  constructor(count = 96, bytes = 12 * 1024 * 1024) {
    this.count = count
    this.bytes = bytes
  }

  start(game: Game, history?: Archive) {
    this.revision = game.revision
    this.stops = services(game.city)
    this.frames = history?.slice() ?? []
    thin(this.frames, this.count, this.bytes)
    if (!this.frames.length) this.initial = sample(game)
  }

  recordOpening(game: Game) {
    if (this.revision === game.revision) return
    this.revision = game.revision
    const before = this.stops
    this.stops = services(game.city)
    const openings: string[] = []
    const opened: number[] = []
    for (const line of game.city.transit?.lines ?? []) {
      if ((this.stops.get(line.id) ?? 0) > (before.get(line.id) ?? 0)) {
        opened.push(line.id)
        openings.push(line.name + (before.has(line.id) ? ' extended' : ' opened'))
      }
    }
    if (openings.length) return this.capture(game, openings.join(' · '), opened)
  }

  private async append(capture: Capture) {
    const plan = await compress(capture.plan)
    const last = this.frames.at(-1)
    if (last?.plan === plan) return
    this.frames.push({
      number: (last?.number ?? 0) + 1,
      time: capture.time,
      ...(capture.opening ? { opening: capture.opening, opened: capture.opened } : {}),
      extent: capture.extent,
      plan,
    })
    thin(this.frames, this.count, this.bytes)
  }

  async capture(game: Game, opening?: string, opened?: number[]): Promise<Archive> {
    const current = { ...sample(game), opening, opened }
    // Serialize overlapping requests from autosave, visibility and the dialog.
    const prior = this.queue
    let release!: () => void
    this.queue = new Promise<void>((resolve) => {
      release = resolve
    })
    await prior
    try {
      if (this.initial) {
        await this.append(this.initial)
        this.initial = undefined
      }
      await this.append(current)
      return this.frames.slice()
    } finally {
      release()
    }
  }

  async branch(frames: Archive, index: number) {
    const { city, policy, scale } = await openPlan(frames[index])
    city.name += ' · Branch ' + frames[index].number
    const game = new Game(city, frames[index].time)
    game.policy = policy
    game.scale = scale
    return { game, history: frames.slice(0, index + 1) }
  }
}
