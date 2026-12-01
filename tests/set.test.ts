import assert from 'node:assert/strict'
import test from 'node:test'
import { uhhHouse, LOFT_TOP } from '../src/set/room.ts'
import { DT, initPhysics, JUMP_H, noInput, Sim, type Input, type MovePace } from '../src/set/sim.ts'

await initPhysics()

const fresh = () => new Sim(uhhHouse, { seed: 7 })
const openFloor = { ...uhhHouse, pieces: uhhHouse.pieces.filter((p) => p.id === 'floor'), npcs: [], props: [] }

// Hold an input for a while. Button presses (jump, use, hit, account) fire on the first step only.
function hold(sim: Sim, input: Partial<Input>, seconds: number, each?: (sim: Sim) => void) {
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i++) {
    const first = i === 0
    sim.step({ ...noInput(), ...input, jump: first && !!input.jump, use: first && !!input.use, hit: first && !!input.hit, account: first && !!input.account })
    each?.(sim)
  }
}
const settle = (sim: Sim) => hold(sim, {}, 0.4)

test('keyboard movement eases in, caps diagonal speed, and stops within a short step', () => {
  const move = (mx: number, pace: MovePace) => {
    const sim = new Sim(openFloor, { at: { x: 7, y: 0, z: 4 } })
    settle(sim)
    hold(sim, { mx, mz: -1, pace, keyboardMove: true }, DT)
    assert.ok(sim.fish.moving < 0.5, 'the first frame eases into movement')
    hold(sim, { mx, mz: -1, pace, keyboardMove: true }, 0.3)
    return sim
  }
  const run = move(0, 'run')
  assert.ok(run.fish.moving > 5 && run.fish.moving < 5.6)
  const jog = move(0, 'jog')
  assert.ok(jog.fish.moving > 4 && jog.fish.moving < 4.4)
  assert.ok(Math.abs(move(1, 'jog').fish.moving - jog.fish.moving) < 0.05)
  const walk = move(0, 'walk')
  assert.ok(walk.fish.moving > 2.8 && walk.fish.moving < 3.2)

  const before = run.fish.pos.z
  hold(run, {}, 0.15)
  assert.ok(run.fish.moving < 0.05)
  assert.ok(Math.abs(run.fish.pos.z - before) < 0.35)
})

test('Fish slows immediately when swinging and resumes running when the swing ends', () => {
  const sim = new Sim(openFloor, { at: { x: 7, y: 0, z: 7 } })
  const run = { mz: -1, pace: 'run', keyboardMove: true } as const
  settle(sim)
  hold(sim, run, 0.3)
  const speed = sim.fish.moving

  hold(sim, { ...run, hit: true }, 0.2, ({ fish }) => {
    assert.ok(fish.swing > 0)
    assert.ok(fish.moving > 0 && fish.moving < speed / 2)
  })
  hold(sim, run, 0.05)
  assert.equal(sim.fish.swing, 0)
  assert.ok(Math.abs(sim.fish.moving - speed) < 0.08)
})

test('holding direction through a jump keeps the same horizontal pace', () => {
  for (const pace of ['walk', 'jog', 'run'] as const) {
    const sim = new Sim(openFloor, { at: { x: 7, y: 0, z: 6 } })
    settle(sim)
    const move = { mx: 1, mz: -1, pace, keyboardMove: true }
    hold(sim, move, 0.35)
    const speed = sim.fish.moving
    let prev = sim.fish.pos
    let leftFloor = false
    hold(sim, { ...move, jump: true, jumpHeld: true }, 0.85, ({ fish }) => {
      if (!fish.grounded) {
        leftFloor = true
        const actual = Math.hypot(fish.pos.x - prev.x, fish.pos.z - prev.z) / DT
        assert.ok(Math.abs(actual - speed) < 0.08, `${pace} speed changed from ${speed} to ${actual}`)
      }
      prev = fish.pos
    })
    assert.ok(leftFloor && sim.fish.grounded, 'Fish took off and landed')
    assert.ok(Math.abs(sim.fish.moving - speed) < 0.08, 'returns to the same speed on the ground')
  }
})

test('Fish stands on the floor and a held jump rises about 1.3 units', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 7, y: 0.2, z: 7 })
  settle(sim)
  assert.ok(Math.abs(sim.fish.pos.y) < 0.06, `on the floor, y=${sim.fish.pos.y}`)
  let top = 0
  hold(sim, { jump: true, jumpHeld: true }, 1, (s) => (top = Math.max(top, s.fish.pos.y)))
  assert.ok(Math.abs(top - JUMP_H) < 0.15, `apex ${top}`)
  assert.ok(Math.abs(sim.fish.pos.y) < 0.06, 'lands again')
})

