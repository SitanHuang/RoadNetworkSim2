# Corridor history

Select a road and open **Corridor history**. The highlighted row is the selected section. Time runs from left to right, and traffic moves from the top row towards the bottom. The direction buttons give the heading and downstream junction of the selected section. A one-way road has a single direction.

## Reading the diagram

Each row represents the road between two consecutive junctions. The **km** column gives the distance to the downstream junction from the start of the corridor. Rows have equal height even when sections have different lengths. An unnamed junction is labelled with a crossing street where available, or with its junction number.

| Display     | Measurement                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Speed       | Mean speed in km/h of the vehicles present at the sample time. The same scale applies across speed limits. |
| Queue       | Vehicles travelling below 1.4 m/s, about 5 km/h, across all lanes in the selected direction.               |
| Peak Q      | Highest queue value among the displayed intervals for that section.                                        |
| No vehicles | The road was sampled and empty. Vehicles may still have left the section during that minute.               |
| No reading  | Diagonal lines mark intervals without a sample for that direction.                                         |

Hover over a section to compare the same interval across rows. The speed, queue and exits per minute are displayed below the diagram. The period stays fixed while the pointer is over the grid. Move the pointer away to resume updates. Click the section name to inspect that road.

## Spillback

For example, a queue may first appear at the signal at 08:05, then on the section above it at 08:08. If speeds fall and exits decline on that upstream section, the signal queue may have blocked the previous junction. Inspect **Queues** there for a vehicle waiting for space on its exit road. Then check **Turns** at the signal before changing its timing. Nearby slow sections alone cannot establish the cause, and a queue count does not measure its physical length.

## Measurements

Periods up to three hours use one-minute readings. For longer periods, readings are grouped by quarter hour. Speeds are weighted by vehicle counts. Queue sizes and exits per minute are averaged over the recorded minutes, so **Peak Q** becomes the largest interval mean. Use a shorter period to check for short-lived queues.

The coverage figure counts recorded minutes across the network. A newly built or split road may have fewer readings. A quarter that starts before the requested window is omitted. At the start of recorded history or in the current quarter, a partial interval occupies only its portion of the time axis. See [road measurements](road-statistics.md#measurements) for the sampling rules.

## Corridor selection

In [the corridor view](../src/ui/roads/corridor.ts), the selected section is followed both upstream and downstream along permitted movements of the same road class. The straightest continuation is chosen at a fork, using the tangents at the junction. A change of heading greater than about 41° ends the corridor. Road names can change along the route. A section is included at most once, even on a loop.

One-way restrictions, closed sections and banned turns can give different routes in the two directions. The route follows the current layout. It does not reconstruct historical junction rules or restrict the display to a particular vehicle class.
