import { dt } from '../../core/simulation.ts'
import type { Game } from '../../city/game.ts'
import type { StoredSave } from '../../runtime/archive.ts'
import { compressSave, describe } from '../../runtime/save-file.ts'
import { files, type CityStore, type Entry } from '../storage.ts'

type Capture = () => Promise<StoredSave>

export class SaveSession {
  head?: Entry
  cityId: string = crypto.randomUUID()
  interval = 10
  private queue = Promise.resolve()
  private game: () => Game
  private capture: Capture
  private storage: CityStore

  constructor(game: () => Game, capture: Capture, storage = files) {
    this.game = game
    this.capture = capture
    this.storage = storage
  }

  idle() {
    return this.queue
  }

  activate(entry?: Entry) {
    this.head = entry?.latest ? entry : undefined
    this.cityId = this.head?.cityId ?? crypto.randomUUID()
    this.interval = this.head?.interval ?? 10
  }

  // A visibility change can coincide with a manual save. Serialize both
  // captures so the second write uses the first one's committed revision.
  async save(label?: string, restore = false) {
    const previous = this.queue
    let release: () => void
    this.queue = new Promise<void>((resolve) => {
      release = resolve
    })
    await previous
    try {
      const stats = describe(this.game().city)
      const snapshot = await this.capture()
      const { state } = snapshot
      const blob = await compressSave(snapshot)
      this.head = await this.storage.commit(
        {
          id: crypto.randomUUID(),
          previous: this.head?.id,
          cityId: this.cityId,
          interval: this.interval,
          label: label === undefined ? undefined : label.trim() || 'Snapshot',
          when: Date.now(),
          time: 'payload' in state ? state.time : state.simulation.tick * dt,
          name: 'payload' in state ? state.name : state.city.name,
          stats,
          restore,
        },
        blob,
      )
      this.cityId = this.head.cityId!
      return this.head
    } finally {
      release!()
    }
  }
}
