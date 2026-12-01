// How the foes get about and pick their moments: paths round walls, furniture and people
// (src/set/nav.ts), vantage points, taking turns, giving up. See docs/combat.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { findPath, navFor } from '../src/set/nav.ts'
import { foePlace, room } from '../src/set/maps.ts'
import { uhhHouse, LOFT_TOP, type Room, type V3 } from '../src/set/room.ts'
import { DT, initPhysics, noInput, pieceShape, Sim, type Input } from '../src/set/sim.ts'

await initPhysics()

const run = (sim: Sim, seconds: number, input: Partial<Input> = {}, until?: () => boolean) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    sim.step({ ...noInput(), ...input })
    sim.drain()
    if (until?.()) return true
  }
  return false
}
function arena(key: string, foes: [string, 'eye' | 'hand', V3, { x: number; z: number }][], props = true): Room {
  const r = room(key)
  return { ...r, props: props ? r.props : [], npcs: [...r.npcs.filter((n) => n.kind !== 'foe'), ...foes.map(([id, f, at, facing]) => foePlace(id, f, at, facing))] }
}

test('the walkable grid finds a way round walls, and says when there is none', () => {
  const nav = navFor(room('supply'), pieceShape)
  // From the vestibule to the pouf in the back room: round the wall, not through it.
  const p = findPath(nav, { x: 10.9, y: 0, z: 7.1 }, { x: 11, y: 0, z: 3.2 })!
  assert.ok(p.reached && p.points.length >= 2, `round the wall (${p.points.length} legs)`)
  assert.ok(p.length > Math.hypot(0.1, 3.9) + 0.3, 'longer than the straight line through the wall')
  // Up on the Uhh's high shelf, there's no way: the nearest place, and it says so.
  const shelf = findPath(navFor(uhhHouse, pieceShape), { x: 7, y: 0, z: 5 }, { x: 12.6, y: LOFT_TOP, z: 0.8 })!
  assert.equal(shelf.reached, false)
})

test("a Hand goes round a resident who's in its way, instead of pushing into them", () => {
  // In the bar, the regular stands between the Hand and Fish.
  const r = arena('bar', [['t:hand', 'hand', { x: 2.0, y: 0, z: 5.7 }, { x: 1, z: 0 }]], false)
  const sim = new Sim(r, { at: { x: 7.4, y: 0, z: 5.7 } })
  run(sim, 0.2)
  sim.debugAlert('t:hand')
  const hand = sim.npcs.get('t:hand')!
  const reg = sim.npcs.get('bar:spiders')!
  assert.ok(Math.abs(reg.pos.z - 5.7) < 0.2 && reg.pos.x > 2.5 && reg.pos.x < 7, 'the regular is in the way')
  const got = run(sim, 6, {}, () => hand.state === 'windup' && hand.move?.kind === 'venom')
  assert.ok(got, `it reached Fish and went for him (stuck at ${hand.pos.x.toFixed(2)},${hand.pos.z.toFixed(2)})`)
  assert.ok(Math.hypot(reg.pos.x - 4.6, reg.pos.z - 5.7) < 0.3, "and didn't shove the regular out of the way")
})

test('a Hand fetches what it can walk to, even round a wall', () => {
  // The supply rooms: Fish in the vestibule, the Hand by the door to the back room.
  const sim = new Sim(arena('supply', [['t:hand', 'hand', { x: 10.9, y: 0, z: 7.1 }, { x: 0, z: -1 }]]), { at: { x: 14.0, y: 0, z: 8.6 } })
  run(sim, 0.2)
  sim.debugAlert('t:hand')
  const hand = sim.npcs.get('t:hand')!
  assert.ok(run(sim, 8, {}, () => !!hand.holding), `it picked something up (it was after ${hand.goal})`)
})

test("an Eye that can't see Fish goes round to where it can, and glares", () => {
  // The pool: the Eye north of the tank, Fish south of it.
  const sim = new Sim(arena('pool', [['t:eye', 'eye', { x: 7, y: 0, z: 0.9 }, { x: 0, z: 1 }]], false), { at: { x: 7, y: 0, z: 8.3 } })
  run(sim, 0.2)
  sim.debugAlert('t:eye')
  const eye = sim.npcs.get('t:eye')!
  assert.ok(run(sim, 8, {}, () => eye.move?.kind === 'glare'), `it found a view (got to ${eye.pos.x.toFixed(2)},${eye.pos.z.toFixed(2)})`)
})

