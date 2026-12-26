/** Rendering budgets for each user-selected quality level. */
export const presets = {
  Low: { scale: 0.72, shadow: 0, detail: 30, range: 0.65, particles: 0.35 },
  Medium: { scale: 1, shadow: 1024, detail: 42, range: 0.82, particles: 0.7 },
  High: { scale: 1.3, shadow: 2048, detail: 54, range: 1, particles: 1 },
}
export const settings = {
  preset: 'Medium',
  fps: false,
  sensitivity: 1,
  invert: false,
  assist: true,
  mute: false,
}
try {
  const data = JSON.parse(localStorage.getItem('ridgeSettings'))
  if (Object.hasOwn(presets, data?.preset)) settings.preset = data.preset
  for (const key of ['fps', 'invert', 'assist', 'mute'])
    if (typeof data?.[key] === 'boolean') settings[key] = data[key]
  if (data?.sensitivity >= 0.2 && data.sensitivity <= 3) settings.sensitivity = Number(data.sensitivity)
} catch {}
/** Save preferences separately from earned progress. */
export function saveSettings() {
  localStorage.setItem('ridgeSettings', JSON.stringify(settings))
}

import { $, modal } from './ui.js'
/** Shared display and driving settings. */
export function preferences(back, onQuality = () => {}) {
  modal(
    'Settings',
    'Driving & display',
    `
    <label>Graphics<select id="quality">${Object.keys(presets)
      .map((k) => '<option>' + k + '</option>')
      .join('')}</select></label>
    <label>Mouse sensitivity<input id="sensitivity" type="range" min="0.2" max="3" step="0.1" value="${settings.sensitivity}"></label>
    <label>Auto-clutch assist<input id="assist" type="checkbox"></label>
    <label>Invert Y<input id="invert" type="checkbox"></label>
    <label>Mute audio<input id="mute" type="checkbox"></label>
    <label>FPS counter<input type="checkbox" id="counter"></label>
  `,
    [['Back', back, true]]
  )
  $('quality').value = settings.preset
  $('quality').onchange = (e) => {
    settings.preset = e.target.value
    onQuality()
    saveSettings()
  }
  $('sensitivity').oninput = (e) => {
    settings.sensitivity = Number(e.target.value)
    saveSettings()
  }
  $('assist').checked = settings.assist
  $('assist').onchange = (e) => {
    settings.assist = e.target.checked
    saveSettings()
  }
  $('invert').checked = settings.invert
  $('invert').onchange = (e) => {
    settings.invert = e.target.checked
    saveSettings()
  }
  $('mute').checked = settings.mute
  $('mute').onchange = (e) => {
    settings.mute = e.target.checked
    saveSettings()
  }
  $('counter').checked = settings.fps
  $('counter').onchange = (e) => {
    settings.fps = e.target.checked
    saveSettings()
    $('fps').hidden = !settings.fps
  }
}
/** Open the same controls reference from the title or the trail. */
export function guide(back, label = 'Back') {
  const commands = [
    ['W / W + F', 'Accelerate / half throttle. Use W in reverse.'],
    ['A D / S / Space', 'Steer, brake, handbrake.'],
    ['Shift / Ctrl / Q / N', 'Shift up, down, clutch, neutral.'],
    [
      'Hold V + mouse',
      'Move the gear lever. Release V to shift. You can also drag the lever when unlocked.',
    ],
    ['Click / Esc', 'Capture the mouse / pause and release.'],
    ['C / mouse / scroll', 'Change camera, look around and zoom. L toggles lights.'],
    [
      'R / WASD / Shift',
      'Stop to exit or enter a free vehicle. Walk or hold Shift to run. Use the arrow keys to look around.',
    ],
    [
      'E',
      'Restart the engine, pick up supplies or use an item near a vehicle. Mount a jack before fitting a spare.',
    ],
    ['G / I / X', 'Stow, inspect or take cargo, drop an item for a teammate.'],
    [
      'H / B',
      'Send or cancel SOS. Attach or release a tow line within 21 m of an SOS. Winches can anchor up to 23 m ahead.',
    ],
    [
      'F1',
      'Open this guide. Follow green signs for detours. Reach the summit for credits and a reward.',
    ],
  ]
  modal(
    'Controls',
    'Driver handbook',
    commands.map(([key, text]) => '<p><strong>' + key + '</strong>　' + text + '</p>').join(''),
    [[label, back, true]]
  )
}
