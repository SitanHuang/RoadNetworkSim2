import { Game } from '../src/city/game.ts'
import { preset } from '../src/presets/index.ts'
import { changeRoadLevel } from '../src/core/network.ts'

const game = new Game(preset('chicago'))
const road = game.city.roads.find((r) => r.kind === 'street' && !r.bridge && !r.oneWay)
console.log('Chicago street', road.id, road.name)
for (const key of ['speed', 'bridge', 'oneWay', 'lanes']) {
  const times = []
  for (let i = 0; i < 8; i++) {
    const start = performance.now()
    game.edit((city) => {
      const section = city.roads.find((r) => r.id === road.id)
      if (key === 'bridge') changeRoadLevel(city, section, i % 2 === 0 ? 1 : 0)
      else if (key === 'oneWay') section.oneWay = !section.oneWay
      else section[key] = road[key] + (i % 2 === 0 ? 1 : 0)
    })
    const elapsed = performance.now() - start
    if (i >= 2) times.push(elapsed)
  }
  times.sort((a, b) => a - b)
  console.log(
    key,
    'median ms',
    Math.round((times[2] + times[3]) / 2),
    'range',
    Math.round(times[0]),
    Math.round(times.at(-1)),
  )
}
