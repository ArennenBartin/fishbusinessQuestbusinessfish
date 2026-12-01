// The business floors: fbq-1's hallway, office lobby, offices and supply rooms, through the
// atrium's west door, and the people who work there. See docs/business-brief.md.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import RAPIER from '@dimforge/rapier3d-compat'
import { businessStaff } from '../src/set/business.ts'
import { room } from '../src/set/maps.ts'
import type { Room } from '../src/set/room.ts'
import { DT, FISH_SPEED, initPhysics, noInput, pieceShape, Sim, type Ev, type Input } from '../src/set/sim.ts'
import { World } from '../src/set/world.ts'
import { escapes, reachable } from '../tools/audit/escape.ts'

await initPhysics()

const FLOORS = ['hallway', 'officelobby', 'office', 'records', 'accounts', 'supply']

function hold(sim: Sim, input: Partial<Input>, seconds: number): Ev[] {
  const out: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const first = i === 0
    sim.step({ ...noInput(), ...input, jump: first && !!input.jump, use: first && !!input.use, hit: first && !!input.hit, account: first && !!input.account })
    out.push(...sim.drain())
  }
  return out
}
const door = (evs: Ev[]) => evs.find((e) => e.t === 'door') as Extract<Ev, { t: 'door' }> | undefined
const said = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'say' ? [e.line.text] : []))
// Floor Fish can walk to (no jumping) from one place.
const reachFrom = (r: Room, at: { x: number; y: number; z: number }) => reachable({ ...r, fishStart: at, entrances: {} })

