# City centre buildings

One polygon can represent an office tower, a shopping arcade or a block of
courtyard flats. Draw a polygon under **Zone** and select **Building**
in its inspector. Rows along a street remain ordinary lots since they can
be divided when a new junction is built.

## Capacity

The site area is measured from the polygon in square metres. Site coverage
is the percentage occupied by one floor. All floors have the same area.
Capacity is rounded to the nearest whole place, with a minimum of one and
a maximum of one million. The allowances are shared with ordinary
[development](growth.md) and are game settings.

| Building        | Starting floors | Coverage | Floor area per place | Demand       |
| --------------- | --------------: | -------: | -------------------: | ------------ |
| Office tower    |              14 |      25% |        15 m² per job | Work         |
| Shopping arcade |               2 |      60% |      21.9 m² per job | Shopping     |
| Courtyard flats |               6 |      50% | 33.7 m² per resident | Home origins |

For example, 12 office floors on 25% of a 3,000 m² site give 9,000 m² of
floor area and 600 jobs. At 50% occupancy, 300 jobs enter the employment
balance and the office destination weights. The number of trips also
depends on the number of residents, competing destinations and time of day.
An arcade contributes retail jobs to the employment balance and attracts
the usual shopping trips. No separate stream of staff trips is added.

## Changes over time

A conversion or resize preserves the occupied fraction and the zone ID.
The capacity is locked, so ordinary occupancy changes continue while
automatic expansion and abandonment are disabled. A district set to Hold
still pauses occupancy changes. Choosing **Ordinary lots** or changing
**Use** restores ordinary development at the starting capacity for that
density. Undo restores the previous layout.

## Map

Roof plans follow the long axis of the site and are clipped to its
boundary. Roofs darken as space fills and the shadow length increases
with height up to one eighth of the site depth. The roof on an
irregular site is schematic. Clipping it has no effect on floor area,
and the usual polygon access rules apply to every building.
