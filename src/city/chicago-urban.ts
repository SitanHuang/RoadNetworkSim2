import { area, center, distance } from '../core/geometry.ts'
import type { City, Use } from '../core/model.ts'
import { preset } from '../presets/index.ts'

// Positions are in metres east and south of the map centre. The sites follow
// street junctions near stations, with offsets near the river to keep them dry.
type District = [name: string, use: Use, x: number, y: number, side: number, occupied: number]
const neighbourhoods: District[] = [
  ['Sheffield', 'housing', 925, -4556, 420, 2060],
  ['Jackson and Wacker', 'office', 2418, 1115, 240, 3720],
  ['Roosevelt Collection', 'retail', 2855, 2300, 250, 900],
  ['Madison and Ashland', 'housing', -163, 739, 420, 1960],
  ['Hubbard Street', 'office', 1046, -216, 320, 2200],
  ['Fulton River', 'office', 1829, 73, 420, 3820],
  ['Larrabee', 'housing', 1778, -2552, 250, 730],
  ['Foster and Broadway', 'retail', 416, -9828, 320, 950],
  ['Sheridan Park', 'housing', 857, -7395, 420, 2240],
  ['East Lake View', 'housing', 1265, -7028, 320, 1710],
  ['Wells Street', 'housing', 2520, -1755, 420, 2370],
  ['Chestnut Street', 'housing', 2538, -1126, 420, 2890],
  ['Grand and State', 'office', 3051, -398, 320, 3330],
  ['Armour Square North', 'housing', 2731, 4357, 320, 960],
  ['Stateway', 'housing', 3184, 6758, 420, 1270],
  ['Wentworth', 'retail', 2819, 8781, 420, 980],
  ['River West', 'housing', 1433, -462, 420, 1740],
  ['Mayfair', 'housing', -6849, -8090, 420, 1150],
  ['Hamlin Avenue', 'school', -4792, -7310, 250, 690],
  ['Avondale North', 'housing', -4775, -6498, 420, 1390],
  ['Palmer Square', 'housing', -2678, -3273, 420, 1820],
  ['Milwaukee and Armitage', 'retail', -1965, -3281, 420, 1030],
  ['East Village', 'housing', -419, -1694, 420, 1880],
  ['Milwaukee and Ogden', 'office', 820, -877, 420, 2250],
  ['Harrison and Clinton', 'office', 1983, 1525, 420, 2800],
  ['Loomis Street', 'housing', 252, 1297, 420, 1710],
  ['Ogden Medical Campus', 'hospital', -609, 1316, 420, 1390],
  ['Tri-Taylor', 'housing', -1772, 1337, 420, 1360],
  ['Homan Square', 'housing', -3400, 1603, 420, 1150],
  ['Harrison and Pulaski', 'retail', -5016, 1631, 420, 810],
  ['Cicero and Harrison', 'industry', -6639, 1664, 420, 980],
  ['Laramie', 'housing', -7494, 99, 420, 1240],
  ['Cicero and Lake', 'industry', -6680, 163, 420, 1230],
  ['Kedzie and Fulton', 'housing', -3430, 186, 320, 760],
  ['West Haven', 'housing', -2606, 578, 420, 1420],
  ['Damen and Lake', 'office', -982, 346, 420, 1900],
  ['Prairie District', 'housing', 3130, 3369, 420, 1760],
  ['Douglas', 'housing', 3674, 6345, 420, 1390],
  ['Pershing Road', 'school', 3188, 7163, 320, 720],
  ['Wabash South', 'housing', 3334, 7964, 250, 530],
  ['47th Street', 'retail', 3351, 8770, 320, 730],
  ['Washington Park North', 'housing', 3769, 9572, 420, 1210],
  ['Kedzie and Montrose', 'housing', -3593, -8141, 320, 940],
  ['Ravenswood Manor', 'housing', -2681, -9040, 410, 1120],
  ['Western and Montrose', 'retail', -1972, -8155, 420, 1030],
  ['Damen North', 'school', -1166, -8172, 320, 820],
  ['Paulina Street', 'housing', -493, -8184, 320, 1120],
  ['Graceland West', 'housing', -543, -7369, 420, 1560],
  ['Belmont and Lincoln', 'retail', -313, -5747, 250, 780],
  ['Diversey', 'housing', 914, -4960, 320, 1310],
  ['Armitage', 'housing', 955, -3342, 420, 1930],
  ['Clybourn', 'school', 1789, -2043, 250, 680],
  ['Hudson Avenue', 'housing', 2067, -1116, 420, 1760],
  ['South Cicero', 'housing', -7383, 4519, 250, 470],
  ['24th Street', 'industry', -6569, 4503, 420, 1160],
  ['Kostner', 'housing', -5769, 4071, 420, 1200],
  ['Pulaski and Cermak', 'retail', -4962, 4056, 420, 1020],
  ['Ogden and Homan', 'school', -3760, 3542, 420, 1040],
  ['Kedzie and Ogden', 'housing', -3360, 3352, 320, 860],
  ['California and Cermak', 'housing', -2532, 4028, 420, 1340],
  ['Archer and Halsted', 'housing', 1535, 4641, 420, 1770],
]

const multiplier = { office: 4, retail: 1.8, industry: 2.6, hospital: 2, leisure: 1.5, school: 2.3 }

export function populatedChicago(): City {
  const city = preset('chicago')
  city.name = 'Chicago · Urban'
  city.naming = 'en'
  city.boundary = 1
  city.walk = { enabled: true, share: 0.6, paths: [] }
  for (const zone of city.zones) {
    if (zone.use === 'stadium' || zone.use === 'airport') continue
    if (zone.use === 'housing') {
      const midpoint = center(zone.polygon)
      const near = city.transit!.stops.some((stop) => distance(stop, midpoint) <= 600)
      const perHectare = zone.parkingSeconds ? 115 : near ? 68 : 42
      zone.occupied = Math.round((area(zone.polygon) * perHectare) / 10000)
    } else zone.occupied = Math.round(zone.occupied * multiplier[zone.use])
    zone.capacity = Math.round(zone.occupied * 1.2)
  }
  for (const [name, use, x, y, side, occupied] of neighbourhoods) {
    const half = side / 2
    const polygon = [
      { x: x - half, y: y - half },
      { x: x + half, y: y - half },
      { x: x + half, y: y + half },
      { x: x - half, y: y + half },
    ]
    const core = x >= 2300 && x < 3900 && y >= 100 && y <= 1300
    const downtown = x >= 820 && y >= -1755 && y <= 4200
    const parkingSeconds = core ? 2100 : downtown ? 1260 : undefined
    city.zones.push({
      id: city.next++,
      name,
      use,
      occupied,
      capacity: Math.round(occupied * 1.2),
      parkingSeconds,
      polygon,
    })
  }
  return city
}
