import * as T from 'three'
import { noise } from '../shared/world.js'

const size = 512
const maxRoughness = 0.9
// Three.js multiplies the material roughness by the map's green channel.
const minGreen = Math.ceil((255 * 0.7) / maxRoughness)
function tile(bytes) {
  const map = new T.DataTexture(bytes, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// Each tile covers four metres. Red stores relief and green stores roughness.
function masonry(brick) {
  const color = new Uint8ClampedArray(size * size * 4)
  const surface = new Uint8ClampedArray(color.length)
  const width = brick ? 32 : 256
  const height = brick ? 16 : 128
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / height)
    for (let x = 0; x < size; x++) {
      const u = (x + (brick && row % 2 ? width / 2 : 0)) % size
      const edge = Math.min(u % width, width - (u % width), y % height, height - (y % height))
      const grain = noise(x, y, 42)
      const wear = noise(Math.floor(u / width), row, 17)
      const joint = T.MathUtils.smoothstep(edge + grain * 0.6, 0.4, brick ? 2.4 : 1.5)
      const streak =
        Math.sin((x * Math.PI) / 16 + Math.sin((y * Math.PI) / 128)) *
        Math.sin((x * Math.PI) / 64 + (y * Math.PI) / 256)
      const pores = grain < 0.035 ? 0.26 : 0
      const value =
        0.86 + (wear - 0.5) * (brick ? 0.22 : 0.08) + (grain - 0.5) * 0.12 + streak * 0.035 - pores
      const i = 4 * (y * size + x)
      const tone = 255 * T.MathUtils.lerp(brick ? 0.6 : 0.52, value, joint)
      color[i] = tone
      color[i + 1] = tone * (brick ? 0.97 + 0.05 * wear : 1)
      color[i + 2] = tone * (brick ? 0.94 + 0.08 * wear : 1)
      color[i + 3] = 255
      surface[i] = 255 * (0.17 + joint * 0.57 + grain * 0.09 - pores)
      const smoothness = joint * (0.35 + wear * 0.45 + grain * 0.2)
      surface[i + 1] = T.MathUtils.lerp(255, minGreen, smoothness)
      surface[i + 3] = 255
    }
  }
  const relief = tile(new Uint8Array(surface.buffer))
  const material = new T.MeshStandardMaterial({
    map: tile(new Uint8Array(color.buffer)),
    bumpMap: relief,
    roughness: maxRoughness,
    roughnessMap: relief,
    bumpScale: brick ? 0.013 : 0.007,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 facadePosition;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      vec3 point = (instanceMatrix * vec4(position, 1.0)).xyz;
      vec3 axis = abs(normalize(mat3(instanceMatrix) * normal));
      vec2 uvMeters = axis.y > 0.5 ? point.xz : (axis.x > 0.5 ? point.zy : point.xy);
      vMapUv = vBumpMapUv = vRoughnessMapUv = uvMeters * 0.25;
      facadePosition = vec3(uvMeters.x, point.y, 1.0 - axis.y);
    `
      )
    // Sample stretched aggregate for rain tracks beneath the 3.25 m storey sills.
    shader.fragmentShader =
      'varying vec3 facadePosition;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float height = facadePosition.y;
      float runoff = texture2D(map, facadePosition.xy * vec2(0.61, 0.024)).r;
      float belowSill = mod(4.46 - height, 3.25);
      float drip = (1.0 - smoothstep(0.0, 0.95, belowSill)) * step(3.35, height);
      float damp = 1.0 - smoothstep(0.25, 1.45, height + 0.6 * (runoff - 0.8));
      float grime = (0.32 * damp + 0.16 * drip) * (1.4 - runoff) * facadePosition.z;
      diffuseColor.rgb *= 1.0 - grime * vec3(1.0, 0.93, 0.85);
    `
      )
  }
  return material
}

export function buildingMaterials() {
  return {
    brick: masonry(true),
    concrete: masonry(false),
    glazing: new T.MeshStandardMaterial({
      roughness: 0.1,
      metalness: 0.48,
      envMapIntensity: 1.45,
    }),
  }
}
