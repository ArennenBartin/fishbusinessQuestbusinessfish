// The Moon Tower: the round atrium (the tower lobby), its galleries and stairs, the rooms off it,
// and the residents in them. See docs/tower-brief.md.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { room } from '../src/set/maps.ts'
import { turnAt, turnInput, type Room } from '../src/set/room.ts'
import { DT, FISH_SPEED, initPhysics, noInput, pieceShape, Sim, type Ev, type Input } from '../src/set/sim.ts'
import { escapes } from '../tools/audit/escape.ts'

await initPhysics()

const ROOMS = ['bar', 'diner', 'lounge', 'pool', 'lostproperty', 'laundry', 'corridor']
const GUESTS = ['songwriter', 'nightclerk', 'porch', 'doublebooking', 'insomniac']
const ALL = ['lobby', ...ROOMS, ...GUESTS]

function hold(sim: Sim, input: Partial<Input>, seconds: number): Ev[] {
  const out: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const first = i === 0
    sim.step({ ...noInput(), ...input, jump: first && !!input.jump, use: first && !!input.use, hit: first && !!input.hit, account: first && !!input.account })
    out.push(...sim.drain())
  }
  return out
}
const said = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'say' ? [e.line.text] : []))
const door = (evs: Ev[]) => evs.find((e) => e.t === 'door') as Extract<Ev, { t: 'door' }> | undefined

function centre(r: Room) {
  return r.camera.centre!
}
const radius = (r: Room, p: { x: number; z: number }) => Math.hypot(p.x - centre(r).x, p.z - centre(r).z)

test('a jump at an atrium resident lands back on the tiles with the camera shadow on the floor', () => {
  const r = room('lobby')
  const at = r.npcs.find(n => n.id === 'lobby:chandeliers')!.at
  const sim = new Sim(r, { at })
  hold(sim, {}, 0.3)
  let apex = at.y
  for (let i = 0; i < 60; i++) {
    sim.step({ ...noInput(), jump: i === 0, jumpHeld: true })
    const f = sim.fish
    apex = Math.max(apex, f.pos.y)
    assert.ok(Math.abs(f.shadowY - at.y) < 0.06, 'shadow stays on the tile under both characters')
    assert.ok(Math.hypot(f.pos.x - at.x, f.pos.z - at.z) < 0.04, 'no sideways ejection')
  }
  assert.ok(apex > at.y + 1.15 && apex < at.y + 1.45)
  assert.ok(sim.fish.grounded && Math.abs(sim.fish.pos.y - at.y) < 0.06)
})

test("the atrium's camera hangs in the middle and turns with Fish; holding right walks him round at the same distance", () => {
  const r = room('lobby')
  const c = centre(r)
  assert.ok(c, 'the lobby is a round room')
  // With Fish due south of the middle the camera looks south: half a turn from every other room's.
  assert.ok(Math.abs(turnAt(r, { x: c.x, z: c.z + 6 }) - Math.PI) < 1e-9)
  assert.ok(Math.abs(turnAt(r, { x: c.x, z: c.z - 6 })) < 1e-9, 'due north, it faces north like everywhere else')
  // Up on the stick walks him out toward the wall, whichever way he is from the middle.
  for (const a of [0, 1, 2.5, 4]) {
    const p = { x: c.x + Math.cos(a) * 6, z: c.z + Math.sin(a) * 6 }
    const m = turnInput(r, p, 0, -1, 0)
    assert.ok(Math.abs(m.mx - Math.cos(a)) < 1e-6 && Math.abs(m.mz - Math.sin(a)) < 1e-6, `up walks outward at angle ${a}`)
  }
  const sim = new Sim(r, { at: { x: c.x, y: 0, z: c.z - 6 } })
  hold(sim, {}, 0.3)
  const seconds = 4
  const a0 = Math.atan2(sim.fish.pos.z - c.z, sim.fish.pos.x - c.x)
  for (let i = 0; i < seconds / DT; i++) {
    const m = turnInput(r, sim.fish.pos, 1, 0, FISH_SPEED.walk)
    sim.step({ ...noInput(), ...m })
    sim.drain()
    const d = radius(r, sim.fish.pos)
    assert.ok(Math.abs(d - 6) < 0.25, `still 6 m from the middle (${d.toFixed(2)})`)
  }
  const a1 = Math.atan2(sim.fish.pos.z - c.z, sim.fish.pos.x - c.x)
  const turned = (a1 - a0 + 4 * Math.PI) % (2 * Math.PI)
  assert.ok(Math.abs(turned - seconds * FISH_SPEED.walk / 6) < 0.18, `he walked a long way round (${turned.toFixed(2)} rad)`)
})

