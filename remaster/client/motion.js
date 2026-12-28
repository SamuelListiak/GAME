// Buffer one network interval. Interpolate the chassis and wheel contacts on
// the same timeline; a burst of packets must not advance several frames at once.
export function samplePose(history, state, now, step) {
  if (history.last !== state) {
    if (
      history.last &&
      (now - history.at > 250 || Math.hypot(state.x - history.last.x, state.z - history.last.z) > 15)
    )
      history.frames = []
    const next = history.at + step
    history.at =
      Number.isFinite(next) && Math.abs(next - now) < step * 2 ? next + (now - next) * 0.12 : now
    history.last = state
    history.frames ??= []
    history.frames.push({ at: history.at, s: state })
    if (history.frames.length > 6) history.frames.shift()
  }
  const queue = history.frames,
    t = now - step * 1.25
  while (queue.length > 2 && queue[1].at <= t) queue.shift()
  if (queue.length < 2) return state
  const [{ s: a, at: start }, { s: b, at: end }] = queue
  const f = Math.max(0, Math.min(1, (t - start) / (end - start)))
  const out = (history.out ??= { travel: [0, 0, 0, 0] })
  for (const key of ['x', 'y', 'z', 'roll', 'pitch', 'speed', 'steer']) {
    const v = a[key] ?? 0
    out[key] = v + ((b[key] ?? 0) - v) * f
  }
  const delta = b.yaw - a.yaw
  out.yaw = a.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * f
  for (let i = 0; i < 4; i++) out.travel[i] = a.travel[i] + (b.travel[i] - a.travel[i]) * f
  return out
}
