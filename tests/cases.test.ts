// Field assignments: the pool plant's case from the desk, out into the Tower and back, through
// saves and reloads. See docs/cases.md.
import assert from 'node:assert/strict'
import test from 'node:test'
import { PAY, collectLunchPay, outToLunch, poolPlant, readBook, readout } from '../src/set/cases.ts'
import { LISTING, itemId } from '../src/set/inventory.ts'
import { questMarkers } from '../src/set/quests.ts'
import { room } from '../src/set/maps.ts'
import { DT, initPhysics, noInput, type Ev, type Input, type Target } from '../src/set/sim.ts'
import { isWorldSave, World, type WorldSave } from '../src/set/world.ts'

await initPhysics()

function hold(w: World, input: Partial<Input>, seconds: number): Ev[] {
  const out: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const first = i === 0
    w.sim.step({ ...noInput(), ...input, jump: first && !!input.jump, use: first && !!input.use, hit: first && !!input.hit, account: first && !!input.account })
    out.push(...w.sim.drain())
  }
  return out
}
const said = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'say' ? [e.line.text] : []))
const saved = (evs: Ev[]) => evs.some((e) => e.t === 'case')

// Where Fish stands to face each thing the case reads, and which way.
const spots = {
  chair: { room: 'office', at: { x: 2.2, y: 0, z: 7.25 }, facing: { x: 0, z: -1 }, target: { kind: 'prop', id: outToLunch.chair } },
  lunch: { room: 'diner', at: { x: 2.25, y: 0, z: 5.25 }, facing: { x: -1, z: 0 }, target: { kind: 'spot', id: outToLunch.lunch } },
  desk: { room: 'office', at: { x: 5.4, y: 0, z: 5.6 }, facing: { x: 1, z: 0 }, target: { kind: 'piece', id: poolPlant.desk } },
  manager: { room: 'office', at: { x: 7.6, y: 0, z: 1.3 }, facing: { x: -1, z: 0 }, target: { kind: 'npc', id: poolPlant.manager } },
  plant: { room: 'pool', at: { x: 9.4, y: 0, z: 7.5 }, facing: { x: 0, z: -1 }, target: { kind: 'prop', id: poolPlant.plant } },
  bucket: { room: 'pool', at: { x: 10.35, y: 0, z: 7.6 }, facing: { x: 0, z: -1 }, target: { kind: 'prop', id: poolPlant.bucket } },
  swimmer: { room: 'pool', at: { x: 6.0, y: 0, z: 8.4 }, facing: { x: 0, z: -1 }, target: { kind: 'npc', id: poolPlant.swimmer } },
  listing: { room: 'porch', at: { x: 4.45, y: 0, z: 1.0 }, facing: { x: 0, z: -1 }, target: { kind: 'prop', id: poolPlant.listing } },
  planter: { room: 'officelobby', at: { x: 14.2, y: 0, z: 11.7 }, facing: { x: 0, z: -1 }, target: { kind: 'piece', id: 'officelobby:planter' } },
} satisfies Record<string, { room: string; at: { x: number; y: number; z: number }; facing: { x: number; z: number }; target: Target }>

// Walk (well, go) to a thing and face it; then press Use or Account on it.
function touch(w: World, what: keyof typeof spots, verb: 'use' | 'account'): Ev[] {
  const s = spots[what]
  if (w.roomKey !== s.room) w.go(s.room, null)
  w.sim.debugPlaceFish(s.at)
  w.sim.fish.facing = { ...s.facing }
  hold(w, {}, 0.2)
  w.sim.fish.facing = { ...s.facing }
  hold(w, {}, 0.05)
  assert.deepEqual(w.sim.target, s.target, `facing the ${what}`)
  return hold(w, { [verb]: true }, 0.1)
}
const reload = (w: World) => {
  const s = JSON.parse(JSON.stringify(w.save()))
  assert.ok(isWorldSave(s))
  return new World(1, s)
}
const pool = (w: World) => w.book.cases['pool-plant']
// Stand at Guy's desk and Use it: with both findings in hand, that enters the correction.
function atGuysDesk(w: World, verb: 'use' | 'account' = 'use'): Ev[] {
  if (w.roomKey !== 'office') w.go('office', null)
  w.sim.debugPlaceFish({ x: 0.85, y: 0, z: 5.6 })
  for (const t of [0.2, 0.05]) {
    w.sim.fish.facing = { x: 1, z: 0 }
    hold(w, {}, t)
  }
  assert.ok([outToLunch.desk, outToLunch.monitor].includes(w.sim.target?.id ?? ''), 'facing Guy’s desk: ' + JSON.stringify(w.sim.target))
  return hold(w, { [verb]: true }, 0.1)
}
// Guy's desk settled as if fought (its own test fights it).
const correct = (w: World) => {
  atGuysDesk(w)
  assert.ok(w.sim.attendanceCard(), 'the terminal comes up')
  w.sim.debugSettleAttendance()
  assert.ok(w.book.cases['out-to-lunch'].corrected && !w.sim.attendanceCard())
}
// Up to Room 702 to check its listing, which brings on the Inventory; settled as if fought (the
// Inventory's own test fights it).
const settle = (w: World) => {
  said(touch(w, 'listing', 'use'))
  assert.ok(w.sim.inventoryCard(), 'Room 702 gets up')
  w.sim.debugSettleInventory()
  assert.ok(pool(w).inventory && !w.sim.inventoryCard())
}

