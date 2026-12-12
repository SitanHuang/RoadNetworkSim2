import type { GreenQueues } from '../../core/road-samples.ts'
import { num } from '../html.ts'

export const dischargeDefinition =
  'Share of the initial queue that crossed the stop line during green. A driver waiting through several greens counts once at the start of each.'

export const dischargeNote =
  'Through is the percentage of drivers who were already queued when green began and crossed the stop line before it ended. Hover for counts. An asterisk marks partial coverage.'

export function dischargeShare(row: GreenQueues) {
  return ((100 * (row.queueAtGreen - row.stillWaiting)) / row.queueAtGreen).toFixed(1) + '%'
}

export function dischargeLabel(row: GreenQueues) {
  const through = row.queueAtGreen - row.stillWaiting
  return num(through) + ' of ' + num(row.queueAtGreen) + ' through · ' + dischargeShare(row)
}

export function dischargeHint(row: GreenQueues) {
  const count = num(row.trackedGreens) + (row.trackedGreens === 1 ? ' green' : ' greens')
  const left = (row.stillWaiting / row.trackedGreens).toFixed(1)
  return (
    'Initial queues · ' +
    dischargeLabel(row) +
    ' over ' +
    count +
    ' · ' +
    left +
    ' still waiting per green'
  )
}

export function dischargeCell(row?: GreenQueues & { greens: number }) {
  return row?.trackedGreens
    ? `<td title="${dischargeHint(row)}">${dischargeShare(row)}${row.trackedGreens < row.greens ? '*' : ''}</td>`
    : '<td>—</td>'
}
