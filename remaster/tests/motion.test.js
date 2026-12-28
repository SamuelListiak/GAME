import test from 'node:test'
import assert from 'node:assert/strict'
import { samplePose } from '../client/motion.js'
const frame = (x, yaw = 0) => ({ x, yaw, z: 0, steer: x / 4, travel: [x / 10, 0, 0, 0] })
test('render samples suspension, steering and yaw across the angle seam together', () => {
  const history = {}
  samplePose(history, frame(0, Math.PI - 0.1), 0, 50)
  samplePose(history, frame(1, -Math.PI + 0.1), 50, 50)
  const last = frame(2)
  const mid = samplePose(history, last, 100, 50)
  assert.equal(mid.x, 0.75)
  assert.equal(mid.steer, 0.1875)
  assert.ok(Math.abs(mid.travel[0] - 0.075) < 1e-6)
  assert.ok(Math.abs(mid.yaw - Math.PI - 0.05) < 1e-6)
  assert.equal(samplePose(history, last, 125, 50).x, 1.25)
  assert.equal(samplePose(history, frame(55), 150, 50).x, 55)
  assert.equal(samplePose(history, frame(56), 500, 50).x, 56)
})
