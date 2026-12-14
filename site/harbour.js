// The harbour: a crane carries a request from the quay to the server's ship and brings the answer back.
// Everything is drawn from one number, `s`: 1 the request waits, 2 it is on the ship, 3 the answer is back, 4 the stack is up.
import { renderer, camera, project, RIBBED, WATER, FLAT } from './gl.js'

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const ORANGE = hex('#cc430c'), INK = hex('#2b2a27'), PAPER = hex('#f6f3ec'), QUAY = hex('#d3ccbc'), KERB = hex('#f0a93a')
const GET = hex('#1b6ba5'), PUT = hex('#6c479c'), PATCH = hex('#a87110'), DELETE = hex('#b5252d'), GOOD = hex('#1f7a44'), AMBER = hex('#f2b33d'), FOAM = hex('#db6430'), SMOKE = hex('#4a4842')
const L = 6, TALL = 2.6, DEEP = 2.5 // a container
const HOME = -6.6, SHIP = 9, BARGE = 19.5, YARD = -19, DECK = -0.7, LOW = -1.3, SEA = -2.4
const BEAM = 12.4, HIGH = 8.4 // the boom, and how high the hook travels
const TILE = { request: 0, db: 4, api: 6, ring: 8, ship: 9, barge: 10, others: 11 }

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const mix = (a, b, t) => a + (b - a) * t
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t))
const smooth = (t) => t * t * (3 - 2 * t)
const part = (s, a, b) => smooth(clamp((s - a) / (b - a)))
/** A value that follows [time, value] pairs, easing between them. */
const track = (s, keys) => { let v = keys[0][1]; for (let i = 1; i < keys.length; i++) if (s > keys[i - 1][0]) v = mix(keys[i - 1][1], keys[i][1], part(s, keys[i - 1][0], keys[i][0])); return v }

const OVER = { home: TALL, ship: DECK + TALL, barge: LOW + 2 * TALL, barge1: LOW + TALL, yard: TALL, yard2: 2 * TALL }
const TROLLEY = [[1, HOME], [1.7, HOME], [1.88, SHIP], [2.34, SHIP], [2.62, HOME], [2.98, HOME], [3.13, BARGE], [3.24, BARGE], [3.44, YARD], [3.56, YARD], [3.71, BARGE], [3.79, BARGE], [3.93, YARD]]
const HOOK = [[1, HIGH], [1.2, OVER.home], [1.6, OVER.home], [1.73, HIGH], [1.86, HIGH], [2, OVER.ship], [2.22, OVER.ship], [2.37, HIGH], [2.6, HIGH], [2.78, OVER.home], [2.83, OVER.home], [2.98, HIGH],
  [3.11, HIGH], [3.16, OVER.barge], [3.19, OVER.barge], [3.26, HIGH], [3.42, HIGH], [3.49, OVER.yard], [3.52, OVER.yard], [3.58, HIGH], [3.69, HIGH], [3.75, OVER.barge1], [3.77, OVER.barge1], [3.82, HIGH], [3.91, HIGH], [3.97, OVER.yard2]]

/** Where everything is at `s`. */
function moment(s) {
  const x = track(s, TROLLEY), hook = track(s, HOOK), held = [x, hook - TALL]
  const between = (a, b) => s > a && s < b
  const request = between(1.6, 2) || between(2.22, 2.78) ? held : s >= 2 && s <= 2.22 ? [SHIP, DECK] : [HOME, 0]
  const db = between(3.19, 3.49) ? held : s >= 3.49 ? [YARD, 0] : [BARGE, LOW + TALL]
  const api = between(3.77, 3.97) ? held : s >= 3.97 ? [YARD, TALL] : [BARGE, LOW]
  return {
    x, hook, request, db, api,
    tile: part(s, 1.44, 1.58) + part(s, 2.04, 2.2) + part(s, 2.46, 2.64), green: part(s, 2.04, 2.2),
    door: part(s, 1.06, 1.2) - part(s, 1.5, 1.66), key: part(s, 1.2, 1.44),
    dbReady: part(s, 3.5, 3.58), apiReady: part(s, 3.97, 4),
  }
}

