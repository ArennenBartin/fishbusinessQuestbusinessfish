import { withSpeaker } from './portraits.ts'
// The commute's rules. Pure functions: each action takes a World and returns a new World
// plus the beats the presentation plays back (lines, sounds, slides, damage).
import {
  accountProp,
  fishBase,
  fixtures,
  formByItem,
  foes,
  maps,
  npcExtras,
  printerLines,
  propSpecs,
  say,
  unknownAccount,
  unknownTouch,
  voiceExtras,
  type Dir,
  type Fixture,
  type FoeKind,
  type FormId,
  type Line,
  type MapKey,
  type Pos,
  type PropKind,
} from './content.ts'

const { fish, them } = say

export type Prop = {
  id: string
  kind: PropKind
  x: number
  y: number
  bolted: boolean
  known: boolean
  burning: number
  gone?: boolean
  from?: string // A plant that used to be this resident.
  item?: number // Printers: the Form they print.
  printed?: boolean
}
export type Npc = {
  id: string
  x: number
  y: number
  dir: Dir
  hits: number
  known: boolean
  hostile: boolean
  gone?: boolean
  hp?: number
  burning?: number
  defTurns?: number // Positive: raised. Negative: lowered.
  stunned?: boolean
}
export type Voice = { id: string; hits: number; known: boolean; door?: boolean }
export type Place = { props: Prop[]; npcs: Npc[]; voices: Record<string, Voice> }

export type World = {
  version: 1
  map: MapKey
  x: number
  y: number
  dir: Dir
  hp: number
  mp: number
  tp: number
  exp: number
  held: Prop | null
  forms: Record<FormId, number>
  defTurns: number
  guarding: boolean
  stunned: boolean
  places: Record<string, Place>
  ledger: string[]
  flags: string[]
  combat: { foe: string; next: 'review' | 'bodyslam' } | null
  turn: number
  rng: number
  ended: boolean
}

export type Beat =
  | { t: 'say'; line: Line }
  | { t: 'se'; name: string; pitch?: number }
  | { t: 'me'; name: string }
  | { t: 'bgm'; name: string }
  | { t: 'slide'; id: string; path: Pos[] }
  | { t: 'pop'; at: Pos; text: string; tone: 'hurt' | 'heal' | 'info' | 'fire' }
  | { t: 'ask'; options: string[]; then: string }
  | { t: 'transfer'; map: MapKey }
  | { t: 'shake'; strength: number }
  | { t: 'balloon'; icon: number }
  | { t: 'end' }

export type Result = { w: World; beats: Beat[] }

// ---------------------------------------------------------------------------------------
// Setup
export function newWorld(seed = 1): World {
  return {
    version: 1,
    map: 'intro',
    x: 7, // System.json start position.
    y: 6,
    dir: 2,
    hp: fishBase.hp,
    mp: fishBase.mp,
    tp: 0,
    exp: 0,
    held: null,
    forms: { 'DEF-a2': 0, 'DEF-b2': 0, 'ART-f': 0, 'MED-5': 0, 'MED-p': 0 },
    defTurns: 0,
    guarding: false,
    stunned: false,
    places: {},
    ledger: [],
    flags: [],
    combat: null,
    turn: 0,
    rng: seed >>> 0 || 1,
    ended: false,
  }
}

export function placeFor(key: string): Place {
  const m = maps[key]
  if (!m) return { props: [], npcs: [], voices: {} }
  const props: Prop[] = m.props.map((p, i) => ({
    id: `${key}:${p.kind}:${i}`,
    kind: p.kind as PropKind,
    x: p.x,
    y: p.y,
    bolted: propSpecs[p.kind as PropKind].bolted,
    known: p.kind !== 'pouf', // Nobody has filed the poufs.
    burning: 0,
  }))
  for (const p of m.printers)
    props.push({ id: p.id, kind: 'printer', x: p.x, y: p.y, bolted: false, known: true, burning: 0, item: p.item })
  const npcs: Npc[] = m.npcs.map((n) => ({ id: n.id, x: n.x, y: n.y, dir: n.dir as Dir, hits: 0, known: false, hostile: false }))
  const voices: Record<string, Voice> = {}
  for (const v of m.voices) voices[v.id] = { id: v.id, hits: 0, known: false }
  return { props, npcs, voices }
}

const clone = (w: World): World => structuredClone(w)
const here = (w: World): Place => (w.places[w.map] ??= placeFor(w.map))
const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y
export const delta: Record<Dir, Pos> = { 2: { x: 0, y: 1 }, 4: { x: -1, y: 0 }, 6: { x: 1, y: 0 }, 8: { x: 0, y: -1 } }
const add = (p: Pos, d: Dir, n = 1): Pos => ({ x: p.x + delta[d].x * n, y: p.y + delta[d].y * n })
const reverse = (d: Dir): Dir => (10 - d) as Dir
const bit: Record<Dir, number> = { 2: 1, 4: 2, 6: 4, 8: 8 }
export const front = (w: World): Pos => add(w, w.dir)

function roll(w: World): number {
  w.rng = (Math.imul(1664525, w.rng) + 1013904223) >>> 0
  return w.rng / 0x100000000
}

// ---------------------------------------------------------------------------------------
// Space
export function inBounds(key: string, p: Pos): boolean {
  const m = maps[key]
  return !!m && p.x >= 0 && p.y >= 0 && p.x < m.width && p.y < m.height
}
function passage(key: string, p: Pos): number {
  const m = maps[key]
  return inBounds(key, p) ? m.passage[p.y * m.width + p.x] : 0
}
// RPG Maker checks the tile being left and the tile being entered.
export function terrainAllows(key: string, from: Pos, d: Dir): boolean {
  const to = add(from, d)
  return inBounds(key, to) && (passage(key, from) & bit[d]) !== 0 && (passage(key, to) & bit[reverse(d)]) !== 0
}
const openGround = (key: string, p: Pos) => passage(key, p) !== 0

