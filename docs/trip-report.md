# Road journey statistics

A direct road trip is counted on arrival. Travel time starts when the trip is
requested, so a wait for space on the first road is included. Delay includes
that wait and the time lost on each simulation step relative to the distance
the driver could cover at the prevailing speed limit. A driver who travels
faster on a later step cannot recover earlier delay in this measure.

The same arrivals are used for the minute summaries and for
`History.period(minutes)`. Scheduled bus runs and drives to a park-and-ride
station are excluded since they are legs of longer journeys. For counts across
all modes, use [district journeys](../src/core/district-trips.ts).

## Periods

Coverage ends at the last closed minute and extends back at most 24 simulated
hours. The returned `since` and `until` bounds are in simulation seconds.
The first minute may be shorter if a city was started between minute marks.
A trip started before the period still contributes its full duration if it
ended in the period.

Mean travel time and delay are calculated over arrivals. For example, if one
trip takes 100 seconds and nine take 20 seconds each, the mean is 28 seconds
and P90 is 20 seconds. These figures stay the same if several minutes pass
without arrivals, until a trip leaves the period. With no arrivals, the count
is zero and all three time measures are undefined.

P90 is the duration at rank `ceil(0.9 × arrivals)` in ascending order.
Durations are stored in milliseconds and returned in seconds. To avoid
sorting a day's trips, durations are first counted in equal intervals. A
second count by millisecond is needed only within the interval containing
the requested rank. If the longest journey took M milliseconds, the
same array can be reused for both counts with `floor(sqrt(M)) + 1` counters.

## Storage and synchronization

Each nonempty minute has a delay sum, counts by purpose and two integers
per arrival for the duration and the index of the ordered district pair.
Negative IDs denote external gateways. Pair names are retained for the life
of the city alongside the cumulative counts, so older batches can expire
without renumbering any pairs. Up to eight purposes and eight pairs are
returned in descending order of frequency. Results are cached by period
until the next minute closes.

Minute summaries are preserved for charts and pinned baselines. An older
save can contain summaries without individual durations or times for each
district pair. Detailed coverage then begins at load time. Earlier arrivals
in the open minute still count towards the original minute summary and
lifetime totals.

A full snapshot includes the open minute. During play, only new summaries,
new batches, additions to the pair table and the current open minute are
sent to the display. On receipt, the previous open minute is subtracted
from cumulative counts before the replacement data is added. This prevents
double counting after a save midway through a minute.

Street edits carry the last tick accepted by the display. If a frame was in
flight when a street changed, it will be discarded on receipt. The first
frame after the edit replaces vehicle routes and includes all road and
district samples since that tick. A fresh history is needed if the display
has no common starting tick or its last update predates the retained window.

## Cost

In a synthetic test on Node 22.23.1, 1,440 minutes were populated with
direct journeys between random districts. Durations ranged from 0.4 to
1,200 seconds in 0.4-second increments. The median query time was measured
over the next 30 minute closures, with one 24-hour query after each closure.
Sizes are for uncompressed JSON and exclude vehicle and district frames.

| Journeys per minute | Districts | Median query | Added save data | Mean history update |
| ------------------: | --------: | -----------: | --------------: | ------------------: |
|                  80 |        90 |       0.8 ms |          1.6 MB |              1.4 kB |
|                 700 |       500 |       9.9 ms |         16.2 MB |             10.1 kB |

For comparison, in the first five minutes after loading the 18:30 Chicago save from revision `013c192`,
847 road trips ended. The history update took 3.6–4.4 kB per minute,
compared with 219–220 kB for the previous full history.
