# Beijing · Inner city metro

The preset includes the full Line 2 loop and the central sections of three other lines. Station names and order follow the interstation distance tables published by Beijing MTR. Each line number below links to its table.

| Line                                                         | Service in the preset                       | Stations | Interchanges                                   |
| ------------------------------------------------------------ | ------------------------------------------- | -------: | ---------------------------------------------- |
| [1](https://www.mtr.bj.cn/service/line/distable/line-1.html) | 木樨地 to 建国门                            |        9 | 复兴门, 西单, 东单, 建国门                     |
| [2](https://www.mtr.bj.cn/service/line/distable/line-2.html) | Both directions around the loop from 西直门 |       18 | 西直门, 雍和宫, 建国门, 崇文门, 宣武门, 复兴门 |
| [4](https://www.mtr.bj.cn/service/line/distable/line-4.html) | 西直门 to 陶然亭                            |        9 | 西直门, 西单, 宣武门                           |
| [5](https://www.mtr.bj.cn/service/line/distable/line-5.html) | 雍和宫 to 天坛东门                          |        9 | 雍和宫, 东单, 崇文门                           |

## Track and station layout

The [platform coordinates](../src/city/beijing-metro.ts) are in metres on the game's street map. Stations have been moved to fit the streets and to keep the platforms visible beside the carriageways. Distances and running times are calculated from the resulting curves. The published distances and operating timetables are not used in the simulation.

There are 37 stations and 45 platforms. Each of the eight interchanges has two platforms with a common street entrance. For example, a passenger from 北新桥 to 天安门西 can take Line 5 to **东单 · 5**, walk to **东单 · 1** and continue west on Line 1. The transfer takes about 3½ minutes before the wait for the next train. This includes the walk from one platform to the entrance and back to the other platform, plus a 45-second allowance.

The reference circle extends 800 m. Longer [walks to a station](transit.md#walking-distance-and-mode-choice) are considered up to 2,500 m along the pedestrian network. For example, the walk from 北京体育馆 to 天坛东门 takes between 18 and 25 minutes across the five entrances. From there, Line 5 connects to Line 2 at 崇文门 for travel to 官园 via 车公庄. None of the stations has a park-and-ride lot.

## Service

A three-minute headway was chosen for all four lines based on the peak service criterion for the central districts in [DB11/T 647-2021, section 5.1.1(d)](https://jtw.beijing.gov.cn/dtyyfw/zlybz/202203/P020220330616072751140.pdf#page=6). The same interval is used throughout the service day from 05:00 until midnight. Each train carries up to 720 passengers and the base dwell time is 30 seconds.

On Line 2 the [scheduled circuit time](../src/transit/network.ts) is rounded up to a whole number of departure intervals. At the initial settings a circuit takes 33 minutes, so eleven trains are needed in each direction. The spare time is divided among the station stops. Through passengers can stay aboard at 西直门.

The [preset tests](../test/beijing-metro.test.ts) cover track geometry, both directions of the loop, walking access from occupied districts, transfers and the morning journey via 东单.
