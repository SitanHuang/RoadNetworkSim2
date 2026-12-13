import { center, distance } from '../core/geometry.ts'
import type { Zone } from '../core/model.ts'
import type { Resident } from './book.ts'

type Request = { at: number; person: Resident }
const hour = 3600

// A late return may replace a matching homebound request nearby. Index
// only people away from home, ordered by the earliest reassignment time.
export class Returns {
  private requests = new Map<string, Request[]>()

  add(person: Resident) {
    const last = person.history.at(-1)
    if (!last || person.at === person.home || person.active) return
    const list = this.requests.get(last.purpose) ?? []
    const work = last.purpose === 'Work' || last.purpose === 'Shift'
    const at = last.end! + (last.interrupted ? 0.5 : work ? 10 : 3) * hour
    list.push({ at, person })
    list.sort((a, b) => a.at - b.at || a.person.id - b.person.id)
    this.requests.set(last.purpose, list)
  }

  remove(p: Resident) {
    const purpose = p.history.at(-1)?.purpose
    if (!purpose) return
    const list = this.requests.get(purpose)
    if (!list) return
    const i = list.findIndex((request) => request.person === p)
    if (i >= 0) list.splice(i, 1)
  }

  near(home: Zone, purpose: string, time: number, zones: Map<number, Zone>) {
    const list = this.requests.get(purpose)
    if (!list?.length || list[0].at > time) return
    const here = center(home.polygon)
    for (const entry of list) {
      if (entry.at > time) break
      const p = entry.person,
        destination = zones.get(p.home)
      if (!destination || destination.use !== 'housing' || destination.occupied < 1) continue
      const radius = Math.min(5000, 1000 + ((time - entry.at) / hour) * 500)
      if (distance(here, center(destination.polygon)) <= radius) return p
    }
  }
}