function drawKey(g, x, y, z, size, roll) {
  const c = Math.cos(roll), n = Math.sin(roll), t = size * 0.17
  const bit = (u, v, w, h) => g.box(x + (u * c - v * n) * size, y + (u * n + v * c) * size, z, w * size, h * size, t, AMBER, { roll, kind: FLAT })
  bit(0.28, -0.06, 1, 0.14); bit(0.56, -0.3, 0.13, 0.26); bit(0.75, -0.26, 0.13, 0.22)
  bit(-0.5, 0.2, 0.62, 0.14); bit(-0.5, -0.32, 0.62, 0.14); bit(-0.74, -0.32, 0.14, 0.66); bit(-0.26, -0.32, 0.14, 0.66)
}

function drawStill(g) {
  g.box(0, SEA, 0, 160, 0.01, 160, ORANGE, { kind: WATER })
  g.box(-35, SEA, -2.5, 69, -SEA, 19, QUAY)
  g.box(-0.75, 0, -2.5, 0.5, 0.18, 19, KERB)
  for (const z of [-9, -4.6, 0, 5]) g.box(-1.5, 0, z + 1.6, 0.4, 0.5, 0.4, INK)
  for (const z of [4.3, -4.3]) g.box(-8, 0, z, 22, 0.07, 0.16, SMOKE)
  const stacks = [[-35.6, 0, PUT, 1], [-29, 0, GET, 0], [-29, TALL, PATCH, 2], [-22.4, 0, DELETE, 3], [-15.8, 0, GET, 0], [-15.8, TALL, PUT, 1], [-9.2, 0, PATCH, 2], [-9.2, TALL, GET, 0], [-9.2, 2 * TALL, DELETE, 3]]
  for (const [x, y, c, t] of stacks) g.box(x, y, -8.6, L, TALL, DEEP, c, { kind: RIBBED, tile: TILE.others + t })
  for (const [x, z, w] of [[4, 8, 3], [15, 11, 2], [27, 6, 3.4], [24, -9, 2.4], [11, -11, 3], [33, -3, 2], [1.5, 14, 1.6], [20, 15, 3]]) g.box(x, SEA + 0.02, z, w, 0.01, 0.13, FOAM, { kind: FLAT })
  // the crane
  for (const z of [4.3, -4.3]) {
    for (const x of [-14.4, -2.2]) { g.box(x, 0, z, 1.5, 0.5, 0.9, SMOKE); g.bar([x, 0.4, z], [x, BEAM, z], 0.55, INK) }
    g.bar([-14.4, 5.6, z], [-2.2, 5.6, z], 0.36, INK); g.bar([-14.4, 5.6, z], [-2.2, BEAM, z], 0.24, INK)
    g.bar([-2.2, BEAM, z], [-2.8, 17.6, z * 0.3], 0.4, INK)
  }
  for (const x of [-14.4, -2.2]) g.bar([x, BEAM + 0.1, -4.5], [x, BEAM + 0.1, 4.5], 0.6, INK)
  g.box(-2.8, 17.4, 0, 0.7, 0.5, 3.2, INK)
  for (const z of [1.15, -1.15]) {
    g.bar([-23, BEAM + 0.5, z], [22.5, BEAM + 0.5, z], 0.42, INK)
    g.bar([-2.8, 17.7, z], [21, BEAM + 0.7, z], 0.13, INK); g.bar([-2.8, 17.7, z], [9.5, BEAM + 0.7, z], 0.13, INK); g.bar([-2.8, 17.7, z], [-22, BEAM + 0.7, z], 0.13, INK)
  }
  for (let x = -22.4; x <= 22; x += 4.1) g.bar([x, BEAM + 0.5, -1.2], [x, BEAM + 0.5, 1.2], 0.26, INK)
  g.box(-15.8, BEAM + 0.7, 0, 3.6, 2, 2.5, PAPER); g.box(-15.8, BEAM + 2.7, 0, 3.9, 0.16, 2.8, INK)
  // the server's ship, and the registry's barge
  g.box(7.6, SEA, 0, 10.4, 0.55, 5, hex('#8d2b06')); g.box(7.6, SEA + 0.55, 0, 10.4, 1.15, 5, INK)
  g.box(7.6, DECK - 0.02, 0, 10.4, 0.03, 4.7, SMOKE)
  const turn = Math.PI / 4, bow = 5 / Math.SQRT2
  g.box(12.8, SEA, 0, bow, 0.55, bow, hex('#8d2b06'), { turn }); g.box(12.8, SEA + 0.55, 0, bow, 1.35, bow, INK, { turn })
  g.box(9.2, SEA + 0.6, 2.53, 4.3, 1.05, 0.03, INK, { tile: TILE.ship })
  g.box(4, DECK, 0, 2.1, 2.5, 3.9, PAPER); g.box(4, DECK + 2.5, 0, 2.5, 1.3, 4.5, PAPER); g.box(4, DECK + 2.95, 0, 2.54, 0.55, 4.54, INK); g.box(4, DECK + 3.8, 0, 2.7, 0.14, 4.7, INK)
  g.box(3.5, DECK + 3.9, -1, 0.7, 1.1, 0.9, KERB)
  g.box(BARGE, SEA, 0, 7.6, 1.1, 4.4, SMOKE); g.box(BARGE, SEA + 1.1 - 0.02, 0, 7.6, 0.03, 4.1, INK)
  g.box(BARGE, SEA + 0.08, 2.22, 3.9, 0.95, 0.03, SMOKE, { tile: TILE.barge })
}

