# Event calendar

Open **Events** for a forecast of passenger trip starts. Day 1 is Friday. Times are local simulation times. The 24-hour, three-day and week views include active waves, the next 15 minutes of expected departures and the total expected starts in each wave. **In** means travel towards the venue and **Out** means travel away from it. A click on a venue locates it on the map.

**Event intensity** controls the automatic programme. At **Off**, the ordinary daily demand curves remain in effect. For a single exception, select a venue and clear **Include this venue**. An airport with this setting cleared still attracts passengers under its regular daily profile.

Under **Bookings**, set the first day, start time, venue, travellers per wave, direction and recurrence. For a return wave, the stay begins after the first wave ends. The residential end can be a particular housing district or a draw from occupied homes, weighted by population and distance. Bookings add demand, even at a venue with an automatic event that day. Disable that venue's programme to replace it. The city trip multiplier scales the forecast and the bookings. The separate one-time wave controls retain their own explicit trip counts.

## Demand allocation

Each minute the ordinary origin and destination flows are summed by venue. The same daily volume is used for both directions. A share is deducted from the smooth traffic curve before it is distributed across waves. For example, if an airport attracts 2,000 daily trips per direction, the normal setting retains 1,100 on the smooth curve. The other 900 are divided into three banks of 270, 360 and 270. Actual counts vary because individual trips are sampled from a Poisson process.

| Venue | Normal allocation | Timing |
| --- | --- | --- |
| Airport | 45% to banks | Three groups of departures and three of arrivals each day |
| School | 40% to bell times | Weekday morning and afternoon, with 10% of normal demand retained on weekends |
| Attraction | 25% to a show | Friday evening or weekend daytime |
| Stadium | 60% to a match, plus additional attendance where feasible | Friday plus selected Wednesday and Saturday fixtures |

