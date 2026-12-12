# Street frontage and access

## Development

A ground-level street can attract homes or shops. An avenue can also attract offices. The automatic choice depends on the existing balance of housing and employment. Manually drawn districts take precedence when new streets are developed. A side assignment uses just the selected street, while a district can reach several streets.

Development is checked at roughly one lot per 20 m. Adjacent parcels are combined into a block unless a district boundary or a wet bank interrupts the strip. A driveway can serve up to five neighbouring lots on a street or eight on an avenue. These group sizes and the geometric setbacks are game settings. They follow the [FHWA guidance on consolidating access and keeping driveways clear of intersections](https://highways.fhwa.dot.gov/safety/proven-safety-countermeasures/corridor-access-management). Buildings are checked against the water mask, access to the road and nearby carriageways. The checks use the centre and sampled edges of the building footprint, so very narrow features may be missed.

When a new road divides a block, the original identifier stays with the larger part. Capacity is distributed according to remaining area, and occupancy rates are preserved. A side assignment follows its street when a junction moves. Removing a street retires its automatic frontage. Hand-assigned land remains available as a district.

## Access score

Access is evaluated every five simulated minutes and after edits. For homes, the score is a weighted mean of access to work, retail and other destinations. The relative weights of 0.52, 0.27 and 0.40 reflect the corresponding trip rates. Categories with no occupied destinations are omitted. For destinations the score measures access to residents. Outbound gateways represent outside jobs and inbound gateways represent outside residents.

Within each category, the nearest opportunity in travel time is used. One directed search per category is shared by the whole city. The road cost includes grade, curvature, legal movements, private car restrictions, congestion and incident delays. For public transport, the cost includes access and egress walks, expected waits, rides and up to two transfers. The score for the faster option is exp(−t / 1,200), with time in seconds. It reaches 37% at 20 minutes. The decay time is a game setting. This measure combines [proximity and travel time impedance](https://doi.org/10.1016/j.jtrangeo.2003.10.005). It does not estimate job competition, seat availability or a particular household's choices.

In access and budget modes, target occupancy depends on access and the balance of homes and jobs. A fall in occupancy takes four times as long as a comparable increase. Planned growth ignores access, and fixed mode holds occupancy constant. The pace and tax parameters are intended for play and have no local economic calibration.