test('the attendance test works at Guy’s desk if the original chair was moved or burned', () => {
  for (const burned of [false, true]) {
    let w = new World(5)
    w.go('office', null)
    const save = w.save()
    save.book.cases['pool-plant'].filed = true
    save.book.cases['out-to-lunch'].accepted = true
    const props = save.saves.office.props
    const chair = props.find(p => p.id === outToLunch.chair)!
    chair.p = { x: 11, y: 0.48, z: 8.5 }
    chair.gone = burned
    props.find(p => p.id === outToLunch.monitor)!.gone = true
    w = new World(1, save)
    w.sim.debugPlaceFish({ x: 0.85, y: 0, z: 5.6 })
    w.sim.fish.facing = { x: 1, z: 0 }
    hold(w, {}, 0.25)
    assert.deepEqual(w.sim.target, { kind: 'piece', id: outToLunch.desk })
    assert.equal(w.sim.verbs().use, 'Pull up Guy’s chair')
    assert.ok(said(hold(w, { use: true }, DT)).includes('GUY: PRESENT'))
    assert.deepEqual(w.sim.auditSeat, w.sim.room.props.find(p => p.id === outToLunch.chair)!.at)
    w = reload(w)
    assert.equal(w.sim.auditSeat, null)
    assert.ok(w.book.cases['out-to-lunch'].chairTested)
    assert.ok(Math.abs(w.sim.fish.pos.x - 0.85) < 0.01)
    assert.equal(w.sim.props.has(outToLunch.monitor), false)
    assert.equal(w.sim.lunchChairAtDesk(), false)
    assert.equal(w.sim.props.has(outToLunch.chair), !burned)
  }
})

test('from a fresh save: brief, find, file too early, a different plant, verify, reload, file, revisit', () => {
  let w = new World(7)
  assert.equal(readout(w.book), null, 'no case before the brief')

  // The brief, at Fish's desk. Its button says what it will do.
  w.go('office', null)
  w.sim.debugPlaceFish(spots.desk.at)
  w.sim.fish.facing = spots.desk.facing
  hold(w, {}, 0.2)
  assert.equal(w.sim.verbs().use, 'Check in-tray')
  let evs = touch(w, 'desk', 'use')
  let lines = said(evs)
  assert.ok(lines.includes('Greetings office!') && lines.includes('Then what are you doing here? Go! Begone!'), lines.join(' / '))
  assert.ok(lines.includes('Room 702 lists one plant. Potted. On the porch.'))
  assert.ok(pool(w).accepted && saved(evs), 'the brief is taken, and saved straight away')
  // The Manager turned to face Fish, across the office.
  assert.ok(w.sim.npcs.get(poolPlant.manager)!.facing.z > 0.5)
  assert.ok(readout(w.book)?.question.includes('live at the pool'))

  // Found: presence, not residence.
  evs = touch(w, 'plant', 'use')
  lines = said(evs)
  assert.ok(lines.includes('Being here is not living here.'), lines.join(' / '))
  assert.ok(pool(w).found && !pool(w).verified && saved(evs))

  // Too early to file. The desk says why, and what's missing.
  evs = touch(w, 'desk', 'use')
  lines = said(evs)
  assert.ok(lines.includes('Not ready to file.') && lines.includes('Residence: not established.'), lines.join(' / '))
  assert.ok(lines.includes('Somebody at the pool might know. Or something there might show it.'))
  assert.ok(!pool(w).filed && w.book.balance === 0 && !saved(evs))
  assert.equal(w.sim.verbs().use, 'Read case')

  // The waiting room's planter is a plant on record, not evidence.
  lines = said(touch(w, 'planter', 'account'))
  assert.ok(lines.includes('Plant status: watching.'), lines.join(' / '))
  assert.ok(!pool(w).verified)

  // The swimmer has been here all along: residence.
  evs = touch(w, 'swimmer', 'use')
  lines = said(evs)
  assert.ok(lines.includes('The plant? It came down from the porch.') && lines.includes('Residence: established.'), lines.join(' / '))
  assert.ok(pool(w).verified && saved(evs))
  assert.deepEqual(pool(w).leads, ['swimmer'])
  settle(w)

  // Leave, reload: nothing is lost.
  w.go('lobby', null)
  w = reload(w)
  assert.ok(pool(w).accepted && pool(w).found && pool(w).verified && !pool(w).filed)

  // File it: the finding, the payday skit, the pay, once.
  w.go('office', null)
  w.sim.debugPlaceFish(spots.desk.at)
  w.sim.fish.facing = spots.desk.facing
  hold(w, {}, 0.2)
  assert.equal(w.sim.verbs().use, 'File case')
  evs = touch(w, 'desk', 'use')
  lines = said(evs)
  assert.ok(lines.includes('Finding: it lives at the pool now.') && lines.includes('Per the swimmer: it came down from the porch and stayed.'), lines.join(' / '))
  assert.ok(lines.includes('*accounts logged*') && lines.includes(`*${PAY['pool-plant']}$ has been deposited into your account*`))
  assert.ok(lines.includes('COUGH COUGH COUGH COUGH COUGH'))
  assert.ok(pool(w).filed && saved(evs))
  assert.deepEqual(pool(w).finding, { answer: 'lives at the pool', basis: ['swimmer'] })
  assert.equal(w.book.balance, PAY['pool-plant'])

  // Back at the desk, and after a reload: no second skit, no second pay.
  for (let i = 0; i < 2; i++) {
    lines = said(touch(w, 'desk', 'use'))
    if (i === 0) assert.ok(lines.includes('Thanks. Guy.'))
    else assert.ok(lines.includes('Case: Out to Lunch.'))
    assert.equal(w.book.balance, PAY['pool-plant'])
    w = reload(w)
  }
  assert.equal(readout(w.book)?.title, 'Out to Lunch')
})

