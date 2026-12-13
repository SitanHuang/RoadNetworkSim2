import type { Fixture, MatchVisits, Visitor } from './visits.ts'
import { fraction, remainingShare, releaseMinutes, type ReleaseGroups } from './profile.ts'
import { center, distance } from '../core/geometry.ts'
import { VenueAccess } from './access.ts'
import type { City, Zone } from '../core/model.ts'
import type { Graph } from '../core/routes.ts'
import type { Driveway } from '../core/frontage.ts'
import type { Random } from '../core/demand.ts'

export { fraction } from './profile.ts'

export interface Booking {
  id: number
  name: string
  site: number
  home?: number
  start: number
  volume: number
  duration: number
  stay: number
  repeat: 'once' | 'daily' | 'weekly'
  direction: 'both' | 'in' | 'out'
}

export interface CalendarPlan {
  intensity: number
  disabled: number[]
  bookings: Booking[]
  releaseGroups?: Record<number, ReleaseGroups>
}

export type Emit = (
  home: Zone,
  site: Zone,
  outbound: boolean,
  purpose: string,
  fixture?: Fixture,
  visitor?: Visitor,
) => void

export function defaults(): CalendarPlan {
  return { intensity: 1, disabled: [], bookings: [] }
}

export const day = 86400
const days = ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu']
export function weekday(time: number) {
  return days[Math.floor(time / day) % 7]
}

export type Wave = {
  site: Zone
  title: string
  home?: Zone
  booking?: number
  fixture?: Fixture
  groups?: ReleaseGroups
  start: number
  duration: number
  outbound: boolean
  purpose: string
  volume: number
  road: number
  transit: number
}

// A venue has the same programme after a reload. Variation in take-up and
// realised traffic is supplied by the demand generator's own random stream.
function draw(site: number, date: number) {
  let s = Math.imul(site, 0x9e3779b1) ^ Math.imul(date + 13, 0x85ebca6b)
  s = Math.imul(s ^ (s >>> 16), 0xc2b2ae35)
  return ((s ^ (s >>> 13)) >>> 0) / 4294967296
}

const matchMinutes = 110
const arrivalMinutes = 120

function kickoff(date: number, spread: number) {
  return (date % 7 === 1 ? 14 : 19) * 60 + 15 * Math.floor(4 * spread)
}

function reserve(site: Zone, date: number, level: number) {
  const d = date % 7,
    weekend = d === 1 || d === 2
  switch (site.use) {
    case 'stadium':
      return d === 0 ||
        (d === 1 && draw(site.id, date) > 0.6) ||
        (d === 5 && draw(site.id, date) > 0.5)
        ? Math.min(0.9, 0.6 * level)
        : 0
    case 'airport':
      return Math.min(0.9, 0.45 * level)
    case 'school':
      return weekend ? 0 : Math.min(0.8, 0.4 * level)
    case 'leisure':
      return weekend || d === 0 ? Math.min(0.7, 0.25 * level) : 0
    default:
      return 0
  }
}

type Distribution = { homes: Zone[]; weights: number[]; total: number }

export type Attendance = {
  date: number
  volumes: Record<number, number>
  released?: Record<number, ReleaseGroups>
}

export class EventCalendar {
  private linkedAirports = new Set<number>()
  attendance: Attendance = { date: -1, volumes: {}, released: {} }
  plan: CalendarPlan
  private homes: Zone[]
  private zones: Map<number, Zone>
  private managed: Zone[]
  private baseline = new Map<number, number>()
  private access: VenueAccess
  private distributions = new Map<number, Distribution>()
  private population = 0
  private date = 0
  private bucket = -1
  private active: Wave[] = []
  private share = new Map<number, number>()

