import type { OutputReading } from '../economy/output.ts'
import type { Game } from '../city/game.ts'
import type { Market } from '../city/development.ts'
import { landStudy, type LandReading } from './model.ts'
import { districtStudies } from './summary.ts'

type Sample = {
  output?: OutputReading
  time: number
  // Alternating zone ID and value in tenths of a point.
  values: number[]
  districts: [number, number][]
}
type Survey = {
  version?: number
  since?: number
  at: number
  market?: Market
  readings: [number, LandReading][]
  history: Sample[]
}
const surveyVersion = 2
const interval = 900
const bucket = (time: number) => Math.floor(time / interval)

export class LandBook {
  readings = new Map<number, LandReading>()
  history: Sample[] = []
  at = -1
  market?: Market
  private base?: Sample
  private initial = new Map<number, number>()

  invalidate() {
    this.readings = new Map()
    this.at = -1
  }

  measure(game: Game) {
    const { city, sim, access, policy } = game
    if (bucket(this.at) === bucket(sim.time) && this.market === policy.market) return
    this.at = sim.time
    this.market = policy.market
    this.readings = landStudy(city, sim, { access, market: this.market })

    // A drag or a sequence of edits in one quarter hour must not displace
    // earlier samples. Keep the first observation as a comparison point.
    const last = this.history.at(-1)
    if (last && bucket(last.time) === bucket(this.at)) return
    const values: number[] = []
    const districts: Sample['districts'] = []
    for (const z of city.zones) values.push(z.id, Math.round(this.readings.get(z.id)!.value * 10))
    for (const { district, study } of districtStudies(game)) {
      if (study.value !== undefined) districts.push([district.id, study.value])
    }
    const sample: Sample = { time: this.at, values, districts }
    this.history.push(sample)
    while (this.history[0].time < this.at - 86400) this.history.shift()
    return sample
  }

  change(id: number) {
    const sample = this.history[0]
    if (!sample) return
    if (this.base !== sample) {
      this.base = sample
      this.initial.clear()
      for (let i = 0; i < sample.values.length; i += 2)
        this.initial.set(sample.values[i], sample.values[i + 1] / 10)
    }
    const first = this.initial.get(id),
      now = this.readings.get(id)
    if (first !== undefined && now)
      return (Math.round(now.value * 10) - Math.round(first * 10)) / 10
  }

  save(since?: number): Survey {
    const history = since === undefined ? this.history : this.history.filter((s) => s.time > since)
    return {
      version: surveyVersion,
      since,
      at: this.at,
      market: this.market,
      readings: [...this.readings],
      history,
    }
  }

  restore(snapshot: Survey) {
    // Older surveys have land values but no freight paths for regional bids.
    if (snapshot.version !== surveyVersion) this.invalidate()
    else {
      this.at = snapshot.at
      this.market = snapshot.market
      this.readings = new Map(snapshot.readings)
    }
    if (snapshot.since === undefined) this.history = snapshot.history
    else {
      this.history.push(...snapshot.history)
      while (this.history.length && this.history[0].time < this.history.at(-1)!.time - 86400)
        this.history.shift()
    }
  }
}
