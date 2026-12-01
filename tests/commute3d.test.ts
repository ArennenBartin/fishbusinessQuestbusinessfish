import assert from 'node:assert/strict'
import test from 'node:test'
import baked from '../src/commute/commute-data.json' with { type: 'json' }
import { arrival, room, roomBgm, roomKeys } from '../src/set/maps.ts'
import type { Room } from '../src/set/room.ts'
import fishlandJson from '../src/set/rooms/fishland.json' with { type: 'json' }
import fishland2Json from '../src/set/rooms/fishland2.json' with { type: 'json' }
import RAPIER from '@dimforge/rapier3d-compat'
import { DT, initPhysics, noInput, pieceShape, Sim, type Ev, type Input } from '../src/set/sim.ts'
import { World } from '../src/set/world.ts'

await initPhysics()

// A room's fixed pieces alone (no people, nothing loose), as the physics sees them: boxes,
// turned boxes and hulls alike.
function solids(r: Room) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  const ids = new Map<number, string>()
  for (const p of r.pieces) ids.set(world.createCollider(pieceShape(p), body).handle, p.id)
  world.step()
  const IDENT = { x: 0, y: 0, z: 0, w: 1 }
  return {
    // The id of a piece overlapping an upright cylinder from y0 to y1 at x, z.
    overlap(x: number, z: number, r: number, y0: number, y1: number) {
      const c = world.intersectionWithShape({ x, y: (y0 + y1) / 2, z }, IDENT, new RAPIER.Cylinder((y1 - y0) / 2, r))
      return c ? ids.get(c.handle) : undefined
    },
    // The top of the highest solid under x, z, and which piece it is.
    topPiece(x: number, z: number, from = 12) {
      const hit = world.castRay(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 40, true)
      return hit ? { y: from - hit.timeOfImpact, id: ids.get(hit.collider.handle) ?? '' } : null
    },
    // Heights of the tops of the solids under x, z, highest first.
    tops(x: number, z: number, from = 12) {
      const out: number[] = []
      const down = (y: number, solid: boolean) => world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 40, solid)
      let y = from
      for (let i = 0; i < 12; i++) {
        const hit = down(y, true)
        if (!hit) break
        if (hit.timeOfImpact > 1e-4) {
          y -= hit.timeOfImpact
          out.push(y)
          y -= 1e-3
        }
        // Inside a solid now: carry on from where the ray comes out of its underside.
        const exit = down(y, false)
        if (!exit) break
        y -= exit.timeOfImpact + 1e-3
      }
      return out
    },
  }
}

function hold(sim: Sim, input: Partial<Input>, seconds: number): Ev[] {
  const out: Ev[] = []
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i++) {
    const first = i === 0
    sim.step({ ...noInput(), ...input, jump: first && !!input.jump, use: first && !!input.use, hit: first && !!input.hit, account: first && !!input.account })
    out.push(...sim.drain())
  }
  return out
}
const said = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'say' ? [e.line.text] : []))
const door = (evs: Ev[]) => evs.find((e) => e.t === 'door') as Extract<Ev, { t: 'door' }> | undefined

test('every room of the commute builds, and Fish lands on open floor inside it wherever a door leads', () => {
  assert.equal(roomKeys.length, 14)
  for (const key of roomKeys) {
    const r = room(key)
    // The same rule the game uses (World.go): where each door into this room lets Fish out.
    const arrivals = roomKeys.flatMap((k) => room(k).doors.filter((d) => d.to === key).map((d) => ({ from: k, ...arrival(key, k, d.at) })))
    for (const a of arrivals.length ? arrivals : [{ from: 'start', at: r.fishStart }]) {
      const at = a.at ?? r.arrive ?? r.fishStart
      const sim = new Sim(r, { at })
      hold(sim, {}, 1.0)
      const p = sim.fish.pos
      const where = `${key} from ${a.from} at ${at.x.toFixed(2)},${at.z.toFixed(2)}`
      assert.ok(Math.abs(p.y - at.y) < 0.06, `${where}: Fish stands where he arrives (y=${p.y})`)
      assert.ok(p.x > 0 && p.x < r.size.w && p.z > 0 && p.z < r.size.d, `${where}: inside the room, not past its edge (${p.x},${p.z})`)
      assert.ok(Math.hypot(p.x - at.x, p.z - at.z) < 0.2, `${where}: not pushed out of a wall`)
    }
  }
})

test('leaving home and every house and coming back in puts Fish inside, on the floor', () => {
  const w = new World(11)
  for (const [inside, outside] of [['home', 'fishland'], ['house1', 'fishland2'], ['house4', 'fishland2'], ['house6', 'fishland2'], ['house8', 'fishland2']]) {
    w.go(outside, null)
    w.go(inside, null)
    hold(w.sim, {}, 1.0)
    const r = room(inside),
      p = w.sim.fish.pos
    assert.ok(Math.abs(p.y) < 0.06 && p.x > 0 && p.x < r.size.w && p.z > 0 && p.z < r.size.d, `${inside}: Fish is inside on the floor (${p.x},${p.y},${p.z})`)
    // And the door he came in by takes him back out.
    const out = r.doors.find((d) => d.to === outside)!
    assert.equal(walkTo(w.sim, (out.box.min.x + out.box.max.x) / 2, out.box.max.z + 0.5)?.to, outside, `${inside}: the way back out works`)
  }
})