  constructor(city: City, graph: Graph, driveways?: Map<number, Driveway[]>) {
    for (const market of city.markets ?? [])
      for (const link of market.links) if (link.kind === 'air') this.linkedAirports.add(link.ref)
    this.plan = city.calendar ?? defaults()
    this.homes = city.zones.filter((z) => z.use === 'housing')
    this.zones = new Map(city.zones.map((z) => [z.id, z]))
    this.managed = city.zones.filter(
      (s) =>
        (s.use!=='airport'||!this.linkedAirports.has(s.id)) &&
        this.plan.intensity > 0 &&
        ['school', 'stadium', 'airport', 'leisure'].includes(s.use) &&
        !this.plan.disabled.includes(s.id),
    )
    this.access = new VenueAccess(city, graph, driveways)
  }

  begin(time: number) {
    this.bucket = -1
    this.date = Math.floor(time / day)
    this.baseline.clear()
    this.share.clear()
    this.distributions.clear()
    this.population = this.homes.reduce((sum, h) => sum + h.occupied, 0)
    for (const site of this.managed) {
      const shifted = reserve(site, this.date, this.plan.intensity)
      const weekendSchool = site.use === 'school' && [1, 2].includes(this.date % 7)
      if (shifted || weekendSchool) this.share.set(site.id, weekendSchool ? 0.9 : shifted)
    }
  }

  // Reallocate daily demand before the regular profile is applied. The
  // original flow per direction is retained for forecasts and later banks.
  regular(site: Zone, flow: number) {
    if (this.linkedAirports.has(site.id) && site.use === 'airport') return 0
    const share = this.share.get(site.id)
    if (!this.managed.length) return flow
    if (
      site.use === 'school' ||
      site.use === 'stadium' ||
      site.use === 'airport' ||
      site.use === 'leisure'
    )
      this.baseline.set(site.id, (this.baseline.get(site.id) ?? 0) + flow)
    return share ? flow * (1 - share) : flow
  }

  restoreAttendance(time: number, attendance: Attendance) {
    this.attendance = attendance
    if (attendance.released) return
    // Earlier saves used a single group. A later setting must not
    // generate a second tail after the crowd has already left.
    const { date, volumes } = attendance
    const released: Record<number, ReleaseGroups> = {}
    for (const id of Object.keys(volumes).map(Number)) {
      const end = date * day + (kickoff(date, draw(id, date)) + matchMinutes) * 60
      if (end < time) released[id] = 1
    }
    this.attendance = { date, volumes, released }
  }

  // Once arrivals start, a new exit or bus line can help the crowd leave
  // but cannot change the expected size of that match. Forecasts for later
  // days still use the latest transport supply.
  commitMatches(time: number) {
    const date = Math.floor(time / day)
    if (this.attendance.date !== date) this.attendance = { date, volumes: {}, released: {} }
    for (const site of this.managed) {
      if (site.use !== 'stadium' || this.attendance.released?.[site.id] !== undefined) continue
      this.automatic(site, date, (wave) => {
        if (time < wave.start) return
        if (!wave.outbound) this.attendance.volumes[site.id] ??= wave.volume
        else (this.attendance.released ??= {})[site.id] = wave.groups!
      })
    }
  }

