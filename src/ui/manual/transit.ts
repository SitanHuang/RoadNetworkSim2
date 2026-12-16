import { service } from '../../transit/model.ts'
import { acceleration, limit, stock } from '../../transit/running.ts'
import { tightRadius, platform } from '../../transit/rail.ts'
import { radius } from '../../transit/network.ts'
import type { Pages } from './search.ts'

function modesTable() {
  const modes = ['bus', 'metro', 'rail'] as const
  const trains = modes.slice(1)
  const defaults = modes.map((mode) => service(0, '', mode, []))
  const rows = [
    ['Reference walk', ...modes.map((m) => radius(m) + ' m')],
    ['Headway', ...defaults.map((l) => l.headway / 60 + ' min')],
    ['Passengers per vehicle', ...defaults.map((l) => l.capacity)],
    ['Minimum dwell', ...defaults.map((l) => l.dwell + ' s')],
    ['Top speed', 'Road traffic¹', ...trains.map((m) => Math.round(limit[m] * 3.6) + ' km/h')],
    ['Acceleration and braking', 'Road traffic', ...trains.map((m) => acceleration[m] + ' m/s²')],
    ['Minimum bend radius', 'Road layout', ...trains.map((m) => tightRadius(m) + ' m')],
    ['Cars per train', '—', ...trains.map((m) => stock(m).count)],
    [
      'Platform',
      'Stop marker',
      ...trains.map((m) => {
        const { length, width } = platform({ platform: m })
        return length + ' × ' + width + ' m'
      }),
    ],
  ]
  return (
    '<table><thead><tr><th>New line</th><th>Bus</th><th>Metro</th><th>Regional rail</th></tr></thead><tbody>' +
    rows.map((cells) => '<tr><td>' + cells.join('</td><td>') + '</td></tr>').join('') +
    '</tbody></table>'
  )
}

