# Completed journeys by mode

In **Statistics**, choose a time window and a group of journeys. The group applies to the bars and the table beside them. Other charts in the window still cover the whole city.

| Group | Origin | Destination |
| --- | --- | --- |
| All | Any zone or gateway | Any zone or gateway |
| Internal | Zone | Zone, including the same one |
| Inbound | Gateway | Zone |
| Outbound | Zone | Gateway |
| Through | Gateway | Gateway |

A journey is classified by the two ends of the whole trip. For example, a traveller who drives in from a gateway, parks at a station and takes the metro to a downtown office counts once under **Inbound → Mixed** after the final walk. A passenger who changes from one metro line to another stays in the Metro row. A transfer adds a boarding in the [transit statistics](transit.md).

Use **All modes** for counts and **Share** for percentages within each bar. Select a mode in the table to plot it alone. The table still gives its share of all journeys in the selected group. Hover over a bar to read the counts and shares for that interval. A dash in the share column means no journeys were completed in that interval or period.

In [Districts](districts.md), the three columns use the selected boundary. For example, a trip from one neighbourhood to the next is internal in the citywide chart and outbound in the origin district.

## Coverage

The chart includes completed minutes from the last 24 hours. Up to an hour of recorded history is plotted in one-minute bars. Longer periods use five-minute bars up to three hours, 15-minute bars up to 12 hours and hourly bars thereafter. The intervals are counted back from the latest sample, so the earliest bar may cover a shorter period. A minute without arrivals counts towards the recorded time.

Earlier saves contain counts at each endpoint. The same totals can arise from one journey in each direction or from one internal and one through journey. **All** retains those totals. The four separate groups use the continuous history after the last minute with gateway traffic in the old data. If that minute was still open at save time, its counts remain available under **All** once the minute ends. Earlier minutes outside the available breakdown are omitted from the filtered chart.

## Storage and accounting

The [zone history](../src/core/district-trips.ts) records each journey on arrival. The two [zone or gateway totals](road-statistics.md) contain one departure at the origin and one arrival at the destination. Citywide totals use only arrivals. A through trip appears under **Into city** at the first gateway and **Out of city** at the second. For the citywide breakdown it belongs to **Through** alone.

Only one extra count is required per mode with through traffic in a minute. These counts use the departure slots of the reserved zone ID zero. The same keys are used in the open minute, saved samples and worker updates. The earliest time with a continuous breakdown is stored as `scopeSince`.

For each mode, subtract through journeys from gateway departures to obtain inbound journeys and from gateway arrivals to obtain outbound journeys. The remainder of all arrivals after subtracting inbound, outbound and through journeys gives the internal count. The mode order in each key is part of the save format. The [history tests](../test/citywide-trips.test.ts) cover all ten modes, partial saves, incremental updates and expiry.