export function propTiles(p: Prop): Pos[] {
  const extra = propSpecs[p.kind].footprint ?? []
  return [{ x: p.x, y: p.y }, ...extra.map((e) => ({ x: p.x + e.x, y: p.y + e.y }))]
}
export function propAt(w: World, p: Pos): Prop | undefined {
  return here(w).props.find((q) => !q.gone && propTiles(q).some((t) => same(t, p)))
}
export function npcAt(w: World, p: Pos): Npc | undefined {
  return here(w).npcs.find((n) => !n.gone && same(n, p))
}
export function voiceAt(w: World, p: Pos): { id: string; extra?: (typeof voiceExtras)[string] } | undefined {
  const v = maps[w.map]?.voices.find((v) => v.tiles.some(([x, y]) => x === p.x && y === p.y))
  return v && { id: v.id, extra: voiceExtras[v.id] }
}
export function fixtureAt(w: World, p: Pos): Fixture | undefined {
  return fixtures[w.map]?.find((f) => f.tiles.some((t) => same(t, p)))
}
const fishAt = (w: World, p: Pos) => same(w, p)

function occupied(w: World, p: Pos, ignore?: string): boolean {
  if (fishAt(w, p)) return true
  const prop = propAt(w, p)
  if (prop && prop.id !== ignore) return true
  const npc = npcAt(w, p)
  return !!npc && npc.id !== ignore && !npcExtras[npc.id]?.intangible
}
export function canEnter(w: World, from: Pos, d: Dir, ignore?: string): boolean {
  return terrainAllows(w.map, from, d) && !occupied(w, add(from, d), ignore)
}

// ---------------------------------------------------------------------------------------
// Ledger and lines
function account(w: World, id: string): boolean {
  if (w.ledger.includes(id)) return false
  w.ledger.push(id)
  return true
}
const lines = (out: Beat[], ls: Line[], speaker?: string) => ls.forEach((line) => out.push({ t: 'say', line: withSpeaker(line, speaker) }))

export const formName = (f: FormId) => `${f} Form`

export function describe(w: World, p: Pos): string {
  const foe = npcAt(w, p)
  if (foe) {
    const x = npcExtras[foe.id]
    if (foe.hostile && x?.foe) {
      const s = foes[x.foe]
      return foe.known ? `${s.name} · ${foe.hp}/${s.hp} HP` : `${s.name} · not on record`
    }
    return x ? (foe.known ? `${x.name} · on record` : x.name) : 'Someone'
  }
  const prop = propAt(w, p)
  if (prop) {
    const s = propSpecs[prop.kind]
    if (!prop.known) return 'Something · not on record'
    const state = [prop.bolted ? 'bolted' : prop.kind === 'bed' ? 'heavy' : `loose · mass ${s.mass}`]
    if (prop.burning) state.push('burning')
    if (prop.kind === 'printer') state.push(prop.printed ? 'out of paper' : 'ready')
    return `${prop.from ? 'Plant (was a resident)' : s.name} · ${state.join(' · ')}`
  }
  const fx = fixtureAt(w, p)
  if (fx) return fx.name
  const v = voiceAt(w, p)
  if (v) {
    const st = here(w).voices[v.id]
    return `${v.extra?.name ?? 'Voice'}${st?.door ? ' · door' : st?.known ? ' · on record' : ''}`
  }
  return ''
}

// Whether the thing in front of Fish would show the accounting bubble.
export function needsAccount(w: World): boolean {
  const p = front(w)
  const prop = propAt(w, p)
  if (prop && !prop.known) return true
  const npc = npcAt(w, p)
  if (npc && !npc.known && npcExtras[npc.id]?.foe === 'uhh') return true
  const v = voiceAt(w, p)
  return !!v?.extra?.becomesDoor && !here(w).voices[v.id]?.known
}

// ---------------------------------------------------------------------------------------
// Movement
export function step(w0: World, d: Dir): Result {
  const w = clone(w0)
  const out: Beat[] = []
  if (w.stunned) return endTurn(w, out, true)
  w.dir = d
  const to = add(w, d)
  const place = here(w)
  // Bump-to-review an enemy.
  const npc = npcAt(w, to)
  if (npc?.hostile) return review(w0, d)
  const prop = propAt(w, to)
  if (prop && terrainAllows(w.map, w, d)) {
    if (!prop.known) {
      lines(out, [unknownTouch[0]])
      return { w, beats: out }
    }
    const beyond = add(prop, d)
    const s = propSpecs[prop.kind]
    if (prop.bolted || s.mass >= 4 || propTiles(prop).length > 1) {
      out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: to, text: prop.bolted ? 'bolted' : 'too heavy', tone: 'info' })
      return { w, beats: out }
    }
    if (!terrainAllows(w.map, prop, d) || occupied(w, beyond, prop.id)) {
      out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: to, text: 'stuck', tone: 'info' })
      return { w, beats: out }
    }
    prop.x = beyond.x
    prop.y = beyond.y
    w.x = to.x
    w.y = to.y
    out.push({ t: 'se', name: 'Push' }, { t: 'slide', id: prop.id, path: [to, beyond] })
    return endTurn(w, out, true)
  }
  if (!canEnter(w, w, d)) return { w, beats: out }
  w.x = to.x
  w.y = to.y
  void place
  const exit = maps[w.map]?.transfers.find((t) => t.x === to.x && t.y === to.y)
  if (exit) return transfer(w, out, exit.to as MapKey, exit.tx, exit.ty)
  return endTurn(w, out, true)
}