test('a Fish who somehow drops out of the world is put back where he last stood', () => {
  const sim = new Sim(room('fishland2'), { at: room('fishland2').fishStart })
  hold(sim, {}, 0.5)
  const before = { ...sim.fish.pos }
  sim.debugPlaceFish({ x: before.x, y: -8, z: before.z })
  const evs = hold(sim, {}, 0.2)
  assert.ok(sim.fish.pos.y > -1, `back up, y=${sim.fish.pos.y}`)
  assert.ok(evs.some((e) => e.t === 'pop'))
})

// Walk Fish toward a point until a door takes him somewhere.
function walkTo(sim: Sim, x: number, z: number, seconds = 4) {
  for (let i = 0; i < seconds / DT; i++) {
    const dx = x - sim.fish.pos.x,
      dz = z - sim.fish.pos.z,
      l = Math.hypot(dx, dz) || 1
    sim.step({ ...noInput(), mx: dx / l, mz: dz / l })
    const d = door(sim.drain())
    if (d) return d
  }
  return undefined
}

test('walking out of the front door leads to Fishland, onto the street outside it', () => {
  const w = new World(3)
  assert.equal(w.roomKey, 'home')
  const out = room('home').doors.find((d) => d.to === 'fishland')!
  const d = walkTo(w.sim, (out.box.min.x + out.box.max.x) / 2, out.box.max.z)
  assert.equal(d?.to, 'fishland')
  w.go(d!.to, d!.at)
  assert.equal(w.roomKey, 'fishland')
  const e = room('fishland').entrances!.home
  assert.deepEqual([w.sim.fish.pos.x, w.sim.fish.pos.z], [e.at.x, e.at.z])
  hold(w.sim, {}, 0.3)
  assert.ok(Math.abs(w.sim.fish.pos.y - e.at.y) < 0.06, 'on the street, not in it')
})

// Fish standing just south of something, facing it.
const before = (at: { x: number; z: number }, gap = 0.95) => ({ at: { x: at.x, y: 0, z: at.z + gap }, facing: { x: 0, z: -1 } })

test('TP drains outside combat and is held during fights across room changes', () => {
  const world = new World()
  world.sim.fish.tp = 20
  hold(world.sim, {}, 1)
  assert.equal(world.sim.fish.tp, 15)

  world.go('house6', null)
  world.sim.debugAlert()
  const uhh = world.sim.npc('uhh')
  uhh.state = 'stagger'
  uhh.t = 3
  assert.ok(hold(world.sim, {}, 2).some((ev) => ev.t === 'combat' && ev.kind === 'battle'))
  assert.equal(world.sim.fish.tp, 15)

  world.go('home', null)
  hold(world.sim, {}, 1)
  assert.equal(world.sim.fish.tp, 10)
  hold(world.sim, {}, 3)
  assert.equal(world.sim.fish.tp, 0)
})

test('a resident talks, takes three hits, fights back, and becomes a plant a MED-5 Form can undo', () => {
  const r = room('house1')
  const sim = new Sim(r, { seed: 5, ...before(r.npcs.find((n) => n.id === 'house1:2')!.at) })
  hold(sim, {}, 0.3)
  assert.deepEqual(sim.target, { kind: 'npc', id: 'house1:2' })
  assert.equal(sim.verbs().use, 'Talk')
  assert.ok(said(hold(sim, { use: true }, 0.1)).length > 0)
  const reactions: string[] = []
  const combatChanges: Extract<Ev, { t: 'combat' }>[] = []
  for (let i = 0; i < 3; i++) {
    const events = hold(sim, { hit: true }, 0.4)
    reactions.push(...said(events))
    combatChanges.push(...events.filter((ev) => ev.t === 'combat'))
  }
  assert.deepEqual(reactions, ["That's... normal.", "That's not normal.", 'NOT NORMAL.'])
  const n = sim.npc('house1:2')
  assert.ok(n.hostile, 'fights back after the last reaction')
  // Finish the fight.
  for (let i = 0; i < 40 && n.state !== 'gone'; i++) {
    sim.debugPlaceFish({ x: n.pos.x, y: 0, z: n.pos.z + 0.95 })
    sim.fish.facing = { x: 0, z: -1 }
    const events = hold(sim, { hit: true }, 0.35)
    combatChanges.push(...events.filter((ev) => ev.t === 'combat'))
    sim.fish.hp = 544
  }
  assert.equal(n.state, 'gone')
  assert.deepEqual(combatChanges.map((ev) => ev.kind), ['battle', null])
  const plant = sim.props.get('house1:2:plant')!
  assert.equal(plant.from, 'house1:2')
  const at = plant.body.translation()
  sim.debugPlaceFish({ x: at.x, y: 0, z: at.z + 0.95 })
  sim.fish.facing = { x: 0, z: -1 }
  hold(sim, {}, 0.3)
  assert.deepEqual(sim.target, { kind: 'prop', id: 'house1:2:plant' })
  sim.forms['MED-5'] = 1
  sim.fileForm('MED-5', false)
  assert.equal(n.state, 'idle')
  assert.ok(plant.gone)
  assert.ok(said(sim.drain()).includes('I was a plant for a minute.'))
})

