# Optional CUDA backend

**Design study.** The offline HTML remains self-contained. The first useful CUDA experiment would be a native batch runner for [paired plan comparisons](comparison.md). Submit the two layouts, comparison settings and seed in one [trial specification](../src/experiment/compare.ts). Both simulations start with empty roads and the same demand stream. Return progress, comparison statistics and any requested checkpoints. This avoids making the interactive editor depend on a native application.

## Transfer budget

The [current vehicle frame](../src/runtime/vehicle-frame.ts) contains 17 doubles per active car. A frame for 500,000 cars would occupy 68 MB before route changes or other layers. Today that buffer is transferred between a worker and the display in browser memory. Reusing the format across a device boundary would require a large readback and CPU processing even when the map is zoomed out.

In the motion experiment on an RTX 5080 Laptop GPU, 500,000 independent calls took 3.37 ms in single precision CUDA with host transfers. With the inputs already in device memory and one readback amortized across eight launches, the measured cost fell to 0.18 ms per launch. The inputs stayed fixed. Neither figure includes junction decisions, routing or a dependent second tick. At 17 inputs and six outputs per call, the first arrangement transfers 46 MB per tick. At the current 0.4 s step that would be 115 MB/s at real time and 3.45 GB/s at 30× speed. Synchronization latency can also stall both processors at much smaller fleet sizes.

Keep the state needed to compute the next tick in GPU memory. Batch smaller transfers through a bounded pool of pinned host buffers and overlap copies with independent work where possible. See NVIDIA’s [host and device transfer guidance](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html#data-transfer-between-host-and-device).

## Ownership

Run the existing TypeScript planner inside the batch process, for example under Node with a native CUDA module. Keep one CUDA context for the run, with separate state buffers for the two plans. Pass batches of typed arrays across the native boundary. The UI can disconnect between submission and completion. That eliminates a browser round trip per tick, but the planner and GPU still need to exchange events within the process.

| Owner | State | Exchange |
| --- | --- | --- |
| TypeScript planner | Demand, household and transit decisions, pedestrian search, road route search, development | Trip requests and route changes to the device. Admissions, arrivals, bus events and reroute requests back to the planner |
| Native host | Revision and tick counters, command queue, compiled network, checkpoint coordination | Upload topology and static road profiles once per revision. Batch records by effective tick |
| CUDA | Active road fleet, lane order, route cursors, signal and intersection state, incident exposure, road counters | Keep current and next state on the device. Export reduced observations and events |
| Display | Camera, selection, interpolation and reporting history | Subscribe to visible tiles, selected IDs and reporting periods |

Compile directed lanes into indexed arrays. Use stable external IDs and a generation per reusable vehicle slot so a delayed inspection cannot refer to another driver. Store route edge IDs in a device pool and keep a cursor per vehicle. Upload each new itinerary once. Invalidate route references at a revision boundary. For the first implementation, rebuild the full network on edits and reuse the existing CPU relocation rules. Incremental device edits would add complexity to an infrequent operation.

## Tick scheduling

The [current worker](../src/runtime/worker.ts) advances several ticks per request. Keep that contract, with each advance bounded by the next required exchange. Demand is sampled every five ticks, or two simulated seconds. An arriving bus, a waiting pedestrian, a missed turn or an admission decision may require an earlier exchange.

1. Apply queued commands for the current tick. Update phase timers, occupied crossings and blockages. Snapshot lane order and the positions used for following distances.
2. Generate lane-change proposals using the existing staggered decision schedule. Arbitrate competing gaps before changing membership. A stable priority order must include waiting time and the model’s right-of-way rules. Arrival order of GPU threads would bias the result.
3. Resolve junction requests against downstream capacity and conflict masks. Reserve the receiving gap and crossing together. Preserve the rule that a newly transferred vehicle cannot move twice in one tick.
4. Integrate motion, commit accepted movements and update queues, delay, crashes and detector observations. Preserve the order of random draws across compaction. Reduce per-lane counters on the device.
5. Compact cross-boundary events into a bounded output queue. If the next step needs a CPU decision, stop at the dependency and exchange a batch. A full queue must cause a drain and resume from the last committed event. Dropping a completion or replaying a boarding changes demand.

The existing lane loop observes some decisions made earlier in the same tick. A simultaneous proposal pass can change merge order and spillback. For the first correctness comparison, preserve driver update order within each conflicting group. The current follower uses its leader’s old position, but downstream capacity may already reflect an earlier admission. Keep both observations and the existing random streams consistent with the CPU reference. Any proposed change to the order needs a separate model evaluation. Keep position, stopping, clearance and reservation calculations in double precision initially. In the single precision Wasm trial, three Beijing vehicles ended on a different edge or lane after 72 simulated seconds.

Send the planner updated link costs when the traffic measurements change, currently every 25 ticks. Use the same costs for route selection on both backends. If CPU decisions force a barrier every tick, measure how much time is spent waiting before moving any more state to the device. Preload scheduled service and signal events where their timing is already known. A [CUDA Graph](https://docs.nvidia.com/cuda/cuda-programming-guide/04-special-topics/cuda-graphs.html) can reduce repeated launch overhead for a stable sequence of passes. It cannot remove a dependency on the planner.

## Interactive rendering

An optional local executable could serve the UI over loopback and exchange binary messages with the worker. Use a per-launch session token, bind only to loopback and check the origin. A normal browser page cannot directly draw from the CUDA allocation.

- At city scale, return aggregated flows, speeds and queues for visible links. At street scale, compact visible poses on the GPU. For example, a 16-byte record with a slot handle, edge ID, longitudinal position and packed lateral offset, speed and flags costs 160 kB for 10,000 visible cars. At ten updates per second this is 1.6 MB/s before framing. This is a proposed budget. Measure the visible count and interpolation error in play.
- Return routes and trip details on selection. Carry the network revision and tick on each response. Discard stale visual frames and retain all simulation events and completed reporting periods. The display may interpolate between snapshots without advancing the simulation.
- If even the compact stream is too expensive, a native renderer on the same GPU could share CUDA buffers with Vulkan through [external memory and semaphores](https://docs.nvidia.com/cuda/cuda-programming-guide/04-special-topics/graphics-interop.html). That would require a separate rendering backend. Keep it outside the first experiment.

## Acceptance tests

Start with a closed network containing a queued off-ramp, a busy signal, competing merges and a lane drop. Advance successive ticks on each backend and compare vehicle conservation, order, overlaps, delay and queue discharge. Repeat after save and reload. Snapshot both owners at the same committed tick, including random state, pending events and reservations. On device failure, resume from a consistent checkpoint and command log or report that recovery is unavailable.

Then run paired full days across multiple seeds with walking, transit and dynamic demand enabled. Compare against optimized TypeScript. Record elapsed time, p95 tick latency, peak device memory, bytes and synchronization waits per simulated minute, and energy use on battery. Test several fleet sizes with real demand. A repeated array of captured motion inputs cannot establish the crossover. Adopt a native backend only if the sustained gain on complete workloads pays for installation, a second simulation implementation and ongoing parity testing.