const SAFE = [-11.5, 0, 0.5]
function drawMoving(g, m, fresh) {
  const { x, hook } = m
  g.box(x, BEAM - 0.15, 0, 2.2, 0.5, 2.9, KERB)
  for (const dx of [-0.85, 0.85]) for (const dz of [-0.75, 0.75]) g.bar([x + dx, hook + 0.5, dz], [x + dx, BEAM, dz], 0.07, INK)
  g.box(x, hook + 0.25, 0, 2.3, 0.35, 1.9, INK); g.box(x, hook + 0.04, 0, L, 0.24, 0.5, KERB)
  for (const dx of [-2.9, 2.9]) g.box(x + dx, hook, 0, 0.22, 0.26, DEEP, KERB)
  const tile = fresh > 0 ? mix(3, 0, Math.round(fresh)) : m.tile
  g.box(m.request[0], m.request[1], 0, L, TALL, DEEP, blend(PAPER, GOOD, fresh > 0 ? 1 - smooth(fresh) : m.green), { kind: RIBBED, tile })
  g.box(m.db[0], m.db[1], 0, L, TALL, DEEP, GET, { kind: RIBBED, tile: TILE.db + m.dbReady })
  g.box(m.api[0], m.api[1], 0, L, TALL, DEEP, PUT, { kind: RIBBED, tile: TILE.api + m.apiReady })
  // the keyring: a safe with the key inside; only a copy leaves it
  const [sx, , sz] = SAFE, w = 2.1, h = 2.5, d = 1.2, t = 0.14
  g.box(sx, 0, sz - d / 2, w, h, t, INK); g.box(sx, 0, sz, w, t, d, INK); g.box(sx, h - t, sz, w, t, d, INK)
  for (const e of [-1, 1]) g.box(sx + e * (w - t) / 2, 0, sz, t, h, d, INK)
  drawKey(g, sx + 0.05, 1.3, sz, 0.95, 0)
  const a = -m.door * 1.9, hinge = sx - w / 2
  g.box(hinge + (w / 2) * Math.cos(a), 0, sz + d / 2 + 0.07 - (w / 2) * Math.sin(a), w, h, t, SMOKE, { tile: TILE.ring, turn: a })
  if (m.key > 0.02 && m.key < 0.99) {
    const k = m.key
    drawKey(g, mix(sx, HOME - 0.6, k), mix(1.3, 1, k) + Math.sin(Math.PI * k) * 2.6, mix(sz + 0.9, DEEP / 2 + 0.2, k), 1.25 * (1 - part(k, 0.86, 1) * 0.9), -Math.PI * 2 * smooth(k))
  }
}

