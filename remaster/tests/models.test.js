// TR-garage-001 • exercise the production assembly and exported Sculta meshes.
import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { makeCar, preloadCars, previewWinch, poseWheels } from '../client/vehicle.js'
import { basic, CFG, DRIVE } from '../shared/config.js'
import { jig, slots, series } from '../shared/bodywork.js'
import { bodyMesh } from '../client/panel-mesh.js'
import { wheelStyles } from '../shared/tuning.js'

const parts = Object.fromEntries([...basic, 'winch', 'tow', 'awd'].map((key) => [key, 1]))
const bounds = (object) => new Box3().setFromObject(object, true)
const close = (value, expected, tolerance = 0.005) =>
  assert.ok(Math.abs(value - expected) < tolerance, `${value} != ${expected}`)

before(async (t) => {
  // The only substitution is the browser's HTTP transport. Parse all embedded GLB data.
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const bytes = await readFile(new URL('..' + url, import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  await preloadCars()
})

test('all 72 panel templates have distinct finite geometry shared across builds', () => {
  const surfaces = new Set()
  for (const slot of slots)
    for (let id = 1; id <= 12; id++) {
      const mesh = bodyMesh(slot, id),
        copy = bodyMesh(slot, id)
      const seen = []
      for (const [index, child] of mesh.children.entries()) {
        const geo = child.geometry
        assert.equal(geo, copy.children[index].geometry)
        const { position, normal } = geo.attributes
        assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
        assert.ok(geo.index.array.every((i) => i < position.count))
        seen.push(Buffer.from(position.array.buffer).toString('base64'))
      }
      surfaces.add(seen.join('/'))
    }
  assert.equal(surfaces.size, 72)
})

test('all twenty rim shapes and three engines have distinct finite 3D geometry', () => {
  function geometry(root) {
    const surface = []
    root.traverse((child) => {
      if (!child.isMesh) return
      const { position, normal } = child.geometry.attributes
      assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
      surface.push(Buffer.from(position.array.buffer).toString('base64'))
    })
    assert.ok(surface.length)
    return surface.join('/')
  }
  const rims = new Set(),
    engines = new Set()
  for (const rim of wheelStyles.keys()) {
    const tier = 1 + (rim % 3)
    const car = makeCar({ shell: series(1), rim, parts: { ...parts, engine: tier, wheels: tier } })
    const wheels = car.userData.wheels
    assert.equal(wheels.length, 4)
    const designs = wheels.map((w) => w.getObjectByName('rim-' + rim))
    for (const design of designs)
      assert.equal(design.children[0].geometry, designs[0].children[0].geometry)
    rims.add(geometry(designs[0]))
    engines.add(geometry(car.getObjectByName('engine')))
  }
  assert.equal(engines.size, 3)
  assert.equal(rims.size, 20)
})

test('all wing edges meet the same vertices on every door and bumper', () => {
  function edge(slot, id, z) {
    const position = bodyMesh(slot, id).getObjectByName('paint').geometry.attributes.position
    const samples = new Set()
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getZ(i) - z) < 0.00001)
        samples.add(position.getX(i).toFixed(5) + ',' + position.getY(i).toFixed(5))
    }
    return samples
  }
  for (const [neighbour, z] of [
    ['front', -1.96],
    ['doors', -0.78],
    ['doors', 0.78],
    ['rear', 1.96],
  ]) {
    const common = edge('wings', 1, z)
    assert.ok(common.size >= 40)
    for (let i = 1; i <= 12; i++) {
      assert.deepEqual(edge('wings', i, z), common)
      const joint = edge(neighbour, i, z)
      for (const point of common) assert.ok(joint.has(point), neighbour + i + ' at ' + point)
    }
  }
})

test('the B pillar of every cabin follows the fitted door layout', () => {
  for (let id = 1; id <= 12; id++) {
    const glass = (doors) => bodyMesh('cabin', id, doors).getObjectByName('glass').geometry
    assert.notEqual(glass(1), glass(12))
    assert.equal(glass(1), glass(5))
    assert.equal(glass(4), glass(12))
  }
})

test('mixed shells share axle centres, badge rail and both winch mounts on every bumper', () => {
  for (let id = 1; id <= 12; id++)
    for (const mount of ['front', 'rear']) {
      const shell = { ...series(13 - id), front: id, rear: id }
      const car = makeCar({ shell, parts, mount })
      for (const slot of slots) assert.ok(car.getObjectByName(slot)?.visible)
      const data = car.userData
      assert.ok(data.badgeRail)
      assert.deepEqual(data.sticker.toArray(), jig.sticker)
      assert.ok(data.sticker.y - 0.075 > data.plate.y + 0.068)
      assert.ok(data.plate.y - 0.068 > bounds(data.winch).max.y)
      assert.ok(bounds(data.winch).containsPoint(data.hook))
      close(data.winch.position.z, mount === 'front' ? -jig.mount : jig.mount)
      const rear = bounds(car.getObjectByName('rear'))
      assert.ok(rear.max.x > 0.8 && rear.min.x < -0.8 && rear.max.y - rear.min.y > 0.8)
      for (const wheel of data.wheels) close(bounds(wheel).min.y, 0, 0.01)
    }
})

