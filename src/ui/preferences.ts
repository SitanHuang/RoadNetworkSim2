import { warnPreferences } from './storage.ts'

type Source = () => Pick<Storage, 'getItem' | 'setItem'>

export class Preferences {
  private session = new Map<string, string>()
  private source?: Source
  private notify: (error: unknown) => void

  constructor(source: Source, notify: (error: unknown) => void) {
    this.source = source
    this.notify = notify
  }

  private unavailable(error: unknown) {
    this.source = undefined
    this.notify(error)
  }

  getItem(key: string) {
    if (this.source) {
      try {
        return this.source().getItem(key)
      } catch (error) {
        this.unavailable(error)
      }
    }
    return this.session.get(key) ?? null
  }

  setItem(key: string, value: string) {
    this.session.set(key, value)
    if (this.source) {
      try {
        this.source().setItem(key, value)
      } catch (error) {
        this.unavailable(error)
      }
    }
  }
}

export const preferences = new Preferences(() => localStorage, warnPreferences)
