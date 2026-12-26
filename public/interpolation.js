import { clamp, mix } from './sim.js'
const channels = [
  'x',
  's',
  'y',
  'yaw',
  'roll',
  'pitch',
  'steer',
  'rpm',
  'speed',
  'vx',
  'vs',
  'vy',
  'spin',
]
/** Keep two authoritative samples per vehicle. Render remote vehicles one packet behind. */
export function receive(entry, car, time) {
  entry.previous = entry.current || car
  entry.span = clamp(time - (entry.time ?? time), 0, 0.15)
  entry.current = car
  entry.time = time
  const pose = entry.pose
  const contacts = (entry.contacts ??= Array.from({ length: 4 }, () => ({})))
  Object.assign(pose, car)
  pose.contacts = contacts
  contacts.length = car.contacts.length
  for (let i = 0; i < contacts.length; i++) Object.assign((contacts[i] ??= {}), car.contacts[i])
}
/** Predict the driver briefly and smooth corrections, including wheel heights. */
export function interpolate(entry, age, dt, local) {
  const { previous: a, current: b, span, pose } = entry
  const t = local || !span ? 1 : clamp(age / span)
  const lead = clamp(age - (local ? 0 : span), 0, 0.065)
  const blend = local ? 1 - Math.exp(-dt * 32) : 1
  for (const key of channels) {
    const rate =
      key === 'x' ? b.vx : key === 's' ? b.vs : key === 'yaw' ? b.spin : key === 'y' ? b.vy : 0
    const target = mix(a[key], b[key], t) + rate * lead
    pose[key] = mix(entry.display[key], target, blend)
    entry.display[key] = pose[key]
  }
  for (let i = 0; i < pose.contacts.length; i++) {
    const before = a.contacts[i] || b.contacts[i],
      after = b.contacts[i],
      out = pose.contacts[i]
    out.h = mix(before.h, after.h, local ? clamp(age / 0.04) : t)
    out.x = after.x + pose.x - b.x
    out.s = after.s + pose.s - b.s
  }
}