test('printers print once; the poufs in every house start off the record', () => {
  const r = room('house1')
  const sim = new Sim(r, before(r.props.find((p) => p.id === 'house1:3')!.at, 0.85))
  hold(sim, {}, 0.3)
  assert.deepEqual(sim.target, { kind: 'prop', id: 'house1:3' })
  assert.equal(sim.verbs().use, 'Print')
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.forms['MED-5'], 1)
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.forms['MED-5'], 1)
  const poufs = [...sim.props.values()].filter((p) => p.kind === 'pouf')
  assert.ok(poufs.length > 0 && poufs.every((p) => !p.known))
})

test('accounting the big face in Fishland 3 files it as a door into the hill', () => {
  const r = room('fishland3')
  const face = r.spots.find((s) => s.id === 'fishland3:4')!
  const sim = new Sim(r, { at: { x: (face.box.min.x + face.box.max.x) / 2, y: 0, z: face.box.max.z + 0.5 }, facing: { x: 0, z: -1 } })
  hold(sim, {}, 0.3)
  assert.deepEqual(sim.target, { kind: 'spot', id: 'fishland3:4' })
  assert.ok(said(hold(sim, { use: true }, 0.1)).includes('*gentle humming*'))
  hold(sim, { account: true }, 0.1)
  assert.equal(sim.verbs().use, 'Go through')
  const d = door(hold(sim, { use: true }, 0.1))
  assert.equal(d?.to, 'faceroom')
  // And coming back out, Fish stands in front of the face.
  const w = new World(12)
  w.go('fishland3', null)
  w.go('faceroom', null)
  w.go('fishland3', null)
  assert.ok(Math.abs(w.sim.fish.pos.x - (face.box.min.x + face.box.max.x) / 2) < 0.1 && w.sim.fish.pos.z > face.box.max.z)
})

test('inside the face, the Form on the ledge is out of jumping reach, and a crate gets Fish up', () => {
  const r = room('faceroom')
  const ledge = r.pieces.find((p) => p.id === 'ledge')!
  let sim = new Sim(r, { at: { x: 7, y: 0, z: 2.9 }, facing: { x: 0, z: -1 } })
  let top = 0
  for (let i = 0; i < 90; i++) {
    sim.step({ ...noInput(), mz: -1, jump: i === 0, jumpHeld: true })
    sim.drain()
    top = Math.max(top, sim.fish.pos.y)
  }
  assert.ok(top < ledge.max.y - 0.2, `from the floor, top=${top}`)
  sim = new Sim(r, { at: { x: 7, y: 0, z: 3.9 }, facing: { x: 0, z: -1 } })
  sim.debugPlaceProp('faceroom:crate:0', { x: 7, y: 0, z: 2.85 })
  sim.debugPlaceFish({ x: 7, y: 1.0, z: 2.85 })
  hold(sim, {}, 0.3)
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 0.6)
  hold(sim, {}, 0.3)
  assert.ok(Math.abs(sim.fish.pos.y - ledge.max.y) < 0.08, `on the ledge, y=${sim.fish.pos.y}`)
  walkTo(sim, r.pickups[0].at.x, r.pickups[0].at.z, 2)
  assert.equal(sim.forms['ART-f'], 1)
})

test("the elevator room's steps lead down into the tower lobby", () => {
  const sim = new Sim(room('elevator'), { at: { x: 8.5, y: 0, z: 10.5 } })
  const d = door(hold(sim, { mz: 1 }, 1.2))
  assert.equal(d?.to, 'lobby')
})

test('a room remembers what Fish did to it, and a save brings it all back', () => {
  const w = new World(9)
  w.go('house2', null)
  const stool = [...w.sim.props.values()].find((p) => p.kind === 'stool')!
  w.sim.debugPlaceProp(stool.id, { x: 4.0, y: 0, z: 6.7 })
  hold(w.sim, {}, 0.3)
  w.go('fishland2', null)
  w.go('house2', null)
  let again = w.sim.props.get(stool.id)!.body.translation()
  assert.ok(Math.abs(again.x - 4.0) < 0.1 && Math.abs(again.z - 6.7) < 0.1, 'the stool stayed where Fish left it')
  const copy = new World(1, JSON.parse(JSON.stringify(w.save())))
  assert.equal(copy.roomKey, 'house2')
  again = copy.sim.props.get(stool.id)!.body.translation()
  assert.ok(Math.abs(again.x - 4.0) < 0.1, 'and so does a saved game')
})

test('falling in RPG mode wakes Fish at home with his HP back', () => {
  const w = new World(2)
  w.go('house6', null)
  w.sim.fish.hp = 1
  w.sim.debugPlaceFish({ x: 7, y: 0, z: 5 })
  const n = w.sim.npc('uhh')
  w.sim.debugAlert()
  let fell = false
  for (let i = 0; i < 600 && !fell; i++) {
    w.sim.step(noInput())
    fell = w.sim.drain().some((e) => e.t === 'fall')
  }
  assert.ok(fell, `the Uhh got him (state ${n.state})`)
  w.wakeAtHome()
  assert.equal(w.roomKey, 'home')
  assert.equal(w.sim.fish.hp, 544)
})

