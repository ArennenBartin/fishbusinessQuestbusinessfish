import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { maps, npcExtras } from '../src/commute/content.ts'
import { fieldExpression, fishPortrait, linePortrait, npcPortrait, withSpeaker, type FishExpression } from '../src/commute/portraits.ts'
import { interact, newWorld } from '../src/commute/rules.ts'
import { room, roomKeys } from '../src/set/maps.ts'
import { setResidents } from '../src/set/residents.ts'

const castRooms = [...new Set([...roomKeys, ...Object.keys(setResidents).map(id => id.split(':')[0])])]

test('portrait art is installed for every resident, painted voice, and Fish expression', () => {
  const ids = new Set(Object.values(maps).flatMap(map => [...map.npcs, ...map.voices].map(n => n.id)))
  for (const key of castRooms) {
    const set = room(key)
    for (const n of set.npcs) if (n.kind !== 'foe') ids.add(n.id === 'uhh' ? 'house6:2' : n.id) // Foes share a face each (tests/combat.test.ts).
    for (const spot of set.spots) if (spot.kind === 'voice') ids.add(spot.speaker ?? spot.id)
  }
  const cast = [...ids].map(id => {
    const portrait = npcPortrait(id)
    assert.ok(portrait, id)
    return portrait.file
  })
  assert.equal(new Set(cast).size, ids.size)
  assert.equal(npcPortrait('uhh')?.file, npcPortrait('house6:2')?.file)
  const expressions: FishExpression[] = ['neutral', 'pleased', 'skeptical', 'startled', 'worried', 'hurt', 'determined', 'weary']
  const files = [...cast, ...expressions.map(e => fishPortrait(e).file), npcPortrait('fishland2:19', true)!.file]
  for (const file of files) assert.ok(existsSync(new URL(`../public/commute/portraits/${file}.webp`, import.meta.url)), file)
})

test('a multi-speaker conversation alternates portraits in the original order', () => {
  const npc = maps.fishland2.npcs.find(n => n.id === 'fishland2:12')!
  const world = newWorld()
  const result = interact({ ...world, map: 'fishland2', x: npc.x, y: npc.y + 1, dir: 8 })
  const lines = result.beats.flatMap(b => b.t === 'say' ? [b.line] : [])
  assert.deepEqual(lines.map(l => l.text), npc.say.map(l => l.text))
  assert.deepEqual(lines.map(l => linePortrait(l)?.file), ['npcs/crossing-neighbor', 'fish/worried', 'npcs/crossing-neighbor', 'fish/pleased'])
  assert.equal(linePortrait({ face: '', text: 'Got MED-5 Form' }), null)
  assert.equal(linePortrait(withSpeaker(npcExtras['fishland2:15'].hit[0][0], 'fishland2:15')), null)
  const humming = { face: '', text: '*gentle humming*' }
  assert.notEqual(linePortrait(withSpeaker(humming, 'fishland:24'))?.file, linePortrait(withSpeaker(humming, 'fishland2:19'))?.file)
})

test('Fish responds to his condition and to the line he is speaking', () => {
  assert.equal(fieldExpression(1, 1, false), 'neutral')
  assert.equal(fieldExpression(0.95, 1, true, true), 'hurt')
  assert.equal(fieldExpression(0.4, 1, false), 'worried')
  assert.equal(fieldExpression(1, 1, true), 'determined')
  assert.equal(fieldExpression(1, 0, false), 'weary')
  for (const [text, mood] of [['Caught it.', 'startled'], ['Thanks, man.', 'pleased'], ['That classification is accurate.', 'skeptical'], ['Yeah, man!', 'pleased'], ['Yeah, man.', 'skeptical']])
    assert.equal(linePortrait({ face: 'Actor1', text }, 'neutral')?.file, 'fish/' + mood)
})