test('the bucket is a second way to verify, independent of the swimmer', () => {
  const w = new World(8)
  touch(w, 'desk', 'use')
  touch(w, 'plant', 'account')
  const lines = said(touch(w, 'bucket', 'account'))
  assert.ok(lines.includes('WATER THE PLANT. DAILY. HERE. — THE POOL') && lines.includes('Residence: established.'), lines.join(' / '))
  assert.ok(pool(w).verified)
  // Both routes: the second corroborates, and both go on file.
  assert.ok(said(touch(w, 'swimmer', 'use')).includes('Residence: corroborated.'))
  settle(w)
  touch(w, 'desk', 'use')
  assert.deepEqual(pool(w).finding?.basis, ['bucket', 'swimmer'])
})

test("before the brief, the swimmer and the bucket are just themselves; the listing is in Room 702", () => {
  const w = new World(9)
  assert.deepEqual(said(touch(w, 'swimmer', 'use')), ['Do you remember the sun?'])
  assert.ok(!said(touch(w, 'bucket', 'account')).some((l) => l.includes('schedule')))
  const lines = said(touch(w, 'listing', 'use'))
  assert.ok(lines.includes('Plant status: not on the porch.'), lines.join(' / '))
  assert.ok(!pool(w).verified && !pool(w).accepted)
})

test('found and verified before the brief: the brief says so, and the desk files next', () => {
  const w = new World(10)
  assert.ok(said(touch(w, 'plant', 'account')).includes('This is not Room 702.'))
  assert.ok(said(touch(w, 'swimmer', 'use')).includes('Residence: established.'), 'once he has seen it, he can ask')
  settle(w)
  const lines = said(touch(w, 'desk', 'use'))
  assert.ok(lines.includes('I have seen it. At the pool. The pot says 702.') && lines.includes('Then file it, FishyWishy! Right there! he hoo!'), lines.join(' / '))
  assert.ok(said(touch(w, 'desk', 'use')).includes('*accounts logged*'))
  assert.ok(pool(w).filed)
})

test('verified before being seen: the desk asks Fish to see it himself', () => {
  const w = new World(11)
  touch(w, 'desk', 'use')
  assert.ok(said(touch(w, 'bucket', 'account')).includes('Plant: not seen yet. I should see it myself.'))
  const lines = said(touch(w, 'desk', 'use'))
  assert.ok(lines.includes('I should see it myself before I file.') && lines.includes('Not ready to file.'), lines.join(' / '))
  const observed = said(touch(w, 'plant', 'use'))
  assert.ok(observed.includes('Presence: confirmed. Residence: already established.'))
  settle(w)
  assert.ok(said(touch(w, 'desk', 'use')).includes('*accounts logged*'))
})

test("hitting the swimmer or shoving the plant can't strand the case", () => {
  const w = new World(12)
  touch(w, 'desk', 'use')
  touch(w, 'swimmer', 'hit' as 'use') // A blow first: she flinches...
  hold(w, { hit: true }, 0.6)
  assert.ok(w.sim.npcs.get(poolPlant.swimmer)!.hits > 0)
  // ...and still answers the question.
  assert.ok(said(touch(w, 'swimmer', 'use')).includes('Residence: established.'))
  // Shoved about, the plant is still the plant, still in the pool, and won't burn.
  w.sim.debugPlaceFish(spots.plant.at)
  for (let i = 0; i < 3; i++) hold(w, { hit: true }, 0.5)
  const p = w.sim.props.get(poolPlant.plant)!
  assert.ok(!p.gone && !p.spec.flammable && !p.spec.liftable)
  w.go('lobby', null)
  w.go('pool', null)
  assert.ok(w.sim.props.has(poolPlant.plant))
})

test('an old (version 1) save loads with a fresh casebook, and gains the plant and the listing', () => {
  const w = new World(13)
  w.go('pool', null)
  w.go('porch', null) // via nowhere: rooms keep saves whatever the route
  w.go('lobby', null)
  const v2 = JSON.parse(JSON.stringify(w.save())) as WorldSave
  // As a save from before cases: no book, and rooms saved before the plant and listing were placed.
  const v1 = { ...v2, version: 1 } as Record<string, unknown>
  delete v1.book
  for (const key of ['pool', 'porch']) {
    const s = v2.saves[key]
    s.props = s.props.filter((p) => p.id !== poolPlant.plant && p.id !== poolPlant.listing)
  }
  assert.ok(isWorldSave(v1))
  const old = new World(1, v1 as unknown as WorldSave)
  assert.equal(old.book.balance, 0)
  assert.ok(!pool(old).accepted)
  old.go('pool', null)
  assert.ok(old.sim.props.has(poolPlant.plant), 'the plant is in an old save\'s pool')
  old.go('porch', null)
  assert.ok(old.sim.props.has(poolPlant.listing), "and the listing in its Room 702")
  // Saved again, it's the current version.
  assert.equal(old.save().version, 2)
})

