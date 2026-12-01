// Where people can walk in a room, and the way from one place to another. The room's fixed
// colliders are sampled on a 0.4 m grid: a cell is floor if something solid is under it and there
// is room above it for a body. A column can have more than one floor (a gallery over a lobby,
// a terrace over a street). Steps up to a stair's rise join cells; anything taller is a wall. Paths
// are A* across the cells, then pulled straight wherever a straight line stays on floor.
// Built once per room layout, the first time someone needs a path. People and fixed furniture
// aren't part of it: whoever asks marks them out for that one search.
import RAPIER from '@dimforge/rapier3d-compat'
import type { Piece, Room, V3 } from './room.ts'

export const CELL = 0.4
const CLEAR = 0.3 // How far round a cell's middle must be clear: a body's width.
const STEP = 0.36 // How far up or down one cell to the next can go: a stair, not a ledge.
const BODY = [0.3, 1.25] // The heights above the floor a body fills.

export type Nav = {
  w: number // Columns across (x).
  d: number // Columns deep (z).
  first: Int32Array // Per column: its first node; a column's nodes are together.
  count: Uint8Array // Per column: how many floors it has.
  y: Float32Array // Per node: its floor's height.
  col: Int32Array // Per node: its column.
  n: number
}
export type Path = { points: V3[]; reached: boolean; length: number }

const cache = new Map<string, Nav>()

export function navFor(room: Room, shapeOf: (p: Piece) => RAPIER.ColliderDesc): Nav {
  const key = `${room.key}:${room.layout ?? ''}`
  let nav = cache.get(key)
  if (!nav) cache.set(key, (nav = build(room, shapeOf)))
  return nav
}

function build(room: Room, shapeOf: (p: Piece) => RAPIER.ColliderDesc): Nav {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  for (const p of room.pieces) world.createCollider(shapeOf(p), fixed)
  world.step()
  const IDENT = { x: 0, y: 0, z: 0, w: 1 }
  const body = new RAPIER.Cylinder((BODY[1] - BODY[0]) / 2, CLEAR)
  const w = Math.ceil(room.size.w / CELL),
    d = Math.ceil(room.size.d / CELL)
  const first = new Int32Array(w * d),
    count = new Uint8Array(w * d)
  const ys: number[] = [],
    cols: number[] = []
  for (let j = 0; j < d; j++)
    for (let i = 0; i < w; i++) {
      const c = j * w + i
      const x = (i + 0.5) * CELL,
        z = (j + 0.5) * CELL
      first[c] = ys.length
      let y = room.size.h + 2
      for (let k = 0; k < 12; k++) {
        const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 60, true)
        if (!hit) break
        y -= hit.timeOfImpact
        if (y > -3 && !world.intersectionWithShape({ x, y: y + (BODY[0] + BODY[1]) / 2, z }, IDENT, body)) {
          ys.push(y)
          cols.push(c)
        }
        const out = world.castRay(new RAPIER.Ray({ x, y: y - 1e-3, z }, { x: 0, y: -1, z: 0 }), 60, false)
        if (!out) break
        y -= 2e-3 + out.timeOfImpact
      }
      count[c] = ys.length - first[c]
    }
  world.free()
  return { w, d, first, count, y: Float32Array.from(ys), col: Int32Array.from(cols), n: ys.length }
}

const colOf = (nav: Nav, x: number, z: number) => {
  const i = Math.floor(x / CELL),
    j = Math.floor(z / CELL)
  return i < 0 || j < 0 || i >= nav.w || j >= nav.d ? -1 : j * nav.w + i
}
export const nodePos = (nav: Nav, u: number): V3 => {
  const c = nav.col[u]
  return { x: ((c % nav.w) + 0.5) * CELL, y: nav.y[u], z: (Math.floor(c / nav.w) + 0.5) * CELL }
}

