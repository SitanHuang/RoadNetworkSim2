# Junctions

## Approaches and signals

Select a junction in the map or open either end of a selected road. Letters run clockwise from north in the diagram. Choose an incoming arm in the diagram or the approach list. In the table, click a road name to inspect that road or any other cell in its row to select the approach. Blue lines connect it to the allowed exits. Clear an exit to prohibit that movement from this approach alone. The map arrow indicates the incoming direction, and prohibited exits are marked in red.

Under **Priority**, each arrival can inherit the axis rule, take priority, yield or stop before yielding. These overrides are retained while the junction is under other controls. The **Main axis** also sets the first group of a two-phase signal. At a four-arm signal, the selected arm and its opposite in clockwise order share the first green. At other junctions, arms within 45° of either direction of the axis belong to the main group.

For a 60 s cycle with a 60% main share, main traffic gets 33 s of green and cross traffic gets 21 s. Each group gives up 3 s for clearance. The offset is added to the simulation clock before taking the remainder modulo the cycle, so a larger offset advances the phase. The vertical line marks the current phase and the amber strips mark times when both groups are held. This combines the separate change and clearance intervals discussed in [FHWA's Traffic Signal Timing Manual, chapter 5](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter5.htm) into a fixed game interval.

## Simultaneous movements

Incoming and outgoing lanes are ordered clockwise around the junction. Two movements with distinct arms conflict if their endpoints alternate. At a merge, both drivers cannot claim the same exit lane, and their paths must retain the lane order. At a split, a driver turning across another lane has to wait. A short reservation covers travel from the stop line into the junction. This is a topological approximation to the [movement conflicts described in the FHWA Traffic Signal Timing Manual](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter4.htm).

At a junction of two highway sections and one or more one-way bridge ramps, the ramp is treated as a grade-separated connection. A driver merging onto the highway needs a gap in the receiving lane. Through traffic on the opposite carriageway or in an adjacent lane can continue. For an exit, the same rule applies when the driver is already in the exit lane. Crossings with a surface street, movements between ramps and turns across lanes retain the clockwise conflict test.

On priority approaches, gap checks use the planned exit of each approaching driver. A right turn into a free outside lane can therefore proceed beside through traffic on the opposite carriageway. At uncontrolled junctions there is no signal or priority wait. Occupied paths and insufficient downstream storage can still prevent entry. Successive vehicles from the same approach lane can follow each other through the same exit lane. Up to four seconds of projected motion are used to estimate exit space, and the current gap still limits each step.

## Roundabouts

At a junction with at least three open arms, choose **Design roundabout**. Adjust the outer diameter and number of lanes in the preview. The dashed circle passes through the ends of the splitter islands. A conversion may require a smaller diameter for short arms or a larger one for closely spaced entries. A bridge endpoint, external connection, conflict with another at-grade road or crossing of mapped water prevents construction.

Construction replaces the centre with one-way roads and keeps the original road IDs on the outer approaches. Separate entry and exit links connect each two-way approach to the ring. A one-way approach keeps its original direction. Existing turn restrictions at the centre must be cleared explicitly since each movement now spans several junctions. Undo restores the previous layout in one edit.

The diameter ranges of 27–55 m for one lane and 46–91 m for multiple lanes come from [NCHRP Report 672, exhibit 1-9](https://www.dot.ny.gov/divisions/engineering/environmental-analysis/manuals-and-guidance/epm/repository/nchrp_rpt_672_0.pdf#page=25). The game allows up to two lanes. At a centreline radius of *r* metres, the posted circulating speed is based on √(2.2 × *r*) m/s. The lateral acceleration of 2.2 m/s², the 3.5 m lane width, 1.2 m of additional paved width and the splitter lengths are game assumptions. Large-vehicle swept paths and pedestrian crossings are outside this model.

## Entry behaviour

Drivers entering a roundabout yield to circulating traffic. Arrival times at the merge are estimated from the positions and speeds of vehicles up to 100 m upstream along the ring. Vehicles taking an earlier exit are excluded. Both circulating lanes count toward the conflict at a two-lane ring.

The reference headways are weighted site means from [FHWA-SA-15-070, tables 10–12](https://highways.fhwa.dot.gov/sites/fhwa.dot.gov/files/2022-06/fhwasa15070_0.pdf#page=42).

| Entry | Circulating lanes | Critical headway |
|---|---:|---:|
| Single lane | 1 | 4.7 s |
| Single lane | 2 | 5.2 s |
| Left of two | 2 | 5.5 s |
| Right of two | 2 | 4.9 s |

In the game a driver's preferred following gap also affects the accepted headway. For every additional second of following gap above 1.35 s, the critical headway rises by 1.3 s. The same adjustment applies in reverse below 1.35 s. This coupling is a modelling choice. Headway observations alone do not establish entry capacity, which also depends on queues, downstream space and the simulated acceleration of following vehicles.
