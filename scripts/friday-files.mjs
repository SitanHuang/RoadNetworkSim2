import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

// All three Friday starts share a morning. Bundle each completed minute
// once, with the first checkpoint that can display it.
export function fridayFiles(output) {
  let previous = 0
  function write(name, data) {
    writeFileSync(
      join(output, 'chicago-' + name + '.json.gz'),
      gzipSync(JSON.stringify(data), { level: 9 }),
    )
  }
  return (name, state) => {
    const { demand, ...history } = state.roadHistory
    const changes = demand.filter((row) => row.minute > previous)
    write('demand-' + name, changes)
    previous = demand.at(-1).minute
    write(name, { ...state, roadHistory: history })
  }
}
