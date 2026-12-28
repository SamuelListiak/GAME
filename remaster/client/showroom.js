import * as T from 'three'
import { CFG, SHOP, basic } from '../shared/config.js'
import { makeCar } from './vehicle.js'

// Reuse the game's GL context and shared, decoded meshes. No second render loop.
export function showroom(renderer) {
  const stage = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.05, 60)
  stage.background = new T.Color(0x162632)
  stage.fog = new T.Fog(0x162632, 8, 15)
  const light = (color, power, x, y, z) => {
    const l = new T.DirectionalLight(color, power)
    l.position.set(x, y, z)
    stage.add(l)
  }
  stage.add(new T.HemisphereLight(0xfff9ef, 0x8495b1, 1.8))
  light(0xffe6c6, 2.4, -5, 7, 3)
  light(0xbce7ff, 3.8, 3, 4, -4)
  light(0xfff6dd, 1, 6, 2, 4)
  const disc = (geo, color, y) => {
    const o = new T.Mesh(geo, new T.MeshBasicMaterial({ color }))
    o.rotation.x = -Math.PI / 2
    o.position.y = y
    stage.add(o)
  }
  disc(new T.CircleGeometry(27, 90), 0x1b2b35, -0.025)
  disc(new T.CircleGeometry(3.55, 120), 0x354752, -0.019)
  disc(new T.RingGeometry(3.48, 3.5, 120), 0xf5b54d, -0.015)
  disc(new T.RingGeometry(3.62, 3.63, 120), 0x647a81, -0.014)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(3.9, 6.6),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;void main(){vec2 q=abs(v);gl_FragColor=vec4(.008,.015,.02,.94*(1.-smoothstep(.31,1.,length(q*q))));}',
    })
  )
  shadow.rotation.x = -Math.PI / 2
  stage.add(shadow)
  const root = document.createElement('dialog')
  root.id = 'showroom'
  document.body.append(root)
  let car, selected, angle, tilt, drag, dirty, models, choose, profile
  const assembled = Object.fromEntries(basic.map((k) => [k, 1]))
  function select(model) {
    selected = model
    car?.removeFromParent()
    car = makeCar({ model, paint: CFG.paint[model], parts: assembled })
    stage.add(car)
    dirty = true
    root
      .querySelectorAll('[data-car]')
      .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.car === model)))
    root.querySelector('h2').textContent = CFG.models[model]
    root.querySelector('.description').textContent =
      [
        'Terénne SUV • vysoká svetlá výška',
        'Pracovný pickup • dlhá korba',
        'Športový špeciál • V12',
        'Päťdverový hatchback • vyššia strecha',
        'Trojdverový hatchback • športový profil',
      ][model] +
      '　•　Výkon ' +
      Math.round(SHOP.modelPower[model] * 100) +
      ' %'
    const confirm = root.querySelector('.primary')
    const cost = CFG.frames[model]
    confirm.disabled = !!profile && (profile.cash < cost || profile.cars.length >= SHOP.maxSlots)
    confirm.textContent = !profile
      ? 'Vybrať rám zdarma　→'
      : profile.cars.length >= SHOP.maxSlots
        ? 'Plná garáž'
        : profile.cash < cost
          ? 'Chýba ' + (cost - profile.cash) + ' $'
          : 'Kúpiť rám za ' + cost + ' $'
  }
  function open(onPick, account, initial) {
    profile = account
    choose = onPick
    models = profile
      ? CFG.frames.map((_, i) => i).sort((a, b) => CFG.frames[a] - CFG.frames[b])
      : CFG.starters
    angle = 0.84
    tilt = 0.265
    drag = null
    root.innerHTML = `<div class="studioTop"><div><small>${profile ? 'AUTOSALÓN　 /　 ' + profile.cash + ' $' : 'PRVÉ AUTO　 /　 VÝBER RÁMU'}</small><h2></h2><p class="description"></p></div><button class="leave">← Späť</button></div>
   <div class="turntable" aria-label="Otáčanie auta"></div>
   <div class="studioBottom"><small>↔　Ťahaj myšou alebo použi šípky</small><div class="choices">${models.map((i) => `<button data-car="${i}"><i style="background:${CFG.paint[i]}"></i>${CFG.models[i]}${profile ? ' · ' + CFG.frames[i] + ' $' : ''}</button>`).join('')}</div>
   <p>${profile ? 'Kupuješ rám. Diely z aktívneho auta nájdeš pred garážou.' : 'Ukážka hotového auta. V garáži dostaneš rám a ' + CFG.cash + ' $ na diely.'}</p><button class="primary"></button></div>`
    const pad = root.querySelector('.turntable')
    pad.onpointerdown = (e) => {
      drag = e.pointerId
      pad.setPointerCapture(drag)
    }
    pad.onpointermove = (e) => {
      if (drag !== e.pointerId) return
      angle += e.movementX * 0.01
      tilt = T.MathUtils.clamp(tilt + e.movementY * 0.006, 0.06, 0.69)
      dirty = true
    }
    pad.onlostpointercapture = () => (drag = null)
    root.onkeydown = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        angle += e.key === 'ArrowRight' ? 0.24 : -0.24
        dirty = true
        e.preventDefault()
      }
    }
    root.querySelectorAll('[data-car]').forEach((b) => (b.onclick = () => select(+b.dataset.car)))
    root.querySelector('.leave').onclick = () => root.close()
    root.querySelector('.primary').onclick = () => {
      root.close()
      choose(selected)
    }
    select(initial ?? models[0])
    root.showModal()
  }
  function draw() {
    const w = innerWidth,
      h = innerHeight
    if (!dirty && camera.userData.size === w + 'x' + h) return
    dirty = false
    camera.userData.size = w + 'x' + h
    const pad = root.querySelector('.turntable').getBoundingClientRect()
    const distance = Math.max(6.7, ((9.5 * h) / Math.max(1, pad.height)) * 0.58, (8.85 * h) / w)
    stage.fog.near = distance + 1.6
    stage.fog.far = distance + 8
    camera.aspect = w / h
    camera.setViewOffset(w, h, 0, h / 2 - pad.top - pad.height / 2, w, h)
    camera.position.set(0, 0.84 + Math.sin(tilt) * distance, Math.cos(tilt) * distance)
    camera.lookAt(0, 0.84, 0)
    car.rotation.y = angle + Math.PI
    shadow.rotation.order = 'YXZ'
    shadow.rotation.y = angle
    renderer.render(stage, camera)
  }
  return {
    open,
    draw,
    get active() {
      return root.open
    },
    close: () => root.close(),
  }
}
