# Residents and daily routines

The [resident sample](../src/residents/book.ts) links trips across days.
The distinction between a recurring destination and a daily travel decision
follows [ActivitySim's tour model](https://activitysim.github.io/activitysim/v1.4.0/dev-guide/components/tour_mode_choice.html).
The sampling limits and schedule tolerances are game assumptions.

## Departures

An ordinary local request can be assigned to a resident from the same home
zone with the same purpose and direction of travel. The original departure
time is retained. A regular workplace or shop can replace the sampled site,
so the distribution of trips between destinations can change. The access
points are chosen after the destination is settled.

The first 16 people are drawn from departures as they occur. Further residents
are added at least five minutes apart, up to four per housing zone and 128
in the city. This allows for later shifts and shopping trips. The sample
is intended for following people and is biased toward active neighbourhoods.
Use citywide journey counts to estimate travel shares.

A person can start one regular trip per day. The departure window around
the first day's time narrows with home population `n`. Its half-width
is `90 × sqrt(100/n)` minutes, limited to 10–150 minutes. At homes with
over 100 occupants, the minimum stay is 7½ hours for a work visit and
45 minutes elsewhere. For smaller origins it is four hours and 15 minutes.
Shopping and leisure trips are possible after returning home.

A return normally requires a request to the same home with the same
purpose. After ten hours away for work or three hours elsewhere, a
[late return](../src/residents/returns.ts) can replace a trip to a
neighbouring home. Matching starts within 1 km and expands by 500 m per
hour to 5 km. The original time, purpose and direction are preserved,
but the actual traveller's addresses and entrances are used. After an
interrupted return the retry delay is 30 minutes. Without a matching
request the person stays put. Fixed demand and paired experiments bypass
assignment.

## Destination changes

[ActivitySim's work location model](https://activitysim.github.io/activitysim/v1.6.0/dev-guide/components/work_location_choice.html)
uses sampled alternatives and a logsum across transport modes.
[Research on commuting and relocation in urban China](https://www.sciencedirect.com/science/article/abs/pii/S0966692325000055)
also examines the connection between commute time, job changes and moving
home. The game borrows this distinction. The response rates here are
accelerated assumptions for play and have no annual labour-market interpretation.

On the next regular departure, the [destination search](../src/residents/locations.ts)
compares the old site with the sampled trip's site and up to three
additional sites of the same use. Each cost is evaluated at a representative
entrance with the live route planner. With mode costs in seconds and
`s = 270`, the combined cost is `−s log(sum(w × exp(−cost/s)))`.
Taxi weight is the configured probability of availability. Other
available modes have unit weight. The final site score is the combined cost
minus `180 × log(1 + occupancy)` to account for the number of opportunities.

Lower scores are preferred. The current site is kept unless travel cost
also falls and the score improves by more than 300 seconds for jobs or
90 seconds for other visits. For excess improvement `g`, the probability
of changing is `0.18 × g/(g+900)` for work and `0.55 × g/(g+900)` otherwise.
After a voluntary job change, three days must elapse before another.
Closure or loss of all available modes bypasses the wait if a reachable
alternative is found. A separate random stream is used for destination
search so evaluations consume no additional departure draws.

When a home is removed, rezoned or vacated, the sample member can be
assigned to another occupied block nearby. Existing occupancy is preserved.
The journal retains the last four changes of address or destination,
including the names at the time of the change.

## Travel decisions

When Mobility is enabled, each resident retains a draw for car availability
and personal weights for journey costs. Changing local car access can
therefore change whether a particular resident has a car. Taxi availability,
traffic and the final mode draw vary between trips. All travel uses the
ordinary routing and movement systems.

An [office arrival](commutes.md) for a named commuter is reserved by ID
until midnight. For other purposes or after that reservation expires, the
resident's own arrival mode provides the return plan. A driver who parked
at a station still depends on the availability of that space at pickup.

The final walk counts toward arrival. An interrupted trip remains in the
journal and the resident retains the prior address. A new eligible
destination can replace a vacant or rezoned workplace. Unbookmarked
records are retired at the next hourly check after three inactive days
or loss of a home without replacement. In a full directory one unbookmarked
resident at home can leave the sample every two hours once their record
is at least three days old. A bookmark preserves the journal without inducing
a departure.

## Persistence

Each resident has a stable ID, home, regular destination, current location,
optional active leg and the latest 16 journey records. The worker publishes
a new sample after a change. Map following uses the current road vehicle,
walker or transit passenger ID. Snapshots include bookmarks and active legs.
Old saves start sampling as soon as live local departures resume.
