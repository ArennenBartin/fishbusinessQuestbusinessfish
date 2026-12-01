// The Forms machines (src/set/vending.ts): where they stand, and buying from one against the
// casebook's balance, through a save.
import assert from 'node:assert/strict'
import test from 'node:test'
import { room } from '../src/set/maps.ts'
import { DT, initPhysics, noInput, type Ev, type Input } from '../src/set/sim.ts'
import { MACHINES, PRICES } from '../src/set/vending.ts'
import { isWorldSave, World } from '../src/set/world.ts'

await initPhysics()

function hold(w: World, input: Partial<Input>, seconds: number): Ev[] {
  const out: Ev[] = []
  for (let i = 0; i < Math.max(1, Math.round(seconds / DT)); i++) {
    const first = i === 0
    w.sim.step({ ...noInput(), ...input, use: first && !!input.use, account: first && !!input.account })
    out.push(...w.sim.drain())
  }
  return out
}
const said = (evs: Ev[]) => evs.flatMap((e) => (e.t === 'say' ? [e.line.text] : []))

test('every machine room has its machine, bolted and on record, standing on the floor', () => {
  for (const [key, place] of Object.entries(MACHINES)) {
    assert.ok(room(key).props.some((p) => p.id === place.id), key)
    const w = new World(3)
    w.go(key, null)
    hold(w, {}, 0.5)
    const p = w.sim.props.get(place.id)!
    assert.ok(p && p.bolted && p.known, key)
    const t = p.body.translation()
    assert.ok(Math.abs(t.y - p.spec.size.y / 2) < 0.1, `${key}: on the floor (${t.y})`)
  }
})

test('a machine sells Forms for the balance, says when he cannot afford one, and a save keeps both', () => {
  let w = new World(4)
  w.go('officelobby', null)
  const m = MACHINES.officelobby
  w.sim.debugPlaceFish({ x: m.at.x, y: 0, z: m.at.z + 0.95 })
  w.sim.fish.facing = { x: 0, z: -1 }
  hold(w, {}, 0.3)
  w.sim.fish.facing = { x: 0, z: -1 }
  hold(w, {}, 0.05)
  assert.deepEqual(w.sim.target, { kind: 'prop', id: m.id })
  assert.equal(w.sim.verbs().use, 'Buy Forms')
  assert.ok(hold(w, { use: true }, 0.1).some((e) => e.t === 'shop' && e.id === m.id))
  assert.ok(said(hold(w, { account: true }, 0.1)).includes('Balance: 0$. Payday is at work.'))

  assert.equal(w.sim.buy('MED-5'), false)
  assert.ok(said(w.sim.drain()).includes('*INSUFFICIENT ACCOUNTS*'))
  assert.equal(w.sim.forms['MED-5'], 0)

  w.book.balance = 100
  assert.equal(w.sim.buy('MED-5'), true)
  assert.ok(w.sim.drain().some((e) => e.t === 'case'), 'a purchase is saved straight away')
  assert.equal(w.book.balance, 100 - PRICES['MED-5'])
  assert.equal(w.sim.forms['MED-5'], 1)
  const s = JSON.parse(JSON.stringify(w.save()))
  assert.ok(isWorldSave(s))
  w = new World(1, s)
  assert.equal(w.book.balance, 100 - PRICES['MED-5'])
  assert.equal(w.sim.forms['MED-5'], 1)
})
