import type { Pages } from './search.ts'

export const buildings: Pages = {
  buildings: [
    'City centre buildings',
    `<p>To build a central business district (CBD), draw a small <b>Polygon</b> under <b>Zone</b>. Choose Residential, Office or Commercial. Finish the polygon and use <b>Building</b> in the inspector. Street sides are reserved for rows of lots.</p>
    <h3>Building types</h3>
    <table>
    <tr><td>Office tower</td><td>Morning arrivals and an evening return peak. Allow 15 m² per job.</td></tr>
    <tr><td>Shopping arcade</td><td>Late morning and afternoon shopping trips. Allow 21.9 m² per job.</td></tr>
    <tr><td>Courtyard flats</td><td>Residents can walk to nearby shops and jobs. Allow 33.7 m² per resident.</td></tr>
    </table>
    <h3>Floor area and occupancy</h3>
    <p>A 60 m by 50 m site at 25% coverage gives 750 m² on each floor. A 12-floor office tower has room for 600 jobs. At half occupancy, 300 jobs count towards demand. Try a tower near a station and compare morning arrivals by mode before and after adding floors.</p>
    <p>The occupied share is kept when you change the design. Space can fill or empty as access and demand change. Floors are fixed until you change them. Choose <b>Ordinary lots</b> or change <b>Use</b> to return to the initial capacity for that density. Use Ctrl+Z to restore the previous layout.</p>`,
  ],
}
