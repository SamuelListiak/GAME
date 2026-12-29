import * as T from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js'

// Bake an environment for metal and glass once. The live sky follows the sun.
export function mountainSky(renderer, scene, sunlight, noise, hdr) {
  const sky = new Sky()
  sky.scale.setScalar(400)
  const uniforms = sky.material.uniforms
  uniforms.sunPosition.value.copy(sunlight).normalize()
  uniforms.turbidity.value = 3.8
  uniforms.rayleigh.value = 1.8
  uniforms.mieCoefficient.value = 0.004
  uniforms.mieDirectionalG.value = 0.82
  uniforms.clockTime = { value: 0 }
  uniforms.sunset = { value: 0 }
  uniforms.cloudNoise = { value: noise }
  uniforms.haze = { value: scene.fog.color }
  sky.material.fragmentShader =
    `
    uniform sampler2D cloudNoise;
    uniform vec3 haze;
    uniform float clockTime, sunset;
  ` +
    sky.material.fragmentShader.replace(
      'gl_FragColor = vec4( retColor, 1.0 );',
      `
    vec2 p = direction.xz / max(direction.y, 0.04) * 0.024;
    p.x+=clockTime*.000102;
    float cloud = texture2D(cloudNoise, p).r * 0.52
      + texture2D(cloudNoise, p * 2.7).r * 0.29
      + texture2D(cloudNoise, p * 6.2).r * 0.13
      + texture2D(cloudNoise, p * 13.0).r * 0.06;
    vec3 vapor = mix(vec3(0.75, 0.83, 0.94), vec3(1.65, 1.55, 1.38), cloud);
    float cover = smoothstep(0.51, 0.78, cloud) * smoothstep(0.02, 0.3, direction.y);
    float glow=pow(max(0.,dot(direction,vSunDirection)),12.);
    vec3 dusk=mix(vec3(.25,.36,.65),vec3(2.,.51,.12),pow(1.-clamp(direction.y,0.,1.),4.));
    vec3 color=mix(retColor,dusk,sunset*.84);
    color=mix(color,mix(vapor,vec3(1.44,.72,.51),sunset),cover*.84);
    color+=sunset*glow*vec3(1.9,.51,.17);
    color+=smoothstep(.99982,.99994,dot(direction,vSunDirection))*vec3(5.,3.2,1.31);
    color = mix(haze, color, smoothstep(0.0, 0.24, direction.y));
    color = mix(color, vec3(0.14, 0.12, 0.09), smoothstep(0.0, 0.42, -direction.y));
    gl_FragColor = vec4(color, 1.0);
  `
    )
  const dome = new T.Scene()
  dome.add(sky)
  const cube = new T.WebGLCubeRenderTarget(hdr ? 512 : 256, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  new T.CubeCamera(0.1, 1000, cube).update(renderer, dome)
  scene.background = cube.texture
  if (hdr) {
    scene.environment = cube.texture
    scene.environmentIntensity = 0.42
  }
  sky.frustumCulled = false
  sky.renderOrder = 900
  scene.add(sky)
  return sky
}

// Street lamps and occupied bays share a fixed shader light count. The sun is
// the only shadow map. The fixture meshes stay luminous when out of the pool.
export function localLights(scene, software) {
  const lights = Array.from({ length: software ? 1 : 4 }, () => {
    const light = new T.PointLight(0xffcb89, 0, 15, 2)
    scene.add(light)
    return light
  })
  const sources = []
  let lastX = Infinity,
    lastZ = Infinity,
    lastDay = -1
  function add(x, y, z, region, intensity=48) {
    sources.push({ x, y, z, region, intensity, distance: Infinity, active: false })
  }
  function update(x, z) {
    let changed = (lastX - x) ** 2 + (lastZ - z) ** 2 > 0.25
    for (const p of sources) {
      const active = !p.region || p.region.visible
      if (p.active !== active) changed = true
      p.active = active
    }
    const day = T.MathUtils.smoothstep(scene.userData.air.power,1.66,3.04)
    if (!changed && Math.abs(day-lastDay)<.04) return
    lastDay=day
    lastX = x
    lastZ = z
    for (const p of sources) p.distance = p.active ? (p.x - x) ** 2 + (p.z - z) ** 2 : Infinity
    sources.sort((a, b) => a.distance - b.distance)
    for (const [i, light] of lights.entries()) {
      const p = sources[i]
      if (!p || !p.active) {
        light.intensity = 0
        continue
      }
      const bay = !!p.region
      light.position.set(p.x, p.y, p.z)
      light.color.setHex(bay ? 0xffd7a4 : 0xffcb89)
      light.distance = bay ? 7.5 : 15
      const power = bay ? (software ? 65 : 23) : p.intensity*(1-day*.69)
      light.intensity =
        power * (1 - T.MathUtils.smoothstep(Math.sqrt(p.distance), bay ? 10 : 16, bay ? 22 : 32))
    }
  }
  return { add, update }
}

// Reconstruct view-space normals from the colour pass depth. Choose the
// nearer neighbour on each axis so a tire silhouette doesn't sample the
// floor behind it. This avoids submitting the whole world a second time.
class MountainAO extends SSAOPass {
  constructor(scene, camera) {
    super(scene, camera, 1, 1, 16)
    const shader = this.ssaoMaterial
    shader.fragmentShader = shader.fragmentShader.replace(
      'return unpackRGBToNormal( texture2D( tNormal, screenPosition ).xyz );',
      `
        vec2 stepUV = 1. / vec2(textureSize(tDepth, 0));
        vec2 dx = vec2(stepUV.x, 0.);
        vec2 dy = vec2(0., stepUV.y);
        float d = getDepth(screenPosition);
        vec3 p = getViewPosition(screenPosition, d, getViewZ(d));
        float l = getDepth(screenPosition - dx);
        float r = getDepth(screenPosition + dx);
        float b = getDepth(screenPosition - dy);
        float t = getDepth(screenPosition + dy);
        vec3 x = abs(l-d) < abs(r-d)
          ? p - getViewPosition(screenPosition-dx, l, getViewZ(l))
          : getViewPosition(screenPosition+dx, r, getViewZ(r)) - p;
        vec3 y = abs(b-d) < abs(t-d)
          ? p - getViewPosition(screenPosition-dy, b, getViewZ(b))
          : getViewPosition(screenPosition+dy, t, getViewZ(t)) - p;
        return normalize(cross(x, y));
      `
    )
    // At mountain distances the contact kernel projects to less than a few
    // pixels. Quantized depth there can create bands across clouds and ridges.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'float viewZ = getViewZ( depth );',
        `
        float viewZ = getViewZ( depth );
        if(viewZ < -85.){gl_FragColor=vec4(1.);return;}`
      )
      .replace('1.0 - occlusion', '1.0 - occlusion * (1.-smoothstep(42.,85.,-viewZ))')
    shader.uniforms.kernelRadius.value = 0.62
    const range = camera.far - camera.near
    shader.uniforms.minDistance.value = 0.012 / range
    shader.uniforms.maxDistance.value = 0.85 / range
    this.copyMaterial.blending = T.CustomBlending
  }

  render(renderer, writeBuffer, readBuffer) {
    const uniforms = this.ssaoMaterial.uniforms
    uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix)
    uniforms.cameraInverseProjectionMatrix.value.copy(this.camera.projectionMatrixInverse)
    uniforms.tDepth.value = readBuffer.depthTexture
    this.renderPass(renderer, this.ssaoMaterial, this.ssaoRenderTarget)
    this.renderPass(renderer, this.blurMaterial, this.blurRenderTarget)
    this.copyMaterial.uniforms.tDiffuse.value = this.blurRenderTarget.texture
    this.renderPass(renderer, this.copyMaterial, readBuffer)
  }
}

