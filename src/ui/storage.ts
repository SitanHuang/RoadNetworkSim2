import { Game } from '../city/game.ts'

import { unpack, type Save, type StoredSave } from '../runtime/archive.ts'
export type { Save }
export type Entry = { id: string; name: string; when: number; time: number; temporary?: boolean }

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('road-network-sim', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('cities')
      req.result.createObjectStore('index')
    }
    req.onblocked = () => {
      req.onsuccess = () => req.result.close()
      reject(new Error('Another window is blocking the city database.'))
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function readDisk(id: string): Promise<StoredSave | undefined> {
  const db = await database()
  const req = db.transaction('cities').objectStore('cities').get(id)
  db.close()
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function entriesDisk(): Promise<Entry[]> {
  const db = await database()
  const req = db.transaction('index').objectStore('index').getAll()
  db.close()
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.when - a.when))
    req.onerror = () => reject(req.error)
  })
}

async function storeDisk(id: string, save?: StoredSave) {
  const db = await database()
  const tr = db.transaction(['cities', 'index'], 'readwrite')
  if (save) {
    const entry = metadata(id, save)
    tr.objectStore('cities').put(save, id)
    tr.objectStore('index').put(entry, id)
  } else {
    tr.objectStore('cities').delete(id)
    tr.objectStore('index').delete(id)
  }
  db.close()
  return new Promise<void>((resolve, reject) => {
    tr.oncomplete = () => resolve()
    tr.onabort = () => reject(tr.error)
  })
}

export function download(name: string, data: string | Blob, type: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

function metadata(id: string, save: StoredSave): Entry {
  if ('payload' in save.state)
    return { id, name: save.state.name, when: Date.now(), time: save.state.time }
  const { city, simulation } = save.state
  return { id, name: city.name, when: Date.now(), time: simulation.tick * 0.4 }
}

const indexed = { read: readDisk, store: storeDisk, entries: entriesDisk }
type Warning = (message: string) => void

export class CityStore {
  private repository: typeof indexed
  private memory = new Map<string, { save: StoredSave; entry: Entry }>()
  private unreadable?: StoredSave
  private canRead = true
  private listener?: Warning
  readonly status = { temporary: false, recovery: false, warning: '' }

  constructor(repository = indexed) {
    this.repository = repository
  }

  onWarning(fn: Warning) {
    this.listener = fn
    if (this.status.warning) fn(this.status.warning)
  }

  warn(message: string, error: unknown) {
    console.warn(message, error)
    this.status.warning = [this.status.warning, message].filter(Boolean).join(' ')
    this.listener?.(this.status.warning)
  }

  private temporary(error: unknown, canRead: boolean) {
    this.canRead = canRead
    if (this.status.temporary) return
    this.status.temporary = true
    const reason =
      error instanceof DOMException && error.name === 'QuotaExceededError'
        ? 'Browser storage is full.'
        : 'Browser storage is unavailable.'
    this.warn(reason + ' New saves are kept in this tab only. Export JSON before closing.', error)
  }

  private async fetch(id: string): Promise<StoredSave | undefined> {
    const copy = this.memory.get(id)
    if (copy) return structuredClone(copy.save)
    if (id === 'auto' && this.status.recovery) return
    if (this.canRead) {
      let saved
      try {
        saved = await this.repository.read(id)
      } catch (error) {
        this.temporary(error, false)
      }
      if (saved !== undefined) return saved
    }
    if (id !== 'auto') throw new Error('This snapshot is no longer available.')
  }

  async read(id: string) {
    const save = await this.fetch(id)
    if (save) return unpack(save)
  }

  async entries() {
    const index = new Map<string, Entry>()
    if (this.canRead) {
      try {
        for (const entry of await this.repository.entries()) {
          if (entry.id === 'auto' && this.status.recovery) continue
          index.set(entry.id, entry)
        }
      } catch (error) {
        this.temporary(error, false)
      }
    }
    for (const [id, item] of this.memory) index.set(id, item.entry)
    return [...index.values()].sort((a, b) => b.when - a.when)
  }

  async store(id: string, save?: StoredSave) {
    if (!save) {
      if (this.memory.delete(id) || (id === 'auto' && this.status.recovery)) return
      await this.repository.store(id)
      return
    }
    if (!this.status.temporary && !(id === 'auto' && this.status.recovery)) {
      try {
        await this.repository.store(id, save)
        return
      } catch (error) {
        // A full disk can still be read, so keep existing snapshots available.
        this.temporary(error, true)
      }
    }
    const entry = { ...metadata(id, save), temporary: true }
    this.memory.set(id, { save: structuredClone(save), entry })
  }

  async restoreAuto() {
    const record = await this.fetch('auto')
    if (record === undefined) return
    try {
      const saved = await unpack(record)
      return { game: Game.load(saved.state), camera: saved.camera, history: saved.history }
    } catch (error) {
      this.status.recovery = true
      this.unreadable = record
      this.warn(
        'The previous autosave could not be opened and has been preserved. Use Save snapshot or Export JSON to keep new work.',
        error,
      )
    }
  }

  get recoveryPayload() {
    const state = this.unreadable?.state
    if (state && 'payload' in state) return state.payload
  }

  recoveryJSON() {
    return JSON.stringify(this.unreadable)
  }
}

const files = new CityStore()
export const storageStatus = files.status
export const onStorageWarning = (fn: Warning) => files.onWarning(fn)
export const warnPreferences = (error: unknown) =>
  files.warn('Display preferences are only available in this tab.', error)
export const store = (id: string, save?: StoredSave) => files.store(id, save)
export const read = (id: string) => files.read(id)
export const entries = () => files.entries()
export const restoreAuto = () => files.restoreAuto()
export const downloadRecovery = () =>
  download(
    'unreadable-autosave.json',
    files.recoveryPayload ?? files.recoveryJSON(),
    'application/json',
  )