test('a damaged casebook is read as far as it can be trusted', () => {
  const b = readBook({ cases: { 'pool-plant': { accepted: true, found: 'yes', leads: ['swimmer', 'nonsense', 'swimmer'], filed: false } }, balance: 'lots', paid: [3, 'pay:x'] })
  assert.ok(b.cases['pool-plant'].accepted && !b.cases['pool-plant'].found)
  assert.deepEqual(b.cases['pool-plant'].leads, ['swimmer'])
  assert.equal(b.balance, 0)
  assert.deepEqual(b.paid, ['pay:x'])
  assert.deepEqual(readBook(undefined), readBook(null))
})

test('the case rooms keep their people and things where the case expects them', () => {
  const office = room('office')
  const mgr = office.npcs.find((n) => n.id === poolPlant.manager)!
  assert.ok(mgr && 'sheet' in mgr.look && mgr.look.sheet === 'business/office-manager')
  assert.ok(office.pieces.some((p) => p.id === poolPlant.desk))
  assert.ok(room('pool').props.some((p) => p.id === poolPlant.plant && p.always))
  assert.ok(room('porch').props.some((p) => p.id === poolPlant.listing && p.always && p.bolted))
  assert.ok(room('pool').npcs.some((n) => n.id === poolPlant.swimmer))
})


test('quest markers follow usable doors on every detour and reveal the next envelope after payday', () => {
  const w = new World(7)
  const pending = ['home']
  const seen = new Set<string>()
  while (pending.length) {
    const key = pending.pop()!
    if (seen.has(key)) continue
    seen.add(key)
    const r = room(key)
    pending.push(...r.doors.map(d => d.to), ...r.spots.flatMap(s => s.becomesDoor ? [s.becomesDoor.to] : []))
  }
  for (const start of seen) {
    let key = start
    const visited = new Set<string>()
    while (key !== 'office' && !visited.has(key)) {
      visited.add(key)
      w.go(key, null)
      const [marker] = questMarkers(w.sim)
      const exit = w.sim.room.doors.find(({ box }) =>
        marker?.at.x === (box.min.x + box.max.x) / 2 && marker.at.z === (box.min.z + box.max.z) / 2
        && marker.at.y > box.min.y && marker.at.y < box.max.y)
      assert.ok(exit, key + ' has a marker inside its onward door')
      key = exit.to
    }
    assert.equal(key, 'office', start + ' leads to work')
  }

  const labels = () => questMarkers(w.sim).map(m => m.label)
  w.go('office', null)
  assert.deepEqual(labels(), ['Check in-tray'])
  touch(w, 'desk', 'use')
  w.go('lobby', null)
  const [upstairs] = questMarkers(w.sim)
  assert.equal(upstairs.label, 'Pool · first gallery')
  assert.ok(upstairs.at.y > 3.6, 'pool exit is on the first gallery')
  w.go('pool', null)
  assert.deepEqual(labels(), ['Examine plant'])
  touch(w, 'plant', 'use')
  // By default the leads are the player's to find: nothing marks the swimmer or the bucket.
  assert.deepEqual(labels(), [])
  const allLabels = () => questMarkers(w.sim, 'all').map(m => m.label)
  assert.deepEqual(allLabels(), ['Account bucket', 'Ask swimmer'])
  assert.deepEqual(questMarkers(w.sim, 'off'), [])
  w.sim.debugPlaceProp(poolPlant.bucket, { x: 8, y: 1, z: 8 })
  assert.equal(questMarkers(w.sim, 'all')[0].at.x, 8)
  w.sim.props.get(poolPlant.bucket)!.gone = true
  assert.deepEqual(allLabels(), ['Ask swimmer'])
  touch(w, 'swimmer', 'use')
  assert.deepEqual(labels(), ['Check on Room 702'])
  w.go('porch', null)
  assert.deepEqual(labels(), ['Check the listing'])
  touch(w, 'listing', 'use')
  assert.deepEqual(labels(), [], 'no markers over the fight')
  assert.deepEqual(questMarkers(reload(w).sim).map(m => m.label), ['Check the listing'], 'after a reload, the listing is back on its wall')
  w.go('porch', null)
  settle(w)
  assert.deepEqual(labels(), ['Return to file'])
  assert.deepEqual(questMarkers(reload(w).sim).map(m => m.label), labels())
  w.go('office', null)
  assert.deepEqual(labels(), ['File case'])
  touch(w, 'desk', 'use')
  assert.deepEqual(questMarkers(reload(w).sim).map(m => m.label), ['Read Guy’s request'])
})