test('foes take turns: never more than two wind-ups at once', () => {
  const ring: [string, 'eye' | 'hand', V3, { x: number; z: number }][] = [
    ['t:a', 'hand', { x: 5.6, y: 0, z: 8.3 }, { x: 1, z: 0 }],
    ['t:b', 'hand', { x: 8.4, y: 0, z: 8.3 }, { x: -1, z: 0 }],
    ['t:c', 'hand', { x: 7, y: 0, z: 9.5 }, { x: 0, z: -1 }],
    ['t:d', 'eye', { x: 2.5, y: 0, z: 8.3 }, { x: 1, z: 0 }],
  ]
  const sim = new Sim(arena('pool', ring, false), { at: { x: 7, y: 0, z: 8.3 } })
  for (const [id] of ring) sim.npcs.get(id)!.hp = 9999
  let most = 0
  for (let i = 0; i < 8 / DT; i++) {
    sim.step(noInput())
    sim.drain()
    sim.fish.hp = 544 // He has to stay up for the whole of it.
    most = Math.max(most, [...sim.npcs.values()].filter((n) => n.state === 'windup').length)
  }
  assert.ok(most >= 1 && most <= 2, `at most two at once (${most})`)
})

test('out of sight and out of reach long enough, a foe gives up and walks back to where it waits', () => {
  const sim = new Sim(uhhHouse, { at: { x: 12.6, y: LOFT_TOP, z: 0.8 } })
  run(sim, 0.2)
  sim.debugAlert('uhh')
  const uhh = sim.npcs.get('uhh')!
  assert.ok(run(sim, 12, {}, () => !uhh.hostile), 'it gives up on him')
  assert.ok(run(sim, 8, {}, () => !uhh.homeward), 'and goes home')
  assert.ok(Math.hypot(uhh.pos.x - uhh.place.at.x, uhh.pos.z - uhh.place.at.z) < 0.4)
})

test("a Hand's throw leads Fish a little when he's walking", () => {
  const sim = new Sim(arena('bar', [['t:hand', 'hand', { x: 3.0, y: 0, z: 6.6 }, { x: 1, z: 0 }]]), { at: { x: 7.5, y: 0, z: 4.6 } })
  run(sim, 0.2)
  sim.debugAlert('t:hand')
  const hand = sim.npcs.get('t:hand')!
  // Fish strolls south, across its line, the whole time.
  const thrown = run(sim, 10, { mz: 0.25 }, () => hand.move?.kind === 'fling' && hand.state === 'windup')
  assert.ok(thrown, 'it threw something')
  const m = hand.move!
  const f = sim.fish.pos
  const straightAt = Math.atan2(f.z - hand.pos.z, f.x - hand.pos.x)
  const aimed = Math.atan2(m.dir!.z, m.dir!.x)
  assert.ok(aimed > straightAt + 0.03, `aimed ahead of him, south (${aimed.toFixed(3)} vs ${straightAt.toFixed(3)})`)
})

test("a Hand won't throw through somebody: it moves round for a clear shot", () => {
  // The regular stands between the Hand and Fish.
  const sim = new Sim(arena('bar', [['t:hand', 'hand', { x: 1.6, y: 0, z: 5.7 }, { x: 1, z: 0 }]]), { at: { x: 7.4, y: 0, z: 5.7 } })
  run(sim, 0.2)
  sim.debugAlert('t:hand')
  const hand = sim.npcs.get('t:hand')!
  const reg = sim.npcs.get('bar:spiders')!
  let throws = 0
  for (let i = 0; i < 12 / DT; i++) {
    sim.step(noInput())
    sim.drain()
    sim.fish.hp = 544
    if (hand.state === 'windup' && hand.move?.kind === 'fling' && hand.move.t < DT * 1.5) {
      throws++
      assert.notEqual(sim.foeAim?.end, 'npc', 'nobody in the way of the throw it chose')
    }
  }
  assert.ok(throws >= 1, 'it did throw')
  assert.equal(reg.hurtAt, -9, 'and never hit the regular')
})
