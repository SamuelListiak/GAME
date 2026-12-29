import { basic, labels } from '../shared/config.js'
import {
  slots,
  slotNames,
  panels,
  families,
  grade,
  classes,
  blueprints,
  bodyPower,
  tierLimit,
  unlockedClass,
  engines,
  quote,
  starterKit,
  series,
  starter,
} from '../shared/bodywork.js'

export const standardParts = Object.fromEntries(basic.map((k) => [k, 1]))
const samples = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, 3]))
const money = (value) => value.toLocaleString('sk-SK') + ' $'

// A draft only contains explicit selections. Grey reference panels never enter
// the quote, the purchase request or the saved car.
export function bodyStudio(root, b, send, show) {
  const car = b.cars[b.active]
  const unlocked = unlockedClass(car.parts)
  let slot = slots.find((k) => !car.shell[k]) || 'front'
  let category = grade(car.shell[slot]) || 1
  let changes = {},
    reference = true,
    winch = false,
    awards = false
  const by = (selector) => root.querySelector(selector)
  const buttons = (values, attr) =>
    values.map((v, i) => `<button data-${attr}="${i}">${v}</button>`).join('')
  root.className = 'bodyStudio'
  root.innerHTML = `
    <div class="workspace">
      <div class="studioTop">
        <div><small>RIDGELINE　 /　 KAROSÉRIA</small><h2></h2><p></p></div>
        <button class="leave">← Späť</button>
      </div>
      <div class="turntable" aria-label="Otáčanie auta"></div>
      <div class="tools">
        <div class="row"><button id="whole">Celé auto</button><button id="reference"></button>
        <button id="tryWinch">Ukážka navijaka</button>
        <button id="awards">Ukážka 12 odznakov</button></div>
        <small>Ťahaním otáčaš　 /　 Kolieskom priblížiš</small>
      </div>
    </div>
    <aside>
      <header class="row between"><h3>Dielňa</h3><b class="gold">${money(b.cash)}</b></header>
      <section>
        <label for="design">Hotové návrhy</label>
        <select id="design"><option value="">Vlastná zostava　 /　 72 návrhov</option>
          ${classes
            .map(
              (name, i) =>
                `<optgroup label="T${i + 1} · ${name}${unlocked < i + 1 ? ' · zamknuté' : ''}">${blueprints
                  .map(({ name, shell }, index) =>
                    grade(shell.cabin) === i + 1
                      ? `<option value="${index}">${name}　·　${money(quote(b, shell).cost)}</option>`
                      : ''
                  )
                  .join('')}</optgroup>`
            )
            .join('')}
        </select>
        <div class="row between"><h4>Časti karosérie</h4><b id="progress"></b></div>
        <div class="positions">${buttons(
          slots.map((k) => slotNames[k] + '<small></small>'),
          'slot'
        )}</div>
        <div class="row between"><h4 id="area"></h4><span id="rating"></span></div>
        <div class="categories">${buttons(
          classes.map((name, i) => 'T' + (i + 1) + ' · ' + name),
          'category'
        )}</div>
        <div class="variants">${buttons([1, 2, 3, 4], 'choice')}</div>
      </section>
      <footer>
        <div class="row between"><span id="summary"></span><b id="quote"></b></div>
        <p id="reason" aria-live="polite"></p>
        <div class="checkout"><button id="reset">Vrátiť zmeny</button><button class="primary" id="fit"></button></div>
      </footer>
    </aside>`
  const design = by('#design')
  const track = (attr, fn) => root.querySelectorAll('[data-' + attr + ']').forEach((el, i) => fn(el, i))
  const select = (el, on) => el.setAttribute('aria-pressed', String(on))
  function update(pose, rebuild = true) {
    const offer = quote(b, changes)
    const { shell, cost, count, locked, required } = offer
    const limit = tierLimit(shell),
      fitted = Object.keys(shell).length,
      partial = fitted < slots.length
    const remaining = b.cash - cost
    const reserve = starterKit({ ...b, spares: offer.spares, active: 0, cars: [{ ...car, shell }] }).cost
    const current = shell[slot]
    by('h2').textContent =
      design.value !== ''
        ? blueprints[+design.value].name
        : current
          ? families[current - 1]
          : slotNames[slot]
    by('.studioTop p').textContent =
      partial && reference
        ? 'Sivé diely slúžia len na ukážku.'
        : current
          ? slotNames[slot] + '　 /　 ' + classes[grade(current) - 1]
          : 'Vyber variant v dielni.'
    by('#area').textContent = slotNames[slot]
    by('#progress').textContent = fitted + ' / 6'
    by('#rating').textContent =
      category > unlocked ? 'Zamknuté · T' + category : 'T' + category + ' · dostupné'
    track('slot', (el, i) => {
      const k = slots[i],
        id = shell[k]
      select(el, k === slot)
      el.querySelector('small').textContent = id
        ? families[id - 1] + ' · ' + ['', 'I', 'II', 'III'][grade(id)]
        : '＋ Vybrať'
      el.classList.toggle('changed', id !== car.shell[k])
    })
    track('category', (el, i) => {
      select(el, i === category - 1)
      el.classList.toggle('locked', i + 1 > unlocked)
    })
    track('choice', (el, i) => {
      const item = panels[slot][(category - 1) * 4 + i]
      const own = b.spares.some((p) => p.slot === slot && p.id === item.id)
      const status = item.id === car.shell[slot] ? 'Osadené' : own ? 'Sklad · 0 $' : money(item.price)
      el.innerHTML = '<b>' + item.family + '</b><small>' + status + '</small>'
      select(el, item.id === current)
    })
    by('#reference').hidden = !partial
    by('#reference').textContent = reference ? 'Iba vybrané diely' : 'Doplniť náhľad'
    by('#awards').hidden = slot !== 'rear' || (!shell.rear && !reference)
    select(by('#awards'), awards)
    const previewMount =
      (slot === 'front' || slot === 'rear') &&
      (shell[slot] || reference) &&
      !(car.parts.winch && car.mount === slot)
    by('#tryWinch').hidden = !previewMount
    select(by('#tryWinch'), winch)
    by('#summary').textContent = partial
      ? 'Do dokončenia iba T1'
      : 'Max. T' + limit + ' · ' + engines[limit] + ' · ' + Math.round(100 * bodyPower(shell)) + ' %'
    by('#quote').textContent = 'Spolu ' + money(cost)
    by('#reason').textContent = locked.length
      ? 'Tuning T' +
        required +
        ' · ' +
        (basic.length - locked.length) +
        '/8. ' +
        locked.map((k) => labels[k]).join(', ') +
        '.'
      : car.parts.engine > limit
        ? 'Motor zostane tvoj, ale na tejto karosérii pôjde najviac ako T' + limit + '.'
        : remaining < 0
          ? 'Chýba ' + money(-remaining) + '.'
          : remaining < reserve
            ? 'Zostane ' + money(remaining) + '. Na dokončenie ešte potrebuješ ' + money(reserve) + '.'
            : count
              ? 'Zostane ' + money(remaining) + '. Vymenené diely sa vrátia do skladu.'
              : 'Vyššiu karosériu odomkne všetkých 8 dielov tuningu rovnakej úrovne.'
    by('#reason').classList.toggle('warning', !!locked.length || remaining < reserve)
    by('#fit').disabled = !!locked.length || remaining < 0 || !count
    by('#reset').disabled = !count
    by('#fit').textContent = (cost ? 'Kúpiť a osadiť' : 'Osadiť') + ' (' + count + ')'
    by('#fit').onclick = () => {
      send('panels', { active: b.active, changes, cost })
      root.close()
    }
    if (!rebuild) return
    const missing = reference ? slots.filter((k) => !shell[k]) : []
    const visibleShell = reference ? { ...series(starter(car.model)), ...shell } : shell
    show(
      {
        ...car,
        shell: visibleShell,
        parts: { ...standardParts, ...car.parts, ...(winch ? { winch: 0 } : {}) },
        stickers: awards ? samples : car.stickers,
      },
      pose,
      missing,
      previewMount && winch ? slot : null
    )
  }
  track(
    'slot',
    (el, i) =>
      (el.onclick = () => {
        slot = slots[i]
        category = grade(changes[slot] || car.shell[slot]) || category
        winch = false
        awards = false
        update(slot)
        by('.variants').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
  )
  track(
    'category',
    (el, i) =>
      (el.onclick = () => {
        category = i + 1
        update(null, false)
      })
  )
  track(
    'choice',
    (el, i) =>
      (el.onclick = () => {
        design.value = ''
        const id = (category - 1) * 4 + i + 1
        if (id === car.shell[slot] || id === changes[slot]) delete changes[slot]
        else changes[slot] = id
        if (!reference && !changes[slot] && !car.shell[slot]) winch = awards = false
        update(slot)
      })
  )
  design.onchange = () => {
    changes = design.value === '' ? {} : { ...blueprints[+design.value].shell }
    category = grade(changes[slot] || car.shell[slot]) || 1
    winch = false
    awards = false
    update('whole')
  }
  by('#reset').onclick = () => {
    design.value = ''
    design.onchange()
  }
  by('#reference').onclick = () => {
    reference = !reference
    winch = false
    awards = false
    update()
  }
  by('#tryWinch').onclick = () => {
    winch = !winch
    update(slot)
  }
  by('#awards').onclick = () => {
    awards = !awards
    update('rear')
  }
  by('#whole').onclick = () => update('whole')
  by('.leave').onclick = () => root.close()
  update('whole')
}
