import { surveyFor } from './crown.js'
import { TEAM, CFG } from '../shared/config.js'
import { distance } from './ride.js'
import { cancel } from './race.js'
export function detach(p) {
  const q = p.partner
  if (!q) return
  for (const a of [p, q]) {
    a.partner = null
    a.link = null
    a.invite = null
    if (a.run?.id === 12) cancel(a, 'Istenie sa prerušilo. Skúste výstup znova.')
    else a.notify('Ťažné lano odpojené.')
  }
}
function allowed(p) {
  return (
    p &&
    p.driving &&
    p.car.saved &&
    p.car.parts.awd &&
    p.car.parts.tow &&
    !p.busy &&
    !p.partner &&
    !p.rope
  )
}
export function cooperate(p, m, players, now) {
  if (m.type === 'collision') {
    p.profile.collisions = !p.profile.collisions
    p.commit()
    return true
  }
  if (m.type === 'drop' && p.partner) {
    detach(p)
    return true
  }
  if (m.type !== 'link') return false
  if (!allowed(p)) {
    p.notify('Obaja musíte sedieť v aute so 4×4 a ťažným lanom.')
    return true
  }
  const q = players.get(m.name)
  if (!q || q === p || !allowed(q) || distance(q.state, p.state) > TEAM.range) {
    p.notify('Partner musí byť do ' + TEAM.range + ' m, vo vozidle so 4×4 a lanom.')
    return true
  }
  if (p.invite?.by === q.name && now < p.invite.until) {
    p.invite = q.invite = null
    p.partner = q
    q.partner = p
    p.link = q.link = { length: Math.min(CFG.tow, distance(p.state, q.state) + 0.5) }
    p.link.length = Math.max(TEAM.min, p.link.length)
    for (const a of [p, q]) a.notify('Spojení • I / K nastaví dĺžku, X odpojí.')
  } else {
    q.invite = { by: p.name, until: now + TEAM.inviteSeconds * 1000 }
    q.notify(p.name + ' ponúka lano • potvrď cez T')
    p.notify('Čakám na potvrdenie partnera.')
  }
  return true
}
function bumper(a, b) {
  const s = a.state
  const proj = (b.state.x - s.x) * Math.sin(s.yaw) + (b.state.z - s.z) * Math.cos(s.yaw)
  const k = proj > 0 ? 2.12 : -2.12
  return {
    x: s.x + k * Math.sin(s.yaw),
    y: s.y + 0.72,
    z: s.z + k * Math.cos(s.yaw),
    side: k > 0 ? 'rear' : 'front',
  }
}
export function teamStep(p, players) {
  const others = []
  if (p.profile.collisions)
    for (const q of players.values())
      if (q !== p && q.profile.collisions && !q.busy && distance(q.state, p.state) < 20)
        others.push(q.state)
  const q = p.partner
  if (!q) return { others }
  if (distance(p.state, q.state) > TEAM.breakRange) {
    detach(p)
    return { others }
  }
  const link = p.link
  link.length = Math.min(
    TEAM.max,
    Math.max(TEAM.min, link.length + ((+!!p.keys.pay - !!p.keys.reel) * TEAM.rate) / CFG.step)
  )
  const own = bumper(p, q),
    other = bumper(q, p)
  return { others, tether: { ...other, side: own.side, length: Math.max(0.5, link.length - 4.24) } }
}
export function publicData(p) {
  const data = { ...p.data(), weather: p.weather, crack: p.crack }
  delete data.drops
  if (p.partner) {
    const q = p.partner
    data.tow = { name: q.name, from: bumper(p, q), to: bumper(q, p), length: p.link.length }
  }
  return data
}
export function broadcast(players, now, broken = []) {
  for (const p of players.values()) {
    if (p.invite && p.invite.until <= now) p.invite = null
    const survey = surveyFor(p)
    if (survey !== undefined) p.send({ survey })
  }
  const all = Array.from(players.values(), publicData)
  for (const p of players.values()) {
    // Outside the pass, even a spectator recording network snapshots should
    // not receive a trace of another crew's ascent.
    const nearby = all.filter(
      (d) => d.name === p.name || players.get(d.name).sector == null || distance(d.s, p.pos) < 540
    )
    p.send({
      broken: p.sector == null ? [] : broken,
      players: nearby.map((d) =>
        d.name === p.name
          ? {
              ...d,
              sunTime: (now / 1000) % 10800,
              inPass: p.sector != null,
              elapsed: p.run ? now - p.run.start : 0,
              bag: p.profile.bag,
              drops: p.profile.drops,
              invite: p.invite,
              warning: p.warning,
            }
          : d
      ),
    })
  }
}
