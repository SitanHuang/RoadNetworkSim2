// node --experimental-strip-types scripts/market-soak.mjs [scenario ...]
import assert from 'node:assert/strict'
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { Game } from '../src/city/game.ts'
import { dt } from '../src/core/simulation.ts'
import { marketStudy, sectors } from '../src/economy/markets.ts'

const args = process.argv.slice(2)
for (const key of args.length ? args : ['linton', 'millbrook']) {
  let game = prepare({ ...scenario(key), minutes: 0 })
  game.scale = 0
  game.policy.pace = 48
  const rows = []
  function record(phase) {
    const { labour, rows: markets, homes } = marketStudy(game)
    rows.push({
      phase,
      residents: Math.round(labour.residents),
      jobs: Math.round(labour.jobs),
      households: Math.round(homes.count),
      burden: homes.burden.toFixed(1),
      ...Object.fromEntries(sectors.map((use) => [use, Math.round(markets[use].gap)])),
    })
    return { ...labour, households: homes.count }
  }
  function run(phase, days) {
    const ticks = (days * 86400) / (game.policy.pace * dt)
    for (let i = 0; i < ticks; i++) {
      game.step()
      if ((i + 1) % (300 / dt)) continue
      for (const zone of game.city.zones)
        assert.ok(zone.occupied >= 0 && zone.occupied <= zone.capacity + 1e-6, zone.name)
      assert.ok(Object.values(game.expectations).every((n) => Number.isFinite(n) && n >= 0))
    }
    return record(phase)
  }
  record('Opening')
  const early = run('Day 48', 48)
  const steady = run('Day 96', 48)
  const baseline = game.save()
  function trial(phase, investment, cost, closure) {
    game = Game.load(structuredClone(baseline))
    if (closure)
      game.edit((city) => {
        city.boundary = 0
        for (const node of city.nodes) delete node.gateway
      })
    game.policy.investmentScale = investment
    game.policy.housingCost = cost
    return run('Day 120 · ' + phase, 24)
  }
  const control = trial('control', 100, 31, false)
  const cost = trial('cost', 100, 45, false)
  const investment = trial('investment', 15, 31, false)
  const roads = trial('roads', 100, 31, true)
  const shock = trial('combined', 15, 45, true)
  game.undo()
  game.policy.investmentScale = 100
  game.policy.housingCost = 31
  const recovery = run('Day 168 · restored', 48)
  console.log(key)
  console.table(rows)
  if (key === 'linton' || key === 'millbrook') {
    assert.ok(cost.households < control.households, 'housing cost response')
    assert.ok(investment.jobs < control.jobs, 'investment response')
    assert.ok(roads.jobs < control.jobs, 'gateway response')
  }
  assert.equal(game.development.length, 289)
  assert.equal(game.development.at(-1).time - game.development[0].time, 86400)
  for (const metric of ['residents', 'jobs']) {
    assert.ok(Math.abs(steady[metric] / early[metric] - 1) < 0.05, metric + ' stability')
    assert.ok(shock[metric] < steady[metric] * 0.95, metric + ' downturn')
    assert.ok(recovery[metric] > shock[metric] * 1.05, metric + ' recovery')
  }
}