function transfer(w: World, out: Beat[], to: MapKey, x: number, y: number): Result {
  if (w.combat) {
    // Leaving the room is backing away from the fight.
    const foe = here(w).npcs.find((n) => n.id === w.combat!.foe)
    if (foe) {
      foe.stunned = false
      foe.burning = 0
      foe.defTurns = 0
    }
    w.combat = null
    out.push({ t: 'say', line: them('Fish backs away.') })
  }
  out.push({ t: 'se', name: 'Move1' })
  if (to === 'lobby') {
    w.ended = true
    out.push({ t: 'end' })
    return { w, beats: out }
  }
  w.map = to
  w.x = x
  w.y = y
  here(w)
  out.push({ t: 'transfer', map: to })
  return { w, beats: out }
}

// The face in Fishland 3, once filed as a door.
function enterDoorVoice(w: World, id: string, out: Beat[]): Result | null {
  const st = here(w).voices[id]
  const door = voiceExtras[id]?.becomesDoor
  if (!st?.door || !door) return null
  out.push({ t: 'se', name: 'Door1' })
  return transfer(w, out, door.to, door.tx, door.ty)
}

// ---------------------------------------------------------------------------------------
// Interact: talk, use, lift, put down
export function interact(w0: World): Result {
  const w = clone(w0)
  const out: Beat[] = []
  const p = front(w)
  const npc = npcAt(w, p)
  if (npc) {
    npc.dir = reverse(w.dir)
    if (npc.hostile) return { w, beats: out }
    lines(out, npcTalk(w, npc), npc.id)
    return { w, beats: out }
  }
  const prop = propAt(w, p)
  if (prop) {
    if (prop.kind === 'printer') {
      if (prop.printed) lines(out, [printerLines.empty])
      else out.push({ t: 'se', name: 'Buzzer3' }, { t: 'ask', options: ['Print Supply'], then: `print:${prop.id}` })
      return { w, beats: out }
    }
    if (!prop.known) {
      lines(out, unknownTouch)
      return { w, beats: out }
    }
    if (w.held) {
      out.push({ t: 'pop', at: p, text: 'hands full', tone: 'info' })
      return { w, beats: out }
    }
    const s = propSpecs[prop.kind]
    if (prop.bolted) {
      out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: p, text: 'bolted', tone: 'info' })
      return { w, beats: out }
    }
    if (!s.liftable) {
      out.push({ t: 'pop', at: p, text: 'too heavy to lift', tone: 'info' })
      return { w, beats: out }
    }
    prop.gone = true
    w.held = { ...prop, gone: false }
    here(w).props = here(w).props.filter((q) => q.id !== prop.id)
    out.push({ t: 'se', name: 'Equip1' })
    return endTurn(w, out, true)
  }
  // Voices answer from in front or from underfoot.
  const v = voiceAt(w, p) ?? voiceAt(w, w)
  if (v) {
    const viaDoor = enterDoorVoice(w, v.id, out)
    if (viaDoor) return viaDoor
    lines(out, voiceTalk(w, v.id), v.id)
    return { w, beats: out }
  }
  const fx = fixtureAt(w, p)
  if (fx) {
    lines(out, fx.account.slice(0, 1))
    return { w, beats: out }
  }
  if (w.held && canEnter(w, w, w.dir)) {
    const put = { ...w.held, x: p.x, y: p.y }
    here(w).props.push(put)
    w.held = null
    out.push({ t: 'se', name: 'Push' }, { t: 'slide', id: put.id, path: [{ x: w.x, y: w.y }, p] })
    return endTurn(w, out, true)
  }
  return { w, beats: out }
}

function npcTalk(w: World, npc: Npc): Line[] {
  const x = npcExtras[npc.id]
  const base = maps[w.map]?.npcs.find((n) => n.id === npc.id)?.say ?? []
  if (x && npc.hits > 0 && npc.hits <= x.hit.length) return x.hit[npc.hits - 1]
  if (npc.known && x?.known) return x.known
  return base.length ? (base as Line[]) : x?.account ?? []
}
function voiceTalk(w: World, id: string): Line[] {
  const st = here(w).voices[id]
  const x = voiceExtras[id]
  const base = (maps[w.map]?.voices.find((v) => v.id === id)?.say ?? []) as Line[]
  if (x && st.hits > 0) return x.hit[Math.min(st.hits, x.hit.length) - 1]
  if (st.known && x?.known) return x.known
  return base
}

export function confirmPrint(w0: World, propId: string): Result {
  const w = clone(w0)
  const out: Beat[] = []
  const prop = here(w).props.find((p) => p.id === propId)
  if (!prop || prop.printed || !prop.item) return { w, beats: out }
  const form = formByItem[prop.item]
  prop.printed = true
  w.forms[form]++
  out.push({ t: 'me', name: 'printer' }, { t: 'say', line: them(`Got ${formName(form)}`) })
  return { w, beats: out }
}

// ---------------------------------------------------------------------------------------
// Review: hitting things. Holding something turns Review into a throw.
const strikeForce = 5
const throwForce = 6