test('the office skits: the Manager walks right up to Fish, and BEGONE empties the office for the visit', () => {
  const w = new World(7)
  w.go('office', null)
  const lines = touch(w, 'desk', 'use').flatMap((e) => (e.t === 'say' ? [e.line] : []))
  const hi = lines.find((l) => l.text === 'Hi FishyWishy.')
  assert.equal(hi?.cue, 'approach')
  assert.equal(lines.find((l) => l.text === '*Yawn*')?.cue, 'yawn')
  // His way to Fish, round the desks, ends at Fish.
  const way = w.sim.wayToFish(poolPlant.manager)!
  assert.ok(way.length >= 2, 'not straight through the desks')
  const end = way[way.length - 1]
  assert.ok(Math.hypot(end.x - spots.desk.at.x, end.z - spots.desk.at.z) < 0.5)

  // The payday skit's BEGONE, as main plays it: everyone but Fish, gone at once.
  pool(w).found = pool(w).verified = pool(w).inventory = true
  pool(w).leads.push('swimmer')
  const filed = touch(w, 'desk', 'use').flatMap((e) => (e.t === 'say' ? [e.line] : []))
  assert.equal(filed.find((l) => l.text === "IF YOU AREN'T FISH BEGONE.")?.cue, 'begone')
  w.sim.begone()
  for (const n of w.sim.npcs.values()) assert.equal(n.state, 'gone', n.id)
  hold(w, {}, 0.2)
  assert.equal(w.sim.target?.kind === 'npc', false, 'nobody left to talk to')
  // Back next time.
  w.go('hallway', null)
  w.go('office', null)
  for (const n of w.sim.npcs.values()) assert.notEqual(n.state, 'gone', n.id)
})


test('Guy’s letter in a paid pool-plant save: both lead orders, resume, sign and pay once', () => {
  for (const order of [['lunch', 'chair'], ['chair', 'lunch']] as const) {
    let w = new World(27)
    const old = w.save()
    Object.assign(old.book.cases['pool-plant'], { accepted: true, verified: true, found: true, filed: true, leads: ['bucket'] })
    old.book.balance = 100
    old.book.paid = ['pay:pool-plant']
    Reflect.deleteProperty(old.book.cases, 'out-to-lunch')
    w = new World(1, old)
    assert.ok(said(touch(w, 'desk', 'use')).some(s => s.includes('Guy, Top Accountant')))
    assert.equal(readout(w.book)?.title, 'Out to Lunch')
    assert.deepEqual(questMarkers(w.sim).map(m => m.label), ['To the diner'])
    assert.deepEqual(questMarkers(w.sim, 'all').map(m => m.label), ['Try Guy’s chair', 'To the diner'])
    for (const lead of order) {
      const evs = touch(w, lead, 'use')
      assert.ok(saved(evs))
      const lines = said(evs)
      assert.ok(lines.includes(lead === 'chair' ? 'GUY: PRESENT' : 'Guy: at lunch.'), lines.join(' / '))
      w = reload(w)
      assert.equal(w.book.balance, 100)
      if (lead === order[0]) {
        touch(w, 'desk', 'use')
        assert.equal(w.book.cases['out-to-lunch'].filed, false)
      }
    }
    // Both findings in: Guy's desk still says present, and the correction goes in there first.
    assert.ok(said(touch(w, 'desk', 'use')).includes('I should enter the correction there before I file.'))
    assert.equal(w.book.cases['out-to-lunch'].filed, false)
    assert.deepEqual(questMarkers(w.sim).map(m => m.label), ['Enter the correction'])
    assert.equal(readout(w.book)?.known.length, 3)
    correct(w)
    w = reload(w)
    assert.ok(w.book.cases['out-to-lunch'].corrected, 'kept')
    assert.deepEqual(questMarkers(w.sim).map(m => m.label), ['File correction'])
    const evs = touch(w, 'desk', 'use')
    assert.ok(said(evs).includes('Yeah, but I wasn’t here.'))
    assert.ok(saved(evs))
    w = reload(w)
    assert.equal(w.book.balance, 100, 'signing the correction precedes payday')
    assert.deepEqual(questMarkers(w.sim).map(m => m.label), ['Collect pay'])
    const resume = touch(w, 'desk', 'use').flatMap(e => e.t === 'say' ? [e.line] : [])
    const shout = resume.findIndex(l => l.speaker === poolPlant.manager && l.cue === 'shout')
    assert.ok(shout >= 0 && resume.findIndex(l => l.cue === 'lunch-pay') > shout)
    assert.equal(collectLunchPay(w.book), PAY['out-to-lunch'])
    w = reload(w)
    assert.equal(collectLunchPay(w.book), 0)
    assert.deepEqual(questMarkers(w.sim).map(m => m.label), ['Check empty tray'])
    assert.ok(said(touch(w, 'desk', 'use')).includes('What do I call him?'))
    assert.ok(readout(reload(w).book)?.question.includes('garden'))
    assert.deepEqual(questMarkers(w.sim).map(m => m.label), ['To the Spirits Garden'])
    assert.deepEqual(w.book.paid, ['pay:pool-plant', 'pay:out-to-lunch'])
    assert.equal(w.book.balance, 100 + PAY['out-to-lunch'])
  }
})

