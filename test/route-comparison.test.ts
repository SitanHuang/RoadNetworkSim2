import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { innerBeijing } from '../src/city/beijing-inner.ts'
import { View } from '../src/ui/view.ts'
import { RouteComparison, routePanel } from '../src/ui/route-panel.ts'
import { corridor } from './fixture.ts'

test('the two junctions keep the same departure and car estimate when comparing other modes', () => {
  const game = new Game(innerBeijing(), 8 * 3600)
  const view = new View()
  view.routeStart = 533
  view.routeEnd = 618
  const plan = new RouteComparison(game, 533, 618)
  view.comparison = plan
  const first = routePanel(game, view)
  assert.match(first, /Car route/)
  assert.match(first, /Weighted/)
  plan.select('transit')
  const trip = routePanel(game, view)
  assert.match(trip, /东单/)
  assert.match(trip, /Change platforms/)
  assert.ok(plan.current!.steps.filter((s) => s.mode === 'metro').length === 2)
  for (const edge of game.sim.graph.edges.values()) edge.delay += 90
  plan.select('car')
  assert.equal(routePanel(game, view), first)
})

test('walking remains selectable when one-way roads prevent driving', () => {
  const city = corridor()
  for (const r of city.roads) r.oneWay = true
  const plan = new RouteComparison(new Game(city), 4, 1)
  assert.equal(plan.mode, 'walk')
  assert.ok(plan.current!.steps[0].points.length > 1)
})