for (const [model, name] of CFG.models.entries()) {
  test(name + ' • removable parts, overall size and replicated paint', () => {
    const bare = makeCar({ model }),
      car = makeCar({ model, parts, paint: CFG.paint[2] })
    assert.deepEqual(
      bare.children.filter((p) => p.visible).map((p) => p.name),
      ['frame']
    )
    assert.equal(bare.userData.wheels.length, 0)
    for (const key of Object.keys(parts).filter((k) => !['wheels', 'winch'].includes(k))) {
      const group = car.getObjectByName(key)
      assert.ok(group?.visible && group.children.length, key)
    }
    const size = bounds(car).getSize(new Vector3())
    assert.ok(size.x > 2 && size.x < 2.35)
    assert.ok(CFG.starters.includes(model) ? size.z > 4.1 && size.z < 4.4 : size.z > 4.4 && size.z < 4.8)
    assert.ok(
      CFG.starters.includes(model)
        ? size.y > 1.5 && size.y < 1.7
        : model === 2
          ? size.y > 1.6 && size.y < 1.8
          : size.y > 2 && size.y < 2.3
    )
    const other = makeCar({ model, parts, paint: CFG.paint[1] })
    assert.equal(car.getObjectByName('paint').material.color.getHexString(), CFG.paint[2].slice(1))
    assert.notEqual(other.getObjectByName('paint').material, car.getObjectByName('paint').material)
    assert.ok(
      car.userData.sticker.z > car.userData.rear.z - 0.13 && car.userData.sticker.z < car.userData.rear.z
    )
  })
  test(name + ' • four ground contacts on the Rapier axles', () => {
    const car = makeCar({ model, parts })
    assert.equal(car.userData.wheels.length, 4)
    for (const [index, wheel] of car.userData.wheels.entries()) {
      const box = bounds(wheel)
      close(wheel.position.x, index % 2 ? DRIVE.track : -DRIVE.track)
      close(wheel.position.z, index < 2 ? -DRIVE.axle : DRIVE.axle)
      close(box.min.y, 0, 0.01)
      close(box.max.y, CFG.starters.includes(model) ? 0.688 : 0.86, 0.01)
      close(box.getCenter(new Vector3()).z, wheel.position.z, 0.01)
    }
  })
  test(name + ' • both bumper mounts and ghost winch', () => {
    for (const mount of ['front', 'rear']) {
      const car = makeCar({ model, parts, mount })
      const { winch, hook } = car.userData
      const frame = bounds(car.getObjectByName('frame'))
      const socket = car.userData[mount]
      close(socket.z, mount === 'front' ? frame.min.z : frame.max.z)
      assert.ok(bounds(winch).containsPoint(hook))
      const ghost = previewWinch(car, mount)
      assert.ok(ghost.position.equals(socket))
      assert.ok(bounds(ghost).equals(bounds(winch)))
      ghost.traverse((o) => {
        if (o.isMesh) assert.ok(o.material.transparent)
      })
      winch.traverse((o) => {
        if (o.isMesh) assert.ok(!o.material.transparent)
      })
    }
  })
}

for (const [model, name] of CFG.models.entries())
  test(name + ' • hub steering is independent of wheel spin', () => {
    const car = makeCar({ model, parts })
    for (const steer of [-1, 0, 1]) {
      for (const spin of [0, 1.3, 17]) {
        poseWheels(car, { steer, travel: [0.1, 0, 0, 0] }, spin)
        const angles = car.userData.wheels.map((w) => {
          w.children[0].updateWorldMatrix(true, false)
          const axle = new Vector3(1, 0, 0).transformDirection(w.children[0].matrixWorld)
          return Math.atan(-axle.z / axle.x)
        })
        assert.equal(Math.abs(angles[2]) + Math.abs(angles[3]), 0)
        if (steer) {
          assert.ok(angles[0] * steer > 0.4 && angles[1] * steer > 0.4)
          assert.ok(angles[0] > angles[1])
        } else assert.equal(Math.abs(angles[0]) + Math.abs(angles[1]), 0)
      }
    }
  })
test('upgraded suspension raises each body but keeps the hubs and axles on the contact plane', () => {
  for (const model of CFG.models.keys()) {
    const car = makeCar({ model, parts: { ...parts, suspension: 3 } })
    const { lift, radius, wheels, suspension } = car.userData
    assert.ok(lift > 0)
    car.position.y = lift
    poseWheels(car, { steer: 0, travel: [0.05, 0.05, 0.05, 0.05] }, 0.6)
    for (const wheel of wheels) close(wheel.getWorldPosition(new Vector3()).y, radius + 0.05)
    close(suspension.getWorldPosition(new Vector3()).y, 0.05)
    assert.ok(wheels[0].rotation.z < 0 && wheels[1].rotation.z > 0)
  }
})
