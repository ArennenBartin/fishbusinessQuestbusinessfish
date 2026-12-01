// The lines that can be spoken in the playable 3D rooms. Output JSON for recording.
import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'
import { accountProp, unknownAccount, type Line } from '../src/commute/content.ts'
import { speechKey, speechSpeaker, speechText } from '../src/commute/dialogue.ts'
import { withSpeaker } from '../src/commute/portraits.ts'
import { attendanceLines, terminalPlace } from '../src/set/attendance.ts'
import { freshBook, outToLunch, poolPlant, respond, type Lead, type Touch } from '../src/set/cases.ts'
import { LEARNED } from '../src/set/foes.ts'
import { inventoryLines, inventoryPlaces } from '../src/set/inventory.ts'
import { opening, room, roomKeys } from '../src/set/maps.ts'
import { guySighting, readLunch, type LunchState } from '../src/set/outToLunch.ts'
import { propSpecs, setLines } from '../src/set/room.ts'
import { STIR, stirAccount, stirQuestion } from '../src/set/stirAudit.ts'
import { vendingLines } from '../src/set/vending.ts'

type Entry = { key: string; speaker: string; text: string }
const entries = new Map<string, Entry>()
const targets: Omit<Touch, 'verb'>[] = []

function collect(lines: readonly Line[] | undefined, speaker?: string) {
  for (const original of lines ?? []) {
    const line = withSpeaker(original, speaker)
    const key = speechKey(line), who = speechSpeaker(line), text = speechText(line)
    if (!key || !who || !text) continue
    const existing = entries.get(key)
    if (existing && (existing.speaker !== who || existing.text !== text)) throw new Error(`Dialogue key collision: ${key}`)
    entries.set(key, { key, speaker: who, text })
  }
}

collect(opening.monologue, 'fish')
const keys = new Set([...roomKeys, ...readdirSync(new URL('../src/set/rooms/', import.meta.url)).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5))])
for (const key of keys) {
  const r = room(key)
  for (const n of r.npcs) {
    targets.push({ room: key, kind: 'npc', id: n.id })
    collect([...n.talk, ...n.account, ...n.known ?? [], ...n.hit.flat(), ...n.restored ?? []], n.id)
  }
  for (const s of r.spots) {
    targets.push({ room: key, kind: 'spot', id: s.id })
    collect([...s.talk, ...s.account, ...s.known ?? [], ...s.hit.flat()], s.speaker ?? s.id)
  }
  for (const p of r.pieces) {
    targets.push({ room: key, kind: 'piece', id: p.id })
    collect(p.account)
    collect(p.hit)
  }
  for (const p of r.props) {
    targets.push({ room: key, kind: 'prop', id: p.id })
    collect(p.account)
  }
  for (const hint of r.hints) collect(hint.lines)
}
for (const lines of Object.values(accountProp)) collect(lines)
for (const prop of Object.values(propSpecs)) collect(prop.account)
for (const lines of Object.values(setLines)) if (Array.isArray(lines)) collect(lines)
collect(unknownAccount)
collect(Object.values(LEARNED).map(({ line }) => ({ face: 'Actor1', text: line })))
for (const npc of [...inventoryPlaces(), terminalPlace({ x: 0, y: 0, z: 0 })]) collect(npc.account, npc.id)
for (const lines of [inventoryLines.arrives, inventoryLines.again, inventoryLines.amended, inventoryLines.settled, inventoryLines.findingAgain, attendanceLines.arrives, attendanceLines.again, attendanceLines.corrected, attendanceLines.settled]) collect(lines)
collect(inventoryLines.finding([], 'bed'))
collect(guySighting(readLunch()) ?? [])
collect(stirAccount())
for (let box = 0; box < 3; box++) collect(stirQuestion(box))
collect(vendingLines.account(0))

// The casebook composes a few alternate replies from state and the order of discovered leads.
const leadOrders: Lead[][] = [[], ['listing'], ['swimmer'], ['bucket'], ['swimmer', 'bucket'], ['bucket', 'swimmer']]
const poolTargets = new Set<string>(Object.values(poolPlant))
for (const target of targets.filter(({ id }) => poolTargets.has(id)))
  for (const verb of ['use', 'account'] as const)
    for (let flags = 0; flags < 32; flags++)
      for (const leads of leadOrders) {
        const book = freshBook()
        Object.assign(book.cases['pool-plant'], { accepted: !!(flags & 1), found: !!(flags & 2), verified: !!(flags & 4), filed: !!(flags & 8), inventory: !!(flags & 16), leads: [...leads] })
        collect(respond(book, { ...target, verb })?.lines)
      }

// These are the progression points where the office, diner and garden change their replies.
const lunchTargets = new Set([poolPlant.desk, poolPlant.manager, ...Object.values(outToLunch), STIR])
const lunchStates: Partial<LunchState>[] = [
  {},
  { accepted: true },
  { accepted: true, lunchSeen: true },
  { accepted: true, chairTested: true },
  { accepted: true, lunchSeen: true, chairTested: true },
  { accepted: true, lunchSeen: true, chairTested: true, corrected: true },
  { filed: true, awaitingPay: true },
  { filed: true },
  { filed: true, trayChecked: true },
]
const stirStates = [
  { introduced: false, attempted: false, heard: false, filed: false },
  { introduced: true, attempted: true, heard: false, filed: false },
  { introduced: true, attempted: true, heard: true, filed: false },
  { introduced: true, attempted: true, heard: true, filed: true },
]
const laterTargets: Omit<Touch, 'verb'>[] = [...targets.filter(({ id }) => lunchTargets.has(id)), { room: 'diner', kind: 'npc', id: outToLunch.guy }]
for (const target of laterTargets)
  for (const verb of ['use', 'account'] as const)
    for (const lunch of lunchStates)
      for (const stir of lunch.trayChecked ? stirStates : [stirStates[0]]) {
        const book = freshBook()
        Object.assign(book.cases['pool-plant'], { accepted: true, found: true, verified: true, inventory: true, filed: true, leads: ['swimmer'] })
        book.cases['out-to-lunch'] = readLunch(lunch)
        book.cases.stir = { ...stir }
        collect(respond(book, { ...target, verb })?.lines)
      }

// Field dialogue written inline in the simulation, including both sides of conditional lines.
function collectExpression(node: ts.Expression, face: string, speaker?: string) {
  if (ts.isStringLiteralLike(node)) collect([{ face, text: node.text, speaker }])
  if (ts.isConditionalExpression(node)) {
    collectExpression(node.whenTrue, face, speaker)
    collectExpression(node.whenFalse, face, speaker)
  }
}
for (const file of ['main.ts', 'sim.ts']) {
  const source = ts.createSourceFile(file, readFileSync(new URL(`../src/set/${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['fish', 'fishSays'].includes(node.expression.text) && node.arguments[0]) collectExpression(node.arguments[0], 'Actor1')
    if (ts.isObjectLiteralExpression(node)) {
      const field = (key: string) => node.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === key)?.initializer
      const face = field('face'), line = field('text'), speaker = field('speaker')
      if (line && face && ts.isStringLiteralLike(face) && face.text === 'Actor1') collectExpression(line, 'Actor1')
      if (line && speaker && ts.isIdentifier(speaker) && speaker.text === 'STIR') collectExpression(line, '', STIR)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

process.stdout.write(JSON.stringify([...entries.values()], null, 2) + '\n')