  private automatic(site: Zone, date: number, add: (wave: Wave) => void) {
    const share = reserve(site, date, this.plan.intensity)
    if (!share) return
    const dayStart = date * day
    const spread = draw(site.id, date)
    const base = this.baseline.get(site.id) ?? 0
    const volume = base * share
    const slot = (
      title: string,
      minutes: number,
      duration: number,
      outbound: boolean,
      trips: number,
      purpose: string,
      groups?: ReleaseGroups,
      fixture?: Fixture,
    ) => {
      if (trips <= 0) return
      const start = dayStart + minutes * 60
      add({
        site,
        title,
        start,
        duration: duration * 60,
        outbound,
        volume: trips,
        fixture,
        groups,
        purpose,
        ...this.access.supply(site, start),
      })
    }
    switch (site.use) {
      case 'airport': {
        const shift = Math.round(24 * spread - 12)
        for (const [hour, part] of [
          [6, 0.3],
          [12, 0.4],
          [18, 0.3],
        ]) {
          slot('Departing flights', hour * 60 - 60 + shift, 90, false, volume * part, 'Flight')
          slot('Landings', (hour + 2) * 60 + shift, 90, true, volume * part, 'Flight')
        }
        break
      }
      case 'school': {
        const shift = Math.round(20 * spread - 10)
        slot('Morning bell', 430 + shift, 55, false, volume, 'School')
        slot('Dismissal', 900 + shift, 35, true, volume, 'School')
        break
      }
      case 'leisure': {
        const start = date % 7 === 0 ? 16 * 60 : 10 * 60
        slot('Show', start, 105, false, volume, 'Leisure')
        slot('Show ends', start + 225, 60, true, volume, 'Leisure')
        break
      }
      case 'stadium': {
        const start = kickoff(date, spread)
        const { road, transit } = this.access.supply(site, dayStart + start * 60)
        const attendance = Math.min(
          site.capacity * (0.45 + 0.4 * spread),
          this.population * (0.055 + 0.04 * spread),
          (road + transit) * 1.5,
        )
        const committed =
          date === this.attendance.date ? this.attendance.volumes[site.id] : undefined
        const crowd =
          committed ??
          Math.min(site.capacity, volume + Math.max(0, attendance - base) * this.plan.intensity)
        const fixture = { venue: site.id, whistle: dayStart + (start + matchMinutes) * 60 }
        slot(
          'Match',
          start - arrivalMinutes,
          arrivalMinutes,
          false,
          crowd,
          'Event',
          undefined,
          fixture,
        )
        // Once departures start, keep the same cumulative distribution
        // for this match even if settings change during the release.
        const frozen =
          date === this.attendance.date ? this.attendance.released?.[site.id] : undefined
        const groups = frozen ?? this.plan.releaseGroups?.[site.id] ?? 1
        slot(
          'Final whistle',
          start + matchMinutes,
          releaseMinutes(groups),
          true,
          crowd,
          'Event',
          groups,
          fixture,
        )
        break
      }
    }
  }

  private booked(booking: Booking, from: number, to: number, add: (wave: Wave) => void) {
    const site = this.zones.get(booking.site)
    const home = booking.home ? this.zones.get(booking.home) : undefined
    if (
      !site ||
      site.use === 'housing' ||
      (booking.home && (!home || home.use !== 'housing' || !home.occupied))
    )
      return
    const { duration, stay, direction, repeat } = booking
    const period = repeat === 'daily' ? day : repeat === 'weekly' ? 7 * day : Infinity
    let first = booking.start
    if (isFinite(period))
      first += Math.max(0, Math.floor((from - first - 2 * duration - stay) / period)) * period
    for (let start = first; start < to; start += period) {
      const slot = (at: number, outbound: boolean) =>
        add({
          site,
          home,
          booking: booking.id,
          title: booking.name,
          start: at,
          duration,
          outbound,
          volume: booking.volume,
          purpose: 'Event',
          ...this.access.supply(site, at),
        })
      if (direction !== 'out') slot(start, false)
      if (direction !== 'in') slot(direction === 'both' ? start + duration + stay : start, true)
    }
  }

  nextRelease(id: number, from: number, scale: number) {
    const site = this.managed.find((s) => s.id === id)
    if (!site || site.use !== 'stadium' || !scale || !this.population) return
    const end = from + day * 7
    for (let date = Math.floor(from / day); date * day < end; date++) {
      let release: Wave | undefined
      this.automatic(site, date, (wave) => {
        if (wave.outbound && wave.start + wave.duration > from && wave.start < end)
          release = { ...wave, volume: wave.volume * scale }
      })
      if (release) return release
    }
  }

  timeline(from: number, horizon: number, scale = 1) {
    const waves: Wave[] = []
    if (!scale || !this.population) return waves
    const to = from + horizon
    const add = (wave: Wave) => {
      if (wave.start < to && wave.start + wave.duration > from)
        waves.push({ ...wave, volume: wave.volume * scale })
    }
    for (let date = Math.floor(from / day); date * day < to; date++)
      for (const site of this.managed) this.automatic(site, date, add)
    for (const booking of this.plan.bookings) this.booked(booking, from, to, add)
    return waves.sort((a, b) => a.start - b.start || a.site.id - b.site.id)
  }

