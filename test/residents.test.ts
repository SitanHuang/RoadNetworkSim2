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