export function review(w0: World, d?: Dir): Result {
  const w = clone(w0)
  if (d) w.dir = d
  const out: Beat[] = []
  if (w.stunned) return endTurn(w, out, true)
  if (w.held) return throwHeld(w0, d)
  const p = front(w)
  const npc = npcAt(w, p)
  if (npc) {
    hitNpc(w, npc, reviewDamage(w, npc), out, 'review')
    return endTurn(w, out, true)
  }
  const prop = propAt(w, p)
  if (prop) {
    if (!prop.known) {
      lines(out, unknownTouch)
      return { w, beats: out }
    }
    if (prop.kind === 'picture' && prop.bolted) {
      // It comes off the wall and Fish catches it.
      prop.bolted = false
      here(w).props = here(w).props.filter((q) => q.id !== prop.id)
      w.held = { ...prop }
      out.push({ t: 'se', name: 'Crash' }, { t: 'say', line: them('*the picture comes off the wall*') }, { t: 'say', line: fish('Caught it.') })
      return endTurn(w, out, true)
    }
    if (prop.kind === 'printer') lines(out, [printerLines.hit])
    if (prop.bolted || propSpecs[prop.kind].mass >= strikeForce) {
      out.push({ t: 'se', name: 'Knock' }, { t: 'shake', strength: 2 }, { t: 'pop', at: p, text: prop.bolted ? 'bolted' : '*thud*', tone: 'info' })
      return endTurn(w, out, true)
    }
    out.push({ t: 'se', name: 'Blow1' })
    launch(w, prop, w.dir, strikeForce, out)
    return endTurn(w, out, true)
  }
  const v = voiceAt(w, p)
  if (v) {
    const st = here(w).voices[v.id]
    st.hits++
    out.push({ t: 'se', name: 'Blow3' }, { t: 'shake', strength: 1 })
    if (v.extra) lines(out, v.extra.hit[Math.min(st.hits, v.extra.hit.length) - 1], v.id)
    return endTurn(w, out, true)
  }
  const fx = fixtureAt(w, p)
  if (fx) {
    out.push({ t: 'se', name: fx.noise ?? 'Knock' })
    lines(out, fx.hit)
    return endTurn(w, out, true)
  }
  out.push({ t: 'se', name: 'Attack3', pitch: 120 })
  return endTurn(w, out, true)
}

export function throwHeld(w0: World, d?: Dir): Result {
  const w = clone(w0)
  if (d) w.dir = d
  const out: Beat[] = []
  if (!w.held) return { w, beats: out }
  const prop: Prop = { ...w.held, x: w.x, y: w.y }
  w.held = null
  here(w).props.push(prop)
  out.push({ t: 'se', name: 'Attack3' })
  launch(w, prop, w.dir, throwForce, out, true)
  return endTurn(w, out, true)
}

// Slide an object until its travel runs out or it meets something. Remaining travel
// passes to a loose object it strikes. Both Fish and enemies use this.
export function launch(w: World, prop: Prop, d: Dir, force: number, out: Beat[], fromHands = false): void {
  let moving = prop
  let left = Math.max(fromHands ? 1 : 0, force - propSpecs[prop.kind].mass)
  for (let guard = 0; guard < 6 && moving; guard++) {
    const path: Pos[] = [{ x: moving.x, y: moving.y }]
    let next: Prop | undefined
    while (left > 0) {
      const at = add(moving, d)
      if (!terrainAllows(w.map, moving, d) && !(fromHands && same(moving, w) && openGround(w.map, at))) {
        out.push({ t: 'se', name: 'Knock' })
        left = 0
        break
      }
      const npc = npcAt(w, at)
      if (npc && !npcExtras[npc.id]?.intangible) {
        const s = propSpecs[moving.kind]
        let dmg = (40 + 40 * s.mass) * (s.soft ? 0.5 : 1)
        if (moving.burning) dmg += 50
        hitNpc(w, npc, Math.round(dmg), out, 'impact', !!moving.burning)
        left = 0
        break
      }
      if (fishAt(w, at) && !(fromHands && same(moving, w))) {
        const s = propSpecs[moving.kind]
        const dmg = Math.round((40 + 40 * s.mass) * (s.soft ? 0.5 : 1) + (moving.burning ? 50 : 0))
        hurtFish(w, dmg, out)
        left = 0
        break
      }
      const other = propAt(w, at)
      if (other && other.id !== moving.id) {
        if (moving.burning && propSpecs[other.kind].flammable && !other.burning) other.burning = 6
        out.push({ t: 'se', name: propSpecs[moving.kind].soft ? 'Push' : 'Blow3' })
        if (other.known && !other.bolted && propTiles(other).length === 1 && propSpecs[other.kind].mass < 5)
          next = other
        left = left - 1
        break
      }
      moving.x = at.x
      moving.y = at.y
      path.push({ x: at.x, y: at.y })
      left--
    }
    if (fromHands && same(moving, w)) {
      // Thrown into an obstacle at point blank: it drops in front of Fish if it can.
      const at = add(w, d)
      if (!occupied(w, at) && openGround(w.map, at)) {
        moving.x = at.x
        moving.y = at.y
        path.push(at)
      } else {
        w.held = { ...moving }
        here(w).props = here(w).props.filter((q) => q.id !== moving.id)
        out.push({ t: 'pop', at: { x: w.x, y: w.y }, text: 'kept hold', tone: 'info' })
        return
      }
    }
    if (path.length > 1) out.push({ t: 'slide', id: moving.id, path })
    fromHands = false
    if (!next || left <= 0) return
    left = Math.max(0, left - propSpecs[next.kind].mass + propSpecs[moving.kind].mass)
    moving = next
  }
}

// ---------------------------------------------------------------------------------------
// Damage. Formulas follow the original database: Review is a.atk * 4 - b.def * 2.
function defOf(base: number, turns = 0) {
  return turns > 0 ? base * 1.5 : turns < 0 ? base * 0.5 : base
}
function vary(w: World, n: number) {
  return Math.max(0, Math.round(n * (0.8 + roll(w) * 0.4)))
}
function reviewDamage(w: World, npc: Npc): number {
  const x = npcExtras[npc.id]
  if (!x?.foe) return 0
  const s = foes[x.foe]
  return vary(w, fishBase.atk * 4 - defOf(s.def, npc.defTurns) * 2)
}

