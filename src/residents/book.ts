import type { Simulation } from '../core/simulation.ts'
import { Locations, type Change } from './locations.ts'
import { Returns } from './returns.ts'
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
  homeName?: string
  siteName?: string
  since?: number
  changes?: Change[]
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
  private locations: Locations
  private simulation?: () => Simulation
  private returns = new Returns()
  private zones = new Map<number, Zone>()
  private homes = new Map<number, Resident[]>()
  private next = 1
  private recruitAfter = 0
  people = new Map<number, Resident>()
  pins: number[] = []
  version = 0

  constructor(city: City, simulation?: () => Simulation) {
    this.city = city
    this.simulation = simulation
    this.zones = new Map(city.zones.map((z) => [z.id, z]))
    this.locations = new Locations(city)
  }

  replace(city: City) {
    const before = this.zones
    this.city = city
    this.zones = new Map(city.zones.map((z) => [z.id, z]))
    this.locations = new Locations(city)
    for (const person of this.people.values()) {
      if (!person.active)
        this.reconcile(
          person,
          this.simulation?.().time ?? person.history.at(-1)?.end ?? 0,
          before.get(person.home),
        )
    }
    this.version++
  }

  private reconcile(person: Resident, time: number, priorHome?: Zone) {
    const last = person.history.at(-1)
    if (last && person.at !== person.home && !usable(this.zones.get(person.at), last.purpose)) {
      this.returns.remove(person)
      person.at = person.home
      delete person.returnPlan
      this.version++
    }
    const address = this.zones.get(person.home)
    if (address?.use === 'housing' && address.occupied >= 1) return
    const old = person.home
    this.locations.move(
      person,
      priorHome ?? address,
      (z) => (this.homes.get(z.id)?.length ?? 0) < Math.min(4, Math.floor(z.occupied)),
      time,
    )
    if (person.home !== old) {
      this.unlink(old, person)
      this.index(person)
      this.version++
    }
  }

  private unlink(home: number, person: Resident) {
    const group = this.homes.get(home)!
    group.splice(group.indexOf(person), 1)
    if (!group.length) this.homes.delete(home)
  }

  retire(time: number) {
    let oldest: Resident | undefined
    for (const person of this.people.values()) {
      if (person.active) continue
      this.reconcile(person, time)
      if (this.pins.includes(person.id)) continue
      const last = person.history.at(-1)?.end ?? 0
      if (this.zones.get(person.home)?.use === 'housing' && time - last < day * 3) {
        if (
          person.at === person.home &&
          person.since !== undefined &&
          time - person.since >= 3 * day &&
          person.since < (oldest?.since ?? Infinity)
        )
          oldest = person
        continue
      }
      this.returns.remove(person)
      this.people.delete(person.id)
      this.unlink(person.home, person)
      this.version++
    }
    // Reserve room for a new face every two hours in a mature city.
    if (this.people.size >= limit && oldest && Math.floor(time / 3600) % 2 === 0) {
      this.people.delete(oldest.id)
      this.unlink(oldest.home, oldest)
      this.version++
    }
  }

  private index(person: Resident) {
    const list = this.homes.get(person.home) ?? []
    list.push(person)
    this.homes.set(person.home, list)
  }

  private add(person: Resident) {
    this.index(person)
    this.people.set(person.id, person)
    this.returns.add(person)
  }

  assign(home: Zone, site: Zone, returning: boolean, purpose: string, time: number) {
    if (!destinations[purpose] || home.occupied < 1 || !usable(site, purpose)) return
    const residents = this.homes.get(home.id)
    if (!residents && !returning && (time < this.recruitAfter || this.people.size >= limit)) return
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
        const employment = purpose === 'Work' || purpose === 'Shift'
        const dense = home.occupied > 100
        const dwell = last.interrupted
          ? 1800
          : employment
            ? (dense ? 7.5 : 4) * 3600
            : (dense ? 45 : 15) * 60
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
          const tolerance = Math.min(9000, Math.max(600, 5400 * Math.sqrt(100 / home.occupied)))
          if (offset > tolerance || offset >= best) continue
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

    if (returning && !person) {
      person = this.returns.near(home, purpose, time, this.zones)
      if (!person || !usable(this.zones.get(person.at), purpose)) return
      home = this.zones.get(person.home)!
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
      const label = name(id, this.city)
      const duplicate = [...this.people.values()].some((p) => p.name === label)
      person = {
        id,
        name: duplicate ? label + ' · ' + id : label,
        home: home.id,
        at: home.id,
        site: site.id,
        routine: purpose,
        usual: time % day,
        lastDay: date,
        history: [],
        homeName: home.name,
        siteName: site.name,
        since: time,
      }
      this.add(person)
    }

    if (returning) {
      this.returns.remove(person)
      site = this.zones.get(person.at)!
    } else if (person.routine === purpose && person.lastDay !== date) {
      person.lastDay = date
      site = this.locations.reassess(
        person,
        home,
        this.zones.get(person.site),
        site,
        time,
        this.simulation?.(),
      )
      person.site = site.id
      person.siteName = site.name
    }
    person.active = { from: person.at, to: returning ? home.id : site.id, purpose, start: time }
    this.version++
    return { id: person.id, home, site }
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
    this.returns.add(person)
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
    this.returns = new Returns()
    this.homes.clear()
    this.people.clear()
    for (const row of state.people) this.add(row)
    if (!display) this.pins = state.pins
    this.next = state.next
    this.recruitAfter = state.recruitAfter
    this.version++
  }
}