test('the railing round the well holds Fish in, and the outer wall holds him on the floor', () => {
  const r = room('lobby')
  const c = centre(r)
  for (const a of [0.3, 1.9, 3.5, 5.1]) {
    const sim = new Sim(r, { at: { x: c.x + Math.cos(a) * 7, y: 0, z: c.z + Math.sin(a) * 7 } })
    hold(sim, { mx: -Math.cos(a), mz: -Math.sin(a) }, 2)
    assert.ok(sim.fish.pos.y > -0.3 && radius(r, sim.fish.pos) > 4.4, `at angle ${a} the railing stops him (${radius(r, sim.fish.pos).toFixed(2)} m out)`)
    hold(sim, { mx: Math.cos(a), mz: Math.sin(a) }, 3)
    assert.ok(radius(r, sim.fish.pos) < 12, 'the wall stops him going out')
  }
})

test('every door between the atrium and its rooms works both ways, and each way in lands clear of the door', () => {
  for (const key of ALL) {
    const r = room(key)
    assert.ok(r.model && !r.grid, `${key} is modelled`)
    for (const d of r.doors) {
      const e = r.entrances![d.to]
      assert.ok(e, `${key} says where Fish comes in from ${d.to}`)
      const sim = new Sim(r, { at: e.at, facing: e.facing })
      hold(sim, {}, 0.3)
      assert.ok(Math.abs(sim.fish.pos.y - e.at.y) < 0.06, `${key} ← ${d.to}: Fish stands where he arrives (y=${sim.fish.pos.y.toFixed(2)})`)
      const c = { x: (d.box.min.x + d.box.max.x) / 2, z: (d.box.min.z + d.box.max.z) / 2 }
      let went: string | undefined
      for (let i = 0; i < 300 && !went; i++) {
        const dx = c.x - sim.fish.pos.x,
          dz = c.z - sim.fish.pos.z,
          l = Math.hypot(dx, dz) || 1
        sim.step({ ...noInput(), mx: dx / l, mz: dz / l })
        went = door(sim.drain())?.to
      }
      assert.equal(went, d.to, `${key}: the door to ${d.to} takes Fish there`)
    }
  }
  const lobby = room('lobby')
  for (const key of [...ROOMS, 'elevator']) {
    assert.ok(lobby.doors.some((d) => d.to === key), `the atrium has a door to ${key}`)
    assert.ok(room(key).doors.some((d) => d.to === 'lobby'), `${key} has its door back to the atrium`)
  }
  const corridor = room('corridor')
  for (const key of GUESTS) {
    assert.ok(corridor.doors.some((d) => d.to === key), `the corridor has a door into ${key}`)
    assert.ok(room(key).doors.some((d) => d.to === 'corridor'), `${key} has its door back to the corridor`)
  }
})

// Every surface Fish could stand on, storey over storey, and whether he can walk from one to the
// next without jumping: a step up or down of no more than 0.26.
function walkable(r: Room, a: { x: number; y: number; z: number }, there: (x: number, y: number, z: number) => boolean) {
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
        if (!blocked(x, z, y + STEP, y + 1.4)) tops.push(y)
        const exit = world.castRay(new RAPIER.Ray({ x, y: y - 1e-3, z }, { x: 0, y: -1, z: 0 }), 60, false)
        if (!exit) break
        y -= 1e-3 + exit.timeOfImpact + 1e-3
      }
      floors.push(tops)
    }
  const key = (i: number, j: number, k: number) => `${i},${j},${k}`
  const i0 = Math.floor(a.x / S), j0 = Math.floor(a.z / S)
  const k0 = floors[j0 * W + i0].findIndex((t) => Math.abs(t - a.y) < 0.3)
  assert.ok(k0 >= 0, `there is floor where Fish starts (${a.x},${a.y},${a.z})`)
  const q: [number, number, number][] = [[i0, j0, k0]]
  const seen = new Set([key(i0, j0, k0)])
  while (q.length) {
    const [i, j, k] = q.shift()!
    const y = floors[j * W + i][k]
    if (there((i + 0.5) * S, y, (j + 0.5) * S)) return true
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
  return false
}

