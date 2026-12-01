import assert from 'node:assert/strict'
import test from 'node:test'
import { DT, initPhysics, noInput, type Input, type Ev } from '../src/set/sim.ts'
import { World } from '../src/set/world.ts'
import { STIR } from '../src/set/stirAudit.ts'

await initPhysics()

function step(w: World, input: Partial<Input> = {}, seconds = DT) {
  const events: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    w.sim.step({ ...noInput(), ...input })
    events.push(...w.sim.drain())
  }
  return events
}

// Lean against Stir's pull, whichever way it is, for up to this long or until the boxes are done.
function brace(w: World, seconds: number, turns?: Set<string>) {
  const events: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const hold = w.sim.stirHold
    if (!hold?.gripped || hold.beat >= 3) break
    turns?.add(`${hold.pull.x.toFixed(1)},${hold.pull.z.toFixed(1)}`)
    events.push(...step(w, { mx: -hold.pull.x, mz: -hold.pull.z }))
  }
  return events
}
// Push the way Stir pulls: the strain builds fastest.
function goWithHim(w: World, seconds: number) {
  const events: Ev[] = []
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const hold = w.sim.stirHold
    if (!hold?.gripped) break
    events.push(...step(w, { mx: hold.pull.x, mz: hold.pull.z }))
  }
  return events
}
// Run to Stir and grab him.
function catchUp(w: World) {
  const n = w.sim.npc(STIR)
  w.sim.debugPlaceFish({ x: n.pos.x - 0.6, y: 0, z: n.pos.z })
  return step(w, { use: true })
}

function speak(w: World) {
  const n = w.sim.npc(STIR)
  w.sim.debugPlaceFish({ x: n.pos.x - 0.86, y: 0, z: n.pos.z })
  w.sim.fish.facing = { x: 1, z: 0 }
  step(w, {}, 0.15)
  assert.deepEqual(w.sim.target, { kind: 'npc', id: STIR })
  return step(w, { use: true })
}

test('Stir in 703 can get away, can be caught after a reload, and is heard without taking damage', () => {
  let w = new World(703)
  w.go('garden', null)
  assert.ok(!w.sim.npcs.has(STIR))
  w.book.cases['pool-plant'].filed = true
  Object.assign(w.book.cases['out-to-lunch'], { filed: true, trayChecked: true })
  w.go('corridor', null)
  w.sim.debugPlaceFish({ x: 12, y: 0, z: 1 })
  const enter = step(w, { mz: -1 }, 0.5).find(e => e.t === 'door')
  assert.equal(enter?.to, 'garden')
  w.go(enter!.to, null)
  const intro = speak(w)
  assert.ok(intro.some(e => e.t === 'combat' && e.kind === 'boss'))
  w.sim.debugPlaceFish({ x: 11.2, y: 0, z: 5.6 }) // let him run
  const hp = w.sim.npc(STIR).hp
  const escaped = step(w, {}, 8)
  assert.equal(w.sim.stirHold, null)
  assert.ok(escaped.some(e => e.t === 'say' && e.line.text.includes('another hallway')))
  assert.equal(w.book.cases.stir.heard, false)

  w = new World(0, w.save())
  assert.ok(speak(w).some(e => e.t === 'say' && e.line.text.includes('me again')))
  const n = w.sim.npc(STIR)
  step(w, { use: true })
  assert.ok(w.sim.stirHold?.gripped)
  // Going his way (or doing nothing) lets the strain build until he wrenches free.
  const freed = goWithHim(w, 6)
  assert.ok(freed.some(e => e.t === 'pop' && e.text === 'pulled free'))
  assert.equal(w.sim.stirHold!.gripped, false)
  assert.equal(w.sim.stirHold!.beat, 0)
  // He runs; catch him again.
  step(w, {}, 0.5)
  catchUp(w)
  assert.ok(w.sim.stirHold?.gripped, 'caught again')
  // Leaning against each pull gets Fish through the three boxes, whichever way Stir pulls.
  const turns = new Set<string>()
  const boxes = brace(w, 12, turns)
  assert.equal(w.sim.stirHold!.beat, 3, 'all three boxes')
  assert.ok(boxes.some(e => e.t === 'say' && e.line.text === 'No more boxes.'))
  assert.ok(turns.size >= 3, 'he pulls more than one way: ' + [...turns].join(' '))
  assert.equal(w.book.cases.stir.heard, false)
  // Then he stops pulling. Pushing on makes him tense; easing off lets him talk.
  step(w, {}, 0.6)
  assert.ok(step(w, { mx: 1 }, 0.2).some(e => e.t === 'pop' && e.text === 'he tenses'))
  assert.equal(w.book.cases.stir.heard, false)
  const finish = step(w, {}, 2.5)
  assert.ok(finish.some(e => e.t === 'say' && e.line.text === 'Go ahead.'))
  assert.ok(finish.some(e => e.t === 'case'))
  assert.ok(finish.some(e => e.t === 'combat' && e.kind === null))
  assert.ok(w.book.cases.stir.heard)
  assert.equal(n.hp, hp)
  assert.equal(w.sim.stirHold, null)
  assert.ok(new World(0, w.save()).book.cases.stir.heard)
})
