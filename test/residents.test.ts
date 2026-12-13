import test from 'node:test'
import assert from 'node:assert/strict'
import { Residents } from '../src/residents/book.ts'
import { Simulation, dt } from '../src/core/simulation.ts'
import { Demand, Random } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { corridor } from './fixture.ts'
import { service } from '../src/transit/model.ts'
import { Game } from '../src/city/game.ts'
import { residentDetails, residentDirectory } from '../src/ui/residents/panel.ts'

const hour = 3600,
  day = 24 * hour
test('a resident keeps a workplace across days and runs errands only while home', () => {
  const city = corridor()
  const [home, work] = city.zones
  const second = { ...work, id: 10 },
    store = { ...work, id: 11, use: 'retail' as const }
  city.zones.push(second, store)
  const book = new Residents(city)
  const start = 8 * hour
  const a = book.assign(home, work, false, 'Work', start)!
  book.arrive(a.id, 'car', start + 300)
  assert.equal(book.assign(home, store, false, 'Shopping', start + 400)?.id === a.id, false)
  const back = book.assign(home, second, true, 'Work', 17 * hour)!
  assert.equal(back.id, a.id)
  assert.equal(back.site.id, work.id)
  book.arrive(back.id, 'car', 17 * hour + 210)
  const errand = book.assign(home, store, false, 'Shopping', 18 * hour)!
  assert.equal(errand.id, a.id)
  book.arrive(a.id, 'walk', 18 * hour + 180)
  const returnTrip = book.assign(home, store, true, 'Shopping', 19 * hour)!
  assert.equal(returnTrip.id, a.id)
  book.arrive(a.id, 'walk', 19 * hour + 160)
  const tomorrow = book.assign(home, second, false, 'Work', day + start)!
  assert.equal(tomorrow.id, a.id)
  assert.equal(tomorrow.site.id, work.id)
  book.arrive(a.id, 'metro', day + start + 120)
  assert.deepEqual(
    book.people.get(a.id)?.history.map((h) => h.mode),
    ['car', 'car', 'walk', 'walk', 'metro'],
  )
})

test('tracking residents preserves trip counts and pauses under a fixed demand profile', () => {
  const city = corridor()
  const d = new Demand(city, new Graph(city)),
    book = new Residents(city)
  const chosen = d.generate(8 * hour, 60, 5, new Random(22), undefined, undefined, book)
  const baseline = d.generate(8 * hour, 60, 5, new Random(22))
  assert.ok(chosen.some((t) => t.resident))
  assert.equal(chosen.length, baseline.length)
  const held = d.generate(8 * hour, 60, 5, new Random(22), 480, undefined, new Residents(city))
  assert.equal(
    held.some((t) => t.resident),
    false,
  )
})

test('a live commuter survives a save and travels home after a real road journey', () => {
  const city = corridor()
  const sim = new Simulation(city, 8 * hour, 32)
  for (let i = 0; i < 150; i++) sim.step()
  const car = [...sim.cars.values()].find((c) => c.resident)!
  assert.ok(car)
  const id = car.resident!
  sim.residents.pins = [id]
  const loaded = new Simulation(city)
  loaded.restore(structuredClone(sim.save()))
  assert.deepEqual(loaded.residents.pins, [id])
  const person = loaded.residents.people.get(id)!
  assert.equal(person.active?.agent, car.id)
  for (let i = 0; i < 1500; i++) loaded.step(0)
  assert.equal(person.at, 9)
  assert.equal(person.history.length, 1)
  loaded.tick += (9 * hour) / dt
  for (let i = 0; i < 400; i++) loaded.step()
  for (let i = 0; i < 1600; i++) loaded.step(0)
  assert.equal(person.at, 8)
  assert.equal(person.history.length, 2)
  assert.equal(person.history[0].mode, person.history[1].mode)
})