function startCombat(w: World, npc: Npc, out: Beat[]) {
  const x = npcExtras[npc.id]
  if (!x?.foe || w.combat) return
  npc.hostile = true
  npc.hp ??= foes[x.foe].hp
  w.combat = { foe: npc.id, next: roll(w) < 0.5 ? 'review' : 'bodyslam' }
  w.tp = Math.max(w.tp, Math.floor(roll(w) * 25)) // RPG Maker starts a battle with 0-25 TP.
  out.push({ t: 'bgm', name: 'BattleDOS' }, { t: 'balloon', icon: 0 })
  if (x.foe === 'uhh') lines(out, [them('Uhh.')], npc.id)
}

function hitNpc(w: World, npc: Npc, dmg: number, out: Beat[], how: 'review' | 'impact' | 'fire', burn = false) {
  const x = npcExtras[npc.id]
  if (x?.intangible) {
    lines(out, x.hit[0], npc.id)
    return
  }
  if (!npc.hostile && x?.foe === 'uhh') startCombat(w, npc, out)
  if (!npc.hostile) {
    npc.hits++
    npc.dir = reverse(w.dir)
    out.push({ t: 'se', name: how === 'review' ? 'review-hit' : 'Crash' }, { t: 'shake', strength: 2 })
    if (x) {
      lines(out, x.hit[Math.min(npc.hits, x.hit.length) - 1], npc.id)
      if (npc.hits >= x.hit.length && x.foe) startCombat(w, npc, out)
    }
    return
  }
  if (!x?.foe) return
  npc.hp = Math.max(0, (npc.hp ?? foes[x.foe].hp) - dmg)
  w.tp = Math.min(100, w.tp + (how === 'review' ? 10 : 5))
  const sound = how === 'review' ? 'review-hit' : how === 'fire' ? 'Crash' : 'Damage4'
  out.push({ t: 'se', name: sound }, { t: 'pop', at: { x: npc.x, y: npc.y }, text: `${dmg}`, tone: how === 'fire' || burn ? 'fire' : 'hurt' })
  if (burn && roll(w) < 0.5) npc.burning = 3
  if (npc.hp <= 0) defeatFoe(w, npc, out)
}

function defeatFoe(w: World, npc: Npc, out: Beat[]) {
  const x = npcExtras[npc.id]!
  const s = foes[x.foe!]
  w.combat = null
  w.exp += s.exp
  w.defTurns = 0
  w.guarding = false
  w.stunned = false
  account(w, npc.id)
  out.push({ t: 'se', name: 'Collapse1' }, { t: 'me', name: 'Papal Hub' })
  if (x.foe === 'uhh') {
    npc.gone = true
    out.push({ t: 'say', line: them('Uhh accounted for.') })
  } else {
    // People who lose a fight here are reclassified. Most plants used to be someone.
    npc.gone = true
    here(w).props.push({ id: `${npc.id}:plant`, kind: 'plant', x: npc.x, y: npc.y, bolted: false, known: true, burning: 0, from: npc.id })
    out.push({ t: 'say', line: them(`${s.name} is classified as "plant".`) })
  }
  out.push({ t: 'say', line: them(`${s.exp} EXP received.`) })
  if (s.drop) {
    w.forms[s.drop]++
    out.push({ t: 'say', line: them(`Got ${formName(s.drop)}`) })
  }
  out.push({ t: 'bgm', name: maps[w.map]?.bgm ?? '' })
}

function hurtFish(w: World, raw: number, out: Beat[]) {
  let dmg = raw
  if (w.guarding) dmg = Math.round(dmg / 2)
  w.hp = Math.max(0, w.hp - dmg)
  w.tp = Math.min(100, w.tp + Math.floor((50 * dmg) / fishBase.hp))
  out.push({ t: 'se', name: 'Damage4' }, { t: 'shake', strength: 4 }, { t: 'pop', at: { x: w.x, y: w.y }, text: `${dmg}`, tone: 'hurt' })
}

// ---------------------------------------------------------------------------------------
// Accounting
export function accountFor(w0: World): Result {
  const w = clone(w0)
  const out: Beat[] = []
  const p = front(w)
  const spend = !!w.combat
  const npc = npcAt(w, p)
  if (npc) {
    const x = npcExtras[npc.id]
    const fresh = account(w, npc.id)
    if (!npc.known) {
      npc.known = true
      out.push({ t: 'se', name: 'Book1' })
      lines(out, x?.account ?? [], npc.id)
      if (x?.foe === 'uhh' && !w.combat) startCombat(w, npc, out)
    } else lines(out, fresh ? x?.account ?? [] : [fish('Already on record.')], npc.id)
    return endTurn(w, out, spend)
  }
  const prop = propAt(w, p)
  if (prop) {
    const fresh = account(w, prop.id)
    if (!prop.known) {
      prop.known = true
      out.push({ t: 'se', name: 'Book1' }, { t: 'balloon', icon: 1 })
      lines(out, [...unknownAccount, ...accountProp[prop.kind]])
    } else if (prop.from) lines(out, fresh ? accountProp.plant : [fish('Plant. Already on record.')])
    else lines(out, fresh ? accountProp[prop.kind] : [fish('Already on record.')])
    return endTurn(w, out, spend)
  }
  const v = voiceAt(w, p) ?? voiceAt(w, w)
  if (v) {
    const st = here(w).voices[v.id]
    const fresh = account(w, v.id)
    if (!st.known) {
      st.known = true
      out.push({ t: 'se', name: 'Book1' })
      lines(out, v.extra?.account ?? [fish('Voice status: voice. Accounted.')], v.id)
      if (v.extra?.becomesDoor) {
        st.door = true
        out.push({ t: 'se', name: 'Door1' }, { t: 'shake', strength: 3 })
      }
    } else lines(out, fresh ? v.extra?.account ?? [] : [fish('Already on record.')], v.id)
    return endTurn(w, out, spend)
  }
  const fx = fixtureAt(w, p)
  if (fx) {
    const fresh = account(w, fx.id)
    lines(out, fresh ? fx.account : [fish('Already on record.')])
    return endTurn(w, out, spend)
  }
  // Nothing in front: Fish accounts for Fish.
  const fresh = account(w, 'fish')
  lines(out, fresh ? [fish('Fish status: man.'), fish('Accounted.')] : [fish('Still man.')])
  return endTurn(w, out, spend)
}