test('letting go of jump early makes a shorter hop', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 7, y: 0, z: 7 })
  settle(sim)
  let top = 0
  hold(sim, { jump: true, jumpHeld: true }, 0.06)
  hold(sim, {}, 0.8, (s) => (top = Math.max(top, s.fish.pos.y)))
  assert.ok(top < JUMP_H * 0.6, `short hop apex ${top}`)
})

test('Fish can climb onto the filing cabinet but cannot reach the high shelf from it', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 11, y: 0, z: 3.3 })
  settle(sim)
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 0.32)
  hold(sim, {}, 0.4)
  assert.ok(Math.abs(sim.fish.pos.y - 1.1) < 0.08, `on the cabinet, y=${sim.fish.pos.y}`)
  let top = 0
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 1.2, (s) => (top = Math.max(top, s.fish.pos.y)))
  assert.ok(top < LOFT_TOP - 0.1, `never reaches the shelf, top=${top}`)
  assert.ok(sim.fish.pos.y < LOFT_TOP - 0.5)
})

test('a stool stacked on the cabinet gets Fish up to the shelf', () => {
  const sim = fresh()
  sim.debugPlaceProp('stool', { x: 11, y: 1.1, z: 2.25 })
  sim.debugPlaceFish({ x: 11, y: 1.7, z: 2.25 })
  settle(sim)
  assert.ok(Math.abs(sim.fish.pos.y - 1.65) < 0.08, `on the stool, y=${sim.fish.pos.y}`)
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 1)
  hold(sim, {}, 0.3)
  assert.ok(Math.abs(sim.fish.pos.y - LOFT_TOP) < 0.08, `on the shelf, y=${sim.fish.pos.y}`)
})

test('jumping off the bed reaches the shelf too', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 12.9, y: 0.6, z: 3.1 })
  settle(sim)
  assert.ok(sim.fish.onBed, 'standing on the bed')
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 1)
  hold(sim, {}, 0.3)
  assert.ok(Math.abs(sim.fish.pos.y - LOFT_TOP) < 0.08, `on the shelf, y=${sim.fish.pos.y}`)
  // The Form someone filed up there.
  hold(sim, { mx: -0.2, mz: -1 }, 0.3)
  assert.equal(sim.forms['MED-5'], 1)
})

test('the same blow sends a light bin farther than a heavy stool', () => {
  const travel = (id: 'bin' | 'stool') => {
    const sim = fresh()
    sim.debugPlaceProp(id, { x: 7, y: 0, z: 5.6 })
    sim.debugPlaceNpc('uhh', { x: 1, y: 0, z: 7 })
    sim.debugPlaceFish({ x: 7, y: 0, z: 6.5 })
    settle(sim)
    const before = sim.props.get(id)!.body.translation()
    hold(sim, { hit: true }, 2.5)
    const after = sim.props.get(id)!.body.translation()
    return Math.hypot(after.x - before.x, after.z - before.z)
  }
  const bin = travel('bin'),
    stool = travel('stool')
  assert.ok(stool > 0.4, `stool moves, ${stool}`)
  assert.ok(bin > stool * 1.6, `bin ${bin} vs stool ${stool}`)
})

test('an unfiled pouf cannot be touched until Fish accounts for it', () => {
  let sim = fresh()
  sim.debugPlaceFish({ x: 4.6, y: 0, z: 4.5 })
  settle(sim)
  hold(sim, { mz: -1 }, 0.5)
  assert.ok(sim.fish.pos.z < 3.4, `walked through it, z=${sim.fish.pos.z}`)

  sim = fresh()
  sim.debugPlaceFish({ x: 4.6, y: 0, z: 4.4 })
  settle(sim)
  assert.deepEqual(sim.target, { kind: 'prop', id: 'pouf-a' })
  assert.equal(sim.verbs().use, 'Account it')
  hold(sim, { use: true }, 0.1)
  assert.ok(sim.props.get('pouf-a')!.known)
  assert.ok(sim.drain().some((e) => e.t === 'say'))
  hold(sim, { mz: -1 }, 0.9) // Leaning a moment before the shove starts.
  assert.ok(sim.props.get('pouf-a')!.body.translation().z < 3.2, 'now Fish pushes it')
})

