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

A person can start one regular trip per day within 90 minutes of their
initial departure time. A return requires an inbound request to the same
home with the same purpose. The minimum stay is four hours for a shift or
office visit and 15 minutes elsewhere. If a matching request never occurs,
the person stays put. Shopping and leisure trips are also possible after
returning home. Fixed demand and paired experiments bypass assignment.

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
or the loss of a home. A bookmark preserves the journal without inducing
a departure.

## Persistence

Each resident has a stable ID, home, regular destination, current location,
optional active leg and the latest 16 journey records. The worker publishes
a new sample after a change. Map following uses the current road vehicle,
walker or transit passenger ID. Snapshots include bookmarks and active legs.
Old saves start sampling as soon as live local departures resume.
