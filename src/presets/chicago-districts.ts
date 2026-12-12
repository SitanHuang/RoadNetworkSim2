import { pointAt } from '../terrain/model.ts'
import type { City, Use } from '../core/model.ts'

// Each row specifies a name, activity, initial occupancy, geographic centre,
// width and depth in metres, and optionally the street direction in degrees.
type District = [string, Use, number, number, number, number, number, number?]
const loop: District[] = [
  ['LaSalle Street', 'office', 2000, 41.8829, -87.6321, 330, 530],
  ['State Street', 'retail', 1100, 41.8826, -87.6275, 270, 550],
  ['Board of Trade', 'office', 1200, 41.8784, -87.6321, 340, 285],
  ['Federal Center', 'office', 1200, 41.8784, -87.6281, 240, 275],
  ['Millennium Park', 'leisure', 900, 41.8827, -87.6223, 390, 465],
  ['Art Institute', 'leisure', 710, 41.87945, -87.6237, 240, 180],
  ['Theatre District', 'leisure', 650, 41.8862, -87.6288, 440, 170],
  ['Wacker Drive', 'office', 1100, 41.8859, -87.6339, 270, 185],
  ['Union Station', 'office', 1230, 41.8789, -87.6406, 265, 430],
  ['Ogilvie', 'office', 980, 41.8834, -87.6408, 280, 430],
  ['Fulton Market', 'office', 1500, 41.8866, -87.6515, 680, 355],
  ['Greektown', 'retail', 580, 41.8793, -87.6473, 255, 510],
  ['West Loop', 'housing', 1080, 41.8814, -87.6533, 570, 620],
  ['Merchandise Mart', 'office', 980, 41.88895, -87.6352, 320, 160],
  ['River North', 'housing', 1050, 41.8929, -87.6353, 520, 480],
  ['Magnificent Mile', 'retail', 1350, 41.8952, -87.6243, 190, 800],
  ['Streeterville', 'housing', 1000, 41.8922, -87.6199, 390, 410],
  ['Northwestern Memorial', 'hospital', 1250, 41.8957, -87.6211, 290, 280],
  ['Gold Coast', 'housing', 1150, 41.9027, -87.6282, 510, 680],
  ['New Eastside', 'housing', 800, 41.8852, -87.6188, 290, 285],
  ['Printer’s Row', 'housing', 910, 41.8728, -87.6298, 420, 500],
  ['South Loop', 'housing', 1450, 41.8663, -87.6258, 410, 655],
  ['Museum Campus', 'leisure', 1360, 41.866, -87.6169, 365, 310],
  ['Soldier Field', 'stadium', 5600, 41.8623, -87.6167, 235, 350],
  ['McCormick Place', 'office', 1350, 41.8518, -87.6204, 550, 480],
]
const north: District[] = [
  ['Old Town', 'housing', 1250, 41.91, -87.6378, 615, 640],
  ['North and Clybourn', 'retail', 720, 41.911, -87.6499, 405, 365],
  ['Goose Island', 'industry', 570, 41.9033, -87.6528, 320, 505],
  ['Lincoln Park', 'housing', 1320, 41.9202, -87.6433, 750, 760],
  ['Lincoln Park Zoo', 'leisure', 830, 41.9213, -87.6366, 345, 570],
  ['DePaul University', 'school', 1100, 41.9245, -87.6552, 445, 530],
  ['Lake View', 'housing', 1380, 41.9392, -87.6516, 890, 900],
  ['Wrigley Field', 'stadium', 3900, 41.94835, -87.6553, 260, 240],
  ['Boystown', 'retail', 465, 41.9458, -87.6494, 315, 380],
  ['Southport', 'housing', 860, 41.9439, -87.6644, 685, 630],
  ['Roscoe Village', 'housing', 940, 41.9433, -87.6769, 815, 780],
  ['Ravenswood', 'housing', 870, 41.9663, -87.6728, 700, 660],
  ['Uptown', 'housing', 1090, 41.9662, -87.6588, 805, 910],
  ['Lincoln Square', 'retail', 580, 41.9666, -87.6881, 485, 570],
  ['Albany Park', 'housing', 1220, 41.967, -87.7115, 990, 915],
  ['North Center', 'housing', 760, 41.9537, -87.6815, 750, 680],
  ['Jefferson Park', 'housing', 1080, 41.9702, -87.7607, 750, 770],
  ['Irving Park', 'housing', 1180, 41.9532, -87.7303, 900, 810],
  ['Avondale', 'housing', 990, 41.9386, -87.7131, 920, 690],
  ['Logan Square', 'housing', 1440, 41.9291, -87.7075, 860, 890],
  ['California Avenue', 'retail', 505, 41.9219, -87.6979, 510, 445],
  ['Bucktown', 'housing', 1080, 41.9181, -87.6799, 820, 685],
  ['Wicker Park', 'housing', 1250, 41.9077, -87.6783, 740, 570],
  ['Six Corners', 'retail', 740, 41.9106, -87.6768, 240, 135],
  ['Noble Square', 'housing', 820, 41.9007, -87.6621, 620, 675],
  ['Ukrainian Village', 'housing', 870, 41.8979, -87.6859, 888, 558],
  ['Humboldt Park', 'housing', 1120, 41.8969, -87.7209, 950, 800],
  ['Hermosa', 'industry', 740, 41.9215, -87.7301, 870, 680],
]
const west: District[] = [
  ['Austin', 'housing', 1360, 41.8879, -87.7692, 950, 865],
  ['Austin Boulevard', 'housing', 1010, 41.87, -87.7757, 790, 720],
  ['West Garfield Park', 'housing', 1240, 41.8823, -87.7315, 770, 740],
  ['Garfield Park Conservatory', 'leisure', 550, 41.8861, -87.7172, 580, 580],
  ['East Garfield Park', 'housing', 1100, 41.8811, -87.7042, 830, 800],
  ['United Center', 'stadium', 3300, 41.8807, -87.6742, 360, 290],
  ['Fulton District', 'office', 825, 41.8859, -87.6659, 560, 480],
  ['Illinois Medical District', 'hospital', 1210, 41.8703, -87.6701, 855, 680],
  ['University of Illinois Chicago', 'school', 1580, 41.871, -87.6495, 685, 725],
  ['Little Italy', 'housing', 940, 41.87, -87.6593, 620, 540],
  ['North Lawndale', 'housing', 1180, 41.8648, -87.7183, 970, 910],
  ['Douglas Park', 'leisure', 600, 41.86, -87.6994, 530, 590],
  ['Pilsen', 'housing', 1350, 41.8563, -87.669, 1050, 680],
  ['Heart of Chicago', 'housing', 1070, 41.8559, -87.6861, 890, 570],
  ['Little Village', 'housing', 1330, 41.8499, -87.712, 1120, 760],
  ['South Lawndale', 'retail', 720, 41.8462, -87.7001, 630, 435],
  ['Cermak Road', 'retail', 630, 41.8528, -87.7432, 640, 425],
  ['Cicero', 'housing', 1200, 41.852, -87.7569, 900, 675],
  ['Cicero freight terminal', 'industry', 1270, 41.84, -87.7565, 1280, 645],
]
const south: District[] = [
  ['Chinatown', 'retail', 1010, 41.85295, -87.6311, 440, 500],
  ['Chinatown Square', 'housing', 780, 41.8558, -87.6324, 255, 185],
  ['Motor Row', 'office', 640, 41.8534, -87.62575, 275, 480],
  ['Armour Square', 'housing', 740, 41.84, -87.6336, 535, 565],
  ['Bridgeport', 'housing', 1200, 41.8374, -87.6475, 980, 810],
  ['Sox Park', 'stadium', 3500, 41.83, -87.6338, 340, 280],
  ['Illinois Tech', 'school', 950, 41.8328, -87.6271, 380, 715],
  ['Bronzeville', 'housing', 1120, 41.8219, -87.6178, 800, 930],
  ['Grand Boulevard', 'housing', 920, 41.8107, -87.6171, 820, 710],
  ['Hyde Park', 'housing', 870, 41.8029, -87.5928, 815, 610],
  ['Canaryville', 'housing', 730, 41.8171, -87.6397, 800, 700],
  ['Stockyards', 'industry', 1140, 41.8165, -87.6588, 1370, 720],
  ['Back of the Yards', 'housing', 1070, 41.8059, -87.6667, 940, 800],
  ['McKinley Park', 'housing', 1030, 41.8291, -87.6793, 840, 770],
  ['Brighton Park', 'housing', 1140, 41.8194, -87.6988, 960, 855],
  ['Archer Heights', 'housing', 1160, 41.8087, -87.7229, 900, 710],
  ['Pulaski Road', 'retail', 740, 41.8017, -87.7247, 625, 605],
  ['Gage Park', 'housing', 1020, 41.8045, -87.7047, 810, 730],
  ['Western Avenue', 'industry', 690, 41.8056, -87.6856, 710, 740],
]

export function chicagoDistricts(city: City) {
  for (const [name, use, occupied, lat, lon, width, depth, tilt = -1.35] of [
    ...loop,
    ...north,
    ...west,
    ...south,
  ]) {
    const c = pointAt(city.terrain!, { lat, lon })
    const angle = (tilt * Math.PI) / 180,
      cos = Math.cos(angle),
      sin = Math.sin(angle)
    const polygon = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => ({
      x: Math.round(c.x + (u * width * cos - v * depth * sin) / 2),
      y: Math.round(c.y + (u * width * sin + v * depth * cos) / 2),
    }))
    const core = lat >= 41.877 && lat <= 41.887 && lon >= -87.637 && lon <= -87.618
    const downtown = lat >= 41.85 && lat <= 41.904 && lon >= -87.655
    const parkingSeconds = use === 'stadium' ? 1500 : core ? 2100 : downtown ? 1260 : undefined
    city.zones.push({
      ...(parkingSeconds ? { parkingSeconds } : {}),
      name,
      use,
      occupied,
      capacity: Math.round(occupied * (use === 'stadium' ? 1 : 1.4)),
      id: city.next++,
      polygon,
    })
  }
}