/** The lettering on containers, safe and hulls, painted once. */
function paint(width) {
  const c = document.createElement('canvas'), W = 1024, H = 448
  c.width = width * 2; c.height = Math.round((width * H) / W) * 8
  const p = c.getContext('2d')
  p.scale(c.width / (2 * W), c.height / (8 * H))
  const big = (size) => `800 ${size}px Archivo, sans-serif`, mono = (size) => `600 ${size}px "Geist Mono", monospace`
  const tile = (n, draw) => { p.save(); p.translate((n % 2) * W, Math.floor(n / 2) * H); p.beginPath(); p.rect(4, 4, W - 8, H - 8); p.clip(); p.textBaseline = 'alphabetic'; draw(); p.restore() }
  const text = (s, x, y, font, color) => { p.font = font; p.fillStyle = color; p.fillText(s, x, y); return x + p.measureText(s).width }
  const chip = (s, x, y, font, back, color) => { p.font = font; const w = p.measureText(s).width; p.fillStyle = back; p.fillRect(x - 12, y - 62, w + 24, 84); p.fillStyle = color; p.fillText(s, x, y); return x + w }
  const cargo = (n, head, color, rest, ink, value, back, fore) => tile(n, () => {
    const x = text(head, 70, 205, big(132), color); text(rest, x + 30, 205, big(132), ink)
    chip(value, text('Bearer ', 70, 350, mono(64), ink) + 8, 350, mono(64), back, fore)
  })
  cargo(0, 'POST', '#bd3f0e', '/orders', '#22211e', '{{token}}', '#f3cdb8', '#8f2d06')
  cargo(1, 'POST', '#bd3f0e', '/orders', '#22211e', 'demo-key-4471', '#f2b33d', '#22211e')
  cargo(2, '201', '#fff', 'Created', '#fff', 'demo-key-4471', '#f2b33d', '#22211e')
  cargo(3, '201', '#fff', 'Created', '#fff', 'token hidden', '#171614', '#fff')
  const service = (n, name, image, ready) => tile(n, () => {
    text(name, 70, 225, big(190), '#fff'); text(image, 70, 350, mono(58), '#fff')
    p.font = big(64); const word = ready ? 'ready' : 'waiting', w = p.measureText(word).width
    p.fillStyle = ready ? '#8fe0a8' : 'rgba(255,255,255,.2)'; p.fillRect(W - 70 - w - 48, 92, w + 48, 92); p.fillStyle = ready ? '#12331e' : '#fff'; p.fillText(word, W - 70 - w - 24, 160)
  })
  service(4, 'db', 'postgres:16-alpine', false); service(5, 'db', 'postgres:16-alpine', true)
  service(6, 'api', 'your-org/api:latest', false); service(7, 'api', 'your-org/api:latest', true)
  // the safe's door is upright, so its letters are painted narrow
  tile(8, () => { p.scale(1.95, 1); p.textAlign = 'center'; text('KEYRING', W / 3.9, 120, big(84), '#f6f3ec'); p.fillStyle = '#f2b33d'; p.beginPath(); p.arc(W / 3.9, 255, 42, 0, 7); p.fill(); p.fillRect(W / 3.9 - 15, 270, 30, 110) })
  tile(9, () => { p.textAlign = 'center'; p.scale(1, 1.75); text('api.example.com', W / 2, 156, big(104), '#fff') })
  tile(10, () => { p.textAlign = 'center'; p.scale(1, 1.75); text('registry', W / 2, 160, big(130), '#fff') })
  for (const [i, s] of ['GET', 'PUT', 'PATCH', 'DELETE'].entries()) tile(11 + i, () => text(s, 70, 225, big(170), 'rgba(255,255,255,.92)'))
  return c
}

