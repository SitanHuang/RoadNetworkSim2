# Regional orders

Under **City**, enable regional competition with access-based growth. Select **Growth → Orders** and inspect a factory. Choose **Show export route** to fit the route on the map. The section with the largest estimated delay, including junction costs, is drawn in orange. Compare the effects of a bypass and a truck restriction on the same site. The model allows outside suppliers to take orders even when local factories have spare capacity.

## Productivity

Let J be the employment accessible to a site, with trip costs weighted as in the [land survey](land-access.md). Output per worker relative to a reference site is `((J + 100) / 5000)^e`. The reference has 4,900 accessible jobs. The offset keeps small towns productive. In the model, doubling effective mass including the offset increases output per worker by about 5.9% in offices and 1.7% in shops and factories.

The elasticities of 0.083 for business services and 0.024 for manufacturing and consumer services come from [Graham, Gibbons and Martin, The spatial decay of agglomeration economies](https://personal.lse.ac.uk/gibbons/papers/agglomerationreport.pdf). The use of accessibility in transport appraisal is discussed in [DfT TAG A2.4](https://www.gov.uk/government/publications/tag-unit-a2-4-productivity-impacts). The employment sample, travel cost decay, reference and remaining parameters are game assumptions. No estimate of city GDP is implied.

## Orders and delivery

In the [quarter-hour survey](../src/economy/enterprise.ts) each site competes with other sites in its sector and an outside supplier. The dependence of trade on delivery costs follows the gravity approach reviewed in [Anderson and van Wincoop, Trade Costs](https://www.nber.org/papers/w10480). The outside supplier represents competing places in aggregate.

A factory bids at its cheapest reachable road gateway. The order pool there is 250 plus twice the sum of peak inbound and outbound demand. For offices and shops the citywide pool is 1.4 and 0.7 times the sum of gateway demand and a tenth of daily regional market demand respectively. These are proxies for market size. One unit is one day of a reference worker’s output.

The supply weight is capacity times the fourth power of relative productivity, times attraction, times `0.3 + 0.7a`. For shops, a is accessible customers divided by accessible customers plus 1,200. For other sites it is calculated with workers. Attraction equals a for shops and offices. For factories, attraction is zero without an export route and otherwise equals `exp(−(mean + 0.58 × standard deviation) / 900) × completion fraction`. The route costs are sampled in seconds and smoothed over two hours. A change of gateway starts a new series. These are estimates of travel costs across surveys, so variability includes changes in traffic, restrictions and construction.

The reliability ratio of 0.58 is taken from [DfT TAG A1.3, p. 24](https://assets.publishing.service.gov.uk/media/6a034015e71c4cdf4026baae/tag-unit-a1-3-user-and-provider-impacts.pdf#page=24) for heavy goods vehicles. At each survey the first and second moments of travel time are estimated from completed deliveries from that factory to that gateway in the current quarter hour and the preceding seven. The survey estimate is included with the weight of four successful trips in both moments and the completion fraction, so one delayed truck has limited influence. The time from request to delivery includes waiting to enter traffic. A failed dispatch counts against completion. The weight and time window are game assumptions.

The outside supplier has weight 0.65 times the pool size. Each site wins a fraction proportional to its weight. The part of output available for sale outside the city is 40% in industry, 25% in offices and 15% in shops. Orders served are limited by occupied jobs times productivity times this fraction. Unfilled orders stay outside the city. Demand for jobs rises or falls with awards relative to planned export capacity, by at most the exposed fraction in either direction. The [occupancy and construction rules](growth.md) still apply.

One outbound truck per four workdays of factory orders is requested on average. Four fifths depart between 06:00 and 18:00. The usual trip multiplier applies. The loading bays indicate order volume. A particular load can still be delayed or fail. No goods inventory or separate inbound truck is modelled. Offices and shops affect trips through employment and occupancy.
