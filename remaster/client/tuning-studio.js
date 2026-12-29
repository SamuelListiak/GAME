import { CFG, basic, labels } from '../shared/config.js'
import { series, starter, slots, tierLimit } from '../shared/bodywork.js'
import { systems, equipment, upgrades, wheelStyles, tuningOffer } from '../shared/tuning.js'
import { standardParts } from './body-studio.js'

const money = (v) => v.toLocaleString('sk-SK') + ' $'
const wheelIcon = ([name, count, type, sweep, color, edge]) => {
  const hex = (v) => '#' + v.toString(16).padStart(6, '0')
  const spokes = Array.from({ length: count }, (_, i) => {
    const x = -sweep * 12
    const path =
      type === 'split' || type === 'fork'
        ? `M0 0 L${x * 0.36} 5 L${x - 1.6} 12 M${x * 0.36} 5 L${x + 1.6} 12`
        : `M0 0 L${x} 12`
    return `<path d="${path}" transform="rotate(${(i * 360) / count})"/>`
  }).join('')
  return `<svg viewBox="-17 -17 34 34" aria-hidden="true"><circle r="14" fill="#10191c" stroke="#0a1116" stroke-width="5"/><g stroke="${hex(color)}" stroke-width="${type === 'blade' ? 3.1 : type === 'bead' ? 3.6 : 1.55}" fill="none">${spokes}</g><circle r="12" stroke="${hex(edge)}" stroke-width="2" fill="none"/><circle r="2.7" fill="${hex(edge)}"/></svg>`
}
const icons = wheelStyles.map(wheelIcon)
const extraNames = { paint: 'Lak', plate: 'ŠPZ', service: 'Servis' }
const sections = [...equipment, ...Object.keys(extraNames)]
const label = (key) => labels[key] || extraNames[key] || 'Základná technika'
const option = (key, value, name, active, extra = '') =>
  `<button data-${key}="${value}" aria-pressed="${active}" ${extra}>${name}</button>`