test('every remodelled place: each door out works, and each way in lands clear of the door', () => {
  for (const key of ['home', 'fishland', 'fishland2', 'fishland3', 'fishland4', 'elevator', 'faceroom']) {
  const r = room(key)
  assert.ok(r.model && !r.grid, `${key} is modelled`)
  for (const d of r.doors) {
    const e = r.entrances![d.to] ?? { at: r.fishStart, facing: { x: 0, z: 1 } }
    const sim = new Sim(r, { at: e.at, facing: e.facing })
    hold(sim, {}, 0.3)
    assert.ok(Math.abs(sim.fish.pos.y - e.at.y) < 0.06, `${key} → ${d.to}: Fish stands where he arrives (y=${sim.fish.pos.y})`)
    // Turn round and walk back in through the door.
    const c = { x: (d.box.min.x + d.box.max.x) / 2, z: (d.box.min.z + d.box.max.z) / 2 }
    let went: string | undefined
    for (let i = 0; i < 240 && !went; i++) {
      const dx = c.x - sim.fish.pos.x,
        dz = c.z - sim.fish.pos.z,
        l = Math.hypot(dx, dz) || 1
      sim.step({ ...noInput(), mx: dx / l, mz: dz / l })
      went = door(sim.drain())?.to
    }
    assert.equal(went, d.to, `${key}: the door to ${d.to} takes Fish there`)
  }
  }
})

test("home's fixtures keep their original lines on the modelled furniture", () => {
  const fridge = room('home').pieces.find((p) => p.id === 'home:fridge')!
  assert.equal(fridge.name, 'Fridge')
  assert.ok(fridge.account && fridge.account.length > 0)
  const door = room('elevator').pieces.find((p) => p.id === 'elevator:door')!
  assert.equal(door.name, 'Pink door')
})

test('Fishland streets and houses share the same theme', () => {
  const houses = Array.from({ length: 8 }, (_, i) => `house${i + 1}`)
  for (const key of ['fishland', 'fishland2', 'fishland3', 'fishland4', 'home', ...houses]) {
    assert.equal(roomBgm(room(key)), 'Fishland', key)
  }
})

test('the business district uses its office theme', () => {
  for (const key of ['hallway', 'officelobby', 'office', 'records', 'accounts', 'supply']) {
    assert.equal(roomBgm(room(key)), 'FBQOffice', key)
  }
})

test('pushing the table gives Fish two jumps to the MED-5', () => {
  const home = room('home')

  const floor = new Sim(home, { at: { x: 7.75, y: 0, z: 2.1 }, facing: { x: 0, z: -1 } })
  hold(floor, {}, 0.3)
  hold(floor, { mz: -1, pace: 'run', jump: true, jumpHeld: true }, 1)
  assert.equal(floor.forms['MED-5'], 0, 'a jump from the floor cannot reach the Form')

  const old = new World().save()
  old.saves.home.layout = home.previousLayout
  old.saves.home.props = old.saves.home.props.filter((p) => p.id !== 'home:table')
  old.saves.home.pickups = []
  old.at = { x: 7.8, y: 0, z: 5.6 }
  old.facing = { x: 0, z: -1 }
  const w = new World(1, old)
  hold(w.sim, {}, 0.35)
  hold(w.sim, { mz: -1, pace: 'run' }, 2.8)
  hold(w.sim, {}, 0.25)
  const table = w.sim.props.get('home:table')!
  assert.ok(table.body.translation().z < 2.2, 'Fish can push the table flush against the fridge')
  hold(w.sim, { mz: -1, jump: true, jumpHeld: true }, 0.55)
  assert.ok(w.sim.fish.grounded && w.sim.fish.pos.y > 0.6, 'landed on the table')
  hold(w.sim, { mz: -1, jump: true, jumpHeld: true }, 0.45)
  assert.equal(w.sim.forms['MED-5'], 1)

  const restored = new World(1, w.save())
  assert.ok(restored.sim.props.get(table.id)!.body.translation().z < 2.2, 'the table keeps its new position')
  assert.equal(restored.sim.pickups.find((p) => p.id === 'home:med')?.taken, true)
  assert.equal(restored.sim.forms['MED-5'], 1)
})

test('the Form on top of the hill in Fishland 3 is reached ledge by ledge', () => {
  const r = room('fishland3')
  const sim = new Sim(r, { at: { x: 11, y: 0, z: 12.4 }, facing: { x: 0, z: -1 } })
  hold(sim, {}, 0.2)
  const up = (top: number) => {
    hold(sim, { mz: -1, jump: true, jumpHeld: true }, 0.55)
    hold(sim, {}, 0.35)
    assert.ok(Math.abs(sim.fish.pos.y - top) < 0.08, `up a ledge to ${top}, y=${sim.fish.pos.y}`)
  }
  up(0.8)
  for (let i = 0; i < 1.2 / DT && sim.fish.pos.z > 8.4; i++) sim.step({ ...noInput(), mz: -1 })
  assert.ok(sim.fish.pos.z <= 8.4, 'reached the takeoff point for the second ledge')
  up(1.6)
  // Along the second ledge to below the brow of the top, then up onto it.
  walkTo(sim, 15, 4.2, 2)
  sim.fish.facing = { x: 0, z: -1 }
  up(2.4)
  walkTo(sim, r.pickups[0].at.x, r.pickups[0].at.z, 2)
  assert.equal(sim.forms['DEF-a2'], 1)
})

