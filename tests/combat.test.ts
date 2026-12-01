// The Eyes and Hands placed through the game, how they fight, and what Fish gets from fighting
// them. See docs/combat.md.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { npcPortrait } from '../src/commute/portraits.ts'
import { encounters } from '../src/set/encounters.ts'
import { COMBO, fishStats, foes, LEVELS, levelOf, profiles } from '../src/set/foes.ts'
import { foePlace, room } from '../src/set/maps.ts'
import type { Room, V3 } from '../src/set/room.ts'
import { DT, initPhysics, noInput, Sim, type Ev, type Input } from '../src/set/sim.ts'
import { DESK, FALL_FINE, World } from '../src/set/world.ts'
import { reachable } from '../tools/audit/escape.ts'

await initPhysics()

function hold(sim: Sim, input: Partial<Input>, seconds: number): Ev[] {
  const out: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const first = i === 0
    sim.step({ ...noInput(), ...input, jump: first && !!input.jump, use: first && !!input.use, hit: first && !!input.hit, account: first && !!input.account })
    out.push(...sim.drain())
  }
  return out
}
const pops = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'pop' ? [e.text] : []))
const said = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'say' ? [e.line.text] : []))
// A room with only these foes in it (and its own residents), nothing else to fight.
function arena(key: string, foes: [string, 'eye' | 'hand', V3, { x: number; z: number }][], props = true): Room {
  const r = room(key)
  return { ...r, props: props ? r.props : [], npcs: [...r.npcs.filter((n) => n.kind !== 'foe'), ...foes.map(([id, f, at, facing]) => foePlace(id, f, at, facing))] }
}

test('Eyes and Hands wait throughout the game: Fishland, the Tower and the business floors', () => {
  const rooms = Object.keys(encounters)
  for (const area of [['fishland', 'fishland2', 'fishland3', 'fishland4'], ['bar', 'lounge', 'lostproperty', 'laundry', 'corridor'], ['hallway', 'officelobby', 'accounts', 'supply']])
    assert.ok(area.some((k) => rooms.includes(k)), `foes in ${area.join(', ')}`)
  const kinds = new Set(Object.values(encounters).flat().map((e) => e.foe))
  assert.ok(kinds.has('eye') && kinds.has('hand'))
  // The calm places stay calm: Fish's office, the pool's case, the atrium.
  for (const calm of ['office', 'pool', 'lobby', 'home', 'elevator']) assert.ok(!encounters[calm]?.length, `${calm} has no fights`)
  const ids = Object.values(encounters).flat().map((e) => e.id)
  assert.equal(new Set(ids).size, ids.length, 'each foe has its own id')
})

test('every foe stands on floor Fish can reach, clear of walls and furniture, away from the doors', () => {
  for (const [key, list] of Object.entries(encounters)) {
    const r = room(key)
    const floor = reachable(r)
    for (const e of list) {
      assert.ok(floor.some((p) => Math.hypot(p.x - e.at.x, p.z - e.at.z) < 0.3 && Math.abs(p.y - e.at.y) < 0.4), `${e.id} is on floor Fish can walk to`)
      for (const d of r.doors) {
        const c = { x: (d.box.min.x + d.box.max.x) / 2, z: (d.box.min.z + d.box.max.z) / 2 }
        assert.ok(Math.hypot(c.x - e.at.x, c.z - e.at.z) > 3, `${e.id} is not on top of the door to ${d.to}`)
      }
      // Left alone, with Fish far off, it stays put: nothing is pushing it out of a wall.
      const far = floor.reduce((a, p) => (Math.hypot(p.x - e.at.x, p.z - e.at.z) > Math.hypot(a.x - e.at.x, a.z - e.at.z) ? p : a))
      const sim = new Sim(r, { at: far })
      sim.fish.hp = 0 // Out of the picture: nobody notices a fallen Fish.
      hold(sim, {}, 0.5)
      const n = sim.npcs.get(e.id)!
      assert.ok(Math.hypot(n.pos.x - e.at.x, n.pos.z - e.at.z) < 0.15, `${e.id} starts clear (moved to ${n.pos.x.toFixed(2)},${n.pos.z.toFixed(2)})`)
    }
  }
})

