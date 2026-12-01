// Where the physics says Fish can stand, room by room, on a 25 cm grid: every solid top under
// each point and the piece it belongs to. Writes tools/blender/out/audit-solid.json for drawn.py.
// node tools/audit/solid.ts [room ...]
import RAPIER from '@dimforge/rapier3d-compat'
import { writeFileSync } from 'node:fs'
import { room } from '../../src/set/maps.ts'
import { initPhysics, pieceShape } from '../../src/set/sim.ts'
import { reachable } from './escape.ts'
await initPhysics()
const commute = ['fishland', 'fishland2', 'fishland3', 'fishland4', 'home', 'house1', 'house2', 'house3', 'house4', 'house5', 'house6', 'house7', 'house8', 'elevator', 'faceroom']
const tower = ['lobby', 'bar', 'diner', 'lounge', 'pool', 'lostproperty', 'laundry', 'corridor', 'songwriter', 'nightclerk', 'porch', 'doublebooking', 'insomniac']
const business = ['hallway', 'officelobby', 'office', 'records', 'accounts', 'supply']
const keys = process.argv.slice(2).length ? process.argv.slice(2) : [...commute, ...tower, ...business]
// The atrium's galleries are storeys up; everywhere else Fish stays within a jump of the floor.
const REACH: Record<string, number> = { lobby: 14.2 }
const out: Record<string, unknown> = {}
for (const key of keys) {
  const r = room(key)
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  const ids = new Map<number, string>()
  for (const p of r.pieces) ids.set(world.createCollider(pieceShape(p), body).handle, p.id)
  world.step()
  // Each cell: its solid tops, each with the headroom over it (to the underside of whatever is
  // above: under 1 m, Fish can't stand there), and whether Fish can walk to it from a door.
  const cells: [number, number, [number, string, number][], number][] = []
  const S = 0.25
  const walk = new Set(reachable(r).map((p) => `${Math.floor(p.x / S)},${Math.floor(p.z / S)}`))
  for (let x = S / 2; x < r.size.w; x += S)
    for (let z = S / 2; z < r.size.d; z += S) {
      const tops: [number, string, number][] = []
      let y = Math.max(12, r.size.h + 2)
      let above = 99
      for (let i = 0; i < 10; i++) {
        const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 40, true)
        if (!hit) break
        if (hit.timeOfImpact > 1e-4) { y -= hit.timeOfImpact; tops.push([+y.toFixed(3), ids.get(hit.collider.handle) ?? '', +Math.min(99, above - y).toFixed(2)]); y -= 1e-3 }
        const exit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 40, false)
        if (!exit) break
        y -= exit.timeOfImpact + 1e-3
        above = y
      }
      cells.push([+x.toFixed(3), +z.toFixed(3), tops, walk.has(`${Math.floor(x / S)},${Math.floor(z / S)}`) ? 1 : 0])
    }
  out[key] = { model: r.model, w: r.size.w, d: r.size.d, top: Math.max(15, r.size.h + 6), reach: REACH[key] ?? 3.4, cells }
}
writeFileSync(new URL('../blender/out/audit-solid.json', import.meta.url), JSON.stringify(out))
console.log('ok')
