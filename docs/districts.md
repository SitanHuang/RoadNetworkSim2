# Districts

A district groups several zones under one name and development policy. A zone has one land use, such as housing or an office. In older saves and parts of the simulation code, the term *district* also refers to a single zone.

## Boundaries

Choose **Districts → New district** and click the corners in order. Click the first corner again or press Enter to finish. Under **Edit boundary**, drag a corner to move it or click a side to insert another corner. A district can share an edge or a corner with a neighbour. Its interior must be disjoint from every other district, so drawing one district inside another is prohibited.

The [layout](../src/districts/model.ts) stores an ID, a name, the vertices of a simple polygon and an optional development setting. The closing edge is implicit. Before a boundary is accepted, nonadjacent crossings, repeated corners and overlapping interiors are checked. Where two boundaries touch without crossing, the order of their edges can change only at the heights of their vertices. Comparing the interior spans between those heights also detects coincident polygons.

A zone is assigned as a whole according to its area centroid. A stop is assigned by its entrance, or by the platform position if no entrance is specified. A point on a shared border belongs to the district with the lower ID. A road can cross several districts without being split. Removing a district leaves the zones and transport network in place.

## Land use and development

For development pressure, vacant places, daytime population and changes in land value, see [district land studies](land.md#districts-and-history). The [district report](../src/districts/report.ts) gives the full polygon area, including roads and unoccupied land. This area is used for residents and jobs per square kilometre. The zone counts, occupancy and capacity are grouped by use. As in the [growth model](growth.md), residents are counted from occupied housing and jobs from occupied offices, commercial premises and industry. A school place or stadium seat contributes to the capacity of that use and is excluded from jobs. Occupancy is summed before rounding.

The district [development setting](../src/city/density.ts) applies to new automatic frontage and to expansion in eligible zones. A zone's own density takes precedence over the district density. A lower expansion limit leaves existing capacity in place. **Hold** takes precedence over density settings, freezes occupancy and expansion, and prevents new automatic frontage in the district.

## Completed journeys

The reporting period ends at the last completed minute and covers up to 24 hours. A new district starts recording when its boundary is created. The first minute can therefore be partial. If a boundary moves, subsequent arrivals are classified under the new boundary and earlier counts are retained.

Undoing a deletion restores earlier journey and boarding counts within the reporting period. While the district is absent, no trips or boardings are credited to it. The clock continues to run, so older counts can expire before the deletion is undone. Drawing another boundary in the same place creates a separate district with its own history.

| Column | Origin | Destination |
| --- | --- | --- |
| Within | Inside | Inside |
| In | Outside | Inside |
| Out | Inside | Outside |

For example, a trip from a house to an office in the same district counts once under **Within**. A trip to an office in a neighbouring district counts once under **Out** at home and once under **In** at work. Both counts are made on arrival. Outside endpoints include gateways and zones outside any district. A journey that merely crosses a district contributes to none of its three columns.

The [journey modes](journeys.md) cover completed trips. Transit share is the fraction of these trips made by scheduled bus, metro, regional rail or a mixture of modes that includes transit. A school bus belongs to the road bus category. A trip with park and ride counts once under Mixed after the final leg. A dash means that no trips were completed in the period.

The stop and line lists describe the current layout, including suspended lines. Boardings are counted at the stop when the passenger boards, under the boundary in force at that time. A passenger who transfers can contribute several boardings and one completed journey. For example, a station that has since moved can still account for boardings in the original district.

## Storage and worker updates

Zone totals alone cannot distinguish a journey within a district from two journeys across its boundary. In the [minute history](../src/core/district-trips.ts), both zone IDs are resolved at arrival using the membership recorded at the last layout edit. For each named district, three counters per mode and one boarding counter are available. Only nonzero counters are written. The keys use 32 slots per district with the mode order shared by saved games and worker updates.

The open minute is retained in a save. Closed minutes are sent to the display with the existing journey history. All districts are summed in one pass for the selected period, and the list and inspector share the result until the next completed minute or layout edit. The [tests](../test/districts.test.ts) cover shared borders, changes in membership, station moves, partial saves and reporting periods across midnight.