test('Guy walks out after the letter, is catchable at lunch, and comes back for filing', () => {
  let w = new World(18)
  w.go('office', null)
  pool(w).accepted = pool(w).filed = true
  w.sim.begone() // The first payday sent everyone out for this visit.
  touch(w, 'desk', 'use')
  const origin = w.sim.npc(outToLunch.guy).place.at
  hold(w, {}, 1.3)
  const walking = w.sim.npc(outToLunch.guy)
  assert.ok(walking.walking && Math.hypot(walking.pos.x - origin.x, walking.pos.z - origin.z) > 0.8)
  w = reload(w)
  assert.ok(Math.hypot(w.sim.npc(outToLunch.guy).pos.x - walking.pos.x, w.sim.npc(outToLunch.guy).pos.z - walking.pos.z) < 0.1)
  hold(w, {}, 10)
  const gone = w.sim.npc(outToLunch.guy)
  assert.equal(gone.state, 'gone')
  assert.ok(gone.pos.z > 9, 'walked to the office door')
  w = reload(w)
  assert.equal(w.sim.npc(outToLunch.guy).state, 'gone')

  w.go('diner', null)
  w = reload(w)
  const guy = w.sim.npc(outToLunch.guy)
  assert.ok(guy.pos.x > 10, 'Guy enters the diner from the gallery')
  hold(w, {}, 10)
  assert.ok(Math.hypot(guy.pos.x - guy.place.at.x, guy.pos.z - guy.place.at.z) < 0.25, 'Guy walks to the counter')
  assert.equal(guy.state, 'idle')
  w.sim.debugPlaceFish({ x: guy.pos.x + 0.9, y: 0, z: guy.pos.z })
  w.sim.fish.facing = { x: -1, z: 0 }
  hold(w, {}, 0.2)
  assert.deepEqual(w.sim.target, { kind: 'npc', id: outToLunch.guy })
  assert.ok(said(hold(w, { use: true }, DT)).includes('Guy: at lunch.'))
  assert.ok(w.book.cases['out-to-lunch'].lunchSeen)
  w.go('office', null)
  assert.equal(w.sim.npc(outToLunch.guy).state, 'gone')
  touch(w, 'chair', 'use')
  assert.equal(w.sim.npc(outToLunch.guy).state, 'gone', 'still at lunch until his desk takes the correction')
  correct(w)
  assert.equal(w.sim.npc(outToLunch.guy).state, 'idle')
  hold(w, {}, 10)
  assert.ok(Math.hypot(w.sim.npc(outToLunch.guy).pos.x - origin.x, w.sim.npc(outToLunch.guy).pos.z - origin.z) < 0.25)
  w.go('diner', null)
  assert.ok(!w.sim.npcs.has(outToLunch.guy))
})

test('the first good look at Guy, once, wherever Fish meets him, kept across a reload', () => {
  let w = new World(7)
  w.go('office', null)
  const guy = w.sim.npcs.get(outToLunch.guy)!
  w.sim.debugPlaceFish({ x: guy.pos.x + 4, y: 0, z: guy.pos.z })
  assert.ok(!said(hold(w, {}, 0.3)).includes('His skin... so smooth...'), 'not from across the room')
  w.sim.debugPlaceFish({ x: guy.pos.x + 1.4, y: 0, z: guy.pos.z })
  const lines = said(hold(w, {}, 0.3))
  assert.deepEqual(lines.slice(0, 5), ['...', 'His skin... so smooth...', 'I wish I could wear it.', 'A great day to be human! :)', 'Yeah, man.'])
  assert.ok(w.book.cases['out-to-lunch'].seenGuy)
  w.sim.debugPlaceFish({ x: guy.pos.x + 4, y: 0, z: guy.pos.z })
  hold(w, {}, 0.2)
  w.sim.debugPlaceFish({ x: guy.pos.x + 1.4, y: 0, z: guy.pos.z })
  assert.ok(!said(hold(w, {}, 0.3)).includes('I wish I could wear it.'), 'once')
  w = reload(w)
  assert.ok(w.book.cases['out-to-lunch'].seenGuy, 'before any case about him, too')
})

