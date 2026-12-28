import { CFG, basic, labels, SHOP, spot } from '../shared/config.js'
import { lots, pumps } from '../shared/world.js'
const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r
export function surroundings(me) {
  const lot = lots[me.lot],
    foot = me.foot
  return {
    garage: foot && near(foot, lot, SHOP.garageRange + 4) && near(me.s, lot, SHOP.garageRange),
    sign: foot && near(foot, { x: lot.x + 4, z: lot.z - 5 }, SHOP.signRange),
    pump: !foot && pumps.some((p) => near(me.s, p, SHOP.pumpRange)),
    drop: foot ? me.drops?.findIndex((d, i) => near(foot, spot(lot, i), CFG.range)) : -1,
  }
}
export function notebook(panel, view, send, state) {
  let tab = 0,
    mode = '',
    pick,
    side = 'front'
  const draw = () => {
    const { profile: b, me, prices } = state(),
      c = b.cars[b.active]
    const actions = []
    function button(text, action, style = '', disabled = false) {
      const id = actions.push(action) - 1
      return `<button data-a="${id}" class="${style}" ${disabled ? 'disabled' : ''}>${text}</button>`
    }
    function mount(d, i, drop = false) {
      const data = { ...d, index: i, drop }
      if (d.part === 'winch') preview(data)
      else send('mount', data)
    }
    function preview(data) {
      pick = data
      mode = 'preview'
      side = data.side || 'front'
      panel.className = 'ghost'
      draw()
    }
    function items(ds, drop) {
      return ds
        .map((d, i) =>
          button(
            labels[d.part] + ' · T' + d.tier + '　＋',
            () => mount(d, i, drop),
            '',
            drop && !near(me.foot, spot(lots[me.lot], i), CFG.range)
          )
        )
        .join('')
    }
    const shop = () => {
      const need = basic.filter((k) => !c.parts[k] && !b.stock.some((d) => d.part === k))
      const total = need.reduce((a, k) => a + CFG.prices[k], 0)
      return (
        (total
          ? button(
              'Kúpiť základnú sadu · ' + total + ' $',
              () => {
                tab = 1
                send('kit')
              },
              'primary wide',
              total > b.cash
            )
          : '') +
        '<div class="grid">' +
        Object.keys(labels)
          .map((k) => {
            const level = c.parts[k] || 0,
              stock = b.stock.some((d) => d.part === k),
              full = level >= (basic.includes(k) ? 5 : 1)
            const price = prices[k]
            return button(
              `${labels[k]} <small>${stock ? 'v sklade' : full ? '✓' : 'T' + (level + 1) + ' · ' + price + ' $'}</small>`,
              () => send('buy', { part: k, cost: price }),
              '',
              full || stock || price > b.cash
            )
          })
          .join('') +
        '</div>'
      )
    }
    const assembly = () => {
      const ready = basic.filter((k) => c.parts[k]).length
      return (
        '<p>Namontované základné diely　' +
        ready +
        ' / ' +
        basic.length +
        '</p>' +
        (b.stock.some((d) => basic.includes(d.part))
          ? button('Namontovať základné diely', () => send('fitAll'), 'primary wide')
          : '') +
        '<div class="grid">' +
        items(b.stock, false) +
        '</div>' +
        (b.drops.length
          ? '<h3>Pred garážou</h3><p>Pristúp k dielom a stlač B.</p><div class="grid">' +
            items(b.drops, true) +
            '</div>'
          : '') +
        (c.parts.winch
          ? button('Premiestniť navijak', () => preview({ side: c.mount, remount: true }))
          : '') +
        '<p>' +
        Object.entries(c.parts)
          .map(([k, v]) => labels[k] + ' ' + v)
          .join(' · ') +
        '</p>'
      )
    }
    const fleet = () =>
      '<h3>Moje autá</h3><div class="grid">' +
      b.cars
        .map((a, i) =>
          button(
            i + 1 + ' / ' + CFG.models[a.model] + ' · ' + Object.keys(a.stickers).length + ' ⛰',
            () => send('slot', { index: i }),
            i === b.active ? 'active' : '',
            i === b.active
          )
        )
        .join('') +
      '</div><h3>Nový rám</h3>' +
      button(
        'Otvoriť 3D autosalón',
        () => view.studio.open((model) => send('new', { model }), b),
        'primary'
      ) +
      '<p>Diely z aktívneho auta sa položia pred garáž. Pri výmene sa voľné diely vrátia.</p><div class="list">' +
      CFG.models
        .map((n, i) =>
          button(
            n + ' · ' + CFG.frames[i] + ' $',
            () => view.studio.open((model) => send('new', { model }), b, i),
            '',
            b.cash < CFG.frames[i] || b.cars.length >= SHOP.maxSlots
          )
        )
        .join('') +
      '</div>'
    const colorRow = (fn) =>
      '<div class="row">' +
      CFG.paint
        .map((v, i) =>
          button('<span class="swatch" style="background:' + v + '"></span>', () => fn(v, i), 'paint')
        )
        .join('') +
      '</div>'
    const style = () =>
      '<h3>Sprej</h3><p>Vyber odtieň a klikni na auto.</p>' +
      colorRow((color) => {
        send('spray', { color })
        panel.close()
      }) +
      '<h3>Bunda mechanika</h3>' +
      colorRow((_, index) => send('style', { index })) +
      '<h3>Batoh</h3>' +
      (b.bag.map((index) => button(CFG.eggs[index], () => send('decorate', { index }))).join('') ||
        '<p>Hľadaj predmety v útulniach.</p>')
    const service = () =>
      '<p>Opotrebovanie　' +
      Math.round(c.wear * 100) +
      ' %</p>' +
      button('Oprava · ' + CFG.repair + ' $', () => send('repair'), '', !c.wear || b.cash < CFG.repair) +
      button('Núdzová brigáda · +' + CFG.job + ' $', () => {
        panel.close()
        send('job')
      }) +
      '<p>Brigáda pomôže, keď ti chýbajú peniaze na diely, benzín alebo opravu.</p>'
    if (mode === 'preview') {
      view.preview(me.name, side)
      panel.innerHTML =
        '<h3>Umiestnenie navijaka</h3><div class="row">' +
        ['front', 'rear']
          .map((v, i) =>
            button(
              i ? 'Zadný' : 'Predný',
              () => {
                side = v
                draw()
              },
              v === side ? 'active' : ''
            )
          )
          .join('') +
        button(
          'Potvrdiť',
          () => {
            send(pick.remount ? 'remount' : 'mount', { ...pick, side })
            panel.close()
          },
          'primary'
        ) +
        button('Zrušiť', () => panel.close()) +
        '</div>'
    } else if (mode === 'book') {
      panel.innerHTML =
        '<div class="row between"><h2>' +
        CFG.models[c.model] +
        '</h2><strong class="gold">' +
        b.cash +
        ' $</strong>' +
        button('Zavrieť ×', () => panel.close()) +
        '</div><div class="row">' +
        ['Obchod', 'Montáž', 'Autá', 'Vzhľad', 'Servis']
          .map((v, i) =>
            button(
              v + (i === 1 && b.stock.length ? ' (' + b.stock.length + ')' : ''),
              () => {
                tab = i
                draw()
              },
              tab === i ? 'active' : ''
            )
          )
          .join('') +
        '</div><section>' +
        [shop, assembly, fleet, style, service][tab]() +
        '</section><div class="row between"><small id="feedback">' +
        (c.saved ? 'Uložené' : 'Pred jazdou ulož zostavu') +
        '</small>' +
        button('Uložiť auto', () => send('save'), 'primary', !basic.every((k) => c.parts[k])) +
        '</div>'
    } else return
    panel.querySelectorAll('[data-a]').forEach((el) => (el.onclick = actions[el.dataset.a]))
  }
  panel.addEventListener('close', () => {
    if (panel.open) return
    mode = ''
    panel.className = ''
    view.preview(state().me?.name, null)
  })
  return {
    draw,
    open(i = 0) {
      tab = i
      mode = 'book'
      view.preview(state().me.name, null)
      panel.className = 'book'
      draw()
      panel.showModal()
    },
    sign() {
      panel.innerHTML =
        '<form class="list"><h2>Ceduľa dielne</h2><input maxlength="24" required><button class="primary">Uložiť</button></form>'
      panel.querySelector('input').value = state().profile.sign
      panel.querySelector('form').onsubmit = (e) => {
        e.preventDefault()
        send('sign', { text: panel.querySelector('input').value })
        panel.close()
      }
      panel.showModal()
    },
  }
}
