import type { City, Zone } from '../core/model.ts'
import type { DistrictMode } from '../core/district-trips.ts'
import type { CommuteMatch } from '../core/commutes.ts'

const day = 86400
const limit = 128
const destinations: Record<string, string> = {
  Work: 'office',
  Shift: 'industry',
  Shopping: 'retail',
  Leisure: 'leisure',
}

export interface Leg {
  from: number
  to: number
  purpose: string
  start: number
  mode?: DistrictMode
  agent?: number
  lines?: number[]
  end?: number
  interrupted?: boolean
}

export interface Resident {
  id: number
  name: string
  home: number
  at: number
  routine: string
  site: number
  usual: number
  lastDay: number
  active?: Leg
  history: Leg[]
  returnPlan?: CommuteMatch
}

type Snapshot = { pins: number[]; people: Resident[]; next: number; recruitAfter: number }
const given = 'Avery Sam Mina Theo Ren Luca Asha Kai Ada Nina Evie Jon Maya Iris Emil Niko'.split(
  ' ',
)
const family =
  'Singh Lin Jones Ahmed Chen Green Kim Park Miller Flores Gray Liu Brown Ortiz Wang Shah'.split(
    ' ',
  )
const surnames = [...'李陈张刘杨许赵王孙周吴郑林谢高何']
const names = '欣然 浩宇 凯 诗涵 文杰 明 雨桐 杰 佳怡 子墨 宁 嘉欣 宇航 博 静 晓东'.split(' ')

function name(id: number, city: City) {
  const i = (id * 89 + city.nodes.length) % 256
  return city.naming === 'zh'
    ? surnames[i >> 4] + names[i % 16]
    : given[i % 16] + ' ' + family[i >> 4]
}

function usable(zone: Zone | undefined, purpose: string) {
  return zone && zone.occupied >= 1 && zone.use === destinations[purpose]
}

// A name replaces an anonymous traveller in a matching demand stream. Each
// departure still consumes one real draw from the simulated neighbourhood.
export class Residents {
  private city: City
  private zones = new Map<number, Zone>()
  private homes = new Map<number, Resident[]>()
  private next = 1
  private recruitAfter = 0
  people = new Map<number, Resident>()
  pins: number[] = []
  version = 0

  constructor(city: City) {
    this.city = city
    this.replace(city)
  }
  replace(city: City) {
    this.city = city
    this.zones = new Map(city.zones.map((z) => [z.id, z]))
    for (const person of this.people.values()) {
      if (person.active) continue
      if (this.displaced(person)) {
        person.at = person.home
        delete person.returnPlan
      }
    }
    this.version++
  }

  private displaced(person: Resident) {
    const last = person.history.at(-1)
    return last && person.at !== person.home && !usable(this.zones.get(person.at), last.purpose)
  }

  retire(time: number) {
    for (const person of this.people.values()) {
      if (person.active) continue
      if (this.displaced(person)) {
        person.at = person.home
        delete person.returnPlan
        this.version++
      }
      if (this.pins.includes(person.id)) continue
      const last = person.history.at(-1)?.end ?? 0
      if (this.zones.get(person.home)?.use === 'housing' && time - last < day * 3) continue
      this.people.delete(person.id)
      const group = this.homes.get(person.home)!
      group.splice(group.indexOf(person), 1)
      if (!group.length) this.homes.delete(person.home)
      this.version++
    }
  }

  private add(person: Resident) {
    const list = this.homes.get(person.home) ?? []
    list.push(person)
    this.homes.set(person.home, list)
    this.people.set(person.id, person)
  }

  assign(home: Zone, site: Zone, returning: boolean, purpose: string, time: number) {
    if (!destinations[purpose] || home.occupied < 1 || !usable(site, purpose)) return
    const residents = this.homes.get(home.id)
    if (!residents && (returning || time < this.recruitAfter || this.people.size >= limit)) return
    const date = Math.floor(time / day)
    const list = residents ?? []
    let person: Resident | undefined
    let best = Infinity
    for (const candidate of list) {
      if (candidate.active) continue
      const last = candidate.history.at(-1)
      if (returning) {
        if (!last || candidate.at === home.id || last.purpose !== purpose) continue
        if (!usable(this.zones.get(candidate.at), purpose)) continue
        const dwell = purpose === 'Work' || purpose === 'Shift' ? 4 * 3600 : 15 * 60
        if (time - last.end! < dwell) continue
        if (last.end! < best) {
          best = last.end!
          person = candidate
        }
      } else if (candidate.at === home.id) {
        if (last && time - last.end! < 600) continue
        if (candidate.routine === purpose) {
          if (candidate.lastDay === date) continue
          const offset = Math.abs((time % day) - candidate.usual)
          if (offset > 5400 || offset >= best) continue
          best = offset
          person = candidate
        } else if (
          (purpose === 'Shopping' || purpose === 'Leisure') &&
          last &&
          last.to === home.id &&
          last.purpose === candidate.routine &&
          Math.floor(last.end! / day) === date &&
          best === Infinity
        ) {
          best = day
          person = candidate
        }
      }
    }

    if (!person) {
      if (
        returning ||
        time < this.recruitAfter ||
        list.length >= Math.min(4, Math.floor(home.occupied)) ||
        this.people.size >= limit
      )
        return
      // Spread enrollment across the workday so a morning start does not
      // fill the sample exclusively with early commuters.
      if (this.people.size >= 15) this.recruitAfter = time + 300
      const id = this.next++
      person = {
        id,
        name: name(id, this.city),
        home: home.id,
        at: home.id,
        site: site.id,
        routine: purpose,
        usual: time % day,
        lastDay: date,
        history: [],
      }
      this.add(person)
    }

    if (returning) site = this.zones.get(person.at)!
    else if (person.routine === purpose) {
      person.lastDay = date
      const regular = this.zones.get(person.site)
      if (regular && usable(regular, purpose)) site = regular
      else person.site = site.id
    }
    person.active = { from: person.at, to: returning ? home.id : site.id, purpose, start: time }
    this.version++
    return { id: person.id, site }
  }

  board(id: number, agent: number, mode: DistrictMode, lines?: number[]) {
    const trip = this.people.get(id)?.active
    if (!trip) return
    trip.agent = agent
    trip.mode = mode
    if (lines) trip.lines = lines
    this.version++
  }

  arrive(id: number, mode: DistrictMode, time: number, parking?: { stop: number; until: number }) {
    const p = this.people.get(id)
    if (!p?.active) return
    const leg = p.active
    leg.mode = mode
    p.at = leg.to
    if (p.at === p.home) delete p.returnPlan
    else
      p.returnPlan = parking
        ? { mode: 'park', ...parking }
        : { mode: mode === 'car' || mode === 'taxi' || mode === 'walk' ? mode : 'transit' }
    this.finish(p, time)
  }

  lost(id: number, time: number) {
    const p = this.people.get(id)
    if (!p?.active) return
    p.active.interrupted = true
    this.finish(p, time)
  }

  private finish(person: Resident, time: number) {
    const leg = person.active!
    leg.end = time
    person.history.push(leg)
    if (person.history.length > 16) person.history.shift()
    delete person.active
    this.version++
  }

  save(): Snapshot {
    return {
      pins: this.pins,
      people: [...this.people.values()],
      next: this.next,
      recruitAfter: this.recruitAfter,
    }
  }
  restore(state?: Snapshot, display = false) {
    if (!state) return
    this.homes.clear()
    this.people.clear()
    for (const row of state.people) this.add(row)
    if (!display) this.pins = state.pins
    this.next = state.next
    this.recruitAfter = state.recruitAfter
    this.version++
  }
}