The school timing follows the morning and afternoon concentrations in [FHWA travel survey summaries](https://www.fhwa.dot.gov/policyinformation/pubs/our_nations_highways_2026/travel.cfm). The airport pattern uses the operational profiles and banks discussed in [ACRP Report 82](https://crp.trb.org/acrp0715/wp-content/themes/acrp-child/documents/057/original/ACRP_82_Preparing_Peak_Period_and_Operational_Profiles_Guidebook.pdf). The fractions, programme days and times are scenario settings. A stable draw based on venue ID and day keeps the programme consistent over saving and reloading.

## Attendance and access

A stadium can host an event with zero routine occupants. Expected attendance is bounded by a draw of 45–85% of seating, 5.5–9.5% of current residents and 1.5 hours of estimated venue access. Only attendance above the existing daily demand is added before applying the programme intensity. This approach follows the use of venue capacity, population by origin area and a screen line near the venue in [FHWA's planned event handbook, chapter 5](https://ops.fhwa.dot.gov/publications/fhwaop04010/chapter5_03.htm). The bounds are game assumptions. Each generated trip represents one traveller, so parties sharing cars are omitted.

Once arrivals begin, expected turnout for that match is retained through road edits, service changes and reloads. Adding an exit during the game can ease the departure queue. Any increase in expected attendance applies to later fixtures. The trip multiplier applies to new arrival requests and to the plan. Changing it after the match has begun leaves the number of spectators already at the venue unchanged. At zero demand their departures are suspended. If the programme is switched off, people on their way to the stadium and those who have already arrived can still travel home.

The arrival profile rises towards the event and the departure profile peaks early in the release. A two-hour arrival wave sends 68.75% of its trips in the last hour, within the 62–82% range of the stadium examples in FHWA table 5-15a. The curves use beta distributions with shape parameters (3, 2) and (2, 4). The integral over each simulation step determines the expected trip count.

**Peak** divides the highest hourly rate of the wave by the estimated supply for that event. Road supply is based on local street and avenue links within 320 m of the venue. Each is counted once. The [FHWA reference saturation flow](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm) of 1,900 passenger cars per lane per hour is multiplied by the scheduled green fraction, or 0.65 at other junctions. A further 45% share is allowed for event traffic.

For each enabled line with a departure due within one headway, the [transit supply estimate](../src/events/access.ts) starts at 55% of nominal one-direction capacity. This allowance is multiplied by the [walking distance factor](../src/transit/walk-cost.ts) for the shortest walk from any venue entrance to any platform on that line. The walk includes the approach inside the station. For a venue without driveways, the usual district access point is used. A line is counted once even if several stops are nearby, and is omitted if no walk is found within 2,500 m.

The allowances are game assumptions. Ordinary traffic, actual vehicle loads and downstream bottlenecks are excluded from the estimate. Travellers still compete for space on roads and at stops, and a missed connection can leave a passenger in a queue.

## Recorded visits

An automatic stadium visit begins when the traveller arrives. The [visit record](../src/events/visits.ts) is keyed by venue and the time of the final whistle. A passenger is counted on arrival after the last walk, so a transfer or a drive to station parking cannot add a second spectator. Failed inbound journeys have no corresponding return.

The home district and the means of arrival constrain the trip home. This follows the distinction between tour and trip mode in [ActivitySim](https://activitysim.github.io/activitysim/develop/dev-guide/components/trip_mode_choice.html). The following rules are game assumptions.

* Private drivers collect the car at the arrival driveway on the same side of the street, or at the arrival junction if they used a gate. A change to the roads can affect their route. A new shuttle may attract visitors to the next match.
* Walkers try to walk back. Transit passengers can take a different service home. A passenger who parked at a station has to return to the same lot before driving home. If the trip is infeasible when requested, a taxi can be used.
* Taxi passengers can request another taxi or choose transit. No private car is available to them.
* At the residential end a new driveway is drawn for the trip home. If the original housing district is gone or empty, another occupied district is drawn by population and distance.

After a road split, the [parked position](../src/events/visits.ts) is projected onto the successor section. When the same endpoints are retained, the distance along the road is scaled in proportion to the new length. A driver can use a different gate at the residential end if the requested driveway is inaccessible. A temporary closure retains the parking address. The street must be open to the parked vehicle at departure. A bridge, ramp, expressway or roundabout cannot serve a parked car. Older saves without parked positions use the previous district entrance draw for those visitors.

**Parked at venue** groups private cars by their departure direction or junction gate. Cars are removed from the table when a return trip is requested. Their drivers may still be waiting to enter traffic. Station parking is reported separately under transit. A road name opens its inspector.

**Recorded visits** covers the latest match at the selected venue. **At venue** counts people who have arrived and have yet to request a trip home. **Requested return** includes travellers who are waiting, en route, home or unable to finish. A person waiting for a gap at the driveway counts as travelling. The failed count is the number of requests less completed and active journeys. Ordinary stadium trips and manual bookings are excluded.

A game started partway through a match may lack earlier arrivals. For example, at the midpoint of the arrival wave the cumulative share is 31.25%. Only this share of the planned departures is estimated independently. If a save predates visit records and is opened after the arrival wave, all departures still to come are estimated. These estimates are excluded from the table. A cancelled arrival period during play is observed and so contributes no estimates.

## Stadium departures

In **Events → Venue settings**, select a stadium and choose a **Departure pattern**. The [FHWA handbook on planned special events](https://ops.fhwa.dot.gov/publications/fhwaop04010/chapter7_01.htm) discusses activities after the event as a way to spread departures. The participation shares and timing below are game assumptions. No one is held in a vehicle queue by this setting.

| Pattern | Expected share per group | Extra stay by group | Mean extra stay | Last group finishes leaving |
| --- | ---: | --- | ---: | ---: |
| Standard | 100% | None | 0 min | +60 min |
| Two groups | 50% | 0 or 20 min | 10 min | +80 min |
| Three groups | One third | 0, 20 or 40 min | 20 min | +100 min |

Time is measured from the final whistle. Each group follows the original one-hour departure curve after its extra stay. For a given time interval, the [expected share](../src/events/profile.ts) is the mean of the group shares in that interval. With cumulative departure share F, the probability of leaving between times a and b for someone still present at a is (F(b) − F(a)) / (1 − F(a)). The remaining crowd is released by the last interval. Anyone arriving later requests a trip home at the next admission pass. **+15m** uses this conditional probability for the people present, plus the expected share of any unobserved arrivals. Further late arrivals are excluded. **Trips** and **Peak** retain the plan. The combined peak for overlapping groups is estimated from the busiest second and expressed as an hourly rate. Five-minute bars are shown against the standard curve.

Once the first departure interval is simulated, the pattern is stored with the attendance forecast for the current match. Edits, undo and reload retain that pattern. The setting for future matches is stored in the city calendar by venue ID. Ordinary stadium activity, bookings and one-time waves are independent of this setting.

For the [Chicago comparison](chicago-day.md#departure-patterns-at-soldier-field), the number of timeouts and the peak entrance queue are lower with three groups. The mean stay increases by 20 minutes. These extra minutes are spent at the venue before requesting a trip and are excluded from trip delay. The **Road entry** link covers the latest three hours of observations for all journeys from the selected venue, including routine trips. Use the recorded period beside the link to check coverage.