test('coming home from the Uhh, Fish steps out of the pink house in Fishland 2', () => {
  const w = new World(4)
  w.go('house6', null)
  w.go('fishland2', { x: 19.5, y: 0, z: 16.5 })
  const e = room('fishland2').entrances!.house6
  assert.deepEqual([w.sim.fish.pos.x, w.sim.fish.pos.z], [e.at.x, e.at.z])
})

test('a neighbour in Fishland 2 talks, flinches when hit, and never fights back', () => {
  const r = room('fishland2')
  // The teal one, washing at the tub. Fish comes up behind them.
  const place = r.npcs.find((n) => 'model' in n.look && n.look.model === 'hummers')!
  assert.equal(place.kind, 'voice')
  const sim = new Sim(r, { seed: 3, at: { x: place.at.x, y: 0, z: place.at.z - 1.1 }, facing: { x: 0, z: 1 } })
  hold(sim, {}, 0.3)
  assert.deepEqual(sim.target, { kind: 'npc', id: place.id })
  assert.equal(sim.verbs().use, 'Talk')
  assert.ok(said(hold(sim, { use: true }, 0.1)).length > 0)
  const n = sim.npc(place.id)
  for (let i = 0; i < 6; i++) hold(sim, { hit: true }, 0.5)
  assert.ok(!n.hostile && n.state !== 'gone', 'still a neighbour')
  assert.equal(sim.fish.hp, 544)
  hold(sim, { account: true }, 0.1)
  assert.ok(sim.ledger.includes(place.id))
})

test('every ordinary house is its own place, keeping what its original held, with nothing inside the walls', () => {
  const models = new Set<string>()
  for (const key of ['house1', 'house2', 'house3', 'house4', 'house5', 'house7', 'house8']) {
    const r = room(key)
    assert.equal(r.model, `sets/${key}.glb`)
    models.add(r.model!)
    // The original's printer (and the Form it prints), its resident, its picture, stool and poufs.
    const orig = baked.maps[key as keyof typeof baked.maps]
    for (const p of orig.printers) assert.ok(r.props.some((q) => q.id === p.id && q.kind === 'printer' && q.form), `${key}: its printer ${p.id}`)
    for (const n of orig.npcs) assert.ok(r.npcs.some((q) => q.id === n.id), `${key}: its resident ${n.id}`)
    for (const kind of ['picture', 'stool', 'pouf'] as const)
      assert.equal(r.props.filter((q) => q.kind === kind).length, orig.props.filter((q) => q.kind === kind).length, `${key}: every ${kind}`)
    const s = solids(r)
    const things = [
      ...r.props.filter((p) => !p.bolted).map((p) => ({ id: p.id, at: p.at, rad: 0.35 })),
      ...r.npcs.map((n) => ({ id: n.id, at: n.at, rad: 0.3 })),
    ]
    for (const t of things) {
      const hit = s.overlap(t.at.x, t.at.z, t.rad, 0.05, 1.0)
      assert.ok(!hit, `${key}: ${t.id} at ${t.at.x},${t.at.z} is inside ${hit}`)
    }
    const sim = new Sim(r, { at: r.fishStart })
    hold(sim, {}, 0.6)
    for (const p of sim.props.values()) {
      const place = r.props.find((q) => q.id === p.id)!
      const t = p.body.translation()
      assert.ok(Math.hypot(t.x - place.at.x, t.z - place.at.z) < 0.15, `${key}: ${p.id} stays where it was put`)
    }
    const d = door(hold(sim, { mz: 1 }, 1))
    assert.equal(d?.to, 'fishland2', `${key}'s door leads back out`)
  }
  assert.equal(models.size, 7, 'seven different houses')
})

test('the Form on the Fishland 2 awning is out of reach from the street, and a crate gets Fish up', () => {
  const r = room('fishland2')
  const awning = r.pieces.find((p) => p.id === 'awning')!
  // Just in front of the stall, by its east post.
  const x = awning.max.x - 0.6,
    z = awning.max.z + 0.4
  let sim = new Sim(r, { at: { x, y: 0, z }, facing: { x: 0, z: -1 } })
  let top = 0
  for (let i = 0; i < 90; i++) {
    sim.step({ ...noInput(), mz: -1, jump: i === 0, jumpHeld: true })
    top = Math.max(top, sim.fish.pos.y)
  }
  // The canvas slopes up toward the back; its front edge is the lowest part to climb onto.
  const front = awning.min.y + 0.12
  assert.ok(top < front - 0.2, `from the street, top=${top}`)

  sim = new Sim(r, { at: { x, y: 0, z: z + 1.1 }, facing: { x: 0, z: -1 } })
  sim.debugPlaceProp('fishland2:crate:1', { x, y: 0, z: z + 0.05 })
  sim.debugPlaceFish({ x, y: 0.9, z: z + 0.05 })
  hold(sim, {}, 0.3)
  assert.ok(Math.abs(sim.fish.pos.y - 0.75) < 0.08, `on the crate, y=${sim.fish.pos.y}`)
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 0.6)
  hold(sim, {}, 0.3)
  assert.ok(sim.fish.pos.y > front - 0.08 && sim.fish.pos.y < awning.max.y + 0.08, `on the awning, y=${sim.fish.pos.y}`)
  // Walk over to the Form.
  const form = r.pickups[0].at
  for (let i = 0; i < 90 && !sim.forms['MED-5']; i++) {
    const dx = form.x - sim.fish.pos.x,
      dz = form.z - sim.fish.pos.z,
      l = Math.hypot(dx, dz) || 1
    sim.step({ ...noInput(), mx: (dx / l) * 0.5, mz: (dz / l) * 0.5 })
    sim.drain()
  }
  assert.equal(sim.forms['MED-5'], 1)
})