const FOV = 0.42
const wide = () => innerWidth >= 1000
/** Where the camera looks at each stop: the corners of what must be in the picture, and the angle. */
const SHOTS = {
  hero: { box: [[-18, 23.4], [SEA, 18], [0, 2.4]], narrow: [[-14.5, 13.5], [SEA, 17.8], [0, 2]], yaw: 0.2, pitch: 0.16 },
  write: { box: [[-13, -3.2], [-0.3, 5.4], [1, 1.3]], yaw: -0.2, pitch: 0.15 },
  server: { box: [[1.5, 15], [SEA, 7.4], [0, 0]], yaw: 0.3, pitch: 0.17 },
  see: { box: [[-12.8, -3.2], [-0.3, 5], [1, 1.3]], yaw: 0.2, pitch: 0.14 },
  stack: { box: [[-22.8, -15.2], [-0.3, 7.4], [0, 1.3]], yaw: -0.24, pitch: 0.16 },
}
/** Moves back until the shot's corners land inside `room` (clip space x0 x1 y0 y1). */
function fit({ box, narrow, yaw, pitch }, room, aspect) {
  const [bx, by, bz] = wide() ? box : narrow ?? box, mid = (b) => (b[0] + b[1]) / 2
  const base = { target: [mid(bx), mid(by), mid(bz)], yaw, pitch, shift: [0, 0] }
  const corners = bx.flatMap((x) => by.flatMap((y) => bz.map((z) => [x, y, z])))
  const seen = (dist) => { const m = camera({ ...base, dist }, aspect, FOV), at = corners.map((c) => project(m, c)); return [0, 1].flatMap((i) => [Math.min(...at.map((p) => p[i])), Math.max(...at.map((p) => p[i]))]) }
  let near = 12, far = 220
  for (let i = 0; i < 24; i++) { const d = (near + far) / 2, [x0, x1, y0, y1] = seen(d); if (x1 - x0 <= room[1] - room[0] && y1 - y0 <= room[3] - room[2]) far = d; else near = d }
  const [x0, x1, y0, y1] = seen(far)
  return { ...base, dist: far, shift: [(room[0] + room[1] - x0 - x1) / 2, (room[2] + room[3] - y0 - y1) / 2] }
}
const between = (a, b, t) => ({ target: blend(a.target, b.target, t), yaw: mix(a.yaw, b.yaw, t), pitch: mix(a.pitch, b.pitch, t), dist: mix(a.dist, b.dist, t), shift: blend(a.shift, b.shift, t) })

const TRIP = 0.36, STACK = 0.14 // the crane's top speed, in `s` per second
const HOLD = 2.2

