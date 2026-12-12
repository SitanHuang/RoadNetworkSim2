# Rail alignments

## Track editing

When placing or editing a metro or regional line, use the curve button beside a stop to shape the section leading to the next stop. Click points in travel order. Each point lies on the track and adds no station stop. On a closed loop, the button beside the last stop shapes the return to the first one.

Check **Track length**, **Radius · minimum**, **Lowest curve limit** and **Running time** after each click. A section outside the rail limits is drawn in amber. Press Backspace to remove the last point, or **Clear points** to start that section again. Choose **Done** to resume placing stops and **Save line** to apply the changes. The stop order, platform headings and guide coordinates are stored in the city.

For a faster bend, start the turn farther from the station and spread the points apart. A platform facing across the intended route can force a sharp bend just beyond the platform end. Check **Heading (°)** at the station before adding more points. Rotating a platform changes both approaches on every line that uses it.

## Rail limits

All metro and regional lines must meet the minimum dimensions before the layout can be saved. A failed save leaves the draft open. The list of affected sections gives the stop pair, the measured distance or radius and the minimum. **Show section** centres the map on the section and opens its track points for editing.

Use **Ease curve** on a section with track points to move them towards evenly spaced positions on the straight between the two stops. The smallest of five adjustments that clears the warning without introducing a new one is applied to the draft. If none works, the points stay in place. Try **Clear points**, or select a station with a fixed heading and choose **Follow track** to let the approaches determine its angle. A move or rotation must meet the limits on every affected line at a shared stop.

On older saves, existing services continue to run so passengers can finish their journeys. Affected sections are listed in the line editor. Repair all of them before saving track changes or restarting a closed line. When only guide points change, passengers stay on board and the remaining running time is adjusted. Changing the stop order or closing a loop cancels trips that still need that service.

Each platform needs at least half its length on the straight on each side. The adjoining station centres must be separated by at least the sum of their half lengths. A 112 m metro platform cannot hold a 138 m regional train. Choose a regional platform for a shared stop, or give the trains separate stations with a walking transfer.

## Centreline

A straight length through each station is joined to the adjacent guide points by cubic curves. At an unconstrained point, the tangent bisects the incoming and outgoing directions. An assigned platform heading fixes that axis in both directions. Both sides of a station share the same tangent, even at the loop origin. If the stops are too close for full platforms, the straight approaches are shortened.

The same sampled centreline is used for distance, timetable calculations, journey highlighting and train movement. The subdivision count is chosen for each cubic from an upper bound on its second derivative, with a target chord error of 35 mm. The local radius is estimated from the circle through three consecutive samples. Reversing a line reverses those samples.

The tracks are drawn 2.4 m to either side of the centreline at close range. Both directions use the centreline distance. Each bogie is positioned separately along the track. The car body spans the two bogie centres and overhangs them at both ends. Cars at a stop can occupy parts of both adjacent sections. On an open line, the terminal straight is extended beyond the stop for the end cars.

## Running time

| Setting                          |   Metro |  Regional |
| -------------------------------- | ------: | --------: |
| Maximum speed                    | 80 km/h |  120 km/h |
| Acceleration and service braking |  1 m/s² | 0.65 m/s² |
| Minimum curve radius             |   120 m |     150 m |
| Cars per train                   |       5 |         6 |
| Car centre spacing               |    19 m |      23 m |
| Bogie centre spacing             |  13.5 m |    16.5 m |
| Platform length                  |   112 m |     154 m |

The local speed limit is the lower of the maximum speed and `√(a × R)`, where `R` is the radius in metres. A combined allowance `a` of 1 m/s² is used for cant and unbalanced lateral acceleration. The relationship follows the [FRA discussion of curve speed and balance](https://railroads.dot.gov/sites/fra.dot.gov/files/2026-03/Track_Structures_CM_2026_Vol_II_Ch1_Track_Safety_Standards_Subparts_A-F.pdf#page=44). A 225 m bend gives a speed limit of 15 m/s, or 54 km/h.

Each restriction is extended by half a train length in each direction so the lead car reaches the bend at its limit and the rear clears it before acceleration resumes. Squared speed is propagated forward under acceleration and backward under braking. Both terminal speeds are zero for each section. Within each interval, acceleration, cruising and braking times are integrated separately. The resulting elapsed times and distances are retained for animation and timetabling. Station dwell is added separately.

## Platform queues

On each line, trains in one direction use a separate track from those in the opposite direction. A train can leave the station only after the previous train has left the section ahead. If the next platform is still occupied when braking must begin, the train stops short of the platform. **Signal** appears in the vehicle list during the approach and wait. A separate speed profile is used to accelerate from that stop and brake at the platform.

A gap of one train length plus 8 m is kept between the centre of a waiting train and the platform centre. A short section with room for less than two such gaps is held at its origin until the destination clears. On loops one platform or approach space is kept free so the fleet can circulate. At the first stop, departures are skipped if a train cannot enter without blocking the returning service.

The interaction of dwell time, train separation and station capacity follows [TCRP Report 165, chapter 8](https://onlinepubs.trb.org/onlinepubs/tcrp/tcrp_rpt_165ch-08.pdf#page=9). Block lengths and the 8 m margin are game settings. The timetable still gives scheduled travel times, so the actual time between trains can grow under pressure. Trains on different lines are controlled independently, even on shared alignments.

## Reference values and limits

- The [Mumbai Metro Line 12 project report](https://mmrda.maharashtra.gov.in/sites/default/files/2021-10/Metro%20Line%2012.pdf#page=38) gives the metro speed and acceleration. The [Delhi Metro schedule of dimensions](https://rb.indianrailways.gov.in/uploads/directorate/Works_planning_Dte/Delhi_Metro/DMRC/DMRC-SG%20SoD%20for%203200mm%20COACH.pdf#page=9) gives a 120 m minimum horizontal radius for elevated and at-grade running lines.
- The [UK Intercity Express train specification](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/82840/tts-redacted.pdf#page=37) illustrates the dependence of acceleration on speed. A constant 0.65 m/s² is used here as a simplification. [Siemens Viaggio Comfort technical data](https://static.dc.siemens.com/mobility/webfeature/green-mobility/files/brochure/viaggio-comfort-en.pdf#page=7) give a 150 m coupled minimum radius and a bogie spacing of roughly 72% of the car length.
- The train lengths, spacing, regional speed limit, curve allowance and platform dimensions are game settings. The rolling stock represents generic services. No separate calculations are made for rail cant, lateral jerk, vertical curves, coupler forces or clearance between lines. Very tight or closely spaced guides can still produce a layout that a real train could not negotiate.