test('a new railway changes tomorrow’s trip for the same resident', () => {
  const city = corridor()
  const game = new Game(city, 8 * hour)
  const s = game.sim
  s.rng.state = 32
  for (let i = 0; i < 150; i++) s.step()
  const p = s.residents.people.get(1)!
  assert.equal(p.active?.mode, 'car')
  for (let i = 0; i < 3000; i++) s.step(0)
  s.tick += (9 * hour) / dt
  for (let i = 0; i < 400; i++) s.step()
  for (let i = 0; i < 3000; i++) s.step(0)
  assert.equal(p.at, p.home)
  game.edit((c) => {
    c.mobility = { availability: 0, taxiAccess: 0 }
    c.transit = {
      stops: [
        { id: 10, x: 0, y: 0, parking: 0, name: 'Home' },
        { id: 11, x: 1200, y: 0, parking: 0, name: 'Office' },
      ],
      lines: [
        { ...service(12, 'North Line', 'metro', [10, 11]), first: 0, last: 80000, headway: 120 },
      ],
    }
  })
  s.tick = (day + 8 * hour) / dt
  for (let i = 0; i < 150; i++) s.step()
  assert.equal(p.active?.mode, 'metro')
  assert.ok(residentDirectory(game).includes('Travelling now'))
  assert.ok(residentDetails(game, p).includes('Follow trip'))
  for (let i = 0; i < 3000; i++) s.step(0)
  assert.equal(p.at, p.site)
  assert.ok(residentDetails(game, p).includes('North Line'))
  assert.ok(residentDetails(game, p).includes('Last two trips'))
})

test('walking is recorded only after reaching the end of the path', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [], share: 2 }
  const sim = new Simulation(city, 8 * hour, 32)
  for (let i = 0; i < 150; i++) sim.step()
  const walker = sim.walk.walkers.find((w) => w.resident)!
  const person = sim.residents.people.get(walker.resident!)!
  assert.equal(person.active?.mode, 'walk')
  assert.equal(person.history.length, 0)
  for (let i = 0; i < 3500; i++) sim.step(0)
  assert.equal(person.at, 9)
  assert.equal(person.history[0].mode, 'walk')
})

test('bookmarks retain the journal when a workplace is withdrawn and a new one opens', () => {
  const city = corridor(),
    book = new Residents(city)
  const [home, office] = city.zones
  const id = book.assign(home, office, false, 'Work', 8 * hour)!.id
  book.pins = [id]
  book.arrive(id, 'car', 8 * hour + 300)
  const newOffice = { ...office, id: 13 }
  office.use = 'retail'
  city.zones.push(newOffice)
  book.replace(city)
  assert.equal(book.people.get(id)?.at, home.id)
  book.retire(4 * day)
  const assignment = book.assign(home, newOffice, false, 'Work', 4 * day + 8 * hour)!
  assert.equal(assignment.id, id)
  assert.equal(book.people.get(id)?.site, newOffice.id)
  assert.equal(book.people.get(id)?.history.length, 1)
})

function officePair() {
  const city = corridor()
  city.mobility = { availability: 100, taxiAccess: 0 }
  city.zones[1].name = 'Harbour'
  const near = {
    ...city.zones[1],
    id: 10,
    name: 'Garden',
    polygon: city.zones[1].polygon.map(({ x, y }) => ({ x: x - 800, y })),
  }
  city.zones.push(near)
  return city
}

function firstDay(book: Residents, city: ReturnType<typeof corridor>) {
  const [home, office] = city.zones
  const p = book.assign(home, office, false, 'Work', 8 * hour)!
  book.arrive(p.id, 'car', 8 * hour + 220)
  assert.equal(book.assign(home, office, true, 'Work', 17 * hour)?.id, p.id)
  book.arrive(p.id, 'car', 17 * hour + 215)
  return book.people.get(p.id)!
}

test('a closed bridge leads to a reachable workplace and preserves the old job in the journal', () => {
  const city = officePair()
  const game = new Game(city, 8 * hour)
  const book = game.sim.residents,
    p = firstDay(book, city)
  book.pins = [p.id]
  game.edit((c) => {
    c.roads.pop()
  })
  const [home, oldOffice, near] = game.city.zones
  const next = book.assign(home, oldOffice, false, 'Work', day + 8 * hour)!
  assert.equal(next.id, p.id)
  assert.equal(next.site.id, near.id)
  assert.equal(p.site, near.id)
  assert.equal(p.changes?.at(-1)?.reason, 'disconnected')
  assert.ok(residentDetails(game, p).includes('Harbour'))
  assert.ok(residentDetails(game, p).includes('Garden'))
  assert.ok(residentDirectory(game).includes('New workplace'))
})

