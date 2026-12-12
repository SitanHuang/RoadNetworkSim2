import { emptyCity } from '../core/model.ts'
import type { Kind, Point, Use } from '../core/model.ts'
import { addRoad } from '../core/network.ts'
import { curve, distance, mix, project } from '../core/geometry.ts'

type XY = [number, number]
const point = ([x, y]: XY) => ({ x, y })

function rounded(coords: XY[]) {
  const p = coords.map(point)
  const line = [p[0]]
  for (let i = 1; i < p.length - 1; i++) {
    const corner = p[i]
    const a = distance(corner, p[i - 1]),
      b = distance(corner, p[i + 1])
    const d = Math.min(180, a * 0.45, b * 0.45)
    line.push(...curve(mix(corner, p[i - 1], d / a), corner, mix(corner, p[i + 1], d / b)))
  }
  line.push(p.at(-1)!)
  return line
}

export function linton() {
  const c = emptyCity('Linton')
  function near(p: Point) {
    let best = p,
      gap = 40
    for (const r of c.roads) {
      const hit = project(r.points, p)
      if (hit.distance < gap) {
        gap = hit.distance
        best = hit.point
      }
    }
    return best
  }
  function draw(name: string, kind: Kind, coords: XY[], bridge = false) {
    const path = rounded(coords)
    path[0] = near(path[0])
    path[path.length - 1] = near(path.at(-1)!)
    return addRoad(c, path, kind, { name, bridge })
  }
  const avenue = (name: string, ...coords: XY[]) => draw(name, 'avenue', coords)
  const street = (name: string, ...coords: XY[]) => draw(name, 'street', coords)
  avenue('Market Street', [0, 820], [470, 820], [850, 960], [1880, 960], [2460, 650], [3020, 650])
  avenue('Station Road', [1180, 60], [1180, 1220], [1440, 1820])
  avenue(
    'North Way',
    [270, 820],
    [270, 465],
    [690, 265],
    [1440, 265],
    [1850, 360],
    [2330, 360],
    [2650, 650],
  )
  avenue('Foundry Road', [1880, 360], [1880, 1100], [2160, 1560], [2860, 1560])
  street('Mill Lane', [50, 820], [50, 1190], [260, 1370], [780, 1370], [1180, 1210])
  street('Slate Street', [510, 830], [510, 1370])
  street('Church Street', [790, 265], [790, 1350])
  street('Wren Street', [990, 265], [990, 1280])
  street('Queen Street', [1390, 265], [1390, 1440])
  street('Museum Road', [1630, 310], [1630, 1130])
  street('Westgate', [270, 610], [1880, 610])
  street('Library Lane', [790, 790], [1880, 790])
  street('Bank Street', [510, 1130], [1880, 1130])
  street('Highfield', [520, 840], [520, 560], [790, 400], [1180, 400])
  street('Lime Close', [270, 820], [270, 1070], [510, 1070])
  street('Castle Hill', [140, 480], [140, 280], [530, 95], [990, 95], [990, 265])
  street('Orchard Lane', [520, 100], [520, 345])
  street('Canal Street', [1270, 1440], [1850, 1440], [2030, 1340])
  street('South Lane', [1630, 1130], [1630, 1440])
  street('Basin Road', [2110, 360], [2110, 840])
  street('Elm Road', [2110, 580], [2490, 580], [2600, 650])
  street('Iron Street', [2300, 735], [2300, 1270], [2430, 1560])
  street('Port Avenue', [2670, 650], [2670, 1560])
  street('Depot Road', [2300, 1080], [2860, 1080], [2860, 1560])
  street('Wharf Lane', [2300, 1270], [2670, 1270])
  draw(
    'South Parkway',
    'highway',
    [
      [40, 1830],
      [450, 1830],
      [920, 1560],
      [1440, 1560],
      [2000, 1850],
      [2520, 1850],
      [2990, 1540],
    ],
    true,
  )
  draw('Parkway West', 'ramp', [
    [1290, 1460],
    [1060, 1450],
    [850, 1600],
  ])
  draw('Parkway East', 'ramp', [
    [1360, 1650],
    [1490, 1700],
    [1860, 1780],
  ])
  street('Western Approach', [260, 1370], [260, 1830])
  avenue('Dock Road', [2860, 1560], [2860, 1620])
  draw('West Exit', 'ramp', [
    [1150, 1560],
    [1210, 1600],
    [1370, 1670],
  ])
  draw(
    'East Exit',
    'ramp',
    [
      [1940, 1820],
      [1670, 1650],
      [1440, 1550],
      [1260, 1410],
    ],
    true,
  )
  function zone(name: string, use: Use, occupied: number, ...points: XY[]) {
    const capacity = Math.round(
      occupied * (['housing', 'office', 'industry', 'retail'].includes(use) ? 1.8 : 1),
    )
    c.zones.push({ id: c.next++, polygon: points.map(point), name, use, occupied, capacity })
  }
  function block(name: string, use: Use, n: number, x: number, y: number, w: number, h: number) {
    zone(name, use, n, [x, y], [x + w, y], [x + w, y + h], [x, y + h])
  }
  zone('Highfield', 'housing', 1480, [165, 303], [490, 150], [490, 330], [165, 480])
  block('The Orchard', 'housing', 1080, 550, 120, 410, 118)
  zone(
    'Westgate',
    'housing',
    1420,
    [305, 480],
    [655, 315],
    [741, 308],
    [741, 362],
    [490, 517],
    [490, 580],
    [305, 580],
  )
  block('Linton College', 'school', 1120, 555, 637, 206, 191)
  block('Lime Park', 'housing', 1270, 77, 850, 163, 316)
  zone(
    'Old Mill',
    'housing',
    1040,
    [292, 1100],
    [482, 1100],
    [482, 1340],
    [285, 1340],
    [210, 1272],
    [210, 1210],
    [292, 1210],
  )
  block('St Anne’s', 'hospital', 320, 815, 435, 154, 148)
  block('Central', 'retail', 1430, 815, 640, 338, 291)
  block('Civic Quarter', 'office', 1980, 1210, 421, 385, 346)
  block('East Market', 'office', 1170, 1420, 820, 435, 280)
  zone(
    'Northbank',
    'housing',
    1910,
    [1450, 90],
    [1990, 90],
    [2090, 217],
    [2090, 332],
    [1850, 332],
    [1450, 240],
  )
  block('The Basin', 'leisure', 840, 1910, 390, 170, 350)
  block('Ash Park', 'stadium', 6600, 2200, 398, 176, 152)
  zone(
    'South End',
    'housing',
    1610,
    [890, 1160],
    [1150, 1160],
    [1150, 1190],
    [840, 1316],
    [558, 1340],
    [558, 1160],
  )
  block('Canal Works', 'industry', 1340, 1420, 1160, 405, 249)
  block('Eastfield', 'housing', 1180, 2332, 790, 307, 260)
  block('Docks', 'industry', 960, 2460, 1300, 370, 231)
  block('Freight Yard', 'industry', 730, 2702, 1110, 129, 154)
  for (const n of c.nodes) n.offset = Math.round((n.x + n.y) / 15) % 60
  c.nodes.find((n) => n.x === 40)!.gateway = {
    name: 'West',
    inbound: 260,
    outbound: 110,
    through: 430,
  }
  c.nodes.find((n) => n.x === 2990)!.gateway = {
    name: 'East',
    inbound: 190,
    outbound: 260,
    through: 330,
  }
  return c
}