test('from the lift, Fish can walk up the stairs to every door on every gallery, without jumping', () => {
  const r = room('lobby')
  const start = r.entrances!.elevator.at
  for (const d of r.doors) {
    const b = d.box
    const atDoor = (x: number, y: number, z: number) =>
      x > b.min.x - 0.35 && x < b.max.x + 0.35 && z > b.min.z - 0.35 && z < b.max.z + 0.35 && y > b.min.y && y < b.max.y
    assert.ok(walkable(r, start, atDoor), `no walking route from the lift to the door to ${d.to}`)
  }
})

test('every room off the atrium can be walked from its door to everywhere its people stand, and the corridor to each guest room', () => {
  const c = room('corridor')
  for (const d of c.doors) {
    const b = d.box
    const atDoor = (x: number, _y: number, z: number) => x > b.min.x - 0.35 && x < b.max.x + 0.35 && z > b.min.z - 0.35 && z < b.max.z + 0.35
    assert.ok(walkable(c, c.entrances!.lobby.at, atDoor), `corridor: no walking route to the door to ${d.to}`)
  }
  for (const key of ROOMS) {
    const r = room(key)
    const e = r.entrances!.lobby
    for (const n of r.npcs) {
      if (key === 'bar' && n.id === 'bar:bartender') continue // Behind his counter; he answers across it.
      const near = (x: number, y: number, z: number) => Math.hypot(x - n.at.x, z - n.at.z) < 1.2 && Math.abs(y - n.at.y) < 0.4
      assert.ok(walkable(r, e.at, near), `${key}: Fish can't walk up to ${n.id}`)
    }
  }
})

// The original residents retain their lines. The diner cook was added for Guy’s audit.
const openingLines: Record<string, string> = {
  'lobby:chandeliers': 'The chandeliers... they weep sometimes.',
  'lobby:updown': "Up or down? It's all the same, eventually.",
  'lobby:lights': "Don't trust the lights. They flicker when you're close to understanding something you shouldn't.",
  'bar:bartender': 'Get your drink and then get the hell away from me.',
  'bar:spiders': "I heard that the Crimson Moon Tower's walls have *SPIDERS* within!",
  'diner:cook': 'You can sit anywhere. Except where somebody is sitting.',
  'diner:maddness': "How do you make sense of all of this! It's maddness!",
  'diner:peace': "They say some souls find peace here. I haven't",
  'lounge:showing': "Do you ever wonder what it's supposed to be showing?",
  'lounge:static': "It's always static. But sometimes... I see faces in it.",
  'lounge:furniture': "Do you ever feel like you're part of the furniture?",
  'lounge:beanbags': 'The bean bags are softer than they look. Too soft, perhaps.',
  'lounge:lookup': "You don't look up very much...",
  'lounge:singer': 'la la lalala la la singing a happy tune',
  'pool:sun': 'Do you remember the sun?',
  'lostproperty:lost': "I lost something here. Can't remember what.",
  'laundry:wheel': 'The wheel spins. And spins. And spins. Forever.',
  'corridor:walls': 'They say the walls have ears. And mouths. And eyes.',
}