// ---------------------------------------------------------------------------------------
// Forms. Each one does what the original item did in a fight, and something physical outside.
export function useForm(w0: World, form: FormId, on: 'self' | 'front'): Result {
  const w = clone(w0)
  const out: Beat[] = []
  if (w.forms[form] <= 0) return { w, beats: out }
  const use = () => {
    w.forms[form]--
    out.push({ t: 'se', name: 'Book1' })
  }
  const p = front(w)
  const npc = on === 'front' ? npcAt(w, p) : undefined
  const prop = on === 'front' ? propAt(w, p) : undefined
  const voice = on === 'front' ? voiceAt(w, p) : undefined
  const refuse = (text: string) => {
    out.push({ t: 'se', name: 'Buzzer3' }, { t: 'pop', at: on === 'self' ? { x: w.x, y: w.y } : p, text, tone: 'info' })
    return { w, beats: out }
  }
  const foe = npc?.hostile ? npc : undefined
  const foeSpec = foe ? foes[npcExtras[foe.id]!.foe!] : undefined
  switch (form) {
    case 'MED-5': {
      if (on === 'self') {
        if (w.hp >= fishBase.hp) return refuse('HP is full')
        use()
        const healed = Math.min(500, fishBase.hp - w.hp)
        w.hp += healed
        out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: { x: w.x, y: w.y }, text: `+${healed}`, tone: 'heal' })
        return endTurn(w, out, true)
      }
      if (prop?.from) {
        use()
        const who = here(w).npcs.find((n) => n.id === prop.from)!
        here(w).props = here(w).props.filter((q) => q.id !== prop.id)
        Object.assign(who, { gone: false, hostile: false, hits: 0, hp: undefined, x: prop.x, y: prop.y, burning: 0, defTurns: 0 })
        out.push({ t: 'se', name: 'Recovery' }, { t: 'say', line: them('*the plant is reclassified*') })
        lines(out, npcExtras[who.id]?.restored ?? [], who.id)
        return endTurn(w, out, true)
      }
      if (foe) {
        use()
        const healed = Math.min(500, foeSpec!.hp - (foe.hp ?? 0))
        foe.hp = (foe.hp ?? 0) + healed
        out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: p, text: `+${healed}`, tone: 'heal' })
        return endTurn(w, out, true)
      }
      if (npc && npc.hits > 0) {
        use()
        npc.hits = 0
        out.push({ t: 'se', name: 'Recovery' }, { t: 'say', line: them('*they feel mended*') })
        return endTurn(w, out, true)
      }
      if (voice && here(w).voices[voice.id].hits > 0) {
        use()
        here(w).voices[voice.id].hits = 0
        out.push({ t: 'se', name: 'Recovery' }, { t: 'say', line: withSpeaker(them('*gentle humming resumes*'), voice.id) })
        return endTurn(w, out, true)
      }
      if (prop?.burning) {
        use()
        prop.burning = 0
        out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: p, text: 'put out', tone: 'heal' })
        return endTurn(w, out, true)
      }
      return refuse('nothing to mend')
    }
    case 'MED-p': {
      use()
      out.push({ t: 'say', line: fish(on === 'self' ? 'Fish status: not poisoned. Accounted.' : 'It was not poisoned either.') })
      return endTurn(w, out, true)
    }
    case 'DEF-a2': {
      if (on === 'self') {
        use()
        w.defTurns = 2
        w.tp = Math.min(100, w.tp + 10)
        out.push({ t: 'se', name: 'Equip1' }, { t: 'pop', at: { x: w.x, y: w.y }, text: 'DEF up', tone: 'heal' })
        return endTurn(w, out, true)
      }
      if (foe) {
        use()
        foe.defTurns = 2
        w.tp = Math.min(100, w.tp + 10)
        out.push({ t: 'pop', at: p, text: 'DEF up', tone: 'info' })
        return endTurn(w, out, true)
      }
      if (prop && prop.known && !prop.bolted) {
        use()
        prop.bolted = true
        out.push({ t: 'se', name: 'Equip1' }, { t: 'pop', at: p, text: 'bolted', tone: 'info' })
        return endTurn(w, out, true)
      }
      return refuse(prop && !prop.known ? 'not on record' : 'nothing to bolt')
    }
    case 'DEF-b2': {
      if (foe) {
        use()
        foe.defTurns = -5
        w.tp = Math.min(100, w.tp + 10)
        out.push({ t: 'se', name: 'Equip1' }, { t: 'pop', at: p, text: 'DEF down', tone: 'info' })
        return endTurn(w, out, true)
      }
      if (prop && prop.known && prop.bolted) {
        use()
        prop.bolted = false
        out.push({ t: 'se', name: 'Open1' }, { t: 'pop', at: p, text: 'unbolted', tone: 'info' })
        return endTurn(w, out, true)
      }
      return refuse(prop && !prop.known ? 'not on record' : on === 'self' ? 'needs a target' : 'nothing bolted')
    }
    case 'ART-f': {
      if (foe) {
        use()
        const s = foeSpec!
        const dmg = vary(w, 100 + fishBase.mat * 2 - s.mdf * 2)
        hitNpc(w, foe, dmg, out, 'fire', true)
        return endTurn(w, out, true)
      }
      if (prop && prop.known) {
        if (!propSpecs[prop.kind].flammable) return refuse("doesn't catch")
        use()
        prop.burning = 6
        out.push({ t: 'se', name: 'Crash' }, { t: 'pop', at: p, text: 'burning', tone: 'fire' })
        return endTurn(w, out, true)
      }
      if (npc) {
        use()
        hitNpc(w, npc, 0, out, 'fire')
        return endTurn(w, out, true)
      }
      if (voice) return refuse('the paint is fireproof')
      return refuse(on === 'self' ? 'needs a target' : 'nothing to burn')
    }
  }
}

