import * as T from 'three'

// Bake static transforms once. Each range represents a spatial cell, a car or a workshop.
// Only rewrite the visible prefix when a range enters or leaves the view.
export function staticInstances(parent, geometry, material, cells, castShadow = true) {
  const capacity = cells.reduce((n, cell) => n + cell.items.length, 0)
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  mesh.frustumCulled = true
  mesh.matrixAutoUpdate = false
  const box = new T.Box3()
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  let index = 0
  const ranges = cells.map(({ items, region }) => {
    const start = index
    const bounds = new T.Box3()
    for (const { matrix, color } of items) {
      mesh.setMatrixAt(index, matrix)
      if (color) mesh.setColorAt(index, color)
      bounds.union(box.copy(geometry.boundingBox).applyMatrix4(matrix))
      index++
    }
    return { region, bounds, start, end: index, pass: 0 }
  })
  // Keep the full bounds even when the first frame sees only part of the batch.
  mesh.computeBoundingSphere()
  parent.add(mesh)
  const extra = Object.values(geometry.attributes).filter(
    (attribute) => attribute.isInstancedBufferAttribute
  )
  const attributes = [mesh.instanceMatrix, mesh.instanceColor, ...extra]
    .filter(Boolean)
    .map((attribute) => {
      attribute.setUsage(T.DynamicDrawUsage)
      return { attribute, source: attribute.array.slice() }
    })
  // Pack shadow-only cells last. The colour and SSAO passes draw just the
  // camera prefix, while a lamp-side wall can still shadow a visible street.
  let cameraCount = 0
  let shadowCount = 0
  mesh.onBeforeShadow = () => {
    mesh.count = shadowCount
  }
  mesh.onAfterShadow = () => {
    mesh.count = cameraCount
  }
  function append(pass, offset) {
    for (const range of ranges) {
      if (range.pass !== pass) continue
      for (const { attribute, source } of attributes) {
        const n = attribute.itemSize
        attribute.array.set(source.subarray(range.start * n, range.end * n), offset * n)
      }
      offset += range.end - range.start
    }
    return offset
  }
  return (view, shadow) => {
    let changed = false
    for (const range of ranges) {
      let pass = 'hidden'
      if (range.region.visible) {
        if (view.intersectsBox(range.bounds)) pass = 'camera'
        else if (castShadow && shadow?.intersectsBox(range.bounds)) pass = 'shadow'
      }
      if (range.pass !== pass) {
        range.pass = pass
        changed = true
      }
    }
    if (!changed) return
    cameraCount = append('camera', 0)
    shadowCount = append('shadow', cameraCount)
    mesh.count = cameraCount
    mesh.visible = shadowCount > 0
    if (!mesh.visible) return
    for (const { attribute } of attributes) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, shadowCount * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }
}

// Preserve winding when baking mirrored left wheels into a static car.
export function bakedGeometry(mesh) {
  const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
  if (mesh.matrixWorld.determinant() < 0) {
    const indices = geometry.index.array
    for (let i = 0; i < indices.length; i += 3) {
      const first = indices[i]
      indices[i] = indices[i + 1]
      indices[i + 1] = first
    }
  }
  return geometry
}
