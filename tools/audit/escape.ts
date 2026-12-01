// Can Fish get out of a room? From spots all over the floor he can walk to from its doors, he runs
// and jumps toward every side; any run that ends below the floor or outside the room is a hole in
// its walls (or a pit he can jump into on purpose).
// node --experimental-strip-types tools/audit/escape.ts [room ...]
import RAPIER from '@dimforge/rapier3d-compat'
import { room } from '../../src/set/maps.ts'
import { DT, initPhysics, noInput, pieceShape, Sim } from '../../src/set/sim.ts'
import type { Room } from '../../src/set/room.ts'
await initPhysics()

type P = { x: number; y: number; z: number }
export type Escape = { from: P; dir: [number, number]; to: P }

/** Floor Fish can walk to from where he comes in, on a 25 cm grid (no jumping). */
export function reachable(r: Room): P[] {
  const S = 0.25, R = 0.3, STEP = 0.26
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  for (const p of r.pieces) world.createCollider(pieceShape(p), body)
  world.step()
  const IDENT = { x: 0, y: 0, z: 0, w: 1 }
  const blocked = (x: number, z: number, y0: number, y1: number) => !!world.intersectionWithShape({ x, y: (y0 + y1) / 2, z }, IDENT, new RAPIER.Cylinder((y1 - y0) / 2, R))
  const W = Math.ceil(r.size.w / S), D = Math.ceil(r.size.d / S)
  const floors: number[][] = []
  for (let j = 0; j < D; j++)
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5) * S, z = (j + 0.5) * S
      const tops: number[] = []
      let y = r.size.h + 2
      for (let k = 0; k < 16; k++) {
        const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 60, true)
        if (!hit) break
        y -= hit.timeOfImpact
        if (y > -3 && !blocked(x, z, y + STEP, y + 1.4)) tops.push(y)
        const exit = world.castRay(new RAPIER.Ray({ x, y: y - 1e-3, z }, { x: 0, y: -1, z: 0 }), 60, false)
        if (!exit) break
        y -= 1e-3 + exit.timeOfImpact + 1e-3
      }
      floors.push(tops)
    }
  world.free()
  const key = (i: number, j: number, k: number) => `${i},${j},${k}`
  const seen = new Set<string>()
  const q: [number, number, number][] = []
  for (const a of [r.fishStart, ...Object.values(r.entrances ?? {}).map((e) => e.at)]) {
    const i = Math.floor(a.x / S), j = Math.floor(a.z / S)
    const k = (floors[j * W + i] ?? []).findIndex((t) => Math.abs(t - (a.y ?? 0)) < 0.4)
    if (k >= 0 && !seen.has(key(i, j, k))) seen.add(key(i, j, k)), q.push([i, j, k])
  }
  const out: P[] = []
  while (q.length) {
    const [i, j, k] = q.shift()!
    const y = floors[j * W + i][k]
    out.push({ x: (i + 0.5) * S, y, z: (j + 0.5) * S })
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj
      if (ni < 0 || nj < 0 || ni >= W || nj >= D) continue
      floors[nj * W + ni].forEach((t, nk) => {
        if (Math.abs(t - y) > STEP || seen.has(key(ni, nj, nk))) return
        seen.add(key(ni, nj, nk))
        q.push([ni, nj, nk])
      })
    }
  }
  return out
}

/** Every way out found, running and jumping toward eight directions from spots every `stride` m. */
export function escapes(key: string, stride = 0.75, seconds = 1.6): Escape[] {
  const r = room(key)
  const floor = Math.min(0, ...r.pieces.filter((p) => p.structural && p.max.y <= 0.05 && p.max.y > -1).map((p) => p.max.y))
  const every = Math.max(1, Math.round(stride / 0.25))
  const from = reachable(r).filter((p) => Math.floor(p.x / 0.25) % every === every >> 1 && Math.floor(p.z / 0.25) % every === every >> 1)
  const found: Escape[] = []
  for (const at of from) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      const dir: [number, number] = [Math.cos(a), Math.sin(a)]
      const sim = new Sim(r, { at: { ...at, y: at.y + 0.02 }, facing: { x: dir[0], z: dir[1] } })
      let out = false
      for (let i = 0; i < seconds / DT && !out; i++) {
        sim.step({ ...noInput(), mx: dir[0], mz: dir[1], pace: 'run', jump: i % 40 === 5, jumpHeld: true })
        const evs = sim.drain()
        if (evs.some((e) => e.t === 'door')) break // through a door: that's the way out
        const p = sim.fish.pos
        out = evs.some((e) => e.t === 'pop' && e.text === 'whoops') || p.y < floor - 0.8 || p.x < -0.2 || p.z < -0.2 || p.x > r.size.w + 0.2 || p.z > r.size.d + 0.2
      }
      if (out) found.push({ from: at, dir, to: { ...sim.fish.pos } })
    }
  }
  return found
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const key of process.argv.slice(2)) {
    const found = escapes(key)
    console.log(`== ${key}: ${found.length} ways out`)
    const seen = new Set<string>() // one line per place, not per direction
    for (const e of found) {
      const tag = `${Math.round(e.to.x)},${Math.round(e.to.z)}`
      if (seen.has(tag)) continue
      seen.add(tag)
      const f = (n: number) => n.toFixed(1)
      console.log(`  from (${f(e.from.x)}, ${f(e.from.y)}, ${f(e.from.z)}) heading (${f(e.dir[0])}, ${f(e.dir[1])}) -> (${f(e.to.x)}, ${f(e.to.y)}, ${f(e.to.z)})`)
    }
  }
}
