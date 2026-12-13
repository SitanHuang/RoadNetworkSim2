# City history

Open **City files → City history** to replay the city's development. The slider and arrow buttons step between saved plans. The day, time and plan number distinguish edits made while the clock was paused.

## Neighborhoods and new lines

Choose **Rail openings** to jump back to a metro or regional line opening. The line is highlighted in purple. Press again for the preceding opening. Move the pointer over a station and zoom with the wheel or trackpad. Drag the map to pan, then step through the plans to watch development nearby. The view stays in place during playback. Double-click the map or press **Fit** to see the whole city.

Roads, stops and water are shown as they were on the selected date. A rail section connects its stops through the alignment guides. Higher occupancy gives a block stronger shading. Counts include blocks whose centres are in view. A block crossing the edge of the view is therefore counted in full or omitted.

## Comparison

**Compare with latest** overlays changes since the selected plan. From the most recent plan, the comparison starts one plan back.

- Added roads and rail sections appear in blue. Removed sections appear in dashed orange. A change of lane count or road class is shown in both colors. A junction inserted into a street may replace the original section with two new ones.
- Green marks increases in residents or jobs, and rose marks losses. The scale reaches full intensity at a change of 40% of block capacity. For a block split by a new street, occupancy changes are estimated from the combined total of its successors.
- The figures above the map compare the selected plan with the latest one. They include all growth in view. Changes during that period may have several causes, such as a new housing development or another route opening.

## Branches

Choose **Branch from this plan** to try another design. The current game is saved separately before the branch opens. The street network, development, transit services, city policy and demand multiplier are taken from the selected plan. Earlier plans are retained in the branch. A new simulation starts at that plan's clock time, so queues, passengers, historical statistics and random choices start afresh. For a continuation with vehicles in place, use a regular saved game.

## Recording and export

One plan is recorded on a fresh game. The city is sampled at each save, including the 45-second autosave, and whenever history is opened. A new plan is kept if the layout or city settings have changed. An additional recording is made when a metro or regional line enters service or gains stops. Other edits between recordings are grouped together.

**Export animated SVG** creates a looping map for offline viewing in a browser. Each plan is held for 0.9 seconds regardless of the interval between recordings. The complete city is included even when the history map is zoomed in. Use **Export JSON** to take the editable history to another computer.

The [plan archive](../src/history/book.ts) is attached to the browser save separately from the simulation state. Each plan is independently gzip-compressed and encoded as base64. At most 96 plans are kept. Above 12 MiB of encoded data, intermediate plans are also removed. The first and latest plans are always kept, even if they alone exceed that target. The shortest gaps in the recording sequence are thinned first. An opening is weighted as four times its interval to keep it longer than adjacent ordinary plans.