export function postProcessing(renderer, scene, camera) {
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1),
  })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(1)
  const ao = new MountainAO(scene, camera)
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.23, 0.42, 1.25)
  const aa = new ShaderPass(FXAAShader)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(ao)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  composer.addPass(aa)
  // Keep the UI, textures and shadow map at full resolution. Only resize
  // the offscreen buffers after sustained load, never for a single slow frame.
  const size = new T.Vector2()
  let scale = 1,
    elapsed = 0,
    frames = 0,
    headroom = 0
  function resize() {
    renderer.getDrawingBufferSize(size)
    const w = Math.round(size.x * scale),
      h = Math.round(size.y * scale)
    composer.setSize(w, h)
    ao.setSize(Math.ceil(w * 0.625), Math.ceil(h * 0.625))
    bloom.setSize(Math.ceil(w * 0.5), Math.ceil(h * 0.5))
    aa.uniforms.resolution.value.set(1 / w, 1 / h)
  }
  function adapt(dt) {
    elapsed += dt
    frames++
    if (elapsed < 1.2) return
    const fps = frames / elapsed
    frames = elapsed = 0
    headroom = fps > 58 ? headroom + 1 : 0
    const minScale = T.MathUtils.clamp(Math.sqrt(510000 / (size.x * size.y)), 0.5, 1)
    const next = fps < 44 ? scale * Math.sqrt(fps / 54) : scale + (headroom >= 3 ? 0.06 : 0)
    const clamped = T.MathUtils.clamp(next, minScale, 1)
    if (scale === clamped) return
    scale = clamped
    headroom = 0
    resize()
  }
  return {
    resize() {
      scale = 1
      frames = elapsed = headroom = 0
      resize()
    },
    draw(dt) {
      if (dt > 0 && dt <= 0.1 && !document.hidden) adapt(dt)
      composer.render()
    },
  }
}
