// Only navigation links are eligible. In particular a Shift-click on
// a construction command must never be replayed as an inspection.
export function target(action: string) {
  const match =
    /^(focus|node-id|zone-id|district-id|vehicle|walker|region|freight|reach-origin|residents\/(?:place|open|zone)|tx\/(?:stop|line|locate|run|origin|destination|passenger))\/(-?\d+)(?:\/|$)/.exec(
      action,
    )
  if (!match) return
  const [, key, id] = match
  if (['reach-origin', 'residents/place', 'tx/origin', 'tx/destination', 'freight'].includes(key))
    return Number(id) < 0 ? 'node-id/' + Math.abs(Number(id)) : 'zone-id/' + id
  return (key === 'tx/locate' ? 'tx/stop' : key) + '/' + id
}