test('a save made before a room was rebuilt puts Fish at its arrival, not where the old map had him', () => {
  const w = new World(6)
  w.go('fishland2', null)
  const save = JSON.parse(JSON.stringify(w.save()))
  // As the old converted Fishland 2 would have saved it: no layout, and a spot that is canal now.
  save.at = { x: 14.5, y: 0, z: 13.5 }
  delete save.saves.fishland2.layout
  const copy = new World(1, save)
  const r = room('fishland2')
  assert.deepEqual([copy.sim.fish.pos.x, copy.sim.fish.pos.z], [r.fishStart.x, r.fishStart.z])
  // A save of today's layout still comes back exactly.
  const fresh = JSON.parse(JSON.stringify(w.save()))
  fresh.at = { x: 20, y: 0, z: 8 }
  assert.deepEqual([new World(1, fresh).sim.fish.pos.x, new World(1, fresh).sim.fish.pos.z], [20, 8])
})

test('in every remodelled place, no one and nothing starts inside a wall or a piece of furniture', () => {
  for (const key of ['home', 'fishland', 'fishland2', 'fishland3', 'fishland4', 'elevator', 'faceroom']) {
    const r = room(key)
    const things = [
      ...r.props.filter((p) => !p.bolted).map((p) => ({ id: p.id, at: p.at, rad: 0.3, h: 0.5 })),
      ...r.npcs.map((n) => ({ id: n.id, at: n.at, rad: 0.25, h: 1.0 })),
    ]
    const s = solids(r)
    for (const t of things) {
      const hit = s.overlap(t.at.x, t.at.z, t.rad, t.at.y + 0.05, t.at.y + t.h)
      assert.ok(!hit, `${key}: ${t.id} at ${t.at.x},${t.at.y},${t.at.z} is inside ${hit}`)
    }
  }
})

test('Fish walks the loop round his street without jumping: up the steps, along the upper lane, down the ramp and in at his own door', () => {
  const r = room('fishland')
  const sim = new Sim(r, { at: r.entrances!.home.at, facing: r.entrances!.home.facing })
  hold(sim, {}, 0.2)
  let top = 0
  for (const p of fishlandJson.route) {
    assert.equal(walkTo(sim, p.x, p.z, 6), undefined, `no door on the way to ${p.x},${p.z}`)
    top = Math.max(top, sim.fish.pos.y)
    assert.ok(Math.hypot(sim.fish.pos.x - p.x, sim.fish.pos.z - p.z) < 0.6, `reached ${p.x},${p.z} (stuck at ${sim.fish.pos.x.toFixed(2)},${sim.fish.pos.y.toFixed(2)},${sim.fish.pos.z.toFixed(2)})`)
  }
  assert.ok(top > 1.2, `the upper lane is up the hill (highest ${top.toFixed(2)})`)
  const home = r.doors.find((d) => d.to === 'home')!
  const d = walkTo(sim, (home.box.min.x + home.box.max.x) / 2, (home.box.min.z + home.box.max.z) / 2, 4)
  assert.equal(d?.to, 'home', `in at the door (stopped at ${sim.fish.pos.x.toFixed(2)},${sim.fish.pos.y.toFixed(2)},${sim.fish.pos.z.toFixed(2)})`)
})

test('no remodelled place has a hole: wherever Fish stands, walking any way never drops him into the void', () => {
  const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (const key of ['home', 'fishland', 'fishland2', 'fishland3', 'fishland4', 'elevator', 'faceroom', 'house1', 'house6']) {
    const r = room(key)
    for (let x = 1; x < r.size.w; x += 2.5) {
      for (let z = 1; z < r.size.d; z += 2.5) {
        const sim = new Sim(r, { at: { x, y: 3.6, z } })
        hold(sim, {}, 0.8)
        assert.ok(sim.fish.pos.y > -3, `${key}: ground under ${x},${z}`)
        const start = { ...sim.fish.pos }
        for (const [dx, dz] of ways) {
          const walk = new Sim(r, { at: start })
          const evs = hold(walk, { mx: dx, mz: dz }, 1.2)
          assert.ok(!evs.some((e) => e.t === 'pop' && e.text === 'whoops') && walk.fish.pos.y > -3, `${key}: walking ${dx},${dz} from ${start.x.toFixed(1)},${start.z.toFixed(1)} falls out`)
        }
      }
    }
  }
})