test("Room 702's Inventory: checking the listing brings it on; it relists, takes the finding, holds the door and is amended", () => {
  const w = new World(21)
  touch(w, 'desk', 'use')
  touch(w, 'plant', 'use')
  assert.ok(said(touch(w, 'bucket', 'account')).includes('Residence: established.'))
  assert.equal(w.sim.inventoryCard(), null, 'nothing happens at the pool')
  // Up to Room 702: the listing still lists it on the porch.
  let lines = said(touch(w, 'listing', 'use'))
  assert.ok(lines.includes('*The listing comes off the wall.*') && lines.includes('*The door shuts.*'), lines.join(' / '))
  const sim = () => w.sim
  const npc = (id: string) => sim().npcs.get(id)!
  for (const id of [LISTING, itemId('bed'), itemId('rocker'), itemId('painting')]) assert.ok(npc(id).hostile, id + ' is after him')
  assert.equal(sim().target?.id === 'porch:listing', false, 'the wall listing is off its wall')
  const loose = [...sim().props.values()].filter((p) => p.id !== 'porch:listing' && p.spec.liftable)
  assert.ok(loose.length >= 8, 'things to fight with')

  // The door holds while it's on.
  const door = sim().room.doors[0].box
  sim().debugPlaceFish({ x: (door.min.x + door.max.x) / 2, y: 0, z: (door.min.z + door.max.z) / 2 })
  const atDoor = hold(w, {}, 0.3)
  assert.ok(!atDoor.some((e) => e.t === 'door') && atDoor.some((e) => e.t === 'pop' && e.text === 'Room 702 is collecting'))

  // Face to face with something, out in the open strip.
  const meet = (id: string) => {
    sim().debugPlaceNpc(id, { x: 7, y: 0, z: 1.8 })
    sim().debugPlaceFish({ x: 6.1, y: 0, z: 1.8 })
    sim().fish.facing = { x: 1, z: 0 }
    hold(w, {}, 0.05)
  }
  // A blow on the listing does nothing while its items stand.
  const card = npc(LISTING)
  meet(LISTING)
  assert.ok(hold(w, { hit: true }, 0.3).some((e) => e.t === 'pop' && e.text === 'listed'))
  assert.equal(card.hp, card.maxHp)

  // Strike off the bed. The listing winds up to relist it, and a blow breaks that off.
  const bed = npc(itemId('bed'))
  bed.hp = 1
  meet(bed.id)
  let evs = hold(w, { hit: true }, 0.4)
  // Said over the fight, never in a box that stops it.
  assert.ok(evs.some((e) => e.t === 'pop' && e.text === 'struck off') && bed.state === 'gone')
  assert.deepEqual(said(evs), [])
  assert.deepEqual(sim().inventoryCard()!.filter((l) => l.struck).map((l) => l.text), ['1 BED'])
  meet(LISTING)
  card.strikeCd = 0
  card.state = 'chase'
  sim().debugPlaceFish({ x: 3, y: 0, z: 1.8 })
  hold(w, {}, 0.1)
  assert.equal(card.move?.kind, 'relist', 'winding up to relist')
  sim().debugPlaceFish({ x: 6.1, y: 0, z: 1.8 })
  sim().fish.facing = { x: 1, z: 0 }
  hold(w, {}, 0.05)
  assert.ok(hold(w, { hit: true }, 0.3).some((e) => e.t === 'pop' && e.text === 'interrupted'))
  assert.equal(bed.state, 'gone')
  // Left alone, it relists.
  card.strikeCd = 0
  card.state = 'chase'
  sim().debugPlaceFish({ x: 2, y: 0, z: 1.2 })
  evs = hold(w, {}, 3)
  assert.ok(evs.some((e) => e.t === 'pop' && e.text === 'RELISTED: 1 BED') && bed.state !== 'gone')
  assert.deepEqual(said(evs), [])

  // Account the listing: Fish reads it his finding, once, and it strikes its own first line.
  meet(LISTING)
  lines = said(hold(w, { account: true }, 0.1))
  assert.ok(lines.includes('Per the bucket: watered here, daily.') && lines.some((l) => l.includes('The listing strikes a line: 1 BED.')), lines.join(' / '))
  assert.ok(said(hold(w, { account: true }, 0.1)).includes('I have said it.'))

  // Strike off the rest, then one blow amends it.
  for (const k of ['rocker', 'painting'] as const) {
    const n = npc(itemId(k))
    n.hp = 1
    meet(n.id)
    hold(w, { hit: true }, 0.4)
    assert.equal(n.state, 'gone', k + ' struck off')
  }
  assert.ok(sim().inventoryCard()!.slice(0, 3).every((l) => l.struck))
  card.hp = 1
  meet(LISTING)
  lines = said(hold(w, { hit: true }, 0.4))
  assert.ok(lines.includes('1 PLANT, POTTED, AT THE POOL.') && pool(w).inventory && !sim().inventoryCard(), lines.join(' / '))

  // Settled: the door lets him out, the listing on the wall says so, and the desk files it.
  assert.ok(said(touch(w, 'listing', 'use')).includes('Amended.'))
  w.go('corridor', null)
  w.go('porch', null)
  assert.equal(sim().npcs.has(LISTING), false)
  assert.ok(said(touch(w, 'desk', 'use')).includes('*accounts logged*'))
})

