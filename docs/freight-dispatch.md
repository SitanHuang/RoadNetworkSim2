# Freight departures

Each [export truck](enterprise.md) adds one load to the queue when it reaches the terminal. For example, if 13 trucks arrive between 08:00 and 08:15, ten loads can leave by rail at 08:15 and three remain for 08:30. A truck that arrives at 08:15 also misses the first train.

| Terminal | Scheduled departures      | Loads per departure | Export recorded                     |
| -------- | ------------------------- | ------------------: | ----------------------------------- |
| Rail     | Every quarter hour        |                  10 | On arrival at the external platform |
| Dock     | On the hour and half hour |                  40 | On departure from the berth         |

These capacities and intervals are game settings. Service continues through the night, but empty departures are skipped. The queue and export counts are in truckloads. Loads still on a train are listed under **In transit**.

## Trains

On the network map, look for a yellow locomotive with five wagons of up to two loads each. The train follows the [regional track](rail.md) from the loading platform to the end of the line linked to the outside market, without stopping at intermediate stations. The regional speed profile is calculated for the whole journey and the running time is multiplied by 1.5, so the maximum freight speed on a straight is 80 km/h.

Only one freight train may travel in each direction on a line at a time. If the track is occupied, the departure is held until the previous train reaches the external platform. Priority is given to the earliest scheduled departure, with ties settled by zone ID. Passenger services and freight on other lines are scheduled independently, even where the tracks coincide.

## Ships

A ship is drawn at the berth while loads are waiting. Each coloured rectangle on deck represents one load. The voyage beyond the dock is omitted, so the ship disappears on departure unless another load is waiting for the following service.

## Layout changes

Queues, counts and train departure and arrival times are saved with the city. After a track edit, a train keeps its arrival time and follows the revised alignment. If the terminal is removed, loses its connection or changes between rail and dock, its queue and counts are cleared and any train still on the line is removed.