test('entering the pool splashes once and wading replaces dry footsteps', () => {
  const pool = room('pool')
  const splash = (ev: Ev) => ev.t === 'se' && ev.name === 'water-splash'
  const sim = new Sim(pool, { at: { x: 6, y: 2.6, z: 3.6 } })
  const landing = hold(sim, {}, 0.7)
  assert.equal(landing.filter(splash).length, 1)
  assert.ok(!hold(sim, {}, 0.6).some((ev) => splash(ev) || ev.t === 'step'))
  const wading = hold(sim, { mx: 1 }, 0.7)
  assert.ok(wading.some((ev) => ev.t === 'step' && ev.water))
  assert.ok(!wading.some((ev) => splash(ev) || (ev.t === 'step' && !ev.water)))

  const under = new Sim(pool, { at: { x: 6, y: 0, z: 3.6 } })
  assert.ok(!hold(under, { mx: 1 }, 0.7).some((ev) => splash(ev) || (ev.t === 'step' && ev.water)))

  const poolside = new Sim(pool, { at: { x: 6, y: 0, z: 8.5 } })
  const walking = hold(poolside, { mx: 1 }, 0.7)
  assert.ok(walking.some((ev) => ev.t === 'step' && !ev.water))
  assert.ok(!walking.some((ev) => splash(ev) || (ev.t === 'step' && ev.water)))
})

test('wading below the Fishland 2 canal grate splashes again as soon as Fish starts walking', () => {
  const sim = new Sim(room('fishland2'), { at: { x: 22.9, y: 0, z: 1.5 } })
  const entry = hold(sim, {}, 0.65)
  assert.equal(entry.filter((ev) => ev.t === 'se' && ev.name === 'water-splash').length, 1)
  const firstStep = hold(sim, { mz: 1 }, 0.1)
  assert.ok(firstStep.some((ev) => ev.t === 'step' && ev.water))
  assert.ok(!firstStep.some((ev) => ev.t === 'step' && !ev.water))
})

test('no one stands on open water: over a canal or river, only bridges, stairs, posts and rocks are solid, never the ground or its edging', () => {
  type Water = { y: number; rings: number[][][] }
  const inRing = (ring: number[][], x: number, z: number) => {
    let inside = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i],
        [xj, zj] = ring[j]
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
    }
    return inside
  }
  let checked = 0
  for (const key of ['fishland', 'fishland2', 'fishland3', 'fishland4']) {
    const r = room(key)
    const water: Water[] = r.water ?? []
    const s = solids(r)
    for (const w of water) {
      const xs = w.rings[0].map((p) => p[0]),
        zs = w.rings[0].map((p) => p[1])
      for (let x = Math.min(...xs) + 0.125; x < Math.max(...xs); x += 0.25) {
        for (let z = Math.min(...zs) + 0.125; z < Math.max(...zs); z += 0.25) {
          // Inside the water by a little, so a point on the very edge doesn't count.
          const near = [-0.06, 0.06].flatMap((d) => [[x + d, z], [x, z + d]])
          if (!near.every(([a, b]) => w.rings.filter((ring) => inRing(ring, a, b)).length % 2 === 1)) continue
          const top = s.topPiece(x, z)
          checked++
          if (!top || top.y <= w.y) continue
          assert.ok(!/^(ground|lip|coping|terrace-(?!bluff))/.test(top.id), `${key}: ${top.id} is solid at ${x.toFixed(2)},${z.toFixed(2)}, over open water (top ${top.y.toFixed(2)}, water ${w.y})`)
        }
      }
    }
  }
  assert.ok(checked > 1000, `water to check (${checked} points)`)
})

// Can Fish walk (steps of 0.25 or less: no jumping, no dropping into a canal) from a to b?
// Read off the room's colliders on a quarter-tile grid.
function walkable(r: Room, a: { x: number; z: number }, there: (x: number, z: number) => boolean) {
  const S = 0.25, R = 0.3, STEP = 0.26
  const W = Math.ceil(r.size.w / S), D = Math.ceil(r.size.d / S)
  const solid = solids(r)
  // The highest top under x, z that Fish fits on: nothing more than a step up within his reach.
  const surface = (x: number, z: number) => {
    for (const t of solid.tops(x, z)) if (!solid.overlap(x, z, R, t + STEP, t + 1.4)) return t
    return null
  }
  const h = Array.from({ length: D }, (_, j) => Array.from({ length: W }, (_, i) => surface((i + 0.5) * S, (j + 0.5) * S)))
  const at = (p: { x: number; z: number }) => Math.floor(p.z / S) * W + Math.floor(p.x / S)
  const seen = new Set([at(a)]),
    q = [at(a)]
  while (q.length) {
    const c = q.shift()!,
      i = c % W,
      j = (c / W) | 0
    if (there((i + 0.5) * S, (j + 0.5) * S)) return true
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di,
        nj = j + dj,
        n = nj * W + ni
      if (ni < 0 || nj < 0 || ni >= W || nj >= D || seen.has(n)) continue
      const u = h[j][i],
        v = h[nj][ni]
      if (u === null || v === null || Math.abs(v - u) > STEP) continue
      seen.add(n)
      q.push(n)
    }
  }
  return false
}