export async function start(trip) {
  const stage = trip.querySelector('.stage'), canvas = stage.querySelector('canvas')
  const g = renderer(canvas, { most: 190, bg: ORANGE, sun: [-0.42, 0.85, 0.34], middle: [1, 4, 0], reach: 31 })
  if (!g) return null
  await Promise.all(['800 100px Archivo', '600 60px "Geist Mono"'].map((f) => document.fonts.load(f))).catch(() => {}) // falls back to a system font
  g.letter(paint(wide() ? 1024 : 768))

  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const names = Object.keys(SHOTS), marks = names.map((n) => trip.querySelector(`[data-stop=${n}]`)), text = trip.querySelector('.pitch')
  let legs = [], poses = null, at = 0, s = 1, show = null, raf = 0, last = 0, visible = true, aspect = 1

  function progress() {
    const y = scrollY
    for (let i = 0; i < legs.length; i++) if (y < legs[i][1]) return i + smooth(clamp((y - legs[i][0]) / (legs[i][1] - legs[i][0])))
    return legs.length
  }
  function advance(goal, dt) {
    if (still.matches) { show = null; s = Math.max(1, Math.round(goal)); at = Math.round(goal); return false }
    at = Math.abs(goal - at) < 0.0005 ? goal : mix(at, goal, 1 - Math.exp(-dt * 8))
    let fresh = false
    if (show !== null && goal > 0.35) show = null
    if (show !== null) {
      // one whole trip, seen from the opening; then the next request stands ready
      if (s < 3) s = Math.min(3, s + dt * TRIP)
      else if ((show += dt) > HOLD + 0.7) { show = null; s = 1 }
      fresh = true
    } else {
      const to = Math.max(1, goal), top = (s >= 3 && to >= s ? STACK : TRIP) * (to < s ? 3 : 1) * dt
      s += clamp(to - s, -top, top)
    }
    return fresh || at !== goal || Math.abs(Math.max(1, goal) - s) > 1e-4
  }
  function frame(now) {
    raf = 0
    if (!poses) return
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now
    const moving = advance(progress(), dt), i = Math.min(Math.floor(at), names.length - 2)
    g.clear(); drawStill(g); drawMoving(g, moment(s), show !== null && s >= 3 ? clamp((show - HOLD) / 0.7) : 0)
    g.draw(camera(between(poses[i], poses[i + 1], at - i), aspect, FOV))
    if (moving) wake()
  }
  const wake = () => { if (!raf && visible) raf = requestAnimationFrame(frame) }

  function measure() {
    const W = canvas.clientWidth, H = canvas.clientHeight, box = trip.getBoundingClientRect(), words = text.getBoundingClientRect()
    if (!W || !H) return
    aspect = W / H
    // On a phone the stage begins below the text and scrolls with the page until it sticks; the browser does the moving.
    const from = wide() ? 0 : Math.round(words.bottom - box.top)
    stage.parentNode.style.top = `${from}px`
    const x = (px) => (px / W) * 2 - 1, y = (px) => 1 - (px / H) * 2
    const hero = marks[0].getBoundingClientRect(), floor = hero.bottom - box.top - from
    const rooms = names.map((name, i) => {
      if (!i) return wide() ? [x(30), x(W - 30), y(floor - 16), y(words.bottom - box.top + 14)] : [x(10), x(W - 10), y(floor - 18), y(16)]
      const card = marks[i].querySelector('.card').getBoundingClientRect(), stop = marks[i].getBoundingClientRect()
      if (!wide()) return [x(16), x(W - 16), y(Math.max(H * 0.3, H / 2 + card.top - stop.top - stop.height / 2 - 18)), y(22)]
      return [x(card.right - box.left + 50), x(W - 50), y(H - 70), y(60)]
    })
    poses = names.map((name, i) => fit(SHOTS[name], rooms[i], aspect))
    const pinned = box.top + scrollY + from
    const rest = marks.map((m, i) => { const r = m.getBoundingClientRect(); return i ? r.top + scrollY + r.height / 2 - H / 2 : 0 })
    legs = rest.slice(1).map((end, i) => { const d = end - rest[i], a = Math.max(rest[i] + d * 0.2, i ? 0 : Math.min(pinned, end - d * 0.4)); return [a, end - d * 0.2] })
    const dpr = Math.min(devicePixelRatio || 1, wide() ? 2 : 1.75), pw = Math.round(W * dpr), ph = Math.round(H * dpr)
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph }
    wake()
  }
  const sizes = new ResizeObserver(measure)
  sizes.observe(canvas); sizes.observe(trip)
  new IntersectionObserver((seen) => { visible = seen.at(-1).isIntersecting; last = performance.now(); wake() }).observe(stage)
  addEventListener('scroll', () => { if (progress() !== at) wake() }, { passive: true })
  still.addEventListener('change', wake)
  canvas.addEventListener('webglcontextlost', () => trip.classList.remove('on'))
  return { send() { if (still.matches) return; s = 1; show = 0; last = performance.now(); wake() } }
}