test('a repeated commute can improve voluntarily while a small gain leaves the routine in place', () => {
  const slow = officePair()
  slow.zones[1].parkingSeconds = 3300
  const fast = officePair()
  const changed = (city: ReturnType<typeof corridor>) => {
    const sim = new Simulation(city, 8 * hour, 3)
    const book = sim.residents,
      p = firstDay(book, city)
    const [home, office] = city.zones
    for (let i = 1; i <= 40; i++) {
      const start = i * day + 8 * hour
      const departure = book.assign(home, office, false, 'Work', start)!
      if (departure.site.id !== office.id) return p.changes?.at(-1)
      book.arrive(p.id, 'car', start + 300)
      book.assign(home, office, true, 'Work', start + 9 * hour)
      book.arrive(p.id, 'car', start + 9 * hour + 300)
    }
  }
  assert.equal(changed(fast), undefined)
  assert.equal(changed(slow)?.reason, 'access')
})

test('a new home after demolition is an existing occupied home and the journal is retained', () => {
  const city = corridor(),
    book = new Residents(city)
  const p = firstDay(book, city)
  book.pins = [p.id]
  const previous = city.zones.shift()!
  const next = { ...previous, id: 12, name: 'New home', occupied: 2 }
  city.zones.push({ ...previous, id: 11, occupied: 0 }, next)
  book.replace(city)
  assert.equal(p.home, next.id)
  assert.equal(p.at, next.id)
  assert.equal(p.changes?.at(-1)?.reason, 'moved')
  assert.equal(p.history.length, 2)
  assert.equal(next.occupied, 2)
})

test('an overdue resident can use a nearby homebound slot without adding a trip', () => {
  const city = corridor()
  const [home, office] = city.zones
  const second = { ...home, id: 15, polygon: home.polygon.map(({ x, y }) => ({ x: x + 150, y })) }
  city.zones.push(second)
  const book = new Residents(city)
  const p = book.assign(home, office, false, 'Work', 8 * hour)!
  book.arrive(p.id, 'car', 8 * hour + 300)
  const request = book.assign(second, office, true, 'Work', 20 * hour)
  assert.equal(request?.id, p.id)
  assert.equal(request?.home.id, home.id)
})

test('a mature city keeps bookmarks and samples new streets once the directory is full', () => {
  const city = corridor(),
    office = city.zones[1]
  const homes = Array.from({ length: 129 }, (_, i) => ({ ...city.zones[0], id: i + 20 }))
  city.zones.push(...homes)
  const book = new Residents(city)
  for (let i = 0; i < 128; i++) {
    const at = 300 * i
    const p = book.assign(homes[i], office, false, 'Work', at)!
    book.arrive(p.id, 'car', at + 96)
  }
  for (let i = 0; i < 128; i++) {
    const at = 300 * i + 9 * hour
    const p = book.assign(homes[i], office, true, 'Work', at)!
    book.arrive(p.id, 'car', at + 90)
  }
  assert.equal(book.people.size, 128)
  book.pins = [1]
  book.retire(3 * day + 2 * hour)
  assert.equal(book.people.has(1), true)
  assert.equal(book.people.has(2), false)
  assert.equal(book.people.size, 127)
  const fresh = book.assign(homes[128], office, false, 'Work', 3 * day + 8 * hour)!
  assert.equal(book.people.get(fresh.id)?.home, homes[128].id)
  assert.equal(book.people.size, 128)
})

test('an overdue homebound journey keeps the same departure count and resumes with the correct address', () => {
  const city = corridor(),
    [home, office] = city.zones
  const second = { ...home, id: 99, polygon: home.polygon.map(({ x, y }) => ({ x: x + 250, y })) }
  city.zones.push(second)
  home.occupied = 1
  const d = new Demand(city, new Graph(city)),
    book = new Residents(city)
  const p = book.assign(home, office, false, 'Work', 6 * hour)!
  book.arrive(p.id, 'car', 6 * hour + 120)
  const resumed = new Residents(city)
  resumed.restore(JSON.parse(JSON.stringify(book.save())))
  const reference = d.generate(19 * hour, 600, 2, new Random(2026))
  const actual = d.generate(19 * hour, 600, 2, new Random(2026), undefined, undefined, resumed)
  assert.equal(actual.length, reference.length)
  const index = actual.findIndex((t) => t.resident === p.id)
  assert.ok(index >= 0)
  assert.equal(reference[index].destination, 99)
  assert.equal(actual[index].destination, home.id)
  assert.equal(actual[index].source, office.id)
  assert.equal(actual[index].purpose, reference[index].purpose)
})