test('every area can be walked through, door to door, without jumping or swimming', () => {
  for (const key of ['home', 'fishland', 'fishland2', 'fishland3', 'fishland4', 'elevator', 'faceroom']) {
    const r = room(key)
    const ins = Object.entries(r.entrances ?? {}).filter(([k]) => !k.includes(':'))
    const starts = ins.length ? ins.map(([k, e]) => ({ from: k, at: e.at })) : [{ from: 'start', at: r.fishStart }]
    for (const d of r.doors) {
      // Anywhere Fish's body would touch the door's box counts as reaching it.
      const b = d.box
      const atDoor = (x: number, z: number) => x > b.min.x - 0.35 && x < b.max.x + 0.35 && z > b.min.z - 0.35 && z < b.max.z + 0.35
      for (const s of starts) assert.ok(walkable(r, s.at, atDoor), `${key}: no walking route from where Fish arrives from ${s.from} to the door to ${d.to}`)
    }
  }
})

test('Fish can follow the green road through Fishland 2 from the steps down from Fishland to the lane to Fishland 3', () => {
  // The road itself, without the Eyes that watch it (they'd rather he didn't).
  const r = { ...room('fishland2'), npcs: room('fishland2').npcs.filter((n) => n.kind !== 'foe') }
  const sim = new Sim(r, { at: r.entrances!.fishland.at, facing: { x: 0, z: 1 } })
  hold(sim, {}, 0.2)
  let went: string | undefined
  for (const p of fishland2Json.route) {
    went = walkTo(sim, p.x, p.z, 8)?.to
    if (went) break
    assert.ok(Math.hypot(sim.fish.pos.x - p.x, sim.fish.pos.z - p.z) < 0.6, `reached ${p.x},${p.z} (stuck at ${sim.fish.pos.x.toFixed(2)},${sim.fish.pos.z.toFixed(2)})`)
  }
  assert.equal(went, 'fishland3')
})

test('the first briefcase can be filed at wake-up, lifted, thrown, and found again', () => {
  const w = new World()
  const sim = w.sim
  hold(sim, {}, 0.3)
  assert.equal(sim.verbs().account, 'Account it')
  const bag = sim.props.get('home:briefcase')!
  assert.equal(bag.collider.isSensor(), true)
  hold(sim, { account: true }, DT)
  assert.equal(bag.collider.isSensor(), false)
  hold(sim, { use: true }, DT)
  assert.equal(sim.fish.held, bag.id)
  hold(sim, { hit: true }, 0.6)
  assert.equal(sim.fish.held, null)
  const restored = new World(1, w.save()).sim
  assert.equal(restored.props.get(bag.id)?.known, true)
  assert.ok(restored.ledger.includes(bag.id))
})

test('holding forward through chair contacts produces one continuous shove', () => {
  const sim = new World().sim
  sim.debugPlaceFish({ x: 6.85, y: 0, z: 5.55 })
  const chair = sim.props.get('chair')!
  const start = chair.body.translation().z
  const events = hold(sim, { mz: -1 }, 1.65)
  assert.equal(events.filter(e => e.t === 'se' && e.name === 'Push').length, 1)
  assert.ok(chair.body.translation().z < start - 1.4)
  hold(sim, {}, DT)
  assert.equal(sim.fish.push, null)
})

test('Fish can steer a chair sideways mid-shove and step back to release it', () => {
  const sim = new World().sim
  sim.debugPlaceFish({ x: 6.85, y: 0, z: 5.55 })
  const chair = sim.props.get('chair')!
  hold(sim, { mz: -1, keyboardMove: true, pace: 'run' }, 0.8)
  const start = chair.body.translation().x
  hold(sim, { mx: 1, keyboardMove: true, pace: 'run' }, 0.55)
  assert.equal(sim.fish.push?.id, chair.id)
  assert.ok(chair.body.translation().x > start + 0.4)
  assert.ok(Math.abs(sim.fish.pos.x - chair.body.translation().x) < 0.4)
  hold(sim, { mz: 1, keyboardMove: true, pace: 'run' }, DT)
  assert.equal(sim.fish.push, null)
})

test("Fish's own bed restores him on the way to work, and says so when he's fine", () => {
  const sim = new Sim(room('home'), { seed: 3 })
  const faceBed = () => {
    sim.debugPlaceFish({ x: 2.55, y: 0, z: 4.3 })
    sim.fish.facing = { x: -1, z: 0 }
    hold(sim, {}, 0.3)
    sim.fish.facing = { x: -1, z: 0 }
    hold(sim, {}, 0.05)
    assert.deepEqual(sim.target, { kind: 'piece', id: 'bed' })
  }
  faceBed()
  assert.equal(sim.verbs().use, 'Lie down')
  assert.equal(sim.describe(), 'Bed · made')
  assert.ok(said(hold(sim, { use: true }, 0.1)).includes('Not tired. Yet.'))

  sim.fish.hp = 120
  sim.fish.mp = 3
  sim.fish.poison = 5
  faceBed()
  assert.equal(sim.describe(), 'Bed · restores HP and MP')
  const evs = hold(sim, { use: true }, 0.1)
  assert.ok(said(evs).includes('Okay. Better.'))
  assert.equal(sim.fish.hp, sim.stats.hp)
  assert.equal(sim.fish.mp, sim.stats.mp)
  assert.equal(sim.fish.poison, 0)
})