  private home(site: Zone, rng: Random) {
    let distribution = this.distributions.get(site.id)
    if (!distribution) {
      const location = center(site.polygon)
      const range = site.use === 'school' ? 1800 : site.use === 'airport' ? 15000 : 7000
      const weights: number[] = [],
        homes: Zone[] = []
      let total = 0
      for (const home of this.homes) {
        if (!home.occupied) continue
        total += home.occupied * Math.exp(-distance(location, center(home.polygon)) / range)
        homes.push(home)
        weights.push(total)
      }
      distribution = { homes, weights, total }
      this.distributions.set(site.id, distribution)
    }
    const { homes, weights, total } = distribution
    const draw = rng.draw() * total
    let lo = 0,
      hi = weights.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (draw < weights[mid]) hi = mid
      else lo = mid + 1
    }
    return homes[lo]
  }

  private sendHome(
    matches: MatchVisits,
    fixture: Fixture,
    site: Zone,
    chance: number,
    rng: Random,
    emit: Emit,
  ) {
    for (const visitor of matches.release(fixture, chance, rng)) {
      const { home } = visitor
      const original = this.zones.get(home)
      const destination =
        original?.use === 'housing' && original.occupied ? original : this.home(site, rng)
      emit(destination, site, true, 'Event', fixture, visitor)
    }
  }

  generate(
    time: number,
    dt: number,
    scale: number,
    rng: Random,
    emit: Emit,
    matches?: MatchVisits,
  ) {
    if (matches) matches.since ??= time
    if (!this.population) return
    const bucket = Math.floor(time / 60)
    if (this.bucket !== bucket || dt > 60) {
      this.commitMatches(time)
      this.active = this.timeline(time, Math.max(120, dt))
      this.bucket = bucket
    }
    // A journey can end after the final pass or while the programme
    // is disabled. Keep a way home for people already at the stadium.
    if (scale && matches)
      for (const { venue, whistle } of matches.pending(time)) {
        const site = this.zones.get(venue)
        if (!site) continue
        const groups = this.attendance.released?.[venue] ?? this.plan.releaseGroups?.[venue] ?? 1
        const duration = releaseMinutes(groups) * 60
        if (
          !this.active.some(
            (wave) =>
              wave.outbound &&
              wave.fixture?.venue === venue &&
              wave.fixture.whistle === whistle &&
              time < wave.start + wave.duration,
          )
        ) {
          const chance = remainingShare(
            { start: whistle, duration, groups, outbound: true },
            time,
            dt,
          )
          this.sendHome(matches, { venue, whistle }, site, chance, rng, emit)
        }
      }
    for (const wave of this.active) {
      if (time + dt <= wave.start || time >= wave.start + wave.duration) continue
      let expected = wave.volume * scale * fraction(wave, time, dt)
      let counts
      if (matches && wave.fixture) {
        const start = wave.fixture.whistle - (matchMinutes + arrivalMinutes) * 60
        const inbound = { start, duration: arrivalMinutes * 60, outbound: false }
        const missing = fraction(inbound, start, Math.max(0, matches.since! - start))
        counts = matches.open(wave.fixture, missing)
        if (wave.outbound && scale) {
          this.sendHome(matches, wave.fixture, wave.site, remainingShare(wave, time, dt), rng, emit)
          expected *= counts.missing
          if (!expected) continue
        }
      }
      if (!scale) continue
      for (
        let arrival = -Math.log(1 - rng.draw());
        arrival < expected;
        arrival -= Math.log(1 - rng.draw())
      ) {
        const home = wave.home ?? this.home(wave.site, rng)
        if (wave.outbound && counts) counts.estimated++
        emit(home, wave.site, wave.outbound, wave.purpose, wave.outbound ? undefined : wave.fixture)
      }
    }
  }
}
