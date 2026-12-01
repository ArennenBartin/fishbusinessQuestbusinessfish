// The commute as a whole: which room Fish is in, what he carries, what every room he has left
// looks like now, and his casebook. Rooms are rebuilt from their saves when he comes back.
import { readBook, type Casebook } from './cases.ts'
import { guyAtLunch, outToLunch } from './outToLunch.ts'
import { fishStats } from './foes.ts'
import { arrival, opening, room } from './maps.ts'
import { layoutFits, type V3 } from './room.ts'
import { freshCarry, Sim, type Carry, type RoomSave } from './sim.ts'

export type CombatLesson = 'evade' | 'review' | 'audit' | 'done'
// Version 2 added the casebook. A version 1 save loads with a fresh one.
export type WorldSave = {
  version: 2
  room: string
  at: V3
  facing: { x: number; z: number }
  carry: Carry
  saves: Record<string, RoomSave>
  seed: number
  book: Casebook
  combatLesson?: CombatLesson | 'throw' // Older saves may still be on the removed step after Audit.
}
export type WorldSaveV1 = Omit<WorldSave, 'version' | 'book'> & { version: 1 }

// The Tower's rooms, business floors included: falling there, Fish comes round at his desk.
export const TOWER_ROOMS = new Set(['lobby', 'bar', 'diner', 'lounge', 'pool', 'lostproperty', 'laundry', 'corridor', 'songwriter', 'nightclerk', 'porch', 'garden', 'doublebooking', 'insomniac', 'hallway', 'officelobby', 'office', 'records', 'accounts', 'supply'])
export const DESK = { key: 'office', at: { x: 5.4, y: 0, z: 5.6 }, facing: { x: 1, z: 0 } }
// What falling in the Tower costs: a share of the balance, docked from his pay.
export const FALL_FINE = 0.2

export class World {
  seed: number
  saves: Record<string, RoomSave> = {}
  // The cases, shared by reference with whichever room's Sim is running.
  readonly book: Casebook
  combatLesson?: CombatLesson
  sim: Sim

  constructor(seed = 1, from?: WorldSave | WorldSaveV1) {
    this.seed = from?.seed ?? seed
    this.book = readBook(from && 'book' in from ? from.book : undefined)
    this.combatLesson = from?.combatLesson === 'throw' ? 'done' : from?.combatLesson
    if (from) {
      this.saves = from.saves
      // Saved in a layout that has since been rebuilt: the old spot may be in a canal now.
      const stale = !layoutFits(room(from.room), from.saves[from.room]?.layout)
      this.sim = this.build(from.room, from.carry, stale ? null : from.at, from.facing)
    } else this.sim = this.build(opening.home.key, freshCarry(), opening.home.at, opening.home.facing)
  }

  private build(key: string, carry: Carry, at: V3 | null, facing?: { x: number; z: number }) {
    this.seed = (Math.imul(this.seed, 2654435761) + 1) >>> 0
    let set = room(key)
    if (key === 'garden' && !this.book.cases['out-to-lunch'].trayChecked) set = { ...set, npcs: [] }
    if (key === 'diner' && (guyAtLunch(this.book.cases['out-to-lunch']) || this.saves[key]?.guyWalk === 'toDoor')) {
      const guy = room('office').npcs.find(n => n.id === outToLunch.guy)!
      set = { ...set, npcs: [...set.npcs, { ...guy, at: { x: 2.68, y: 0, z: 4.05 }, facing: { x: -1, z: 0 } }] }
    }
    return new Sim(set, { seed: this.seed, carry, save: this.saves[key], at: at ?? undefined, facing, book: this.book })
  }

  get roomKey() {
    return this.sim.room.key
  }

  // Leave this room for another. The room left behind keeps its state.
  go(to: string, at: V3 | null) {
    const from = this.sim
    this.saves[from.room.key] = from.snapshot(true)
    const entry = arrival(to, from.room.key, at)
    this.sim = this.build(to, from.carry(), entry.at, entry.facing ?? from.fish.facing)
  }

  // Recover at home on the commute, or at the desk in the Tower.
  wakeUp(): { at: 'home' | 'desk'; fined: number } {
    const from = this.sim
    this.saves[from.room.key] = from.snapshot(true)
    const carry = { ...from.carry(), hp: fishStats(from.fish.exp).hp, tp: 0, poison: undefined }
    if (!TOWER_ROOMS.has(from.room.key)) {
      this.sim = this.build(opening.home.key, carry, opening.home.at, opening.home.facing)
      return { at: 'home', fined: 0 }
    }
    const fined = Math.floor(this.book.balance * FALL_FINE)
    this.book.balance -= fined
    this.sim = this.build(DESK.key, carry, DESK.at, DESK.facing)
    return { at: 'desk', fined }
  }
  wakeAtHome() {
    return this.wakeUp()
  }

  save(): WorldSave {
    const s = this.sim
    return {
      version: 2,
      room: s.room.key,
      at: { ...s.fish.pos, y: Math.max(0, s.fish.pos.y) },
      facing: { ...s.fish.facing },
      carry: s.carry(),
      saves: { ...this.saves, [s.room.key]: s.snapshot() },
      seed: this.seed,
      book: structuredClone(this.book),
      ...(this.combatLesson ? { combatLesson: this.combatLesson } : {}),
    }
  }
}

// A save this build can load: this version, or version 1 (from before the casebook), whose
// missing book World reads as a fresh one.
export function isWorldSave(v: unknown): v is WorldSave | WorldSaveV1 {
  const w = v as { version?: unknown; room?: unknown; carry?: unknown; saves?: unknown }
  return !!w && (w.version === 1 || w.version === 2) && typeof w.room === 'string' && !!w.carry && !!w.saves
}