test('the Uhh winds up, then hits the marked area', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 7, y: 0, z: 5.6 })
  settle(sim)
  let windup = false
  hold(sim, {}, 2.5, (s) => (windup ||= s.npc('uhh').state === 'windup'))
  assert.ok(windup, 'it telegraphed first')
  assert.ok(sim.npc('uhh').hostile)
  assert.ok(sim.fish.hp < 544, `Fish took a hit, hp=${sim.fish.hp}`)
})

test('jumping as the wind-up ends clears the blow', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 7, y: 0, z: 5.6 })
  settle(sim)
  let jumped = false
  for (let i = 0; i < 240; i++) {
    const m = sim.npc('uhh').move
    const jump = !jumped && !!m && m.kind !== 'strike' && m.dur - m.t < 0.22
    if (jump) jumped = true
    sim.step({ ...noInput(), jump, jumpHeld: jumped })
    if (jumped && sim.npc('uhh').state === 'recover') break
  }
  assert.ok(jumped)
  assert.equal(sim.fish.hp, 544, 'the blow landed under him')
})

test('a thrown stool hits the Uhh much harder than a Review', () => {
  const sim = fresh()
  sim.debugPlaceNpc('uhh', { x: 7, y: 0, z: 3 })
  sim.debugPlaceProp('stool', { x: 7, y: 0, z: 5.7 })
  sim.debugPlaceFish({ x: 7, y: 0, z: 6.6 })
  settle(sim)
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.fish.held, 'stool')
  assert.equal(sim.verbs().hit, 'Throw stool')
  assert.equal(sim.aim?.end, 'npc', 'the preview says it will hit the Uhh')
  hold(sim, { hit: true }, 1)
  const lost = sim.npc('uhh').maxHp - sim.npc('uhh').hp
  assert.ok(lost >= 60, `stool impact did ${lost}`)
  assert.ok(lost > 19 * 4 - 20 * 2 + 10)
})

test('a jumping blow knocks the picture off the wall', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 1.6, y: 0, z: 0.5 })
  settle(sim)
  hold(sim, { jump: true, jumpHeld: true }, 0.25)
  hold(sim, { hit: true, jumpHeld: true }, 0.05)
  const pic = sim.props.get('picture')!
  assert.equal(pic.bolted, false)
  hold(sim, {}, 2)
  assert.ok(pic.body.translation().y < 0.5, 'it fell to the floor')
})

test('from the stool, the label and the blow agree: the picture comes off', () => {
  const sim = fresh()
  sim.debugPlaceProp('stool', { x: 1.6, y: 0, z: 0.85 })
  sim.debugPlaceFish({ x: 1.6, y: 0.7, z: 0.85 })
  settle(sim)
  assert.deepEqual(sim.target, { kind: 'prop', id: 'picture' })
  assert.equal(sim.verbs().hit, 'Knock picture loose')
  hold(sim, { hit: true }, 0.05)
  assert.equal(sim.props.get('picture')!.bolted, false)
})

test('a DEF-b2 Form unbolts the picture, and ART-f burns a stool away', () => {
  let sim = fresh()
  sim.debugPlaceProp('stool', { x: 1.6, y: 0, z: 0.85 })
  sim.debugPlaceFish({ x: 1.6, y: 0.7, z: 0.85 })
  settle(sim)
  sim.forms['DEF-b2'] = 1
  sim.fileForm('DEF-b2', false)
  assert.equal(sim.props.get('picture')!.bolted, false)
  assert.equal(sim.forms['DEF-b2'], 0)

  sim = fresh()
  sim.debugPlaceFish({ x: 1.7, y: 0, z: 2.7 })
  settle(sim)
  assert.deepEqual(sim.target, { kind: 'prop', id: 'stool' })
  sim.forms['ART-f'] = 1
  sim.fileForm('ART-f', false)
  assert.ok(sim.props.get('stool')!.burning > 0)
  hold(sim, {}, 8.5)
  assert.ok(sim.props.get('stool')!.gone, 'burned away')
})

test('the Uhh knocks a loose bin into Fish, and shows where it will go first', () => {
  const sim = fresh()
  sim.debugPlaceNpc('uhh', { x: 7, y: 0, z: 3 })
  sim.debugPlaceProp('bin', { x: 7, y: 0, z: 4.1 })
  sim.debugPlaceFish({ x: 7, y: 0, z: 6.6 })
  settle(sim)
  sim.debugAlert()
  let warned = false
  hold(sim, {}, 2.5, (s) => (warned ||= s.foeAim?.end === 'fish'))
  assert.ok(warned, 'the red preview ended on Fish')
  assert.ok(sim.fish.hp < 544, `the bin hit him, hp=${sim.fish.hp}`)
})