test("Guy's desk: the terminal counts the chair, clocks it back in, is interrupted, and takes the correction", () => {
  let w = new World(12)
  w.go('office', null)
  pool(w).accepted = pool(w).filed = true
  Object.assign(w.book.cases['out-to-lunch'], { accepted: true, lunchSeen: true, chairTested: true })
  let lines = said(atGuysDesk(w))
  assert.ok(lines.includes('FISH: NOT ON FILE AT THIS DESK.'), lines.join(' / '))
  const sim = () => w.sim
  const n = sim().npc('office:terminal')
  assert.ok(n.hostile && sim().inFight)
  for (const id of ['office:typist', 'office:manager', outToLunch.guy]) assert.equal(sim().npc(id).state, 'gone', id + ' cleared out')
  assert.deepEqual(sim().attendanceCard(), { score: '100.00', present: true })
  assert.deepEqual(questMarkers(sim()), [], 'no markers over the fight')
  const strike = () => {
    sim().debugPlaceFish({ x: n.pos.x + 0.95, y: 0, z: n.pos.z })
    for (const t of [0.15, 0.05]) {
      sim().fish.facing = { x: -1, z: 0 }
      hold(w, {}, t)
    }
    sim().fish.cooldown = 0
    sim().fish.invuln = 99
    return hold(w, { hit: true }, 0.3)
  }
  // The chair is at the desk: somebody is present, and a blow doesn't count.
  n.strikeCd = 99
  n.fetchCd = 99
  assert.ok(strike().some((e) => e.t === 'pop' && e.text === 'PRESENT'))
  assert.equal(n.hp, n.maxHp)
  // Get the chair away, and it does.
  sim().debugPlaceProp(outToLunch.chair, { x: 8, y: 0, z: 8 })
  hold(w, {}, 0.3)
  assert.equal(sim().attendanceCard()!.present, false)
  strike()
  assert.ok(n.hp < n.maxHp, 'hurt with the chair away')
  assert.ok(+sim().attendanceCard()!.score < 100 && +sim().attendanceCard()!.score > 99)
  // It winds up to clock the chair back in; a blow breaks that off.
  n.fetchCd = 0
  n.state = 'chase'
  hold(w, {}, 0.1)
  assert.equal(n.move?.kind, 'clockin')
  assert.ok(strike().some((e) => e.t === 'pop' && e.text === 'interrupted'))
  assert.equal(sim().lunchChairAtDesk(), false)
  // Left alone, it clocks in: the chair is back, and some of the score.
  const before = n.hp
  n.fetchCd = 0
  n.state = 'chase'
  sim().debugPlaceFish({ x: 11, y: 0, z: 8 })
  const evs = hold(w, {}, 3)
  assert.ok(evs.some((e) => e.t === 'pop' && e.text === 'CLOCKED IN'))
  assert.deepEqual(said(evs), [], 'nothing stops the fight to say so')
  hold(w, {}, 0.3)
  assert.ok(sim().lunchChairAtDesk() && n.hp > before)
  // A reload mid-fight: the terminal is back on the desk, to be entered again, shorter.
  const again = reload(w)
  assert.equal(again.sim.attendanceCard(), null)
  assert.ok(said(atGuysDesk(again)).includes('Correction. Again.'))
  // The last of the point.
  n.fetchCd = 99
  sim().debugPlaceProp(outToLunch.chair, { x: 8, y: 0, z: 8 })
  hold(w, {}, 0.3)
  n.hp = 1
  lines = said(strike())
  assert.ok(lines.includes('CORRECTION: PENDING SIGNATURE.'), lines.join(' / '))
  assert.ok(w.book.cases['out-to-lunch'].corrected && !sim().attendanceCard() && !sim().inFight)
  assert.equal(sim().npc('office:typist').state, 'idle', 'the office comes back')
  assert.equal(sim().npc(outToLunch.guy).state, 'idle', 'and Guy walks in from lunch')
  assert.ok(said(atGuysDesk(w)).includes('Entered.'))
  w = reload(w)
  assert.equal(w.sim.npcs.has('office:terminal') && w.sim.npc('office:terminal').state !== 'gone', false)
  assert.ok(said(touch(w, 'desk', 'use')).includes('Yeah, but I wasn’t here.'))
})

test('a save that already checked the empty tray can reach the garden and file the final account', () => {
  let w = new World(17)
  w.go('office', null)
  const old = w.save()
  Object.assign(old.book.cases['pool-plant'], { accepted: true, found: true, verified: true, filed: true })
  Object.assign(old.book.cases['out-to-lunch'], { filed: true, trayChecked: true })
  Reflect.deleteProperty(old.book.cases, 'stir')
  w = new World(1, old)
  touch(w, 'desk', 'use')
  assert.equal(w.book.cases.stir.filed, false)

  const visited = new Set<string>()
  while (w.roomKey !== 'garden') {
    assert.ok(!visited.has(w.roomKey), 'the garden markers form an onward route')
    visited.add(w.roomKey)
    const [marker] = questMarkers(w.sim)
    const door = w.sim.room.doors.find(d => marker.at.x === (d.box.min.x + d.box.max.x) / 2 && marker.at.z === (d.box.min.z + d.box.max.z) / 2)
    assert.ok(door, 'marker on a door in ' + w.roomKey)
    w.go(door.to, null)
  }
  assert.ok(w.sim.npcs.has('garden:stir'))
  assert.equal(questMarkers(w.sim)[0]?.label, 'Speak to the new arrival')
  // The garden encounter is exercised separately. Resume here with the account heard.
  Object.assign(w.book.cases.stir, { introduced: true, heard: true })
  w = reload(w)
  assert.equal(questMarkers(w.sim)[0]?.label, 'Return to file')
  w.sim.debugPlaceFish({ x: 9.1, y: 0, z: 4.45 })
  w.sim.fish.facing = { x: 1, z: 0 }
  hold(w, {}, 0.1)
  assert.equal(w.sim.target?.id, 'garden:stir')
  assert.equal(w.sim.verbs().account, 'Reread testimony')
  assert.equal(w.sim.verbs().use, 'Talk to Stir')
  assert.ok(said(hold(w, { use: true }, 0.1)).includes('Word for word. Then again, neater.'))
  const reread = hold(w, { account: true }, 0.1)
  assert.ok(said(reread).some(line => line.includes('Leaves. That’s all. Leaves.')))
  assert.ok(said(reread).includes('Tell her I didn’t stand her up.'))
  assert.ok(!saved(reread) && !w.sim.stirHold && !w.book.cases.stir.filed)
  const filed = touch(w, 'desk', 'use')
  assert.ok(saved(filed))
  assert.ok(filed.some(e => e.t === 'say' && e.line.cue === 'stir-ending'))
  w = reload(w)
  assert.ok(w.book.cases.stir.filed)
  assert.deepEqual(questMarkers(w.sim), [])
  assert.ok(!touch(w, 'desk', 'use').some(e => e.t === 'say' && e.line.cue === 'stir-ending'))
})