// ---------------------------------------------------------------------------------------
// Combat commands
export function audit(w0: World): Result {
  const w = clone(w0)
  const out: Beat[] = []
  if (!w.combat) return { w, beats: out }
  if (w.tp < 10) {
    out.push({ t: 'se', name: 'Buzzer3' }, { t: 'pop', at: { x: w.x, y: w.y }, text: 'needs 10 TP', tone: 'info' })
    return { w, beats: out }
  }
  const foe = here(w).npcs.find((n) => n.id === w.combat!.foe)!
  // Audit reaches along the line Fish faces, up to four tiles.
  let target: Npc | undefined
  for (let i = 1; i <= 4; i++) {
    const at = add(w, w.dir, i)
    if (same(foe, at)) {
      target = foe
      break
    }
    if (propAt(w, at) || !inBounds(w.map, at)) break
  }
  if (!target) {
    out.push({ t: 'se', name: 'Buzzer3' }, { t: 'pop', at: front(w), text: 'face the target', tone: 'info' })
    return { w, beats: out }
  }
  w.tp -= 10
  const s = foes[npcExtras[foe.id]!.foe!]
  const bonus = foe.known ? 1.5 : 1
  const dmg = vary(w, (fishBase.atk * 5 - defOf(s.def, foe.defTurns) * 2) * bonus)
  out.push({ t: 'say', line: them(`Fishbusinessman does Audit!${foe.known ? ' It is on record.' : ''}`) })
  hitNpc(w, foe, dmg, out, 'review')
  w.tp = Math.max(0, w.tp - 10) // Audit's hit does not refund its own TP.
  return endTurn(w, out, true)
}

export function beFish(w0: World): Result {
  const w = clone(w0)
  const out: Beat[] = []
  if (w.stunned) return endTurn(w, out, true)
  w.guarding = true
  w.tp = Math.min(100, w.tp + 5)
  out.push({ t: 'pop', at: { x: w.x, y: w.y }, text: 'being Fish', tone: 'info' })
  return endTurn(w, out, true)
}

// ---------------------------------------------------------------------------------------
// The world's turn
export type Intent = { kind: 'review' | 'bodyslam' | 'strike' | 'approach' | 'idle'; at: Pos[]; text: string; prop?: string }

export function foeIntent(w: World): Intent | null {
  if (!w.combat) return null
  const foe = here(w).npcs.find((n) => n.id === w.combat!.foe)
  if (!foe || foe.gone) return null
  if (foe.stunned) return { kind: 'idle', at: [], text: 'Lost balance.' }
  const dist = Math.abs(foe.x - w.x) + Math.abs(foe.y - w.y)
  if (dist === 1) {
    // The move it shows is the move it makes.
    const pick = npcExtras[foe.id]?.foe === 'neighbor' ? 'review' : w.combat.next
    return { kind: pick, at: [{ x: w.x, y: w.y }], text: pick === 'review' ? 'Review Fish.' : 'Bodyslam Fish.' }
  }
  for (const d of [2, 4, 6, 8] as Dir[]) {
    const at = add(foe, d)
    const prop = propAt(w, at)
    if (!prop || !prop.known || prop.bolted || propSpecs[prop.kind].mass >= strikeForce) continue
    const path = previewLaunch(w, prop, d, strikeForce)
    if (path.hitsFish) return { kind: 'strike', at: path.tiles, text: `Strike the ${propSpecs[prop.kind].name.toLowerCase()} at Fish.`, prop: prop.id }
  }
  return { kind: 'approach', at: [], text: 'Close in on Fish.' }
}

export function previewLaunch(w: World, prop: Prop, d: Dir, force: number): { tiles: Pos[]; hitsFish: boolean } {
  const sim = clone(w)
  const p = here(sim).props.find((q) => q.id === prop.id) ?? { ...prop }
  const out: Beat[] = []
  const before = sim.hp
  sim.guarding = false
  launch(sim, p, d, force, out)
  const tiles = out.flatMap((b) => (b.t === 'slide' ? b.path.slice(1) : []))
  return { tiles, hitsFish: sim.hp < before }
}

