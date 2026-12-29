// Deliberately server-only. Clients receive a moving survey around their
// authoritative position. There is no request for an arbitrary survey tile.
import { createPass, registerPass, point, forbiddenZones } from '../shared/world.js'
const head = [40, -9280]
const bends = [[0, 0]],
  spans = []
let station = 0
for (let i = 1; i <= 38; i++) {
  station += 128 + (i % 3) * 7
  const side = (i % 2 ? 1 : -1) * (i === 1 ? 73 : 91 + Math.floor(Math.random() * 22))
  bends.push([station, side])
  if ([3, 9, 16, 24, 33].includes(i)) {
    const end = station + 112
    spans.push([
      station + 15,
      end - 15,
      3.55 - 0.08 * spans.length,
      67 + 11 * spans.length,
      spans.length,
    ])
    bends.push([end, side])
    station = end
  }
}
station += 130
bends.push([station, 0])
const profile = ['White Crown', 4.35, 1430, station]
export const crown = createPass(12, head, [...profile, bends], spans)
export const recoveryStones = [118, 1477, 3250, 4892].map((v) => point(crown, v, 5))
registerPass(crown, recoveryStones)

export function surveyFor(player) {
  const pos = player.pos,
    v = crown.z - pos.z
  const active = Math.abs(pos.x - crown.x) < 1120 && v > -650 && v < station + 1030
  const sector = active ? Math.floor(Math.max(0, Math.min(v, station)) / 128) : null
  if (sector === (player.sector ?? null)) return
  player.sector = sector
  if (!active) return null
  const lo = Math.max(0, sector * 128 - 416),
    hi = Math.min(station, sector * 128 + 544)
  const local = (p) => crown.z - p.z >= lo && crown.z - p.z <= hi
  const offset = [],
    height = []
  for (let i = lo; i <= hi; i++) {
    offset.push(Math.round(crown.offset(i / station) * 1000))
    height.push(Math.round(crown.elevation(i / station) * 1000))
  }
  const zone = forbiddenZones[11]
  return {
    head,
    profile,
    lo,
    hi,
    offset,
    height,
    spans: spans.filter(([a, b]) => b >= lo && a <= hi),
    rocks: recoveryStones.filter(local),
    zone: local(zone) ? zone : null,
  }
}
