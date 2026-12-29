import { series } from '../shared/bodywork.js'
import { makeCar } from './vehicle.js'
import { CFG, basic } from '../shared/config.js'
import { height, mountains } from '../shared/world.js'
export function login(view, send) {
  const section = document.createElement('section')
  section.id = 'login'
  section.innerHTML = `<article>
 <div class="brand"><svg width="48" height="32" viewBox="0 0 48 32"><path fill="#ffc146" d="M0 29 18 2l6 9-4 6-2-4-10 16zm14 0L32 2l16 27h-8l-8-15-6 9h6l3 6z"/></svg> RIDGELINE <span> / 4×4</span></div>
 <div class="over">KARPATY　 /　 VOĽNÁ JAZDA</div>
 <h1>Dvanásť<br><em>vrcholov.</em></h1>
 <form><div class="tabs"><button type="button" class="selected">Prihlásiť sa</button><button type="button">Nový účet</button></div>
 <label>Meno jazdca<input name="driver" required minlength="2" maxlength="20" autocomplete="username" placeholder="Tvoje meno"></label>
 <label>Heslo<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="current-password" placeholder="Aspoň 8 znakov"></label>
 <div id="error" role="alert"></div><button class="primary" type="submit">Vstúpiť do garáže　→</button></form>
 </article><footer>01　 /　 JAVOROVÝ VRCH</footer>`
  document.body.append(section)
  const form = section.querySelector('form'),
    tabs = form.querySelectorAll('.tabs button')
  let mode = 'login'
  tabs.forEach(
    (b, i) =>
      (b.onclick = () => {
        mode = i ? 'register' : 'login'
        tabs.forEach((t) => t.classList.toggle('selected', t === b))
        form.password.autocomplete = i ? 'new-password' : 'current-password'
        form.querySelector('[type=submit]').textContent = i ? 'Vytvoriť účet　→' : 'Vstúpiť do garáže　→'
        form.querySelector('#error').textContent = ''
      })
  )
  form.onsubmit = (e) => {
    e.preventDefault()
    const submit = (model) =>
      send(mode, { name: form.driver.value.trim(), password: form.password.value, model })
    if (mode === 'register') view.studio.open(submit)
    else submit()
  }
  const demo = makeCar({
    paint: CFG.paint[0],
    shell: series(5),
    parts: Object.fromEntries([...basic, 'winch'].map((k) => [k, 1])),
    mount: 'front',
  })
  const { x, z } = mountains[0].path[4],
    y = height(x, z)
  demo.position.set(x, y + 0.04, z)
  demo.rotation.set(-0.12, 3.26, 0.01, 'YXZ')
  view.scene.add(demo)
  return {
    draw(time) {
      const shift = Math.sin(time * 0.00017) * 0.45
      view.camera.position.set(x - 4.45 + shift, y + 2.05, z + 6.05)
      view.camera.lookAt(x - 1.4, y + 1.22, z - 1.04)
      view.draw(demo.position)
    },
    end() {
      demo.removeFromParent()
      section.remove()
    },
  }
}
