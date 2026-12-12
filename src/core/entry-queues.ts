export const admissionSeconds = 2
export const maxEntryWait = 15 * 60

type Peak = { peak: number; peakTime?: number; seconds: number }
type Change = { source: number; edge: number; delta: number }

// Add the queue at the beginning of each two-second interval and subtract
// it at the end. Consecutive equal readings cancel. The map stays in time
// order since the end of one interval is the earliest possible next start.
export function queueChanges(time: number, readings: number[]) {
  const changes = new Map<number, Map<string, Change>>()
  function record(pass: number, source: number, edge: number, delta: number) {
    let rows = changes.get(pass)
    if (!rows) changes.set(pass, (rows = new Map()))
    const key = source + '/' + edge
    const row = rows.get(key)
    if (row) row.delta += delta
    else rows.set(key, { source, edge, delta })
  }
  for (let i = 0; i < readings.length; i += 4) {
    const pass = readings[i],
      source = readings[i + 1],
      edge = readings[i + 2],
      count = readings[i + 3]
    record(pass, source, edge, count)
    if (pass + admissionSeconds < time) record(pass + admissionSeconds, source, edge, -count)
  }
  const data: number[] = []
  for (const [pass, rows] of changes)
    for (const { source, edge, delta } of rows.values())
      if (delta) data.push(pass, source, edge, delta)
  return data
}

function observePeak(row: Peak, time: number, count: number) {
  if (count > row.peak) {
    row.peak = count
    row.peakTime = time
  }
}

// Apply all changes at a given instant together. A driver leaving one
// queue as another joins a second queue need not increase the city peak.
export function measureQueues(
  time: number,
  data: number[],
  totals: Peak,
  group: (source: number, edge: number) => Peak | undefined,
) {
  const current = new Map<Peak, number>()
  const changed = new Set<Peak>()
  let peak = 0,
    queued = 0,
    i = 0
  while (i < data.length) {
    const pass = data[i]
    do {
      const row = group(data[i + 1], data[i + 2])
      const delta = data[i + 3]
      i += 4
      if (!row) continue
      current.set(row, (current.get(row) ?? 0) + delta)
      changed.add(row)
      queued += delta
      // Each change contributes through the end of this minute. Later
      // reductions cancel the remaining seconds of an earlier increase.
      row.seconds += delta * (time - pass)
      totals.seconds += delta * (time - pass)
    } while (data[i] === pass)
    for (const row of changed) observePeak(row, pass, current.get(row)!)
    changed.clear()
    observePeak(totals, pass, queued)
    peak = Math.max(peak, queued)
  }
  return peak
}
