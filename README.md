# Road Network Sim

Build a town, draw roads and run bus, metro and rail services. Follow individual trips through the network or compare two junction designs with the same morning departures.

On the [index.html](index.html) page, click **Download raw file** and open the saved file in a desktop browser. The game, example cities and searchable wiki are included, so you can play offline. Press **F1** for help with the current tool.

![Morning traffic in Linton, with road speeds, queue lengths and travel times](docs/screenshots/linton.png)

## First session

In **Linton**, press **T** to see road speeds. Click a road under **Queues by approach** to inspect it. Open **Statistics → Compare plans** to test a change to the signals.

Click the city name to switch maps. Try **Millbrook** to grow a town, **[Beijing · Inner city](docs/beijing.md#beijing--inner-city)** for the complete Second Ring and four metro lines or **Chicago · Urban** for the morning commute. Open **Growth** to compare [land value and vacancy](docs/land.md) or select a zone to see which transport connections affect development.

Try [Railway city](docs/inherited.md), layout 73. Under **Growth → Orders**, select [Works Yard](docs/freight-dispatch.md) to trace deliveries by truck and train. Build an [office tower](docs/buildings.md) near a station and compare [district output](docs/output.md) over the next day.

Press **Z** to draw zones and **A** to group them into [districts](docs/districts.md). In Beijing, try a [shorter headway on Line 2](docs/comparison.md#beijing-line-2) and compare boardings and wait times.

Under **Chicago · Friday**, choose **18:30 · Rush hour** to compare routes and boardings since morning, or **20:45 · Match end** to plan a shuttle for the crowd leaving Soldier Field.

On **Traffic**, compare **Speed**, **Queues** and **Frequency**. A single car at a light can turn a street red on Speed. Select the street to see how often a queue formed and what held up the first vehicle in each lane.

![Chicago metro lines near the Loop, with service intervals, passenger counts and platform queues](docs/screenshots/chicago.png)

Use **City files → Export JSON** to take a saved city to another browser or computer.

## Development

Node.js 22.23 was used to run the tests and build `index.html`.

```sh
npm ci
npm test
npm run build
```

[Guide](docs/guide.md) · [Engineering](docs/engineering.md) · [Simulation model](docs/model.md) · [Chicago study](docs/chicago-day.md) · [Map data and credits](docs/presets.md)
