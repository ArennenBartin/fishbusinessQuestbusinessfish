// Who fights Fish, how, and what Fish becomes by fighting them. fbq-1's three: the Uhh, the Eye
// and the Hand (its Enemies.json), rebuilt for real time, each with one trick the rooms can answer:
// the Eye sees in a line that furniture blocks; the Hand fetches loose things and throws them, and
// poisons; the Uhh shoves and slams. Numbers are first guesses (docs/combat.md).
import { fishBase, foes as commuteFoes, type FormId, type Line } from '../commute/content.ts'

export type FoeKind = 'uhh' | 'neighbor' | 'eye' | 'hand' | InventoryKind | 'terminal' // terminal: Guy's desk (attendance.ts).
// Room 702's Inventory, the pool plant's boss (inventory.ts): its listing card and what it lists.
export type InventoryKind = 'listing' | 'bed' | 'rocker' | 'painting'
export type FoeStats = { name: string; hp: number; atk: number; def: number; mat: number; mdf: number; exp: number; drop?: FormId }

export const foes: Record<FoeKind, FoeStats> = {
  ...commuteFoes,
  // HP is tuned so a fight lasts two or three of the foe's own moves (COMBO, below): long enough
  // that its telegraphs get answered, and that the room and the skills are worth reaching for.
  uhh: { ...commuteFoes.uhh, hp: 520, exp: 40 },
  eye: { name: 'Eye', hp: 330, atk: 26, def: 12, mat: 24, mdf: 20, exp: 30, drop: 'MED-5' },
  hand: { name: 'Hand', hp: 400, atk: 24, def: 16, mat: 10, mdf: 14, exp: 30, drop: 'MED-p' },
  // The listing can't be hurt while anything it lists still stands; then one blow amends it.
  listing: { name: 'Room 702 listing', hp: 60, atk: 10, def: 10, mat: 10, mdf: 10, exp: 60 },
  bed: { name: '1 Bed', hp: 280, atk: 27, def: 18, mat: 10, mdf: 12, exp: 35 },
  rocker: { name: '1 Rocking chair', hp: 210, atk: 25, def: 14, mat: 10, mdf: 12, exp: 35 },
  painting: { name: '1 Painting', hp: 180, atk: 10, def: 10, mat: 25, mdf: 20, exp: 35 },
  // Its HP is one point of attendance score. It can't be hurt while Guy's chair is at the desk.
  terminal: { name: 'Attendance terminal', hp: 620, atk: 10, def: 14, mat: 24, mdf: 20, exp: 90 },
}

// How each one behaves. notice: how it finds Fish; range: where it likes to stand while fighting.
export type FoeProfile = {
  speed: number
  notice: 'radius' | 'sight'
  radius: number // Noticed within this; for sight, how far it sees.
  cone?: number // Sight: half the angle it sees across, in degrees.
  range?: [number, number] // Keeps between these distances from Fish.
  height: number // The battle sprite's height.
  floats?: boolean
}
export const profiles: Record<FoeKind, FoeProfile> = {
  uhh: { speed: 1.8, notice: 'radius', radius: 2.4, height: 3.15 },
  neighbor: { speed: 2.4, notice: 'radius', radius: 0, height: 1.1 },
  eye: { speed: 1.5, notice: 'sight', radius: 7.5, cone: 55, range: [3.2, 6], height: 1.35, floats: true },
  hand: { speed: 2.5, notice: 'radius', radius: 3.4, height: 1.25 },
  // The Inventory knows exactly where Fish is: it came down for him.
  listing: { speed: 2.3, notice: 'radius', radius: 99, height: 1.5 },
  bed: { speed: 1.6, notice: 'radius', radius: 99, height: 1.2 },
  rocker: { speed: 2.1, notice: 'radius', radius: 99, range: [2.2, 5], height: 1.35 },
  painting: { speed: 1.4, notice: 'sight', radius: 8, cone: 70, range: [3, 6.5], height: 1.15, floats: true },
  terminal: { speed: 0, notice: 'radius', radius: 99, height: 0.95, floats: true }, // It stays on its desk.
}
// Glares like an Eye: the Eye, and the painting.
export const glares = (foe: FoeKind) => foe === 'eye' || foe === 'painting'
// Slams like the Uhh.
export const slams = (foe: FoeKind) => foe === 'uhh' || foe === 'bed'

// --- Fish's blows, in threes ---------------------------------------------------------------------
// One, two, THREE: the third blow in a row on the same foe is the finisher. It sends the foe back
// across the floor, and the foe comes straight back at him with its next move. A foe that's
// winding up has its guard up: Fish's bare blows do it half, and don't shift it. So standing and
// punching gets Fish hit; the way through is to hit, get out of the way of what comes back, and
// hit again, or to use the room (a thrown thing and a skill go through a guard as they always
// did). Tuned by bots in the open (docs/combat.md, "Fights have a rhythm").
export const COMBO = {
  window: 0.8, // Seconds between blows that still count as a row.
  finisher: 1.25, // The third blow's damage, times.
  recovery: 0.5, // Fish's own pause after the finisher (a blow's is 0.3).
  guard: 0.5, // A bare blow on a foe that's winding up.
  launch: 8.5, // How fast the foe leaves, tiles a second,
  flight: 0.24, // for this long.
  reel: 0.5, // Then it reels, and comes back.
  tp: [2, 3, 5], // TP for each blow of the three: a full row pays for one Audit.
  opening: 0.9, // After a foe's blow up close, and its recovery, how long before it can start another.
}
// Too heavy to send far.
export const heavy = (foe: FoeKind) => foe === 'uhh' || foe === 'bed'

// --- Fish, by level ------------------------------------------------------------------------------
// EXP needed for each level, from Lv 1.
export const LEVELS = [0, 40, 100, 190, 320, 500, 750, 1100]
export const MAX_LEVEL = LEVELS.length

export function levelOf(exp: number): number {
  let l = 1
  while (l < MAX_LEVEL && exp >= LEVELS[l]) l++
  return l
}
export const nextLevelAt = (level: number): number | null => (level < MAX_LEVEL ? LEVELS[level] : null)

export type FishStats = { level: number; hp: number; mp: number; atk: number; def: number; mat: number; mdf: number }
export function fishStats(exp: number): FishStats {
  const level = levelOf(exp)
  const k = level - 1
  return {
    level,
    hp: fishBase.hp + 48 * k,
    mp: fishBase.mp + 6 * k,
    atk: fishBase.atk + 3 * k,
    def: fishBase.def + 2 * k,
    mat: fishBase.mat + 3 * k,
    mdf: fishBase.mdf + 2 * k,
  }
}

// Skills Fish learns as he goes. The first three he has from the start.
export const LEARNED: Record<number, { skill: 'mass' | 'befish'; line: string }> = {
  3: { skill: 'mass', line: 'Learned Mass Audit.' },
  5: { skill: 'befish', line: 'Learned Be Fish.' },
}
export const skillLevel: Record<string, number> = { audit: 1, writeoff: 1, transfer: 1, mass: 3, befish: 5 }

// Poison: a share of Fish's HP every so often, never the last of it. MED-p cures it.
export const POISON = { seconds: 9, every: 1.5, share: 0.035 }

// What Fish says the first time he sees each one up close (accounting it).
const fish = (text: string): Line => ({ face: 'Actor1', text })
export const foeAccount: Record<'eye' | 'hand', Line[]> = {
  eye: [fish('Eye status: open.'), fish('It is accounting for me back.')],
  hand: [fish('Hand status: grabby.'), fish('It wants whatever is not bolted down.')],
}