// Keep a local selection separate from the server profile. Requote on market
// updates and retain the current camera when the server confirms the purchase.
export function tuningStudio(root, state, send, show) {
  const by = (selector) => root.querySelector(selector)
  const current = () => {
    const { profile: b } = state()
    return b.cars[b.active]
  }
  let part = basic.some((k) => !current().parts[k]) ? 'base' : 'engine',
    tier = 1,
    rim,
    side,
    paint,
    plate
  let pending = false,
    whole = false,
    notice = ''
  root.className = 'bodyStudio tuneStudio'
  root.innerHTML = `
    <div class="workspace">
      <div class="studioTop">
        <div><small>RIDGELINE　 /　 TUNING</small><h2></h2><p></p></div>
        <button class="leave">← Späť</button>
      </div>
      <div class="turntable" aria-label="Otáčanie auta"></div>
      <div class="tools"><div class="row"><button id="whole">Celé auto</button><button id="detail">Detail dielu</button></div>
        <small>Ťahaním otáčaš　 /　 Kolieskom priblížiš</small></div>
    </div>
    <aside>
      <header class="row between"><h3>Tuning</h3><b class="gold"></b></header>
      <section>
        <div class="tuneTabs"></div>
        <div class="mechanics"></div>
        <div class="row between"><h4 id="area"></h4><span id="rating"></span></div>
        <div class="tuneChoices"></div>
      </section>
      <footer>
        <div class="row between"><span id="summary"></span><b id="quote"></b></div>
        <p id="reason" aria-live="polite"></p>
        <div class="checkout"><button id="reset">Vrátiť zmeny</button><button class="primary" id="fit"></button></div>
      </footer>
    </aside>`
  function select(key) {
    const c = current()
    part = key
    const fitted = c.parts[key] || 0
    tier = systems.includes(key) ? Math.max(fitted, Math.min(fitted + 1, tierLimit(c.shell))) : 1
    if (key === 'wheels' && c.parts.wheels) tier = c.parts.wheels
    rim = c.rim ?? 0
    side = c.parts.winch ? c.mount : c.shell.front ? 'front' : c.shell.rear ? 'rear' : 'front'
    paint = c.paint
    plate = c.plate || ''
    whole = false
    notice = ''
  }
  function preview() {
    const c = current()
    const shell = { ...series(starter(c.model)), ...c.shell }
    const parts = { ...standardParts, ...c.parts }
    if (upgrades[part]) parts[part] = tier
    const detail = { base: 'whole', winch: side, paint: 'whole', service: 'whole' }[part] || part
    const pose = whole ? 'whole' : detail
    show(
      {
        ...c,
        parts,
        shell,
        rim,
        plate: part === 'plate' ? plate || '-------' : c.plate,
        paint,
        mount: part === 'winch' ? side : c.mount,
      },
      pose,
      slots.filter((k) => !c.shell[k])
    )
    by('#whole').setAttribute('aria-pressed', String(pose === 'whole'))
    by('#detail').disabled = detail === 'whole'
    by('#detail').setAttribute('aria-pressed', String(pose !== 'whole'))
  }
  function render(rebuild = true) {
    const { profile: b, prices, me } = state(),
      c = current()
    const group = sections.includes(part)
    const selection = { part, tier, active: b.active }
    if (part === 'wheels') selection.rim = rim
    if (part === 'winch') selection.side = side
    const level = c.parts[part] || 0
    const missing = basic.filter((k) => !c.parts[k])
    const labelCurrent = label(part)
    const detail = upgrades[part]?.[tier - 1]
    by('header b').textContent = money(b.cash)
    by('h2').textContent = part === 'wheels' ? wheelStyles[rim][0] : detail?.[0] || labelCurrent
    by('.studioTop p').textContent =
      (detail?.[1] ||
        (part === 'base'
          ? 'Osem dielov T1 · doplní iba chýbajúcu techniku.'
          : 'Náhľad tvojej zostavy')) +
      (slots.some((k) => !c.shell[k]) ? '　·　Sivé panely sú ukážka.' : '')
    by('.tuneTabs').innerHTML =
      option('section', missing.length ? 'base' : 'engine', 'Technika · 8', !group) +
      option('section', 'awd', 'Výbava a vzhľad', group)
    by('.mechanics').innerHTML =
      (group ? sections : systems)
        .map((k) => {
          const tag = extraNames[k]
            ? ''
            : group
              ? c.parts[k]
                ? '✓'
                : '＋'
              : c.parts[k]
                ? 'T' + c.parts[k]
                : '—'
          return option(
            'system',
            k,
            '<span>' + label(k) + '</span><small>' + tag + '</small>',
            part === k
          )
        })
        .join('') +
      (!group && missing.length
        ? option(
            'system',
            'base',
            'Doplniť základnú techniku T1　·　' + missing.length + ' / 8',
            part === 'base',
            'class="package"'
          )
        : '')
    by('#area').textContent = labelCurrent
    by('#rating').textContent = systems.includes(part) ? (level ? 'Osadené T' + level : 'Chýba') : ''
    let choices = '',
      type = 'tune',
      data = selection,
      caption = '',
      offer
    if (upgrades[part]) {
      choices =
        '<div class="levels">' +
        upgrades[part]
          .map(([name], i) => {
            const target = i + 1
            const msg =
              level === target
                ? 'Osadené'
                : level > target
                  ? 'Nižšia úroveň'
                  : target > tierLimit(c.shell)
                    ? 'Vyžaduje karosériu T' + (target - 1)
                    : target > level + 1
                      ? 'Najskôr T' + (target - 1)
                      : b.stock.some((d) => d.part === part && d.tier === target)
                        ? 'Sklad · 0 $'
                        : money(prices[part] || 0)
            return option(
              'level',
              target,
              '<b>' + (group ? '' : 'T' + target + ' · ') + name + '</b><small>' + msg + '</small>',
              target === tier
            )
          })
          .join('') +
        '</div>'
      if (part === 'wheels') {
        choices +=
          '<div class="row between"><h4>Disky v cene</h4><span>' +
          wheelStyles[rim][0] +
          '　' +
          (rim + 1) +
          ' / 20</span></div><div class="rimGrid">' +
          wheelStyles
            .map(([name], i) =>
              option('rim', i, icons[i], rim === i, 'title="' + name + '" aria-label="' + name + '"')
            )
            .join('') +
          '</div>'
      }
      if (part === 'winch')
        choices +=
          '<div class="variants">' +
          option('side', 'front', 'Predný', side === 'front') +
          option('side', 'rear', 'Zadný', side === 'rear') +
          '</div>'
    } else if (part === 'base') {
      choices =
        '<div class="packingList">' +
        systems
          .map(
            (k) =>
              '<span>' +
              label(k) +
              '<b>' +
              (c.parts[k]
                ? '✓'
                : b.stock.some((d) => d.part === k && d.tier === 1)
                  ? 'Sklad'
                  : money(CFG.prices[k])) +
              '</b></span>'
          )
          .join('') +
        '</div>'
    }
    if (part === 'paint' || part === 'plate') {
      type = 'customize'
      const value = part === 'paint' ? paint : plate
      data = { field: part, value }
      offer = { cost: 0, error: value === (c[part] ?? '') ? 'Už osadené.' : null }
      caption = 'Potvrdiť'
      if (part === 'paint')
        choices =
          '<div class="finishGrid">' +
          CFG.paint
            .map((v, i) =>
              option(
                'color',
                i,
                '<i style="background:' + v + '"></i>',
                paint === v,
                'aria-label="Lak ' + (i + 1) + '"'
              )
            )
            .join('') +
          '</div>'
      else {
        choices =
          '<input id="registration" aria-label="ŠPZ" maxlength="8" placeholder="BA-123AB" autocomplete="off">'
        if (!c.shell.rear) offer.error = 'Najskôr osaď zadný nárazník.'
      }
    } else if (part === 'service') {
      choices =
        '<p>Opotrebovanie　' +
        Math.round(c.wear * 100) +
        ' %</p><button id="job">Núdzová brigáda · +' +
        CFG.job +
        ' $</button>'
      type = 'repair'
      data = {}
      caption = 'Opraviť auto'
      offer = { cost: CFG.repair, error: c.wear ? null : 'Auto je v poriadku.' }
    } else {
      offer = tuningOffer(b, prices, selection)
      caption = offer.cost ? 'Kúpiť a osadiť' : 'Osadiť'
    }
    const box = by('.tuneChoices')
    if (rebuild) {
      box.innerHTML = choices
      if (part === 'plate') {
        const input = by('#registration')
        input.value = plate
        input.oninput = () => {
          plate = input.value = input.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')
          notice = ''
          render(false)
          preview()
        }
        input.focus()
      }
      if (part === 'service')
        by('#job').onclick = () => {
          root.close()
          send('job')
        }
    }
    const shortage = offer.cost - b.cash
    const limited = part === 'engine' && level === tier && tier > tierLimit(c.shell)
    const error = limited
      ? 'Motor je osadený. Karoséria obmedzuje jeho výkon na T' + tierLimit(c.shell) + '.'
      : offer.error || (shortage > 0 ? 'Chýba ' + money(shortage) + '.' : '')
    by('#summary').textContent =
      part === 'wheels' ? 'T' + tier + ' · ' + wheelStyles[rim][0] : labelCurrent
    by('#quote').textContent = offer.cost === undefined ? '' : money(offer.cost)
    by('#reason').textContent =
      notice || error || 'Po potvrdení zostane ' + money(b.cash - offer.cost) + '.'
    by('#reason').classList.toggle('warning', !!error && !notice)
    by('#fit').textContent = pending ? 'Ukladám…' : caption
    by('#fit').disabled = !!error || pending || !!me?.busy
    by('#fit').onclick = () => {
      pending = true
      by('#fit').disabled = true
      send(type, { ...data, cost: offer.cost })
    }
  }
  function draw() {
    render()
    preview()
  }
  by('aside').onclick = (e) => {
    const button = e.target.closest('button')
    if (!button || pending) return
    const d = button.dataset
    if (d.system || d.section) {
      select(d.system || d.section)
    } else if (d.level) tier = +d.level
    else if (d.rim !== undefined) rim = +d.rim
    else if (d.color !== undefined) paint = CFG.paint[+d.color]
    else if (d.side) side = d.side
    else return
    notice = ''
    whole = false
    draw()
    if (d.system || d.section) by('#area').scrollIntoView({ block: 'nearest' })
    if (d.system === 'wheels') by('.rimGrid').scrollIntoView({ block: 'nearest' })
  }
  by('#whole').onclick = () => {
    whole = true
    preview()
  }
  by('#detail').onclick = () => {
    whole = false
    preview()
  }
  by('#reset').onclick = () => {
    select(part)
    tier = current().parts[part] || 1
    whole = true
    draw()
  }
  by('.leave').onclick = () => root.close()
  select(part)
  draw()
  return {
    refresh(message) {
      if (message.profile) {
        if (pending) notice = 'Uložené v zostave.'
        pending = false
        if (part === 'base' && basic.every((k) => current().parts[k])) {
          select('engine')
          tier = current().parts.engine
        }
        draw()
      } else if (message.note || message.error) {
        pending = false
        notice = message.error || message.note
        render(false)
      } else if (message.prices) render(part !== 'plate')
    },
  }
}
