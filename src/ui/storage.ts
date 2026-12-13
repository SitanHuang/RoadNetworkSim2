import { Game } from '../city/game.ts'

import { unpack, type Save, type StoredSave } from '../runtime/archive.ts'
export type { Save }
import { expandSave } from '../runtime/save-file.ts'
import {
  planSave,
  removeFamily,
  forgetRevision,
  type Revision,
  type Entry,
  type Changes,
  type Edit,
} from './saves/catalog.ts'
export type { Entry }
type RecordData = StoredSave | Blob

function decode(record: RecordData) {
  return record instanceof Blob ? expandSave(record) : unpack(record)
}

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

async function readDisk(id: string): Promise<RecordData | undefined> {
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

// Read the current head and publish its replacement in a single transaction.
// Quota failures roll back both the new file and any checkpoint expiry.
async function changeDisk(edit: Edit, payload?: Blob) {
  const db = await database()
  const tx = db.transaction(['cities', 'index'], 'readwrite')
  db.close()
  const list = tx.objectStore('index')
  const cities = tx.objectStore('cities')
  const request = list.getAll()
  return new Promise<Changes>((resolve, reject) => {
    let result: Changes
    request.onsuccess = () => {
      result = edit(request.result)
      for (const id of result.remove) {
        list.delete(id)
        cities.delete(id)
      }
      for (const entry of result.put) list.put(entry, entry.id)
      if (payload) cities.add(payload, result.put[0].id)
    }
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error)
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
  private repository: typeof indexed & { change?: typeof changeDisk }
  private memory = new Map<string, { save: RecordData; entry: Entry }>()
  private unreadable?: RecordData
  private failedId?: string
  private canRead = true
  private listener?: Warning
  readonly status = { temporary: false, recovery: false, warning: '' }

  constructor(
    repository: typeof indexed & { change?: typeof changeDisk } = {
      ...indexed,
      change: changeDisk,
    },
  ) {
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

  private async fetch(id: string): Promise<RecordData | undefined> {
    const copy = this.memory.get(id)
    if (copy) return structuredClone(copy.save)
    if (id === this.failedId) return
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
    if (save) return decode(save)
  }

  async entries() {
    const index = new Map<string, Entry>()
    if (this.canRead) {
      try {
        for (const entry of await this.repository.entries()) {
          if (entry.id === this.failedId) continue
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

  async commit(revision: Revision, payload: Blob) {
    const edit = (rows: Entry[]) => planSave(rows, { ...revision, bytes: payload.size })
    if (!this.status.temporary && this.repository.change) {
      try {
        return (await this.repository.change(edit, payload)).put[0]
      } catch (error) {
        this.temporary(error, true)
      }
    }
    // Keep durable snapshots visible when the quota runs out. A separate
    // in-memory city can be exported without disturbing the last disk copy.
    const changes = edit([...this.memory.values()].map((m) => m.entry))
    for (const id of changes.remove) this.memory.delete(id)
    const [latest, ...older] = changes.put
    for (const row of older) this.memory.get(row.id)!.entry = row
    latest.temporary = true
    this.memory.set(latest.id, { entry: latest, save: payload })
    return latest
  }

  async removeCity(cityId: string, expectedHead: string) {
    const edit = (rows: Entry[]) => removeFamily(rows, cityId, expectedHead)
    const changes = this.memory.has(expectedHead)
      ? edit([...this.memory.values()].map((item) => item.entry))
      : await this.repository.change!(edit)
    if (!changes.remove.length)
      throw new Error(
        'The city changed in another tab. Reopen City files to review the latest save.',
      )
    for (const id of changes.remove) this.memory.delete(id)
  }

  async forget(id: string) {
    const item = this.memory.get(id)
    if (item) {
      const changes = forgetRevision([item.entry], id)
      if (changes.put.length) item.entry = changes.put[0]
      else this.memory.delete(id)
      return
    }
    await this.repository.change!((rows) => forgetRevision(rows, id))
  }

  async restoreAuto(
    retry = true,
  ): Promise<
    { entry?: Entry; game: Game; camera: Save['camera']; history: Save['history'] } | undefined
  > {
    const rows = await this.entries()
    const entry = rows.find((e) => e.latest) ?? rows.find((e) => e.id === 'auto')
    let record: RecordData | undefined
    try {
      record = await this.fetch(entry?.id ?? 'auto')
    } catch (error) {
      // A newer commit may have retired this key after we read the index.
      if (retry) return this.restoreAuto(false)
      this.warn('The autosave could not be read. Open City files to select another version.', error)
      return
    }
    if (record === undefined) return
    try {
      const saved = await decode(record)
      return { entry, game: Game.load(saved.state), camera: saved.camera, history: saved.history }
    } catch (error) {
      this.status.recovery = true
      this.failedId = entry?.id ?? 'auto'
      this.unreadable = record
      this.warn(
        'The previous autosave could not be opened and has been preserved. Use Save snapshot or Export JSON to keep new work.',
        error,
      )
    }
  }

  get recoveryPayload() {
    if (this.unreadable instanceof Blob) return this.unreadable
    const state = this.unreadable?.state
    if (state && 'payload' in state) return state.payload
  }

  recoveryJSON() {
    return JSON.stringify(this.unreadable)
  }
}

export const files = new CityStore()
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
    files.recoveryPayload?.type === 'application/gzip'
      ? 'unreadable-autosave.gz'
      : 'unreadable-autosave.json',
    files.recoveryPayload ?? files.recoveryJSON(),
    'application/json',
  )
