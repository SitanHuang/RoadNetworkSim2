# Street growth

In **City → Street growth**, choose **Manual** to draw the streets yourself. The separate **Develop new roads** switch adds frontage to streets you draw. **Guided by districts** confines new construction to planning districts. Draw one with **A** around a junction, or mark out a separate town with room for a block and its frontages. **Autonomous** allows growth outside districts as well. Under both policies, set development to **Hold** to keep a district clear.

## Land and transport

The distinction between edge growth, new centres and growth near transport follows [Clarke and Gaydos](https://pubs.usgs.gov/publication/70181788). A network of street segments is extended directly. The mix of homes and workplaces at stations follows the density and mixed use principles of the [ITDP TOD Standard](https://tod.itdp.org/what-is-tod/eight-principles-of-tod.html). The dimensions, thresholds and rates below are game design choices.

- An enabled rail or metro stop with no junction within 230 m can attract a new settlement. The first street runs parallel to the station, preferably on the entrance side. Regional track and platform space are reserved. An isolated town may need a footpath to the station or a road for deliveries.
- On a blank map, a dry starting site is sought near the middle. A guided district without junctions may start a settlement along either axis of its first boundary edge.
- Existing junctions are ranked by occupancy, development pressure, proximity to a station and a random component. Up to 64 candidates are considered. A block with two connections is preferred. A dead end must have room for at least one lot. Outside guided areas, less than 35% housing occupancy suspends ordinary extensions.
- The street alignment must avoid existing lots, water, grades over 10%, regional tracks, stops and motorway connections. At an intersection the street or avenue within 30° of straight ahead with the closest alignment supplies the name. For a tie between the two ends, a custom name takes priority and then the lower road ID. Generated names share the original language group.
- A district density plan takes precedence. Otherwise a street within 300 m of its reference station starts at high density and other streets start at medium density. Capacity within 750 m of the proposed block determines whether to add housing or jobs. Shops are favoured below a quarter of local jobs. Away from stations, industry can take up to roughly three fifths of the jobs near a road gateway within 900 m. The ordinary access and job market rules determine subsequent occupancy.

## Schedule and editing

The first review takes place at a five-minute development update. After construction, four development hours must pass before another review. At the default pace this takes 30 minutes on the city clock. After an unsuccessful search the delay falls to one development hour. Fixed occupancy or zero pace stops construction. In budget mode, the total cost must be affordable.

The [planner](../src/settlement/plan.ts) is run in the simulation worker. A proposal is sent once with the simulation frame. A stale frame is discarded after an edit. The streets and lots are applied as one undoable edit and the updated layout is sent back to the worker. In a headless simulation the edit is applied directly. Undo restores the previous layout and refunds construction costs. The clock keeps running.

Open **Growth** to find the next review time and the three most recent streets. With **Select** active and lots visible on **Network**, the new parcels are shaded for one city hour. The shade fades every five minutes. Teal is used for ordinary extensions. Near a station the colour comes from the first enabled metro or regional service at that station. Up to eight developments are retained with the city.
