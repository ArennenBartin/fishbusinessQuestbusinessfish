import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accountFor,
  audit,
  beFish,
  confirmPrint,
  foeIntent,
  interact,
  isWorld,
  newWorld,
  npcAt,
  propAt,
  review,
  step,
  throwHeld,
  useForm,
  type Beat,
  type Result,
  type World,
} from '../src/commute/rules.ts'
import type { Dir, MapKey } from '../src/commute/content.ts'

function at(map: MapKey, x: number, y: number, dir: Dir = 2, seed = 7): World {
  return { ...newWorld(seed), map, x, y, dir }
}
function go(w: World, ...dirs: Dir[]): World {
  for (const d of dirs) w = step(w, d).w
  return w
}
const said = (r: Result) => r.beats.flatMap((b: Beat) => (b.t === 'say' ? [b.line.text] : []))

test('walking follows the baked passage and doors change maps', () => {
  let w = at('home', 6, 7)
  w = step(w, 8).w
  assert.deepEqual([w.x, w.y], [6, 7], 'the fridge wall blocks Fish')
  const r = step(w, 2)
  assert.equal(r.w.map, 'fishland')
  assert.deepEqual([r.w.x, r.w.y], [11, 3])
  assert.ok(r.beats.some((b) => b.t === 'transfer'))
})

test('painted houses are solid except their doors', () => {
  let w = at('fishland2', 12, 5, 8)
  w = step(w, 8).w
  assert.deepEqual([w.map, w.x, w.y], ['fishland2', 12, 5])
  w = at('fishland2', 11, 5, 8)
  assert.equal(step(w, 8).w.map, 'house2')
})

test('pushing a filed pouf moves it one tile and Fish follows', () => {
  let w = at('house2', 7, 4, 2)
  w = accountFor(w).w
  const r = step(w, 2)
  assert.equal(propAt(r.w, { x: 7, y: 6 })?.kind, 'pouf')
  assert.deepEqual([r.w.x, r.w.y], [7, 5])
  // The stool in the corner has nowhere to go.
  const stuck = step(at('house1', 6, 4, 4), 4)
  assert.deepEqual([stuck.w.x, stuck.w.y], [6, 4])
  assert.equal(propAt(stuck.w, { x: 5, y: 4 })?.kind, 'stool')
})

test('the poufs are not on record until Fish accounts for them', () => {
  let w = at('house1', 6, 5, 2)
  const touch = interact(w)
  assert.ok(said(touch).some((t) => t.includes('goes through')))
  assert.equal(touch.w.held, null)
  const filed = accountFor(w)
  assert.ok(filed.w.ledger.length === 1)
  assert.ok(propAt(filed.w, { x: 6, y: 6 })!.known)
  w = interact(filed.w).w
  assert.equal(w.held?.kind, 'pouf', 'now it can be lifted')
})

test('a struck stool slides by mass and stops at the wall', () => {
  const w = at('house1', 7, 4, 4)
  // Fish at (7,4) faces west across (6,4) to the stool at (5,4)? Move first.
  const w2 = { ...w, x: 6, y: 4 }
  const r = review(w2)
  const stool = r.w.places.house1.props.find((p) => p.kind === 'stool')!
  assert.deepEqual([stool.x, stool.y], [5, 4], 'west of the stool is wall, so it stays')
  const w3 = { ...w, x: 5, y: 5, dir: 8 as Dir }
  const r2 = review(w3)
  assert.ok(r2.beats.some((b) => b.t === 'se'))
})

test('the picture comes off the wall into Fish’s hands', () => {
  let w = at('house1', 6, 4, 4)
  w = step(w, 4).w // push the stool? It is against the west wall.
  w = { ...at('house1', 5, 4, 8) }
  w.places.house1 = { ...structuredClone(step(at('house1', 6, 5), 8).w.places.house1) }
  w.places.house1.props = w.places.house1.props.filter((p) => p.kind !== 'stool')
  const r = review(w)
  assert.equal(r.w.held?.kind, 'picture')
  assert.ok(said(r).some((t) => t.includes('comes off the wall')))
})

test('printers give the original Form once', () => {
  const w = at('house1', 7, 5, 8)
  const ask = interact(w)
  const q = ask.beats.find((b) => b.t === 'ask')
  assert.ok(q && q.t === 'ask')
  const r = confirmPrint(ask.w, q.then.split(':').slice(1).join(':'))
  assert.equal(r.w.forms['MED-5'], 1)
  assert.deepEqual(said(r), ['Got MED-5 Form'])
  assert.ok(said(interact(r.w)).some((t) => t.includes('out of paper')))
})

test('the Uhh notices Fish, shows its next move, and can be audited and beaten', () => {
  let w = at('house6', 8, 8, 8)
  w.places.house6 = undefined as never
  const near = step(w, 8)
  assert.ok(near.w.combat, 'combat starts beside the Uhh')
  w = near.w
  const plan = foeIntent(w)
  assert.ok(plan && (plan.kind === 'review' || plan.kind === 'bodyslam'))
  w = accountFor(w).w
  assert.ok(npcAt(w, { x: 8, y: 6 })!.known)
  w.tp = 100
  let rounds = 0
  while (w.combat && rounds++ < 40) {
    w.hp = 544
    w = audit(w).w
  }
  assert.equal(w.combat, null)
  assert.equal(w.exp, 25)
  assert.equal(w.forms['ART-f'], 1, 'the Uhh drops an ART-f Form')
})