// The floor in this column nearest these feet, or -1.
function onColumn(nav: Nav, c: number, y: number, tol: number) {
  if (c < 0) return -1
  let best = -1,
    bd = tol
  for (let u = nav.first[c]; u < nav.first[c] + nav.count[c]; u++) {
    const dy = Math.abs(nav.y[u] - y)
    if (dy <= bd) {
      best = u
      bd = dy
    }
  }
  return best
}

// The cell someone standing here is on: their own, or the nearest one round it (they may be
// pressed against a wall, closer to it than a cell's clearance).
export function nodeAt(nav: Nav, p: V3, blocked?: Uint8Array): number {
  const c = colOf(nav, p.x, p.z)
  const own = onColumn(nav, c, p.y, 0.7)
  if (own >= 0 && !blocked?.[own]) return own
  const i0 = Math.floor(p.x / CELL),
    j0 = Math.floor(p.z / CELL)
  let best = -1,
    bd = Infinity
  for (let r = 1; r <= 3 && best < 0; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
        const i = i0 + di,
          j = j0 + dj
        if (i < 0 || j < 0 || i >= nav.w || j >= nav.d) continue
        const u = onColumn(nav, j * nav.w + i, p.y, 0.7)
        if (u < 0 || blocked?.[u]) continue
        const q = nodePos(nav, u)
        const dd = Math.hypot(q.x - p.x, q.z - p.z)
        if (dd < bd) {
          best = u
          bd = dd
        }
      }
  return best
}

// Mark out the cells a person or a fixed thing stands on, for one search.
export function blockDisc(nav: Nav, blocked: Uint8Array, at: V3, r: number) {
  const i0 = Math.floor((at.x - r) / CELL),
    i1 = Math.floor((at.x + r) / CELL),
    j0 = Math.floor((at.z - r) / CELL),
    j1 = Math.floor((at.z + r) / CELL)
  for (let j = Math.max(0, j0); j <= Math.min(nav.d - 1, j1); j++)
    for (let i = Math.max(0, i0); i <= Math.min(nav.w - 1, i1); i++) {
      const cx = (i + 0.5) * CELL,
        cz = (j + 0.5) * CELL
      if (Math.hypot(cx - at.x, cz - at.z) > r) continue
      const c = j * nav.w + i
      for (let u = nav.first[c]; u < nav.first[c] + nav.count[c]; u++) if (Math.abs(nav.y[u] - at.y) < 1.2) blocked[u] = 1
    }
}

// Whether someone could walk straight from a to b: floor all the way, no step too tall, nothing marked out.
export function straight(nav: Nav, a: V3, b: V3, blocked?: Uint8Array): boolean {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const steps = Math.max(1, Math.ceil(len / (CELL * 0.5)))
  let y = a.y
  for (let s = 1; s <= steps; s++) {
    const k = s / steps
    const u = onColumn(nav, colOf(nav, a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k), y, STEP)
    if (u < 0 || blocked?.[u]) return false
    y = nav.y[u]
  }
  return Math.abs(y - b.y) <= STEP * 1.5 // And it ends where b is, not under it.
}