function foeTurn(w: World, out: Beat[]) {
  const foe = here(w).npcs.find((n) => n.id === w.combat?.foe)
  if (!foe || foe.gone || !w.combat) return
  const x = npcExtras[foe.id]!
  const s = foes[x.foe!]
  const intent = foeIntent(w)!
  if (foe.burning) {
    const burn = Math.round(s.hp * 0.1)
    foe.hp = Math.max(1, (foe.hp ?? s.hp) - burn)
    foe.burning--
    out.push({ t: 'pop', at: { x: foe.x, y: foe.y }, text: `${burn}`, tone: 'fire' })
  }
  if (foe.stunned) {
    foe.stunned = false
  } else if (intent.kind === 'review' || intent.kind === 'bodyslam') {
    foe.dir = dirTo(foe, w)
    const dmg = vary(w, s.atk * 4 - defOf(fishBase.def, w.defTurns) * 2)
    out.push({ t: 'se', name: 'Attack3' })
    hurtFish(w, dmg, out)
    if (intent.kind === 'bodyslam' && roll(w) < 0.5 && w.hp > 0) {
      w.stunned = true
      out.push({ t: 'pop', at: { x: w.x, y: w.y }, text: 'lost balance', tone: 'info' })
    }
  } else if (intent.kind === 'strike' && intent.prop) {
    const prop = here(w).props.find((p) => p.id === intent.prop)!
    const d = dirTo(foe, prop)
    foe.dir = d
    out.push({ t: 'se', name: 'Blow1' })
    launch(w, prop, d, strikeForce, out)
  } else {
    const d = pathStep(w, foe, w)
    if (d) {
      foe.dir = d
      const to = add(foe, d)
      out.push({ t: 'slide', id: foe.id, path: [{ x: foe.x, y: foe.y }, to] })
      foe.x = to.x
      foe.y = to.y
    }
  }
  if (foe.defTurns) foe.defTurns += foe.defTurns > 0 ? -1 : 1
  if (w.combat) w.combat.next = roll(w) < 0.5 ? 'review' : 'bodyslam'
  if (w.hp <= 0) fishFalls(w, out)
}

function dirTo(a: Pos, b: Pos): Dir {
  const dx = b.x - a.x,
    dy = b.y - a.y
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 6 : 4) : dy > 0 ? 2 : 8
}

// Breadth-first: the first step on a shortest walkable path to a tile beside the target.
export function pathStep(w: World, from: Pos & { id?: string }, to: Pos): Dir | null {
  const key = (p: Pos) => p.y * 1000 + p.x
  const seen = new Map<number, Dir | null>([[key(from), null]])
  const queue: Pos[] = [from]
  while (queue.length) {
    const cur = queue.shift()!
    for (const d of [2, 4, 6, 8] as Dir[]) {
      const nxt = add(cur, d)
      if (seen.has(key(nxt)) || !terrainAllows(w.map, cur, d)) continue
      const first = seen.get(key(cur)) ?? d
      if (same(nxt, to)) return first
      if (occupied(w, nxt, from.id)) continue
      seen.set(key(nxt), first)
      queue.push(nxt)
      if (seen.size > 2000) return null
    }
  }
  return null
}

function fishFalls(w: World, out: Beat[]) {
  const foe = here(w).npcs.find((n) => n.id === w.combat?.foe)
  if (foe) {
    const x = npcExtras[foe.id]!
    foe.hp = foes[x.foe!].hp
    foe.burning = 0
    foe.defTurns = 0
    if (x.foe === 'neighbor') {
      foe.hostile = false
      foe.hits = 0
    } else foe.hostile = false
  }
  w.combat = null
  out.push({ t: 'se', name: 'Collapse1' }, { t: 'say', line: them('Fishbusinessman has fallen!') })
  w.hp = fishBase.hp
  w.tp = 0
  w.defTurns = 0
  w.guarding = false
  w.stunned = false
  if (w.held) w.held = null
  w.map = 'home'
  w.x = 6
  w.y = 7
  w.dir = 2
  out.push({ t: 'transfer', map: 'home' }, { t: 'say', line: fish('...') }, { t: 'say', line: fish('Gotta walk to work again.') })
}

// One committed action has happened. Fires burn down; in a fight, the enemy answers.
function endTurn(w: World, out: Beat[], spent: boolean): Result {
  if (!spent) return { w, beats: out }
  w.turn++
  const wasStunned = w.stunned
  for (const prop of here(w).props) {
    if (!prop.burning || prop.gone) continue
    prop.burning--
    if (prop.burning === 0 && propSpecs[prop.kind].flammable && prop.kind !== 'tree') {
      prop.gone = true
      out.push({ t: 'se', name: 'Crash' }, { t: 'say', line: them(`*the ${propSpecs[prop.kind].name.toLowerCase()} burns away*`) })
    }
  }
  // An Uhh notices Fish once he is close.
  if (!w.combat) {
    for (const npc of here(w).npcs) {
      if (npc.gone || npcExtras[npc.id]?.foe !== 'uhh') continue
      if (Math.abs(npc.x - w.x) + Math.abs(npc.y - w.y) <= 2) startCombat(w, npc, out)
    }
  } else {
    foeTurn(w, out)
  }
  if (w.defTurns > 0 && w.combat) w.defTurns--
  w.guarding = false
  if (wasStunned) w.stunned = false
  return { w, beats: out }
}

// Where the next Review or throw would send things, for drawing before Fish commits.
export function aimPreview(w: World): Pos[] {
  if (w.stunned) return []
  const target = propAt(w, front(w))
  if (!w.held && !(target && target.known && !target.bolted)) return []
  const r = w.held ? throwHeld(w) : review(w)
  const foe = w.combat?.foe
  return r.beats.flatMap((b) => (b.t === 'slide' && b.id !== foe ? b.path.slice(1) : []))
}

// ---------------------------------------------------------------------------------------
// Saving
export function isWorld(v: unknown): v is World {
  const w = v as World
  return !!w && w.version === 1 && typeof w.map === 'string' && typeof w.hp === 'number' && !!w.forms && !!w.places
}
