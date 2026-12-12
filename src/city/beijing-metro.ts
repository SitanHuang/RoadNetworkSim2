import type { City, Point } from '../core/model.ts'
import { service, type Line, type Stop } from '../transit/model.ts'
import { roadside } from '../transit/rail.ts'

type Platform = [station: string, x: number, y: number]

// Each pair of platforms has a common entrance. The walk along both
// concourses counts towards the time needed to change trains.
const interchanges = new Map<string, Point>([
  ['西直门', { x: 15705, y: 9355 }],
  ['雍和宫', { x: 20595, y: 9000 }],
  ['建国门', { x: 21720, y: 13395 }],
  ['崇文门', { x: 20595, y: 14505 }],
  ['宣武门', { x: 17520, y: 14505 }],
  ['复兴门', { x: 15630, y: 13455 }],
  ['西单', { x: 17520, y: 13455 }],
  ['东单', { x: 20655, y: 13395 }],
])

export function installBeijingMetro(city: City): void {
  const stops: Stop[] = []
  const lines: Line[] = []

  function line(number: number, color: string, platforms: Platform[], loop = false) {
    const ids = platforms.map(([station, x, y]) => {
      const shared = interchanges.get(station)
      const { entrance } = roadside(city, shared ?? { x, y }, 'metro')
      const name = shared ? `${station} · ${number}` : station
      const id = city.next++
      stops.push({ id, name, x, y, entrance, platform: 'metro', parking: 0 })
      return id
    })
    const route = service(city.next++, `${number}号线`, 'metro', ids)
    route.color = color
    route.headway = 180
    if (loop) route.loop = true
    lines.push(route)
  }

  line(1, '#b84440', [
    ['木樨地', 14360, 13455],
    ['南礼士路', 15150, 13455],
    ['复兴门', 15720, 13455],
    ['西单', 17430, 13455],
    ['天安门西', 18390, 13455],
    ['天安门东', 19260, 13455],
    ['王府井', 19945, 13455],
    ['东单', 20745, 13455],
    ['建国门', 21620, 13400],
  ])

  line(
    2,
    '#386893',
    [
      ['西直门', 15695, 9440],
      ['积水潭', 16890, 8985],
      ['鼓楼大街', 18150, 8970],
      ['安定门', 19410, 8970],
      ['雍和宫', 20505, 8970],
      ['东直门', 21695, 9475],
      ['东四十条', 21780, 10455],
      ['朝阳门', 21720, 11540],
      ['建国门', 21720, 13305],
      ['北京站', 21445, 14535],
      ['崇文门', 20505, 14505],
      ['前门', 18945, 14505],
      ['和平门', 18060, 14505],
      ['宣武门', 17430, 14505],
      ['长椿街', 16280, 14530],
      ['复兴门', 15640, 13545],
      ['阜成门', 15630, 11820],
      ['车公庄', 15630, 10695],
    ],
    true,
  )

  line(4, '#208377', [
    ['西直门', 15710, 9285],
    ['新街口', 16725, 9655],
    ['平安里', 17510, 10695],
    ['西四', 17520, 11580],
    ['灵境胡同', 17520, 12435],
    ['西单', 17520, 13545],
    ['宣武门', 17520, 14595],
    ['菜市口', 17520, 15645],
    ['陶然亭', 17520, 16350],
  ])

  line(5, '#a05487', [
    ['雍和宫', 20595, 9080],
    ['北新桥', 20645, 9520],
    ['张自忠路', 20595, 10455],
    ['东四', 20595, 11540],
    ['灯市口', 20595, 12435],
    ['东单', 20595, 13305],
    ['崇文门', 20595, 14595],
    ['磁器口', 20595, 15645],
    ['天坛东门', 20595, 16350],
  ])

  city.transit = { stops, lines }
}
