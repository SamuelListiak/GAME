import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { constrainCamera } from '../client/camera.js'
import { lots, huts, height, buildings } from '../shared/world.js'

test('all workshops stop the camera inside and outside, with an open exit and no phantom walls', () => {
  for (const [lot, { x, z }] of lots.entries()) {
    const center = new Vector3(x, 1, z)
    const eye = (dx, y, dz) => constrainCamera(center, new Vector3(x + dx, y, z + dz), [{ lot }])
    assert.ok(eye(0, 10, 0).y < 4.8)
    assert.ok(eye(0, 3, 9).z < z + 4.9)
    assert.equal(eye(0, 3, -9).z, z - 9)
    for (const dir of [-1, 1]) {
      assert.ok(Math.abs(eye(dir * 10, 3, 0).x - x) < 6)
      const outside = new Vector3(x + dir * 7, 1, z)
      assert.ok(Math.abs(constrainCamera(outside, center.clone(), [{ lot }]).x - x) > 6)
      assert.deepEqual(constrainCamera(outside, center.clone(), []), center)
    }
  }
})
test('cabin door stays open and the camera cannot cross village facades', () => {
  for (const { x, z } of huts) {
    const y = height(x, z) + 1,
      focus = new Vector3(x, y, z)
    assert.equal(constrainCamera(focus, new Vector3(x, y, z + 6), []).z, z + 6)
    assert.ok(constrainCamera(focus, new Vector3(x, y, z - 6), []).z > z - 3)
  }
  for (const { x, z, w } of buildings)
    assert.ok(constrainCamera(new Vector3(x + 11, 1, z), new Vector3(x, 1, z), []).x > x + w/2)
})
