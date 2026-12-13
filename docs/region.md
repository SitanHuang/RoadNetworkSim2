# Regional markets

A [market](../src/region/model.ts) represents a population outside the map. Its links describe alternative ways of reaching the same place. The two daily volumes refer to people based outside and inside the city, respectively. For example, at unit demand a market with 600 visitors and 200 residents has an expected 1,600 one-way requests per day if suitable districts are occupied. Opening a second route changes the allocation of those requests.

## Demand

[Regional demand](../src/region/demand.ts) is sampled alongside ordinary gateway traffic. The inbound and outbound rates on a linked gateway are replaced. The through rate and the separate benchmark table in `City.regional` remain in force. At linked airports, routine flight trips and automatic flight banks are suppressed. A fixed booking or manual event still contributes additional demand. Detaching the link restores the usual source.

The [suggestions](../src/region/options.ts) use five times a road gateway’s hourly peak as an initial daily volume in each direction. A line end within 2 km of a gateway can join its market. Other ends receive their own markets, as do airports. This initial allocation is editable. It is applied only on request and does not move when a road is extended. If a station is no longer a terminal, its link remains visible but cannot be used.

| Profile | Local destinations for visitors | First trip peaks | Return peaks |
| --- | --- | --- | --- |
| Commuter | Offices and industry | 08:00 | 17:30 |
| Intercity | Offices, shops, attractions and stadiums | 08:00, 12:00, 15:00 | 14:00, 18:00, 21:00 |

For each peak, the normal density is evaluated at the shortest signed time difference on a 24-hour clock. Commuter standard deviations are 1.6 and 1.8 hours. Intercity weights are 35%, 45% and 20%, with standard deviations of 1.35, 1.65 and 1.5 hours. Visitors and residents have separate Poisson streams for their first trips and returns. The daily totals agree in expectation. People and parked vehicles are not paired across the two streams. Holding demand at a fixed time holds the rates while services and daily seat limits follow the simulation clock.

Local districts are sampled in proportion to occupancy, with housing used for local residents. Cumulative weights are cached for one simulated minute. With no eligible district there is no request. A traveller with an eligible district but no viable connection counts under **No route**.

## Assignment

One [request](../src/region/assignment.ts) carries the same local entrance and preference draw across its alternatives. The sum of the weighted local cost and the specified outside minutes gives the generalised cost. With costs in seconds, the relative weight for option i is `exp((minimum cost − cost i) / 270)`. Weights are normalised across feasible options. The scale is shared with [local mode choice](transit.md). Demand totals are specified independently of cost, so reducing outside time for the sole connection has no effect on the number of requests.

- A road gateway requires a legal drive. The signed gateway ID is retained in local road counts.
- On a metro or regional train the outside endpoint is the negative market ID. The first inbound boarding or last outbound alighting must use the specified terminal and line. The boundary walk takes zero seconds. Actual platform queues, boarding limits and transfers apply. Outbound passengers can drive to a station with parking.
- For flights the ground trip joins the airport district to a local activity. An arriving traveller can take a taxi or transit. A departing traveller can drive or use transit. Flight seats are debited at assignment in the direction of travel, including when the local trip subsequently fails. Each direction receives a fresh allocation at midnight. A sold-out route is excluded before the draw. **No seats** counts requests where a flight would otherwise have been possible and all other options failed.

Only the mapped part of a journey is timed in the simulation. Off-map train movements and aircraft are omitted. Time at the distant end, in flight or in a terminal must be included under **Outside min**. The three intercity peaks represent broad periods of travel. There is no individual flight schedule.

## Observations

[Hourly records](../src/region/history.ts) are stored with transit state. Each assignment contributes its direction, weighted cost and whether a public transport leg was chosen. Completion is recorded in the hour of arrival, once after the last leg. A car used to reach a train does not count separately. The worker frame contains totals for the current and preceding 23 clock hours. At 16:20 this includes entries since 17:00 the day before, or since recording began if later.

The [growth estimate](growth.md) compares access to the best regional alternative with local opportunities. In paired experiments the reference market requests are replayed against each layout. Roads-only experiments admit road gateways and airport ground drives. Multimodal experiments also consider passenger services. The outcome tables measure time on the map.

## Basis and calibration

The distinction between trip totals, mode choice and generalised cost follows the modelling framework in [DfT TAG M2.1](https://www.gov.uk/government/publications/tag-unit-m2-1-variable-demand-modelling). [ACRP Report 82](https://www.nationalacademies.org/publications/22646) describes the use of airport operating profiles for peak-period analysis. The volumes, peak times, weights, seat defaults and outside minutes here are scenario assumptions. Neither source supplies a calibration for a particular city.