test('Put on filing cabinet sets the stool on top, even from a step back', () => {
  const sim = fresh()
  sim.debugPlaceProp('stool', { x: 11, y: 0, z: 3.9 })
  sim.debugPlaceFish({ x: 11, y: 0, z: 4.8 })
  settle(sim)
  hold(sim, { use: true }, 0.1)
  assert.equal(sim.fish.held, 'stool')
  sim.debugPlaceFish({ x: 11, y: 0, z: 3.6 })
  hold(sim, {}, 0.2)
  assert.deepEqual(sim.target, { kind: 'piece', id: 'cabinet' })
  assert.equal(sim.verbs().use, 'Put on filing cabinet')
  assert.ok(sim.drop && sim.drop.y > 1.1, 'the outline shows it on top')
  hold(sim, { use: true }, 1)
  const t = sim.props.get('stool')!.body.translation()
  assert.ok(Math.abs(t.y - (1.1 + 0.275)) < 0.05, `on the cabinet, y=${t.y}`)
})

test('landing on the cabinet next to a stacked stool leaves the stool where it is', () => {
  const sim = fresh()
  sim.debugPlaceProp('stool', { x: 11, y: 1.1, z: 2.25 })
  sim.debugPlaceFish({ x: 11.9, y: 0, z: 3.4 })
  settle(sim)
  const before = sim.props.get('stool')!.body.translation()
  hold(sim, { mz: -1, jump: true, jumpHeld: true }, 0.35)
  hold(sim, {}, 0.6)
  assert.ok(Math.abs(sim.fish.pos.y - 1.1) < 0.08, `Fish on the cabinet, y=${sim.fish.pos.y}`)
  const after = sim.props.get('stool')!.body.translation()
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.1 && after.y > 1.3, 'stool undisturbed')
})

test('jumping in place beside furniture leaves Fish in control of his landing', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 11.9, y: 0, z: 3.4 })
  settle(sim)
  const start = { ...sim.fish.pos }
  hold(sim, { jump: true, jumpHeld: true }, 0.2)
  assert.ok(sim.fish.pos.y > start.y + 0.6)
  hold(sim, {}, 0.8)
  assert.ok(Math.hypot(sim.fish.pos.x - start.x, sim.fish.pos.z - start.z) < 0.05)
  assert.ok(Math.abs(sim.fish.pos.y - start.y) < 0.06)
})

test('from the cabinet alone the shelf is out of reach, so Jump stays a jump', () => {
  const sim = fresh()
  sim.debugPlaceFish({ x: 11.4, y: 1.2, z: 2.2 })
  settle(sim)
  assert.ok(Math.abs(sim.fish.pos.y - 1.1) < 0.06)
  assert.equal(sim.verbs().jump, 'Jump')
})

test('a nudge toward a stacked stool leaves it; leaning on it pushes it', () => {
  const sim = fresh()
  sim.debugPlaceProp('stool', { x: 10.9, y: 1.1, z: 2.2 })
  sim.debugPlaceFish({ x: 11.6, y: 1.12, z: 2.2 })
  settle(sim)
  const before = sim.props.get('stool')!.body.translation()
  hold(sim, { mx: -1 }, 0.25)
  hold(sim, {}, 0.3)
  let after = sim.props.get('stool')!.body.translation()
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.05, 'a nudge leaves it')
  assert.equal(sim.verbs().jump, 'Jump')
  hold(sim, { mx: -1 }, 0.8)
  after = sim.props.get('stool')!.body.translation()
  assert.ok(after.x < before.x - 0.3, `leaning pushes it, x=${after.x}`)
})

test('the same inputs give the same room every time', () => {
  const run = () => {
    const sim = fresh()
    sim.debugPlaceFish({ x: 7, y: 0, z: 6.5 })
    hold(sim, { mz: -1 }, 0.5)
    hold(sim, { hit: true }, 0.4)
    hold(sim, { mx: 1, jump: true, jumpHeld: true }, 1.5)
    const b = sim.props.get('bin')!.body.translation()
    return [sim.fish.pos.x, sim.fish.pos.z, sim.fish.hp, sim.npc('uhh').hp, b.x, b.z].map((n) => n.toFixed(4)).join()
  }
  assert.equal(run(), run())
})