test("every tower resident is a 2D sprite like Fish, has its original greeting, and flinches but never fights", () => {
  const seen = new Set<string>()
  for (const key of ALL) {
    const r = room(key)
    for (const n of r.npcs) {
      if (n.kind === 'foe') continue // The Eyes and Hands (tests/combat.test.ts).
      seen.add(n.id)
      assert.ok('sheet' in n.look, `${n.id} is drawn as a sprite sheet, not a model`)
      assert.equal(n.talk[0]?.text, openingLines[n.id], `${n.id} has its original greeting`)
      assert.equal(n.kind, 'voice', `${n.id} never fights back`)
      assert.ok(n.account.length && n.hit.length, `${n.id} has accounting lines and reactions`)
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(openingLines).sort(), 'everyone in the brief is somewhere in the tower')
})

test('the bartender answers across his counter, and a resident flinches when hit and never fights', () => {
  const r = room('bar')
  const spot = r.spots.find((s) => s.id === 'bar:counter')!
  assert.equal(spot.talk[0].text, openingLines['bar:bartender'])
  const sim = new Sim(r, { at: { x: 8.0, y: 0, z: 3.6 }, facing: { x: 0, z: -1 } })
  hold(sim, {}, 0.3)
  const response = hold(sim, { use: true }, 0.2)
  const first = response.find(e => e.t === 'say')
  assert.equal(first?.line.speaker, 'bar:bartender')
  const lines = said(response)
  assert.ok(lines.includes(openingLines['bar:bartender']), `facing the bar, Fish hears the bartender (${lines.join(' / ')})`)
  const regular = r.npcs.find((n) => n.id === 'bar:spiders')!
  const s2 = new Sim(r, { at: { x: regular.at.x, y: 0, z: regular.at.z + 0.9 }, facing: { x: 0, z: -1 } })
  hold(s2, {}, 0.3)
  for (let i = 0; i < 4; i++) hold(s2, { hit: true }, 0.7)
  const n = s2.npcs.get('bar:spiders')!
  assert.ok(!n.hostile && n.state !== 'gone', 'the regular never fights back')
})

test('in the tower, no one and nothing starts inside a wall or a piece of furniture', () => {
  for (const key of ALL) {
    const r = room(key)
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    const ids = new Map<number, string>()
    for (const p of r.pieces) ids.set(world.createCollider(pieceShape(p), body).handle, p.id)
    world.step()
    const things = [
      ...r.props.filter((p) => !p.bolted).map((p) => ({ id: p.id, at: p.at, rad: 0.3, h: 0.5 })),
      ...r.npcs.filter((n) => n.id !== 'bar:bartender').map((n) => ({ id: n.id, at: n.at, rad: 0.25, h: 1.0 })),
    ]
    for (const t of things) {
      const c = world.intersectionWithShape({ x: t.at.x, y: t.at.y + 0.05 + t.h / 2, z: t.at.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Cylinder(t.h / 2, t.rad))
      assert.ok(!c, `${key}: ${t.id} at ${t.at.x},${t.at.y},${t.at.z} is inside ${c && ids.get(c.handle)}`)
    }
  }
})

test("Fish can run and jump all he likes and not get out of a room, except over the bar's balcony and into the pit", () => {
  // Those two drops are on purpose, like the atrium's well: he falls, and is put back where he stood.
  const drops: Record<string, (p: { x: number; z: number }) => boolean> = {
    bar: (p) => p.x < 0.2, // the bell shaft past the balcony rail
    insomniac: (p) => p.x > 3 && p.x < 7.2 && p.z > 1.95 && p.z < 5.45, // over the fence round the pit
  }
  for (const key of [...ROOMS, ...GUESTS]) {
    const holes = escapes(key, 1.5).filter((e) => !drops[key]?.(e.to))
    const where = holes.slice(0, 3).map((e) => `from (${e.from.x},${e.from.z}) to (${e.to.x.toFixed(1)},${e.to.y.toFixed(1)},${e.to.z.toFixed(1)})`)
    assert.equal(holes.length, 0, `${key} has ${holes.length} ways out: ${where.join('; ')}`)
  }
})

test('Fish can select the mug on its dining table, lift it, throw it and revisit it', () => {
  const r = room('diner')
  const mug = r.props.find(p => p.id === 'diner:mug:0')!
  const sim = new Sim(r, { at: { x: mug.at.x, y: 0, z: mug.at.z + 0.76 }, facing: { x: 0, z: -1 } })
  hold(sim, {}, 0.3)
  assert.equal(sim.verbs().use, 'Lift mug')
  assert.ok(said(hold(sim, { account: true }, 0.1)).includes('Cup status: between refills.'))
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.fish.held, mug.id)
  hold(sim, { hit: true }, 1.5)
  assert.equal(sim.fish.held, null)
  const at = sim.props.get(mug.id)!.body.translation()
  assert.ok(Math.hypot(at.x - mug.at.x, at.z - mug.at.z) > 0.5)
  const reopened = new Sim(r, { save: sim.snapshot() })
  assert.deepEqual(reopened.props.get(mug.id)!.body.translation(), at)
  sim.world.free()
  reopened.world.free()
})

test('loose hotel props have a matching mesh and appear when an earlier layout is loaded', () => {
  for (const key of ['lobby', 'bar', 'diner', 'lounge', 'lostproperty', 'laundry']) {
    const r = room(key)
    const movable = r.props.filter(p => p.setMesh)
    const b = readFileSync(new URL('../public/' + r.model, import.meta.url))
    const glb = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
    const names = glb.nodes.map((n: { name: string }) => n.name).filter((n: string) => n.startsWith('Prop_'))
    assert.deepEqual(names.sort(), movable.map(p => p.setMesh).sort(), key)
    assert.ok(movable.length && r.previousLayout && r.previousLayout !== r.layout, key)
    const sim = new Sim(r)
    const save = sim.snapshot()
    save.layout = r.previousLayout
    save.props = save.props.filter(p => !movable.some(m => m.id === p.id))
    const loaded = new Sim(r, { save })
    for (const m of movable) assert.ok(loaded.props.get(m.id)?.body.isDynamic(), m.id)
    sim.world.free()
    loaded.world.free()
  }
})