export const transit: Pages = {
  transit: [
    'Bus, metro and regional rail',
    `<p><b>Transit (U) → Lines</b> sets the vehicle type. <b>Stops</b> sets the station type. The <b>Rail</b> button means regional rail. Use <b>Metro</b> for subway or elevated services like those in Chicago. There is no separate tunnel construction or vertical clearance check.</p>
    <h3>Map and service filters</h3>
    <p>In <b>Lines</b>, <b>Stops</b> or <b>Transfers</b>, select <b>Metro</b>, <b>Regional rail</b> or <b>Bus</b> to isolate those services on the map. Use <b>All modes</b> to restore the full network. While placing stops or drawing a line, all stops are available for connections.</p>
    <p>At a shared stop, only passengers waiting for the selected mode are counted in the queue. Parking counts include all modes. Open a stop or <b>Journeys</b> for the full network. In <b>Transfers</b>, the filter applies to the line you arrive on, so connections to other modes remain visible in the columns.</p>
    <p>A passenger who changes from bus to metro counts once under Bus and once under Metro. The total wait is divided by the number of boardings to give the mean wait. The five-minute chart includes only intervals recorded by mode when a filter is active. Older intervals remain available under <b>All modes</b>. In <b>Statistics → Service reliability</b>, a separate filter applies to reliability and line totals. Citywide passenger journeys still include every mode.</p>
    ${modesTable()}
    <p><small>¹ Bus schedules assume at most 50 km/h between junctions. Actual travel depends on the street, traffic and signals. These are new line defaults. Saved cities can have different service settings.</small></p>
    <h3>Metro versus regional rail</h3>
    <p>Metro trains accelerate faster, fit shorter platforms and take tighter curves. On a straight 500 m section between stops, a metro train takes about 45 s and a regional train about 55 s before dwell. At 3 km those times are about 157 s and 141 s. The higher regional speed pays off on longer runs with few bends.</p>
    <p>Headway, dwell, capacity and hours can be changed in <b>Edit</b>. Increasing capacity leaves the train length unchanged. A new metro line offers 15 departures per hour in each direction, compared with five for regional rail. Check the wait as well as time aboard before choosing a service.</p>
    <h3>Bus service</h3>
    <p>Buses follow the road network, so changes to road access and delays can affect the line. Short feeder services can connect housing to a rail station without extending the tracks. Allow for a walk, a change and a second wait.</p>`,
  ],
  stations: [
    'Stations and platforms',
    `<p>For a Chicago-style platform on any map, use <b>Transit (U) → Stops → Metro</b>. Click beside the street on the side where the building should stand. Zoom in to see the platform and its entrance. To place another station, return to <b>Stops</b>. Under <b>Lines → Metro</b>, click the centre ring of each station in order and choose <b>Save line</b>.</p>
    <p>Watch for a halo around the existing stop as you move the pointer. The station may have snapped closer to the street than the point you clicked. If a new name appears in the draft, press Backspace and click the ring.</p>
    <h3>Station types and platform lengths</h3>
    <table><tr><th>Placement</th><th>Result</th></tr>
    <tr><td>Stop</td><td>A point without a building. Clicking empty space while drawing a line also creates a point. Rail spacing still applies for that service.</td></tr>
    <tr><td>Metro</td><td>A 112 × 18 m platform for five-car trains. A regional train needs 138 m and will not fit.</td></tr>
    <tr><td>Rail</td><td>A 154 × 24 m platform. Metro and regional trains can share it if both alignments fit.</td></tr></table>
    <p>There is no conversion control for a point stop. To replace one, place a station nearby and substitute it under <b>Lines → select line → Edit → Edit stops</b>. Changes to stop order cancel affected trips. Remove the old stop from every line before deleting it.</p>
    <h3>Entrance and heading</h3>
    <p>Within 100 m of an open surface street or avenue, the building aligns with the nearest eligible road. The small dot at the curb marks the entrance. Elsewhere, <b>Entrance</b> reads <b>At platform</b>. Ramps, expressways and bridges cannot supply a curb entrance.</p>
    <p><b>Heading (°)</b> fixes the platform axis clockwise from east. Use 0° for east–west or 90° for north–south. Rotation leaves the entrance in place. <b>Follow track</b> removes the fixed heading. <b>Move stop</b> recalculates street access and can strand waiting passengers.</p>
    <h3>Walk access and missing crossings</h3>
    <p>Select a stop and open <b>Walk access</b>. Use 400 m for a bus stop or 800 m for rail as a reference. Select 1,600 m or 2,500 m to see longer approaches. Changing this distance affects only the report. Each dot represents an entrance used for trip planning. A filled dot is in range. Click it to trace the walk and check the distance to the platform. A hollow dot marks a walk longer than the selected distance. A cross means no route was found within 2,500 m.</p>
    <p>The top count covers entrances inside the circle. The zone table counts every entrance in the zone, including those outside the circle. Only entrances inside the circle count towards <b>Longer</b> and <b>Gap</b>. Estimated residents and jobs are weighted by the fraction of all entrances in reach. Service hours, waiting times and onward connections still affect actual boardings.</p>
    <p>Choose <b>Build walking link</b>. The small square marks the station entrance. Click near it to snap or hold Alt for free placement. After two clicks the proposed change in coverage is shown. Only the solid part of the path is tested. Choose <b>Back</b> to remove the last point, then click to place it again. Press Enter to build. Choose <b>Back to walk access</b> to compare with the original counts.</p>
    <p>In Beijing · Inner city, select 阜成门 on Line 2. Look for the cluster of crosses west of the ring. Try a footbridge from the south sidewalk of 阜成门内大街 just west of the ramps to the station entrance. Check whether the ends reach a connected sidewalk. A shorter bridge between isolated pieces of sidewalk may add no entrances.</p>
    <p><b>Walk radius</b> shows the reference circle. Open <b>Walk access</b> to check the full distance to the platform. Use <b>Walk → Route test</b> to check a particular stretch of sidewalk. At each end of a transit journey, walks up to 2,500 m are considered. This includes the distance between entrance and platform. Longer walks carry extra weight when comparing routes.</p>
    <h3>Chicago stations</h3>
    <p>Chicago uses metro buildings with track-following headings. Some entrances were positioned separately in the preset. In the editor, place the building beside the desired curb and choose <b>Follow track</b> to keep that entrance while routing the train at a different angle.</p>`,
  ],
  lines: [
    'Lines, stops and loops',
    `<p><b>Transit → Lines → Bus, Metro or Rail</b> starts a two-way service. Click at least two distinct stops in order. A click on an existing stop reuses it. The two directions are generated together. <b>Enter</b> saves and <b>Cancel</b> discards the draft.</p>
    <h3>Stop order</h3>
    <p>Open a line under <b>Edit → Edit stops</b>. <b>Prepend</b> and <b>Append</b> extend the ends. <b>After</b> sets the insertion point just below a row. The × removes a call from the line and leaves the station on the map. <b>Back</b> or Backspace removes the stop before the insertion point, or the last guide point in track editing.</p>
    <p>A stop may appear once per line. New points must be at least 12 m from other stops in the draft. Rail platform spacing usually requires much more. When inserting an intermediate stop, the existing track points are divided between the two sections. Check both curves.</p>
    <h3>Closed loops</h3>
    <p>After three or more stops, choose <b>Close loop</b> or click stop 1 again while appending. Both directions start at stop 1. The last row now controls the track back to the first. A passenger may ride across stop 1 without changing. <b>Open loop</b> removes the return section.</p>
    <p>Each circuit is rounded up to a whole number of headways. A 17 min circuit at 4 min intervals needs five vehicles per direction. The remaining 3 min per circuit are distributed among stops as recovery time.</p>
    <h3>Service changes</h3>
    <p>Changing the stop sequence, changing loop status, disabling a line or breaking a bus route cancels affected journeys. Renaming a line, changing its timetable or reshaping track alone preserves riders. Undo restores the layout while the clock and trip outcomes continue.</p>`,
  ],
  rail: [
    'Track geometry and signals',
    `<p>In a metro or regional draft, the curve button under <b>Track</b> edits the section <em>after</em> that stop. Click guide points in travel order. Each lies on the track without adding a station. Leave at least 12 m between points. <b>Done</b> returns to stop placement.</p>
    <h3>Rail limits</h3>
    <table><tr><th>Warning</th><th>Constraint and remedy</th></tr>
    <tr><td>Platform spacing</td><td>Centres must be at least half the two lengths added together. Allow 112 m between metro buildings, 154 m between regional buildings or 133 m for one of each.</td></tr>
    <tr><td>Platform length</td><td>For regional trains, replace a short metro building with a Rail station or add a separate platform within walking distance.</td></tr>
    <tr><td>Straight</td><td>Leave 56 m straight from the centre of a metro platform on each side, or 77 m for a regional platform. Start curves farther out.</td></tr>
    <tr><td>Curve radius</td><td>Allow 120 m for metro and 150 m for regional rail. Spread guides apart or adjust the station heading.</td></tr></table>
    <p>On curved approaches, try placing the first guide at least 200 m from the centre of a metro station or 275 m from a regional station. Up to 28% of that distance is reserved for the platform straight.</p>
    <p>Amber sections prevent saving. <b>Show section</b> locates a fault. <b>Ease curve</b> tries moving guides towards the chord. <b>Clear points</b> removes guides but preserves station headings. Check the neighbouring sections too. Older services can run until edited, but repairs are required before restarting them.</p>
    <h3>Speed and train separation</h3>
    <p>A 225 m curve limits both train types to 54 km/h. Slowing begins before the bend and acceleration resumes after the rear clears it. Running time excludes dwell.</p>
    <p><b>Signal</b> in Runs means the train is held on approach. Each section admits one train per direction per line. Long sections and busy platforms can limit departures even with a short headway. Different lines have independent signalling, including on shared track.</p>`,
  ],
  schedule: [
    'Timetables and buses',
    `<p><b>Transit → Lines → select a service → Edit</b> controls departures from both terminals or from stop 1 on a loop. <b>Runs</b> lists vehicles and scheduled departures. The actual gaps can grow when vehicles are delayed.</p>
    <h3>Headway, dwell and service hours</h3>
    <table><tr><th>Field</th><th>Effect</th></tr>
    <tr><td>Headway</td><td>Minutes between scheduled departures, from 1 to 120. Halving it doubles scheduled capacity and may reduce waiting.</td></tr>
    <tr><td>Passengers</td><td>Capacity of the whole bus or train, from 1 to 3,000. Riders who cannot board wait for another vehicle.</td></tr>
    <tr><td>Min. dwell</td><td>Lower limit of 5–180 s at a stop. Boarding and alighting can extend the stop.</td></tr>
    <tr><td>First departure / End of service</td><td>The first time is included and the end time excluded. Equal times give 24-hour service. A 05:00–01:00 window spans midnight.</td></tr>
    <tr><td>In service</td><td>Clear to suspend the service and cancel journeys that still require it.</td></tr></table>
    <h3>Bus routes</h3>
    <p>Each stop needs a street or avenue junction within 180 m of the entrance. <b>Same junction</b> means two successive stops use one road node. Move one to another intersection. For <b>No bus route</b>, check one-way streets, banned turns and timed restrictions in both directions, including the return leg of a loop.</p>
    <h3>Bunching</h3>
    <p>Buses queue on roads and dwell off the carriageway. A late bus picks up more people, which increases dwell and lets the next bus catch up. <b>Hold bunched buses</b> delays an early follower at intermediate stops towards 80% of the scheduled gap, up to two minutes beyond minimum dwell.</p>`,
  ],
}