test('Fish wakes up at home after falling in RPG mode', () => {
  let w = at('house6', 8, 7, 8)
  w = step(w, 8).w
  w = beFish(w).w
  assert.ok(w.combat)
  w.hp = 1
  w.stunned = false
  w = beFish(w).w
  assert.equal(w.map, 'home')
  assert.equal(w.hp, 544)
})

test('throwing a lifted pouf at a resident earns a reaction, and three hits start a fight', () => {
  let w = at('house1', 7, 5, 4)
  // Pouf at (6,6) is south-west. Stand above it.
  w = { ...w, x: 6, y: 5, dir: 2 }
  w = accountFor(w).w
  w = interact(w).w
  assert.equal(w.held?.kind, 'pouf')
  // Resident is at (8,5). Face east from (6,5): (7,5) is empty.
  w = { ...w, dir: 6 }
  const r = throwHeld(w)
  assert.ok(said(r).length > 0, said(r).join('|'))
  w = r.w
  w = { ...w, x: 7, y: 5, dir: 6 }
  w = review(w).w
  w = review(w).w
  assert.ok(w.combat, 'the resident fights back')
})

test('a beaten neighbor becomes a plant, and MED-5 turns them back', () => {
  let w = at('house1', 7, 5, 6)
  w = review(review(review(w).w).w).w
  assert.ok(w.combat)
  const npc = w.places.house1.npcs[0]
  npc.hp = 1
  w.stunned = false
  w = review(w).w
  assert.equal(w.combat, null)
  const plant = propAt(w, { x: 8, y: 5 })
  assert.equal(plant?.kind, 'plant')
  w.forms['MED-5'] = 1
  const r = useForm(w, 'MED-5', 'front')
  assert.ok(npcAt(r.w, { x: 8, y: 5 }))
  assert.ok(said(r).some((t) => t.includes('plant for a minute')))
})

test('DEF-b2 unbolts a lamp so it can be struck; DEF-a2 bolts a stool', () => {
  let w = at('fishland4', 12, 5, 8)
  w.forms['DEF-b2'] = 1
  w = useForm(w, 'DEF-b2', 'front').w
  const lamp = propAt(w, { x: 12, y: 4 })!
  assert.equal(lamp.bolted, false)
  let h = at('house1', 6, 4, 4)
  h.forms['DEF-a2'] = 1
  h = useForm(h, 'DEF-a2', 'front').w
  assert.ok(propAt(h, { x: 5, y: 4 })!.bolted)
})

test('ART-f sets a stool burning and it burns away', () => {
  let w = at('house1', 6, 4, 4)
  w.forms['ART-f'] = 1
  w = useForm(w, 'ART-f', 'front').w
  assert.ok(propAt(w, { x: 5, y: 4 })!.burning)
  for (let i = 0; i < 6; i++) w = beFish(w).w
  assert.equal(propAt(w, { x: 5, y: 4 }), undefined)
})

test('accounting the big face in Fishland 3 files it as a door', () => {
  let w = at('fishland3', 15, 6, 8)
  const r = accountFor(w)
  assert.ok(said(r).includes('Status: door.'))
  w = r.w
  const through = interact(w)
  assert.equal(through.w.map, 'fishland4')
})

test('the elevator south exit ends the commute', () => {
  const w = at('elevator', 8, 11, 2)
  const r = step(w, 2)
  assert.ok(r.w.ended)
  assert.ok(r.beats.some((b) => b.t === 'end'))
})

test('worlds survive a save', () => {
  const w = go(at('fishland', 11, 3), 2, 2, 4)
  assert.ok(isWorld(JSON.parse(JSON.stringify(w))))
})

test('the whole commute is walkable from home to the lobby doors', () => {
  const start: World = { ...newWorld(3), map: 'home', x: 6, y: 7 }
  const seen = new Set<string>()
  const reached = new Set<string>()
  const queue: World[] = [start]
  let ended = false
  while (queue.length && !ended) {
    const w = queue.shift()!
    for (const d of [2, 4, 6, 8] as Dir[]) {
      const r = step(w, d)
      if (r.w.ended) ended = true
      const k = `${r.w.map}:${r.w.x}:${r.w.y}`
      if (seen.has(k) || r.w.combat) continue
      seen.add(k)
      reached.add(r.w.map)
      queue.push(r.w)
    }
  }
  assert.ok(ended, 'the elevator exit is reachable')
  for (const m of ['fishland', 'fishland2', 'fishland3', 'fishland4', 'elevator', 'house1', 'house2', 'house3', 'house4', 'house5', 'house6', 'house7', 'house8'])
    assert.ok(reached.has(m), `${m} is reachable`)
})
