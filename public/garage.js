import * as T from '/three.js'
import { landscape } from './world.js'
import { car, camp } from './models.js'
import { appearance, tirePrices, upgrades } from './tuning.js'
import { equip } from './progress.js'
import { mountain, weather, vehicle, tireNames } from './sim.js'
import { settings, presets } from './settings.js'
import { $ } from './ui.js'

/** Render the actual expedition vehicle at camp. Redraw only on changes. */
export function display(build) {
  const canvas = $('preview'),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 0.05, 525)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  const quality = presets[settings.preset]
  renderer.shadowMap.enabled = !!quality.shadow
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const route = mountain(build.level),
    world = landscape(scene, route, quality)
  camp(scene, route, world)
  const p = Object.assign(vehicle(), { yaw: -2.95, lights: true }),
    air = weather(0, 0, route.map)
  world.update(p, air, 0, 0, new Map())
  let model
  function rebuild(config) {
    model?.dispose()
    model = car(scene, config.suv, false, config.rubber, config.style)
    p.y = config.suv ? 0.44 : 0.36
    model.update(p, 0, false, false, air)
  }
  rebuild(build)
  function draw() {
    if (canvas.width !== innerWidth || canvas.height !== innerHeight)
      renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.position.set(4.9, 2.1, 6.2)
    camera.lookAt(-1.65, 1.02, 1.15)
    if ($('home').classList.contains('customizing')) {
      const width = $('workbench').offsetWidth
      camera.position.set(4.4, 2.4, 6.1)
      camera.lookAt(0, 1.14, 0)
      camera.zoom = Math.min(1.05, ((innerWidth - width) / innerHeight) * 0.91)
      camera.setViewOffset(innerWidth, innerHeight, -width / 2, 0, innerWidth, innerHeight)
    } else {
      camera.clearViewOffset()
      camera.zoom = Math.min(1, camera.aspect / 1.53)
    }
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }
  draw()
  addEventListener('resize', draw)
  let drag,
    frame = 0
  canvas.onpointerdown = (e) => {
    if (!$('home').classList.contains('customizing')) return
    drag = e.clientX
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (drag == null) return
    p.yaw += (e.clientX - drag) * 0.012
    drag = e.clientX
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        model.update(p, 0, false, false, air)
        draw()
      })
  }
  canvas.onlostpointercapture = () => (drag = null)
  function update(config) {
    rebuild(config)
    draw()
  }
  return {
    update,
    dispose() {
      cancelAnimationFrame(frame)
      removeEventListener('resize', draw)
      canvas.onpointerdown = canvas.onpointermove = canvas.onlostpointercapture = null
      $('garage').onclick = null
      $('workbench').replaceChildren()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

const labels = {
  finish: 'Finish',
  wheels: 'Wheels',
  rack: 'Roof rack',
  bumper: 'Bumpers',
  lamps: 'Lights',
  extra: 'Accessories',
}
function select(key, label, values) {
  return (
    '<label>' +
    label +
    '<select id="' +
    key +
    '">' +
    values.map((name, i) => '<option value="' + i + '">' + name + '</option>').join('') +
    '</select></label>'
  )
}
/** Work on a draft. Charge only for the selected tire set and confirmed upgrades. */
export function customize(build, showroom, home) {
  const draft = structuredClone(build)
  const panel = $('workbench')
  $('home').classList.add('customizing')
  panel.hidden = false
  panel.innerHTML = `
 <div class="row between"><small>Base camp</small><strong id="budget"></strong></div>
 <h2>Garage</h2>
 <label>Paint<input id="paint" type="color" value="${draft.style.paint}"></label>
 ${Object.keys(appearance)
   .map((key) => select(key, labels[key], appearance[key]))
   .join('')}
 ${select(
   'compound',
   'Tires',
   tireNames.map((t, i) => t + (build.sets.includes(i) ? '' : ' · ' + tirePrices[i] + ' cr'))
 )}
 <div class="note" id="grip"></div>
 <details><summary>Performance upgrades</summary><div id="parts"></div></details>
 <div class="note">Appearance is cosmetic. Cargo adds a carrier when needed.</div>
 <div class="row"><button id="saveBuild">Save setup</button><button id="discard">Cancel</button></div>`
  const cost = () => (build.sets.includes(draft.rubber) ? 0 : tirePrices[draft.rubber])
  function refresh() {
    const left = draft.credits - cost()
    $('budget').textContent = left < 0 ? 'Need ' + -left + ' cr' : left + ' cr'
    $('saveBuild').disabled = left < 0
    $('grip').textContent = [
      'For asphalt and light mud',
      'More grip on rock, gravel and sand',
      'Deep mud traction and faster cleaning',
      'Improved braking on snow and ice',
    ][draft.rubber]
    $('parts').replaceChildren()
    for (const [key, name, desc, price, limit] of upgrades) {
      const button = document.createElement('button')
      button.textContent = name + ' · ' + (draft[key] >= limit ? 'Max' : price + ' cr')
      button.title = desc
      button.disabled = draft[key] >= limit || price > left
      button.onclick = () => {
        draft[key]++
        draft.credits -= price
        if (key === 'suv') draft.damage = { tires: draft.damage.tires }
        refresh()
      }
      $('parts').append(button)
    }
    showroom.update(draft)
  }
  for (const key of Object.keys(appearance)) {
    $(key).value = draft.style[key]
    $(key).onchange = (e) => {
      draft.style[key] = +e.target.value
      refresh()
    }
  }
  $('paint').onchange = (e) => {
    draft.style.paint = e.target.value
    refresh()
  }
  $('compound').value = draft.rubber
  $('compound').onchange = (e) => {
    draft.rubber = +e.target.value
    refresh()
  }
  function close() {
    panel.hidden = true
    $('home').classList.remove('customizing')
    showroom.update(build)
    home()
    $('garage').focus()
    document.removeEventListener('keydown', escape)
  }
  function escape(e) {
    if (e.code === 'Escape') close()
  }
  document.addEventListener('keydown', escape)
  $('discard').onclick = close
  $('saveBuild').onclick = () => {
    if (cost() > draft.credits) return
    draft.credits -= cost()
    const compound = draft.rubber
    draft.rubber = build.rubber
    if (compound !== draft.rubber) equip(draft, compound)
    Object.assign(build, draft)
    localStorage.setItem('hreben1', JSON.stringify(build))
    close()
  }
  refresh()
}