test('Audit needs 10 TP, hits the Uhh along Fish\'s line, and harder once it is on record', () => {
  const sim = fresh()
  sim.debugPlaceNpc('uhh', { x: 7, y: 0, z: 2.5 })
  sim.debugPlaceFish({ x: 7, y: 0, z: 5.5 })
  sim.fish.facing = { x: 0, z: -1 }
  hold(sim, {}, 0.1)
  sim.fish.tp = 0
  assert.equal(sim.taskBlocked('audit'), 'needs 10 TP')
  sim.fish.tp = 40
  const n = sim.npc('uhh')
  sim.task('audit')
  const first = n.maxHp - n.hp
  assert.ok(first > 0, 'it landed')
  assert.equal(sim.fish.tp, 40 - 10) // Paid 10. A skill's own hit pays nothing back.
  assert.ok(sim.drain().some((e) => e.t === 'filed'))
  // Turned away, there's no one in line.
  sim.fish.facing = { x: 0, z: 1 }
  assert.equal(sim.taskBlocked('audit'), 'no one in line')
})

test('Write-Off sends the stool in front of Fish at the Uhh, wherever it is', () => {
  const sim = fresh()
  sim.debugPlaceNpc('uhh', { x: 2, y: 0, z: 6.5 })
  sim.debugPlaceProp('bin', { x: 4, y: 0, z: 2 }) // Out of the way.
  sim.debugPlaceProp('stool', { x: 10, y: 0, z: 5.4 })
  sim.debugPlaceFish({ x: 10, y: 0, z: 6.3 })
  sim.fish.facing = { x: 0, z: -1 }
  hold(sim, {}, 0.1)
  assert.deepEqual(sim.target, { kind: 'prop', id: 'stool' })
  sim.debugAlert()
  const n = sim.npc('uhh')
  assert.equal(sim.taskBlocked('writeoff'), null)
  assert.equal(sim.taskAim('writeoff')?.end, 'npc', 'the preview runs from the stool to the Uhh')
  sim.task('writeoff')
  assert.equal(sim.fish.mp, 41 - 5)
  for (let i = 0; i < 150 && n.hp === n.maxHp; i++) hold(sim, {}, DT)
  assert.ok(n.hp < n.maxHp, `the stool found the Uhh (${n.hp})`)
  hold(sim, {}, 2.5)
  assert.equal(sim.writeOff, null, 'with no one else to go for, it drops')
  // Nothing loose in front: nothing to write off.
  sim.fish.facing = { x: 0, z: 1 }
  hold(sim, {}, 0.1)
  sim.fish.mp = 41
  assert.equal(sim.taskBlocked('writeoff'), 'face a loose thing')
})

test('Transfer swaps Fish with the Uhh along his line, and leaves it reeling', () => {
  const sim = fresh()
  sim.debugPlaceNpc('uhh', { x: 7, y: 0, z: 2.6 })
  sim.debugPlaceProp('bin', { x: 1, y: 0, z: 2 }) // Out of the way.
  sim.debugPlaceProp('stool', { x: 12, y: 0, z: 6 })
  sim.debugPlaceFish({ x: 7, y: 0, z: 6.6 })
  sim.fish.facing = { x: 0, z: -1 }
  hold(sim, {}, 0.1)
  sim.debugAlert()
  hold(sim, {}, 0.7) // It has noticed him and is coming.
  const n = sim.npc('uhh')
  const was = { fish: { ...sim.fish.pos }, uhh: { ...n.pos } }
  assert.equal(sim.taskBlocked('transfer'), null)
  sim.task('transfer')
  assert.ok(Math.hypot(sim.fish.pos.x - was.uhh.x, sim.fish.pos.z - was.uhh.z) < 0.05, 'Fish is where the Uhh was')
  assert.ok(Math.hypot(n.pos.x - was.fish.x, n.pos.z - was.fish.z) < 0.05, 'and the Uhh where Fish was')
  assert.equal(n.state, 'stagger')
  // Facing a wall: nothing to swap with.
  sim.fish.facing = { x: 0, z: -1 }
  sim.debugPlaceFish({ x: 1, y: 0, z: 0.6 })
  hold(sim, {}, 0.1)
  sim.fish.mp = 41
  assert.equal(sim.taskBlocked('transfer'), 'nothing in line to swap with')
})
