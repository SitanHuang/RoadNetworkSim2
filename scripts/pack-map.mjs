import { readFile, writeFile } from 'node:fs/promises'
const data = JSON.parse(await readFile(process.argv[2], 'utf8'))
const ids = new Map(Object.keys(data.nodes).map((id, i) => [id, i]))
const nodes = Object.values(data.nodes).map((n) => [...n.coor, n.intersection.type])
const roads = Object.values(data.roads).map((r) => [
  ids.get(r.node1),
  ids.get(r.node2),
  r.type.name,
  r.type.speed,
  r.type.lanes,
  +r.one_way,
  r.buildings.map((b) => b[0]).join(''),
])
await writeFile('src/city/beijing.json', JSON.stringify({ nodes, roads }) + '\n')
