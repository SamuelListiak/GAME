import { Box3, Vector3, Ray } from 'three'
import { buildings, streetProps, lots, huts, height, pumps } from '../shared/world.js'

// Solid surfaces are independent of visual LOD. Leave space for the near plane.
function volume(x, y, z, w, h, d) {
  const half = new Vector3(w, h, d).multiplyScalar(0.5).addScalar(0.16)
  return new Box3(new Vector3(x, y, z).sub(half), new Vector3(x, y, z).add(half))
}
const garages = lots.map(({ x, z }) => [
  volume(x, 4.96, z, 12.86, 0.34, 10.9),
  volume(x, 4.48, z - 5.22, 12.75, 0.95, 0.32),
  volume(x, 2.4, z + 4.95, 12, 4.8, 0.26),
  ...[-6, 6].map((dx) => volume(x + dx, 2.4, z, 0.4, 4.8, 10)),
])
const city = buildings.flatMap(({ x, z, h }) => [
  volume(x, h / 2, z, 17.45, h, 17.45),
  volume(x, h, z, 17.7, 0.45, 17.7),
  volume(x, 3.2, z, 19.35, 0.37, 19.35),
])
for (const { x, z } of pumps) city.push(volume(x, 5, z, 13.25, 1.2, 9.25))
for (const { x, z, kind } of streetProps) {
  if (kind === 'cafe') city.push(volume(x, 1.6, z, 5.5, 3.2, 3.3))
  if (kind === 'stop')
    city.push(volume(x, 1.54, z - 0.74, 5, 2.5, 0.1), volume(x, 2.97, z, 5.75, 0.26, 2.38))
}
const cabins = huts.map(({ x, z }) => {
  const y = height(x, z)
  return [
    volume(x, y + 1.5, z - 3, 8, 4, 0.28),
    volume(x, y + 3.45, z, 9, 0.38, 7.3),
    ...[-1, 1].flatMap((d) => [
      volume(x + d * 3.86, y + 1.5, z, 0.28, 4, 6),
      volume(x + d * 2.7, y + 1.5, z + 3, 2.6, 4, 0.28),
    ]),
  ]
})
const ray = new Ray(),
  hit = new Vector3()
export function constrainCamera(focus, eye, players) {
  ray.origin.copy(focus)
  ray.direction.subVectors(eye, focus)
  let reach = ray.direction.length()
  ray.direction.normalize()
  function clip(boxes) {
    for (const box of boxes) {
      if (box.containsPoint(focus) || !ray.intersectBox(box, hit)) continue
      reach = Math.min(reach, focus.distanceTo(hit))
    }
  }
  if (Math.abs(focus.x) < 140 && Math.abs(focus.z) < 140) {
    clip(city)
    for (const p of players) clip(garages[p.lot])
  } else {
    for (let i = 0; i < huts.length; i++)
      if (Math.abs(huts[i].x - focus.x) < 21 && Math.abs(huts[i].z - focus.z) < 21) clip(cabins[i])
  }
  return ray.at(reach, eye)
}
