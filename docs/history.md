# City history

Open **City files → City history** to replay the city's development. Move the slider to a plan or use the arrow buttons to step between plans. The day, time and plan number distinguish changes made while the clock was paused.

**Compare roads with latest** overlays today's roads on the selected map. Roads added since that plan appear in blue. Removed streets appear in dashed orange. Both alignments are shown when a road moves. Changes to lane count and road class are included. If both alignments coincide, the latest one is drawn on top.

The map uses a fixed scale across the recorded plans. The shade of a block reflects its occupancy. The rail diagram connects stops through alignment guides. Only the selected plan's blocks and stations are shown.

## Branches

Choose **Branch from this plan** to try another design. The current game is saved separately before the branch opens. The street network, development, transit services, city policy and demand multiplier are taken from the selected plan. Earlier plans are retained in the branch. A new simulation starts at that plan's clock time, so queues, passengers, historical statistics and random choices start afresh. For a continuation with vehicles in place, use a regular saved game.

## Recording and export

One plan is recorded on a fresh game. At each save, including the 45-second autosave, and whenever history is opened, the layout and city settings are recorded if they have changed. Edits between recordings are grouped together. **Export animated SVG** creates a looping map for offline viewing in a browser. Each plan is held for 0.9 seconds regardless of the interval between recordings. Use **Export JSON** to take the editable history to another computer.

The [plan archive](../src/history/book.ts) is attached to the browser save separately from the simulation state. Each plan is independently gzip-compressed and encoded as base64. At most 96 plans are kept. Above 12 MiB of encoded data, intermediate plans are also removed. The first and latest plans are always kept, even if they alone exceed that target. The shortest gaps in the recording sequence are thinned first, so an old town centre can still be compared with the latest suburbs.