test('Fish can walk past a worker, turn back and talk without being lifted or pushed', () => {
  const r = room('supply')
  const worker = r.npcs.find(n => n.id === 'supply:toner')!
  const { x, y, z } = worker.at
  const sim = new Sim(r, { at: { x: x - 1.2, y, z }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.3)
  for (let frame = 0; frame < 0.8 / DT && sim.fish.pos.x <= x + 0.75; frame++) {
    const previous = { ...sim.fish.pos }
    sim.step({ ...noInput(), mx: 1 })
    const pos = sim.fish.pos
    assert.ok(Math.hypot(pos.x - previous.x, pos.z - previous.z) <= (FISH_SPEED.walk + 0.1) * DT, 'at most one walking step')
    assert.ok(Math.abs(pos.y - y) < 0.06 && Math.abs(pos.z - z) < 0.04, 'stays in the aisle')
  }
  assert.ok(sim.fish.pos.x > x + 0.75, 'gets past the worker')
  hold(sim, { mx: -1 }, 0.14)
  assert.deepEqual(sim.target, { kind: 'npc', id: worker.id })
  assert.ok(said(hold(sim, { use: true }, 0.1)).includes(worker.talk[0].text))
})

test("fbq-1's links: the atrium's west door, the hallway, the office lobby and the rooms off it", () => {
  const links: Record<string, string[]> = {
    lobby: ['hallway'],
    hallway: ['lobby', 'officelobby'],
    officelobby: ['hallway', 'records', 'office', 'accounts', 'supply'],
    office: ['officelobby'],
    records: ['officelobby'],
    accounts: ['officelobby'],
    supply: ['officelobby'],
  }
  for (const [key, tos] of Object.entries(links)) {
    const have = room(key).doors.map((d) => d.to)
    for (const to of tos) assert.ok(have.includes(to), `${key} has a door to ${to}`)
  }
})

test('every door on the business floors works both ways, and each way in lands clear of it', () => {
  for (const key of FLOORS) {
    const r = room(key)
    assert.ok(r.model && !r.grid, `${key} is modelled`)
    for (const d of r.doors) {
      const e = r.entrances![d.to]
      assert.ok(e, `${key} says where Fish comes in from ${d.to}`)
      assert.ok(room(d.to).doors.some((o) => o.to === key), `${d.to} has its door back to ${key}`)
      const sim = new Sim(r, { at: e.at, facing: e.facing })
      hold(sim, {}, 0.3)
      assert.ok(Math.abs(sim.fish.pos.y - e.at.y) < 0.06, `${key} ← ${d.to}: Fish stands where he arrives`)
      assert.equal(door(hold(sim, {}, 0.1)), undefined, `${key} ← ${d.to}: he doesn't arrive in the door`)
      const c = { x: (d.box.min.x + d.box.max.x) / 2, z: (d.box.min.z + d.box.max.z) / 2 }
      let went: string | undefined
      for (let i = 0; i < 400 && !went; i++) {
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

test('every business room can be walked from where Fish comes in to each of its doors and everyone in it', () => {
  for (const key of FLOORS) {
    const r = room(key)
    for (const [from, e] of Object.entries(r.entrances!)) {
      const floor = reachFrom(r, e.at)
      const near = (p: { x: number; z: number }, d: number) => floor.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < d)
      for (const d of r.doors) {
        const c = { x: (d.box.min.x + d.box.max.x) / 2, z: (d.box.min.z + d.box.max.z) / 2 }
        assert.ok(near(c, 1.0), `${key}: from the way in from ${from}, Fish can't walk to the door to ${d.to}`)
      }
      for (const n of r.npcs) assert.ok(near(n.at, 1.0), `${key}: from the way in from ${from}, Fish can't walk up to ${n.id}`)
    }
  }
})

test("the staff are fbq-1's workers and the records clerk: sprites that talk, flinch, and never fight", () => {
  const seen = new Map<string, string>()
  for (const key of FLOORS) {
    for (const n of room(key).npcs) {
      if (n.kind === 'foe') continue // The Eyes and Hands (tests/combat.test.ts).
      assert.ok(!seen.has(n.id), `${n.id} works in one place (also in ${seen.get(n.id)})`)
      seen.set(n.id, key)
      assert.ok('sheet' in n.look && n.look.sheet.startsWith('business/'), `${n.id} is drawn from the business sheets`)
      assert.ok(n.talk[0]?.text, `${n.id} has something to say`)
      assert.equal(n.kind, 'voice', `${n.id} never fights back`)
      assert.equal(n.name, businessStaff[n.id]?.name, `${n.id} has a name`)
    }
  }
  assert.deepEqual([...seen.keys()].sort(), Object.keys(businessStaff).sort(), 'everyone on the staff list is at work somewhere')
  const r = room('records')
  const clerk = r.npcs.find((n) => n.id === 'records:clerk')!
  assert.ok('sheet' in clerk.look && clerk.look.sheet === 'business/records-clerk', 'the records clerk is himself')
  // Hit a worker four times: he says so, and never fights.
  const w = room('office').npcs.find((n) => n.id === 'office:typist')!
  const sim = new Sim(room('office'), { at: { x: w.at.x, y: 0, z: w.at.z + 0.9 }, facing: { x: 0, z: -1 } })
  hold(sim, {}, 0.3)
  for (let i = 0; i < 4; i++) hold(sim, { hit: true }, 0.7)
  const n = sim.npcs.get('office:typist')!
  assert.ok(!n.hostile && n.state !== 'gone', 'the worker never fights back')
})

test('the records clerk answers across his desk, the way the bartender does across his counter', () => {
  const r = room('records')
  const spot = r.spots.find((s) => s.id === 'records:desk')
  assert.ok(spot, 'his desk answers for him')
  assert.equal(spot.name, 'Records clerk')
  assert.deepEqual(spot.account, businessStaff['records:clerk'].account, 'in his own words')
  const sim = new Sim(r, { at: { x: 14.6, y: 0, z: 2.95 }, facing: { x: 0, z: -1 } })
  hold(sim, {}, 0.3)
  const response = hold(sim, { use: true }, 0.2)
  const first = response.find(e => e.t === 'say')
  assert.equal(first?.line.speaker, 'records:clerk')
  const lines = said(response)
  assert.ok(lines.includes("Name. Floor. Reason for existing. Speak slowly, I'm typing it."), `facing his desk, Fish hears him (${lines.join(' / ')})`)
})

test("Fish's desk is his to examine, and the planter in the waiting room watches back", () => {
  const desk = room('office').pieces.find((p) => p.name === 'Your desk')
  assert.ok(desk && desk.account?.length, "Fish's desk is in the central office")
  const planter = room('officelobby').pieces.find((p) => p.id === 'officelobby:planter')
  assert.ok(planter && planter.account?.length, 'the planter is in the waiting room')
})

test('the business rooms bake loose furniture as named meshes separate from the set', () => {
  for (const key of FLOORS) {
    const r = room(key)
    const bytes = readFileSync(new URL(`../public/${r.model}`, import.meta.url))
    const glb = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    const props = r.props.filter((p) => p.setMesh)
    assert.ok(props.length > 0, key)
    const names = glb.nodes.filter((node: { name: string }) => node.name.startsWith('Prop_')).map((node: { name: string }) => node.name)
    assert.deepEqual(names.sort(), props.map((p) => p.setMesh).sort(), key)
    assert.ok(props.every((p) => !p.bolted && !r.pieces.some((piece) => piece.id === p.id)))
  }
})

test('Fish can account for a waiting chair, lift it, throw it, and find it where it landed', () => {
  const r = room('officelobby')
  const chair = r.props.find((p) => p.id === 'officelobby:chair:0')!
  const sim = new Sim(r, { at: { ...chair.at, z: chair.at.z + 0.85 } })
  hold(sim, {}, 0.25)
  assert.equal(sim.verbs().use, 'Lift chair')
  assert.ok(said(hold(sim, { account: true }, 0.1)).includes('Chair status: available.'))
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.fish.held, chair.id)
  hold(sim, { hit: true }, 1.5)
  assert.equal(sim.fish.held, null)
  const prop = sim.props.get(chair.id)!
  const at = prop.body.translation()
  assert.ok(Math.hypot(at.x - chair.at.x, at.z - chair.at.z) > 1)
  const reopened = new Sim(r, { save: JSON.parse(JSON.stringify(sim.snapshot())) })
  assert.deepEqual(reopened.props.get(chair.id)?.body.translation(), at)
})

test('an earlier business-room save keeps its position and stock while loose furniture is added', () => {
  const world = new World()
  world.go('supply', null)
  const save = world.save()
  save.at = { x: 8, y: 0, z: 8 }
  const supply = save.saves.supply
  supply.layout = room('supply').previousLayout
  supply.props = supply.props.filter((p) => !room('supply').props.some((place) => place.id === p.id && place.setMesh))
  supply.printed = ['supply:printer:0']
  const loaded = new World(1, save)
  assert.deepEqual(loaded.sim.fish.pos, save.at)
  assert.ok(loaded.sim.printed.has('supply:printer:0'))
  assert.ok(loaded.sim.props.get('supply:trunk')?.body.isDynamic())
})

test('on the business floors, no one and nothing starts inside a wall or a piece of furniture', () => {
  for (const key of FLOORS) {
    const r = room(key)
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    const ids = new Map<number, string>()
    for (const p of r.pieces) ids.set(world.createCollider(pieceShape(p), body).handle, p.id)
    world.step()
    const sim = new Sim(r)
    for (const p of sim.props.values()) {
      if (p.bolted || !p.known) continue
      const at = p.body.translation()
      const c = world.intersectionWithShape({ ...at, y: at.y + 0.02 }, p.body.rotation(), p.collider.shape)
      assert.ok(!c, `${key}: ${p.id} is inside ${c && ids.get(c.handle)}`)
    }
    for (const n of r.npcs) {
      const c = world.intersectionWithShape({ ...n.at, y: n.at.y + 0.55 }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Cylinder(0.5, 0.25))
      assert.ok(!c, `${key}: ${n.id} is inside ${c && ids.get(c.handle)}`)
    }
    sim.world.free()
    world.free()
  }
})

test('Fish can run and jump all he likes and not get out of a business room', () => {
  for (const key of FLOORS) {
    const holes = escapes(key, 1.5)
    const where = holes.slice(0, 3).map((e) => `from (${e.from.x},${e.from.z}) to (${e.to.x.toFixed(1)},${e.to.y.toFixed(1)},${e.to.z.toFixed(1)})`)
    assert.equal(holes.length, 0, `${key} has ${holes.length} ways out: ${where.join('; ')}`)
  }
})