test('every foe has its battle sprite and a portrait', () => {
  for (const kind of ['eye', 'hand'] as const) {
    assert.ok(existsSync(new URL(`../public/commute/enemies/${kind}.png`, import.meta.url)), kind)
    const face = npcPortrait(`somewhere:${kind}:0`)
    assert.ok(face && existsSync(new URL(`../public/commute/portraits/${face.file}.webp`, import.meta.url)), `${kind} portrait`)
  }
})

test('a save on the removed throw lesson has completed training', () => {
  const save = new World().save()
  save.combatLesson = 'throw'
  const restored = new World(1, save)
  assert.equal(restored.combatLesson, 'done')
  assert.equal(restored.save().combatLesson, 'done')
})

test('a live enemy blocks Fish, and defeating it clears the way', () => {
  const r = arena('pool', [['t:eye', 'eye', { x: 4, y: 0, z: 8.3 }, { x: 1, z: 0 }]], false)
  const sim = new Sim(r, { at: { x: 2.2, y: 0, z: 8.3 }, facing: { x: 1, z: 0 } })
  const eye = sim.npc('t:eye')
  const run = { mx: 1, pace: 'run' } as const
  hold(sim, run, 0.7)
  assert.equal(eye.state, 'idle')
  assert.ok(sim.fish.pos.x > 3.2 && sim.fish.pos.x < eye.pos.x - 0.5, `Fish stopped at x=${sim.fish.pos.x}`)

  eye.hp = 1
  hold(sim, { ...run, hit: true }, 0.7)
  assert.equal(eye.state, 'gone')
  assert.ok(sim.fish.pos.x > eye.pos.x + 0.5, 'Fish can walk past the defeated Eye')
})

test('Fish can back away when loaded inside an enemy', () => {
  const r = arena('pool', [['t:eye', 'eye', { x: 4, y: 0, z: 8.3 }, { x: 1, z: 0 }]], false)
  const sim = new Sim(r, { at: { x: 3.85, y: 0, z: 8.3 } })
  hold(sim, {}, 0.33)
  hold(sim, { mx: -1, pace: 'run' }, 0.5)
  assert.ok(sim.fish.pos.x < sim.npc('t:eye').pos.x - 0.6)
})

test("an Eye sees in a cone, and not through things: Fish can get round behind it", () => {
  // In the pool, an Eye on the south side of the tank watching east along the floor.
  const r = arena('pool', [['t:eye', 'eye', { x: 4, y: 0, z: 8.3 }, { x: 1, z: 0 }]], false)
  // Behind it: not seen.
  let sim = new Sim(r, { at: { x: 2.2, y: 0, z: 8.3 } })
  hold(sim, {}, 0.4)
  assert.equal(sim.npcs.get('t:eye')!.state, 'idle', 'unseen behind it')
  // In front of it: seen.
  sim = new Sim(r, { at: { x: 8.5, y: 0, z: 8.3 } })
  hold(sim, {}, 0.3)
  assert.notEqual(sim.npcs.get('t:eye')!.state, 'idle', 'seen in front')
  // In front, but with the tank between them: not seen.
  const r2 = arena('pool', [['t:eye', 'eye', { x: 7, y: 0, z: 0.9 }, { x: 0, z: 1 }]], false)
  sim = new Sim(r2, { at: { x: 7, y: 0, z: 8.3 } })
  hold(sim, {}, 0.3)
  assert.equal(sim.npcs.get('t:eye')!.state, 'idle', 'the tank is in the way')
})

