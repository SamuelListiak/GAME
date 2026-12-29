import { Box3, Vector3, Ray, Frustum } from 'three'
import {
  buildings,

  lots,
  huts,
  height,
  pumps,
  temples,
} from '../shared/world.js'

import {parkedCars,lanterns,waymarks} from '../shared/village.js'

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
const doors = lots.map(({ x, z }) => volume(x, 2.4, z - 4.95, 12, 4.8, 0.12))
const portal = new Frustum()
// From inside the bay, the only view of the street is through the entrance.
// Keep a small margin around it for the camera near plane and door trim.
export function outdoorView(view, eye, players) {
  for (const { lot } of players ?? []) {
    const { x, z } = lots[lot]
    const dx = eye.x - x,
      depth = eye.z - (z - 4.95)
    if (Math.abs(dx) >= 5.86 || depth < 0.22 || depth > 9.72 || eye.y >= 4.7) continue
    const door = doors[lot]
    if (!view.intersectsBox(door)) return null
    const sides = portal.planes
    sides[0].normal.set(depth, 0, door.min.x - eye.x)
    sides[1].normal.set(-depth, 0, eye.x - door.max.x)
    sides[2].normal.set(0, depth, door.min.y - eye.y)
    sides[3].normal.set(0, -depth, eye.y - door.max.y)
    for (let i = 0; i < 4; i++) sides[i].constant = -sides[i].normal.dot(eye)
    sides[4].setComponents(0, 0, -1, door.max.z)
    sides[5].copy(view.planes[5])
    return { intersectsBox: (box) => view.intersectsBox(box) && portal.intersectsBox(box) }
  }
  return view
}
const street=buildings.flatMap(({x,z,w,d,h,rise})=>[
  volume(x,h*.5,z,w+.32,h,d+.32),
  volume(x,h,z,w+1.9,.45,d+1.9),
  volume(x,h+.5*rise,z,w*.73,rise,d+.55),
  volume(x,2.7,z+d*.5+.65,3,.44,1.56)
])
for(const {x,z} of pumps)street.push(volume(x,5.08,z,13.2,1.81,9.7))
for(const {x,z} of parkedCars)street.push(volume(x,.85,z,4.35,1.8,2))
for(const {x,z} of [...lanterns,...waymarks])street.push(volume(x,1.92,z,.23,3.8,.23))
function cabin({ x, z }) {
  const y = height(x, z)
  return [
    volume(x, y + 1.5, z - 3, 8, 4, 0.28),
    volume(x, y + 3.45, z, 9, 0.38, 7.3),
    ...[-1, 1].flatMap((d) => [
      volume(x + d * 3.86, y + 1.5, z, 0.28, 4, 6),
      volume(x + d * 2.7, y + 1.5, z + 3, 2.6, 4, 0.28),
    ]),
  ]
}
const cabins = huts.map(cabin)
const foundations = temples.map(({ x, z, r, y }) => volume(x, y - 3, z, r * 2, 18, r * 2))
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
    clip(street)
    for (const p of players) clip(garages[p.lot])
  } else {
    if (Math.abs(focus.x - 3320) < 130 && Math.abs(focus.z + 4880) < 130) clip(foundations)
    for (let i = 0; i < huts.length; i++)
      if (Math.abs(huts[i].x - focus.x) < 21 && Math.abs(huts[i].z - focus.z) < 21)
        clip((cabins[i] ??= cabin(huts[i])))
  }
  return ray.at(reach, eye)
}