// A* from one place to another. If the goal can't be reached (up on a ledge, across a gap), the
// way to the nearest place that can. null: nowhere to start from.
export function findPath(nav: Nav, from: V3, to: V3, blocked?: Uint8Array, budget = 5000): Path | null {
  const start = nodeAt(nav, from, blocked) >= 0 ? nodeAt(nav, from, blocked) : nodeAt(nav, from)
  if (start < 0) return null
  const goal = nodeAt(nav, to, blocked)
  const goalPos = goal >= 0 ? nodePos(nav, goal) : to
  const { g, came, shut, heap } = scratchFor(nav.n)
  const h = (u: number) => {
    const p = nodePos(nav, u)
    return Math.hypot(p.x - goalPos.x, p.z - goalPos.z)
  }
  g[start] = 0
  heap.push(start, h(start))
  let best = start,
    bestH = h(start),
    expanded = 0
  while (heap.size && expanded++ < budget) {
    const u = heap.pop()
    if (shut[u]) continue
    shut[u] = 1
    const hu = h(u)
    if (hu < bestH) {
      best = u
      bestH = hu
    }
    if (u === goal) break
    const c = nav.col[u],
      ci = c % nav.w,
      cj = Math.floor(c / nav.w)
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const i = ci + di,
          j = cj + dj
        if (i < 0 || j < 0 || i >= nav.w || j >= nav.d) continue
        const v = onColumn(nav, j * nav.w + i, nav.y[u], STEP)
        if (v < 0 || shut[v] || (blocked?.[v] && v !== goal)) continue
        // No cutting a corner round a wall.
        if (di && dj && (onColumn(nav, cj * nav.w + i, nav.y[u], STEP) < 0 || onColumn(nav, j * nav.w + ci, nav.y[u], STEP) < 0)) continue
        const cost = g[u] + (di && dj ? Math.SQRT2 : 1) * CELL + Math.abs(nav.y[v] - nav.y[u])
        if (cost < g[v]) {
          g[v] = cost
          came[v] = u
          heap.push(v, cost + h(v))
        }
      }
  }
  const end = shut[goal] ? goal : best
  const cells: number[] = []
  for (let u = end; u >= 0 && u !== start; u = came[u]) cells.push(u)
  cells.reverse()
  // Pull it straight: from each point, on to the furthest one a straight walk reaches.
  const raw = cells.map((u) => nodePos(nav, u))
  const points: V3[] = []
  let at: V3 = { ...from },
    i = 0
  while (i < raw.length) {
    let j = raw.length - 1
    while (j > i && !straight(nav, at, raw[j], blocked)) j--
    points.push(raw[j])
    at = raw[j]
    i = j + 1
  }
  let length = 0,
    prev = from
  for (const p of points) {
    length += Math.hypot(p.x - prev.x, p.z - prev.z)
    prev = p
  }
  return { points, reached: end === goal, length }
}

// One search's working space, kept between searches so finding a way makes no garbage.
let scratch: { g: Float32Array; came: Int32Array; shut: Uint8Array; heap: Heap } | null = null
function scratchFor(n: number) {
  if (!scratch || scratch.g.length < n) scratch = { g: new Float32Array(n), came: new Int32Array(n), shut: new Uint8Array(n), heap: new Heap(n) }
  const s = scratch
  s.g.fill(Infinity, 0, n)
  s.came.fill(-1, 0, n)
  s.shut.fill(0, 0, n)
  s.heap.size = 0
  return s
}

// A binary heap of node indices by priority.
class Heap {
  private ids: Int32Array
  private keys: Float32Array
  size = 0
  constructor(cap: number) {
    this.ids = new Int32Array(Math.max(16, cap * 4))
    this.keys = new Float32Array(Math.max(16, cap * 4))
  }
  push(id: number, key: number) {
    if (this.size >= this.ids.length) {
      const ids = new Int32Array(this.ids.length * 2),
        keys = new Float32Array(this.keys.length * 2)
      ids.set(this.ids)
      keys.set(this.keys)
      this.ids = ids
      this.keys = keys
    }
    let i = this.size++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.keys[p] <= key) break
      this.ids[i] = this.ids[p]
      this.keys[i] = this.keys[p]
      i = p
    }
    this.ids[i] = id
    this.keys[i] = key
  }
  pop(): number {
    const top = this.ids[0]
    const id = this.ids[--this.size],
      key = this.keys[this.size]
    let i = 0
    for (;;) {
      const l = 2 * i + 1
      if (l >= this.size) break
      const r = l + 1
      const c = r < this.size && this.keys[r] < this.keys[l] ? r : l
      if (this.keys[c] >= key) break
      this.ids[i] = this.ids[c]
      this.keys[i] = this.keys[c]
      i = c
    }
    this.ids[i] = id
    this.keys[i] = key
    return top
  }
}