test("an Eye's glare runs in a line it marks first; a step aside, or a held chair, keeps Fish out of it", () => {
  const r = arena('pool', [['t:eye', 'eye', { x: 4, y: 0, z: 8.3 }, { x: 1, z: 0 }]], false)
  // Standing in it.
  let sim = new Sim(r, { at: { x: 8.2, y: 0, z: 8.3 } })
  let evs = hold(sim, {}, 4)
  assert.ok(sim.fish.hp < 544, 'the glare lands')
  // Stepping out once it's marked: the strip stays where it was aimed.
  sim = new Sim(r, { at: { x: 8.2, y: 0, z: 8.3 } })
  for (let i = 0; i < 600 && sim.npcs.get('t:eye')!.move?.kind !== 'glare'; i++) {
    sim.step(noInput())
    sim.drain()
  }
  const m = sim.npcs.get('t:eye')!.move!
  assert.ok(m.len! > 3.5, `it reaches him (${m.len})`)
  hold(sim, { mz: 1 }, 0.3)
  const hp = sim.fish.hp
  hold(sim, {}, 0.8)
  assert.equal(sim.fish.hp, hp, 'out of the strip, unhurt')
  // A chair held up in front of him takes it, and catches.
  const r3 = { ...r, props: [{ id: 't:chair', kind: 'chair' as const, at: { x: 7.6, y: 0, z: 8.3 } }] }
  sim = new Sim(r3, { at: { x: 7.0, y: 0, z: 8.3 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.1)
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.fish.held, 't:chair', 'he picks the chair up')
  sim.debugPlaceFish({ x: 8.2, y: 0, z: 8.3 })
  sim.fish.facing = { x: -1, z: 0 }
  evs = hold(sim, {}, 4)
  assert.equal(sim.fish.hp, 544, 'the chair took it')
  assert.ok(pops(evs).includes('blocked') && pops(evs).includes('scorched'), pops(evs).join(' / '))
})

test('a Hand fetches something loose and throws it; with nothing to throw, venom poisons; MED-p cures it', () => {
  // The bar: stools along the counter.
  let sim = new Sim(arena('bar', [['t:hand', 'hand', { x: 9, y: 0, z: 5.5 }, { x: -1, z: 0 }]]), { at: { x: 7, y: 0, z: 6.5 } })
  let threw = false,
    lifted = false
  for (let i = 0; i < 60 * 10 && !threw; i++) {
    sim.step(noInput())
    sim.drain()
    const n = sim.npcs.get('t:hand')!
    lifted ||= !!n.holding
    threw ||= n.move?.kind === 'fling' && n.state === 'windup' && !!sim.foeAim?.points.length
  }
  assert.ok(lifted && threw, 'it lifts something and shows where it will land')
  const before = sim.fish.hp
  hold(sim, {}, 1.5)
  assert.ok(sim.fish.hp < before, 'and it lands on Fish standing there')
  // Nothing loose: it comes in close and spits venom.
  sim = new Sim(arena('pool', [['t:hand', 'hand', { x: 8, y: 0, z: 8 }, { x: -1, z: 0 }]], false), { at: { x: 6.8, y: 0, z: 8 } })
  for (let i = 0; i < 60 * 6 && sim.fish.poison <= 0; i++) {
    sim.step(noInput())
    sim.drain()
  }
  assert.ok(sim.fish.poison > 0, 'poisoned')
  // Poison takes its share, and never the last HP.
  sim.fish.hp = 30
  sim.npcs.get('t:hand')!.state = 'gone'
  hold(sim, {}, 4)
  assert.equal(sim.fish.hp, 1)
  sim.fish.poison = 5
  sim.forms['MED-p'] = 1
  sim.fileForm('MED-p', true)
  assert.equal(sim.fish.poison, 0, 'MED-p cures it')
})

test('a foe that has not noticed Fish takes a blow half again as hard', () => {
  const r = arena('pool', [['t:eye', 'eye', { x: 6, y: 0, z: 8.3 }, { x: 1, z: 0 }]], false)
  const sim = new Sim(r, { at: { x: 5.1, y: 0, z: 8.3 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.1)
  const evs = hold(sim, { hit: true }, 0.4)
  assert.ok(pops(evs).includes('off guard'), pops(evs).join(' / '))
  const impactSounds = evs.flatMap((ev) => ev.t === 'se' && ev.name !== 'Buzzer3' ? [ev.name] : [])
  assert.deepEqual(impactSounds, ['review-hit'])
  assert.equal(evs.filter((ev) => ev.t === 'review').length, 1)
  assert.equal(sim.fish.tp, COMBO.tp[0], 'one blow pays a little; the row of three pays for an Audit')
  sim.fish.tp = 10
  sim.task('audit')
  assert.ok(sim.drain().some((ev) => ev.t === 'filed' && ev.task === 'audit'))
})

test('fighting levels Fish up: more HP and MP, both refilled, and new skills', () => {
  assert.equal(levelOf(0), 1)
  assert.equal(levelOf(LEVELS[2]), 3)
  assert.ok(fishStats(LEVELS[1]).hp > fishStats(0).hp)
  const sim = new Sim(arena('pool', [['t:hand', 'hand', { x: 8, y: 0, z: 8 }, { x: -1, z: 0 }]], false), { at: { x: 6.9, y: 0, z: 8 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.05)
  sim.fish.exp = LEVELS[2] - 5 // Nearly level 3.
  sim.fish.hp = 100
  assert.equal(sim.taskBlocked('mass'), 'learned at Lv 3')
  const n = sim.npcs.get('t:hand')!
  n.hp = 1
  const evs = hold(sim, { hit: true }, 0.5)
  assert.equal(n.state, 'gone')
  assert.equal(sim.stats.level, 3)
  assert.equal(sim.fish.hp, sim.stats.hp, 'HP restored')
  assert.ok(said(evs).includes('Learned Mass Audit.'), said(evs).join(' / '))
  assert.notEqual(sim.taskBlocked('mass'), 'learned at Lv 3')
})

test('one, two, three: the third blow in a row sends a foe back, pays for an Audit, and it comes straight back', () => {
  const sim = new Sim(arena('pool', [['t:hand', 'hand', { x: 8, y: 0, z: 8 }, { x: -1, z: 0 }]], false), { at: { x: 6.9, y: 0, z: 8 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.05)
  const n = sim.npcs.get('t:hand')!
  n.meleeAt = 99 // Keep its guard down for the row: this is the opening after its own blow.
  n.hostile = true
  n.state = 'chase'
  const start = n.pos.x
  const dealt: number[] = []
  for (let i = 0; i < 3; i++) {
    const before = n.hp
    sim.fish.facing = { x: 1, z: 0 }
    const evs = hold(sim, { hit: true }, 0.32)
    dealt.push(before - n.hp)
    assert.equal(evs.filter((e) => e.t === 'impact').map((e) => e.t === 'impact' && e.power).join(), i === 2 ? '3' : '1')
  }
  assert.ok(dealt[0] > 0 && dealt[1] > 0, 'the first two landed')
  assert.ok(dealt[2] > dealt[0] * 1.05, `the finisher is harder (${dealt.join(', ')})`)
  assert.equal(sim.fish.tp, COMBO.tp[0] + COMBO.tp[1] + COMBO.tp[2])
  assert.equal(sim.fish.tp, 10, 'a row of three pays for one Audit')
  hold(sim, {}, 0.3)
  assert.ok(n.pos.x - start > 1.2, `it was sent back across the floor (${(n.pos.x - start).toFixed(2)})`)
  assert.equal(n.state, 'stagger')
  // It comes back with its next move at once: nothing to throw, so it closes in and winds up.
  n.meleeAt = 0
  let woundUp = false
  for (let i = 0; i < 240 && !woundUp; i++) {
    hold(sim, {}, DT)
    woundUp = n.state === 'windup'
  }
  assert.ok(woundUp, 'the counter')
})

test("a foe winding up has its guard up: Fish's bare blows do half and don't shift it; then it leaves an opening", () => {
  const sim = new Sim(arena('pool', [['t:hand', 'hand', { x: 8, y: 0, z: 8 }, { x: -1, z: 0 }]], false), { at: { x: 6.9, y: 0, z: 8 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.05)
  const n = sim.npcs.get('t:hand')!
  n.hp = n.maxHp = 100000
  n.hostile = true
  n.state = 'chase'
  const blow = () => {
    const before = n.hp
    sim.fish.facing = { x: 1, z: 0 }
    sim.fish.cooldown = 0
    const evs = hold(sim, { hit: true }, 0.05)
    return { dmg: before - n.hp, evs }
  }
  n.meleeAt = 99
  sim.fish.combo.n = 0
  const open = blow().dmg
  // Now it winds up.
  n.meleeAt = 0
  for (let i = 0; i < 60 && n.state !== 'windup'; i++) hold(sim, {}, DT)
  assert.equal(n.state, 'windup')
  sim.fish.invuln = 99 // He takes the blow without it mattering here.
  sim.fish.combo = { id: n.id, n: 2, at: sim.time } // The next is the third in a row.
  const at = n.pos.x
  const guarded = blow()
  assert.ok(pops(guarded.evs).includes('guarded'), pops(guarded.evs).join(' / '))
  assert.ok(guarded.dmg < open * COMBO.finisher * 0.7, `halved (${guarded.dmg} against ${open} in the open)`)
  hold(sim, {}, 0.1)
  assert.ok(Math.abs(n.pos.x - at) < 0.1 && n.state === 'windup', 'and it holds its ground')
  // After its blow lands: recovery, then an opening before it may start another up close.
  for (let i = 0; i < 120 && n.state === 'windup'; i++) hold(sim, {}, DT)
  const resolved = sim.time
  assert.ok(n.meleeAt - resolved > 0.55 + COMBO.opening - 0.05, 'an opening')
  let next = 0
  for (let i = 0; i < 300 && !next; i++) {
    hold(sim, {}, DT)
    if (n.state === 'windup') next = sim.time
  }
  assert.ok(next - resolved >= 0.55 + COMBO.opening - 0.05, `not before the opening is over (${(next - resolved).toFixed(2)})`)
})

test('a level-up waits for the fight to end: no box of lines and no refill halfway through', () => {
  const sim = new Sim(arena('pool', [['t:a', 'hand', { x: 8, y: 0, z: 8 }, { x: -1, z: 0 }], ['t:b', 'hand', { x: 6.9, y: 0, z: 9.3 }, { x: 0, z: -1 }]], false), { at: { x: 6.9, y: 0, z: 8 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.6)
  const a = sim.npcs.get('t:a')!, b = sim.npcs.get('t:b')!
  assert.ok(a.hostile && b.hostile, 'both are fighting')
  sim.fish.exp = LEVELS[2] - 5 // Nearly level 3.
  sim.fish.hp = 100
  a.hp = 1
  sim.fish.facing = { x: 1, z: 0 }
  const mid = hold(sim, { hit: true }, 0.4)
  assert.equal(a.state, 'gone')
  assert.equal(sim.stats.level, 3, 'the EXP counts at once')
  assert.ok(!said(mid).some((l) => l.includes('level')), said(mid).join(' / '))
  assert.ok(sim.fish.hp < sim.stats.hp, 'no refill mid-fight')
  b.hp = 1
  b.hostile = false // Off guard, so it can't get a blow in first.
  b.state = 'idle'
  sim.debugPlaceFish({ x: b.pos.x, y: 0, z: b.pos.z - 1 })
  sim.fish.facing = { x: 0, z: 1 }
  hold(sim, {}, 0.05)
  sim.fish.facing = { x: 0, z: 1 }
  const after = [...hold(sim, { hit: true }, 0.4), ...hold(sim, {}, 0.2)]
  assert.equal(b.state, 'gone')
  assert.ok(said(after).includes('Learned Mass Audit.'), said(after).join(' / '))
  assert.equal(sim.fish.hp, sim.stats.hp, 'refilled once the fight is over')
})

test('Mass Audit hits everyone fighting near; Be Fish halves blows and holds him in place', () => {
  const r = arena('pool', [['t:a', 'hand', { x: 8, y: 0, z: 8 }, { x: -1, z: 0 }], ['t:b', 'hand', { x: 6, y: 0, z: 9 }, { x: 1, z: 0 }]], false)
  const sim = new Sim(r, { at: { x: 7, y: 0, z: 8.5 } })
  sim.fish.exp = LEVELS[4] // Level 5.
  hold(sim, {}, 0.2)
  sim.fish.tp = 100
  sim.task('mass')
  sim.drain()
  for (const id of ['t:a', 't:b']) assert.ok(sim.npcs.get(id)!.hp < foes.hand.hp, `${id} audited`)
  sim.fish.mp = 40
  assert.equal(sim.taskBlocked('befish'), null)
  sim.task('befish')
  const evs = hold(sim, {}, 3)
  assert.ok(pops(evs).includes('held his ground'), pops(evs).join(' / '))
})

test('falling in the Tower wakes Fish at his desk, short some of his balance; resting there restores him', () => {
  const w = new World(3)
  w.book.balance = 100
  w.go('hallway', null)
  w.sim.fish.hp = 0
  const woke = w.wakeUp()
  assert.equal(woke.at, 'desk')
  assert.equal(w.roomKey, DESK.key)
  assert.equal(woke.fined, Math.floor(100 * FALL_FINE))
  assert.equal(w.book.balance, 100 - woke.fined)
  assert.equal(w.sim.fish.hp, w.sim.stats.hp)
  // On the commute, it's home, and free.
  w.go('fishland', null)
  assert.equal(w.wakeUp().at, 'home')
  // Using the desk puts HP and MP back.
  w.go('office', null)
  w.sim.debugPlaceFish(DESK.at)
  w.sim.fish.facing = DESK.facing
  w.sim.fish.hp = 10
  w.sim.fish.mp = 0
  hold(w.sim, {}, 0.2)
  hold(w.sim, { use: true }, 0.1)
  assert.equal(w.sim.fish.hp, w.sim.stats.hp)
  assert.equal(w.sim.fish.mp, w.sim.stats.mp)
})

test('a defeated foe stays defeated when Fish comes back', () => {
  const w = new World(4)
  w.go('laundry', null)
  const n = w.sim.npcs.get('laundry:hand:0')!
  n.hp = 1
  w.sim.debugPlaceFish({ x: n.pos.x - 0.9, y: 0, z: n.pos.z })
  w.sim.fish.facing = { x: 1, z: 0 }
  hold(w.sim, {}, 0.05)
  hold(w.sim, { hit: true }, 0.5)
  assert.equal(n.state, 'gone')
  w.go('lobby', null)
  w.go('laundry', null)
  assert.equal(w.sim.npcs.get('laundry:hand:0')!.state, 'gone')
  assert.ok(profiles.eye.notice === 'sight' && profiles.hand.notice === 'radius')
})

test('Write-Off: a crate goes for the nearest foe and ricochets on to the next, three in all', () => {
  const r = arena('pool', [['t:a', 'hand', { x: 8, y: 0, z: 8 }, { x: 1, z: 0 }], ['t:b', 'hand', { x: 10, y: 0, z: 7 }, { x: 1, z: 0 }], ['t:c', 'hand', { x: 12, y: 0, z: 8.5 }, { x: 1, z: 0 }]], false)
  const sim = new Sim({ ...r, props: [{ id: 't:crate', kind: 'crate', at: { x: 2.9, y: 0, z: 8 } }] }, { at: { x: 2, y: 0, z: 8 }, facing: { x: 1, z: 0 } })
  hold(sim, {}, 0.2)
  assert.deepEqual(sim.target, { kind: 'prop', id: 't:crate' })
  sim.task('writeoff')
  const evs: Ev[] = []
  for (let i = 0; i < 240 && sim.writeOff; i++) evs.push(...hold(sim, {}, DT))
  for (const id of ['t:a', 't:b', 't:c']) assert.ok(sim.npcs.get(id)!.hp < foes.hand.hp, `${id} was hit (${sim.npcs.get(id)!.hp})`)
  assert.ok(pops(evs).includes('WRITTEN OFF ×3'), pops(evs).join(' / '))
  assert.equal(sim.writeOff, null)
  assert.equal(sim.fish.hp, 544, 'it never comes back at Fish')
})

test('Transfer: swap places with a Hand as an Eye glares, and the Hand takes it', () => {
  const r = arena('hallway', [['t:eye', 'eye', { x: 4, y: 0, z: 6.5 }, { x: 1, z: 0 }], ['t:hand', 'hand', { x: 9, y: 0, z: 2.6 }, { x: 0, z: 1 }]], false)
  const sim = new Sim(r, { at: { x: 9, y: 0, z: 6.5 }, facing: { x: 0, z: -1 } })
  const eye = sim.npcs.get('t:eye')!,
    hand = sim.npcs.get('t:hand')!
  for (let i = 0; i < 600 && eye.move?.kind !== 'glare'; i++) {
    sim.step(noInput())
    sim.drain()
  }
  assert.equal(eye.move?.kind, 'glare', 'the Eye glares down the hall at him')
  sim.fish.facing = { x: 0, z: -1 }
  hold(sim, {}, DT)
  assert.equal(sim.taskBlocked('transfer'), null)
  sim.task('transfer')
  assert.ok(Math.abs(sim.fish.pos.z - 2.6) < 0.1 && Math.abs(hand.pos.z - 6.5) < 0.1, 'swapped')
  const fishHp = sim.fish.hp
  hold(sim, {}, 1.2)
  assert.ok(hand.hp < foes.hand.hp, `the Hand took the glare (${hand.hp})`)
  assert.equal(sim.fish.hp, fishHp, 'and Fish is out of it')
})

test('every skill is animated: each sends its effect to the view, and Fish acts it out', () => {
  const r = arena('pool', [['t:a', 'hand', { x: 6.2, y: 0, z: 8.3 }, { x: -1, z: 0 }], ['t:b', 'hand', { x: 9.4, y: 0, z: 9.2 }, { x: -1, z: 0 }]], false)
  const sim = new Sim({ ...r, props: [{ id: 't:crate', kind: 'crate', at: { x: 4.6, y: 0, z: 9.3 } }] }, { at: { x: 4.6, y: 0, z: 8.3 }, facing: { x: 1, z: 0 } })
  sim.fish.exp = LEVELS[4] // Level 5: every skill learned.
  for (const n of sim.npcs.values()) n.hp = n.maxHp = 5000 // They have to last the whole show.
  hold(sim, {}, 0.1)
  const fx = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'fx' ? [e.fx.kind] : []))
  const use = (id: Parameters<Sim['task']>[0]) => {
    sim.fish.tp = 100
    sim.fish.mp = 99
    assert.equal(sim.taskBlocked(id), null, id)
    sim.task(id)
    assert.equal(sim.fish.pose?.task, id, `Fish acts out ${id}`)
    return fx(sim.drain())
  }
  assert.deepEqual(use('audit'), ['audit'])
  assert.deepEqual(use('mass'), ['mass'])
  assert.deepEqual(use('befish'), ['befish'])
  // Face whatever the nearest Hand is doing now.
  const a = sim.npcs.get('t:a')!
  const d = { x: a.pos.x - sim.fish.pos.x, z: a.pos.z - sim.fish.pos.z }
  sim.fish.facing = { x: d.x / Math.hypot(d.x, d.z), z: d.z / Math.hypot(d.x, d.z) }
  hold(sim, {}, DT)
  sim.fish.facing = { x: d.x / Math.hypot(d.x, d.z), z: d.z / Math.hypot(d.x, d.z) }
  assert.deepEqual(use('transfer'), ['transfer'])
  // Write-Off: struck through as it lifts, then each hit.
  const f = sim.fish.pos
  sim.debugPlaceProp('t:crate', { x: f.x, y: 0, z: f.z + 0.95 })
  sim.fish.facing = { x: 0, z: 1 }
  hold(sim, {}, DT)
  sim.fish.facing = { x: 0, z: 1 }
  hold(sim, {}, DT)
  assert.deepEqual(use('writeoff'), ['writeoff'])
  const after: string[] = []
  for (let i = 0; i < 200 && sim.writeOff; i++) after.push(...fx(hold(sim, {}, DT)))
  assert.ok(after.includes('ricochet'), after.join(' / '))
})
