import { withSpeaker } from '../commute/portraits.ts'
// The rules of one room: a Rapier world plus everything Fish and the people in it can do.
// Nothing here draws. Each fixed step takes the player's input and queues what happened
// (sounds, lines, damage, doors) for the presentation to play back. World (world.ts)
// carries Fish and each room's state between rooms.
import RAPIER from '@dimforge/rapier3d-compat'
import { accountProp, fishBase, say, unknownAccount, type FormId, type Line } from '../commute/content.ts'
import { COMBO, fishStats, foeAccount, foes, glares, heavy, LEARNED, levelOf, POISON, profiles, skillLevel, slams, type FoeKind, type FishStats } from './foes.ts'
import { attendanceLines, TERMINAL, terminalPlace } from './attendance.ts'
import { correctionDue, freshBook, inventoryDue, outToLunch, poolPlant, respond, useLabel, type Casebook, type Touch } from './cases.ts'
import { inventoryLines, inventoryPlaces, itemId, ITEMS, LINE_TEXT, LISTING, WALL_LISTING, type Item } from './inventory.ts'
import { PRICES, vendingLines } from './vending.ts'
import { STIR, STRUGGLE, stirQuestion, stirAccount, tensed } from './stirAudit.ts'
import { guyAtLunch, guySighting, SIGHTING_RANGE } from './outToLunch.ts'
import { blockDisc, findPath, navFor, nodeAt, nodePos, straight, type Nav } from './nav.ts'
import { layoutFits, propSpecs, setLines, type Box, type NpcPlace, type Piece, type PropKind, type PropRotation, type PropSpec, type Room, type Spot, type V3 } from './room.ts'

const { fish: fishSays, them } = say

let ready: Promise<void> | null = null
export const initPhysics = () => (ready ??= RAPIER.init())

export const DT = 1 / 60
export const WORLD_G = -22
const TP_DRAIN_STEPS = Math.round(0.2 / DT) // One TP every fifth of a second outside combat.

// Fish. A capsule 1.1 units tall, the height of his sprite.
export const FISH_R = 0.3
const FISH_HH = 0.25
export const FISH_HALF = FISH_R + FISH_HH
export const FISH_SPEED = { walk: 3.0, jog: 4.2, run: 5.4 }
export type MovePace = keyof typeof FISH_SPEED
export const FISH_STEP_DISTANCE = 1.26
const ACCEL_GROUND = 45,
  ACCEL_KEYBOARD = 22,
  ACCEL_AIR = 22,
  // Turning: how fast the old direction is shed, so a corner is crisp but a start still eases in.
  TURN_GROUND = 42,
  TURN_AIR = 24
const SHOVE_LEAN = 0.20
const G_UP = 30,
  G_DOWN = 44,
  MAX_FALL = 18,
  // Near the top of a held jump gravity eases off for a moment, so the apex reads and a landing
  // spot can be picked.
  HANG_V = 2.2,
  HANG_G = 0.55
export const JUMP_H = 1.3
const JUMP_V = Math.sqrt(2 * G_UP * JUMP_H)
const BED_JUMP = 1.38 // Extra lift for reaching the shelf from the bed.
const COYOTE = 0.1,
  BUFFER = 0.12

// A strike is an impulse, so a light thing leaves faster than a heavy one.
export const HIT_J = 7.5
const HIT_LIFT = 0.45
const ATTACK_MOVE_SCALE = 0.4
const THROW_H = 8.5,
  THROW_V = 3.4

const HIT_BUFFER = 0.2 // A Hit pressed this long before he can swing still counts.
const FOE_REACH = 1.0 // Fish's feet must be lower than this above a foe's to be hit.
const GLARE_Y = 0.85 // How high an Eye's glare runs above its floor: a jump can clear it.
const GLARE_R = 0.25 // How thick it is.
const WRITE_OFF_SPEED = 11 // A written-off thing in flight.
const TRANSFER_REACH = 6

export type Input = { mx: number; mz: number; pace: MovePace; keyboardMove?: boolean; jumpHeld: boolean; jump: boolean; use: boolean; hit: boolean; account: boolean }
export const noInput = (): Input => ({ mx: 0, mz: 0, pace: 'walk', jumpHeld: false, jump: false, use: false, hit: false, account: false })

export type Tone = 'hurt' | 'heal' | 'info' | 'fire' | 'ledger' | 'poison'

// Fish's skills, used from the quick strip (hold Q). Costs are first guesses.
// Each is used a different way: Audit aims along Fish's line, Write-Off aims a thing, Transfer
// swaps him with what's in his line, Mass Audit is all round him, Be Fish is a stance. Mass Audit and
// Be Fish are learned on the way (foes.ts: LEARNED).
export type TaskId = 'audit' | 'writeoff' | 'transfer' | 'mass' | 'befish'
export const tasks: Record<TaskId, { name: string; mp?: number; tp?: number; stamp: string; about: string }> = {
  audit: { name: 'Audit', tp: 10, stamp: 'AUDITED', about: 'Hits along Fish\'s line, up to four tiles. Half again as hard on someone on record.' },
  writeoff: { name: 'Write-Off', mp: 5, stamp: 'WRITTEN OFF', about: 'The loose thing in front of Fish, or in his hands, goes for the nearest foe, then the next: up to three.' },
  transfer: { name: 'Transfer', mp: 6, stamp: 'TRANSFERRED', about: 'Fish swaps places with the first thing along his line, up to six tiles: a foe, a thing, a resident.' },
  mass: { name: 'Mass Audit', tp: 25, stamp: 'MASS AUDITED', about: 'Audits everyone fighting Fish within four tiles. Half again as hard on those on record.' },
  befish: { name: 'Be Fish', mp: 6, stamp: 'BEING FISH', about: 'For 4 s Fish holds his ground: blows do half, can\'t move him, and pay him TP.' },
}
// How long Fish acts out the attacks. Transfer and Be Fish do not slow movement.
export const attackPoseSeconds: Record<TaskId, number> = { audit: 0.31, writeoff: 0.34, transfer: 0, mass: 0.46, befish: 0 }
type CombatKind = 'battle' | 'boss' | null
export type Ev =
  | { t: 'se'; name: string; vol?: number; pitch?: number }
  | { t: 'me'; name: string; seconds?: number }
  | { t: 'combat'; kind: CombatKind }
  | { t: 'review' } // Fish landed a Review on an opponent.
  | { t: 'say'; line: Line }
  | { t: 'pop'; at: V3; text: string; tone: Tone }
  | { t: 'shake'; s: number }
  | { t: 'impact'; power: number } // A blow landed: the game holds still for a moment (1 a blow, 2 Fish hurt, 3 a finisher, 4 a foe down).
  | { t: 'step'; water?: true }
  | { t: 'door'; to: string; at: V3 | null }
  | { t: 'fall' }
  | { t: 'filed'; stamp?: string; task?: TaskId } // A skill or Form went through: the warp flicks; some skills stamp the screen.
  | { t: 'fx'; fx: SkillFx } // A skill's animation in the room (skillfx.ts).
  | { t: 'case' } // A case moved on (cases.ts): worth saving straight away.
  | { t: 'shop'; id: string } // Fish is at a Forms machine (vending.ts): open its window.

// What each skill looks like as it goes off, for the view to animate. Positions are in the room.
export type SkillFx =
  | { kind: 'audit'; from: V3; to: V3 } // A ruled line from Fish to the foe, and the stamp coming down on it.
  | { kind: 'mass'; at: V3; r: number; hits: V3[] } // A ring out from Fish's feet; a stamp on each foe.
  | { kind: 'writeoff'; at: V3 } // The thing is struck through in red pen as it lifts off.
  | { kind: 'ricochet'; at: V3; n: number } // It hits a foe: paper flies.
  | { kind: 'transfer'; from: V3; to: V3 } // Fish's carbon copy left where he was, carbon flying across.
  | { kind: 'befish'; at: V3 } // A splash ring as he plants his feet.
  | { kind: 'braced'; at: V3 } // A blow lands while he's being Fish: the ring pulses.
  | { kind: 'finisher'; at: V3; floor: V3 } // The third blow in a row: a burst where it lands, a ring where the foe stood.
  | { kind: 'down'; at: V3 } // A foe goes down: paper everywhere.

export type Prop = {
  id: string
  kind: PropKind
  spec: PropSpec
  body: RAPIER.RigidBody
  collider: RAPIER.Collider
  known: boolean
  bolted: boolean
  held: boolean
  heldBy?: string // A Hand carrying it, not Fish.
  gone: boolean
  burning: number // Seconds left.
  form?: FormId // Printers: what they print.
  from?: string // A plant that used to be this resident.
  safeFromFish: number // A thing Fish just hit or threw can't hurt him until this time.
  speed: number // Before the last physics step: what an impact is judged by.
  lastSound: number
  struck: Record<string, number> // When it last hit each character.
  shadowY: number
}

export type Move = {
  kind: 'review' | 'bodyslam' | 'strike' | 'venom' | 'glare' | 'fling' | 'charge' | 'relist' | 'clockin' // clockin: Guy's desk's. charge: the rocking chair's; relist: Room 702's listing's.
  t: number
  dur: number
  at: { x: number; z: number }
  r: number
  prop?: string
  dir?: { x: number; z: number }
  len?: number // A glare: how far it reaches before something solid.
  vel?: V3 // A fling: how the thing leaves the Hand.
}
export type NpcState = 'idle' | 'notice' | 'chase' | 'windup' | 'recover' | 'stagger' | 'gone'
export type Npc = {
  id: string
  place: NpcPlace
  kind: NpcPlace['kind']
  foe: FoeKind // The stats it fights with.
  r: number
  half: number // Centre to feet.
  body: RAPIER.RigidBody
  collider: RAPIER.Collider
  kcc: RAPIER.KinematicCharacterController
  pos: V3 // Feet.
  facing: { x: number; z: number }
  hp: number
  maxHp: number
  hits: number
  known: boolean
  hostile: boolean
  state: NpcState
  t: number
  move: Move | null
  strikeCd: number
  burning: number
  burnTick: number
  defDown: number
  walking: boolean
  shadowY: number
  holding: string | null // A Hand's prop.
  goal: string | null // The prop a Hand is going for.
  goalAt: number // When it chose it.
  fetchCd: number
  scan: number // An idle Eye's gaze, sweeping.
  // Getting about (nav.ts): the way it's following, and what it does when that fails.
  path: V3[] | null
  pathGoal: V3 | null
  pathAt: number
  pathReached: boolean
  stuck: number // Seconds of wanting to move and not getting anywhere.
  sidestep: { x: number; z: number; until: number } | null
  lost: number // Seconds without sight of Fish or a way to him.
  homeward: boolean // Gave up: walking back to where it waits.
  vantage: V3 | null // An Eye's spot to watch from; a Hand's to throw from.
  begone?: true // Told to go (the Manager's BEGONE): gone for this visit, back next time.
  vantageAt: number
  shotAt: number // When a Hand last checked its throw was clear, and whether it was.
  shotClear: boolean
  // For the view to act out: when it was last hurt, noticed Fish, picked something up, let fly.
  hurtAt: number
  accountedAt: number // When Fish put it on record.
  noticedAt: number
  liftedAt: number
  knock: { x: number; z: number; left: number } | null // Sent back by Fish's finisher: its speed, and how long is left.
  guardedAt: number // When a blow last landed on its guard, so it says so once a wind-up.
  meleeAt: number // When it may next start a blow up close: the opening after its last one.
  released: { kind: Move['kind']; at: number } | null
  dash?: { dir: { x: number; z: number }; left: number; hit: boolean } | null // A rocking chair's charge, under way.
}

export type Fish = {
  pos: V3 // Feet.
  vel: { x: number; z: number }
  vy: number
  rising: 'jump' | 'bounce' | null
  facing: { x: number; z: number }
  grounded: boolean
  onBed: boolean
  coyote: number
  buffer: number
  hp: number
  mp: number
  tp: number
  exp: number
  held: string | null
  swing: number
  swingLanded: boolean
  combo: { id: string; n: number; at: number } // Blows landed in a row on one foe (foes.ts: COMBO).
  hitBuffer: number // Seconds a Hit press is still remembered.
  cooldown: number
  invuln: number
  stun: number
  knock: { x: number; z: number; t: number }
  moving: number // Horizontal speed, for the walk cycle.
  strideDistance: number
  stepRemaining: number
  push: { id: string; t: number; gap: number; inward: { x: number; z: number } } | null // How long he has been leaning on a loose thing.
  defUntil: number
  brace: number // Be Fish, until this time.
  pose: { task: TaskId; at: number } | null // The skill he last used, and when: his body acts it out.
  poison: number // Seconds left.
  poisonTick: number
  shadowNormal: V3
  shadowY: number
}

export type StirHold = {
  gripped: boolean
  bracing: boolean
  progress: number
  beat: number
  elapsed: number
  pull: { x: number; z: number }
  turnAt: number
  strain: number
  calm: number
  freed: number // Times he has wrenched free.
}
const freshHold = (): StirHold => ({ gripped: false, bracing: false, progress: 0, beat: 0, elapsed: 0, pull: { x: -1, z: 0 }, turnAt: 0, strain: 0, calm: 0, freed: 0 })

export type SpotState = { spot: Spot; hits: number; known: boolean; door: boolean }
export type Target = { kind: 'prop'; id: string } | { kind: 'npc'; id: string } | { kind: 'piece'; id: string } | { kind: 'spot'; id: string }
export type Aim = { points: V3[]; end: 'npc' | 'fish' | 'prop' | 'piece' | null }
export type PickupState = { id: string; form: FormId; at: V3; taken: boolean }

// What Fish brings from room to room.
export type Carry = { hp: number; mp: number; tp: number; exp: number; forms: Record<FormId, number>; ledger: string[]; poison?: number }
export const freshCarry = (): Carry => ({
  hp: fishBase.hp,
  mp: fishBase.mp,
  tp: 0,
  exp: 0,
  forms: { 'DEF-a2': 0, 'DEF-b2': 0, 'ART-f': 0, 'MED-5': 0, 'MED-p': 0 },
  ledger: [],
})
// What a room remembers after Fish leaves it.
export type RoomSave = {
  guyWalk?: 'toDoor' | 'toStation' // A saved game can resume a walk in progress in the current room.
  props: { id: string; kind: PropKind; p: V3; rotation?: PropRotation; known: boolean; bolted: boolean; gone: boolean; from?: string; form?: FormId }[]
  npcs: Record<string, { hits: number; known: boolean; gone: boolean; hp: number; p: V3 }>
  spots: Record<string, { hits: number; known: boolean; door: boolean }>
  printed: string[]
  pickups: PickupState[]
  hinted: string[]
  layout?: string // The room's layout when this was saved.
}
// book: the casebook, shared with the World, so what Fish establishes in one room is known in all of them.
export type SimOptions = { seed?: number; carry?: Carry; save?: RoomSave; at?: V3; facing?: { x: number; z: number }; book?: Casebook }

type Owner = { type: 'fish' } | { type: 'npc'; id: string } | { type: 'prop'; id: string } | { type: 'piece'; piece: Piece }

const IDENT = { x: 0, y: 0, z: 0, w: 1 }
const upright = (r: PropRotation) => 1 - 2 * (r.x * r.x + r.z * r.z) > 0.88
const up = (v: V3, dy: number): V3 => ({ x: v.x, y: v.y + dy, z: v.z })
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const approach = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step))
const flat = (x: number, z: number) => {
  const l = Math.hypot(x, z)
  return l < 1e-6 ? { x: 0, z: 0 } : { x: x / l, z: z / l }
}
const inside = (b: Box, p: V3) => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z
const EXCLUDE_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
// Rapier packs membership in the high 16 bits and accepted layers in the low 16.
// Fish and neutral residents share aisles, but enemies block Fish in both directions.
// Props and scenery use the default groups. Interaction and attacks see all actors.
const FISH_LAYER = 1, NPC_LAYER = 2, ENEMY_LAYER = 4
const FISH_GROUPS = (FISH_LAYER << 16) | (0xffff ^ NPC_LAYER)
const NPC_GROUPS = (NPC_LAYER << 16) | (0xffff ^ FISH_LAYER)
const ENEMY_GROUPS = (ENEMY_LAYER << 16) | 0xffff

// A set piece's solid: a box, a box turned about its centre, or a convex hull (ramps,
// terraces and walls that follow a road).
export function pieceShape(p: Piece): RAPIER.ColliderDesc {
  if (p.hull) {
    const d = RAPIER.ColliderDesc.convexHull(new Float32Array(p.hull))
    if (d) return d
  }
  const h = { x: (p.max.x - p.min.x) / 2, y: (p.max.y - p.min.y) / 2, z: (p.max.z - p.min.z) / 2 }
  const d = RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(p.min.x + h.x, p.min.y + h.y, p.min.z + h.z)
  if (p.yaw) {
    const a = (p.yaw * Math.PI) / 360
    d.setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) })
  }
  return d
}

export class Sim {
  readonly world: RAPIER.World
  readonly room: Room
  readonly fish: Fish
  readonly npcs = new Map<string, Npc>()
  readonly props = new Map<string, Prop>()
  readonly spots = new Map<string, SpotState>()
  pickups: PickupState[]
  forms: Record<FormId, number>
  ledger: string[]
  readonly book: Casebook
  printed = new Set<string>()
  time = 0
  fallen = false
  private safe: V3 | null = null // The last ground Fish stood on, in case he ever drops out.
  target: Target | null = null
  // Stir's struggle (struggleInput). pull: the way he's pulling now; turnAt: when he turned to it;
  // strain: how near he is to wrenching free (1); calm: at the end, how long Fish has eased off.
  stirHold: StirHold | null = null
  private guyWalk: RoomSave['guyWalk']
  auditSeat: V3 | null = null // Fish's seat during the attendance reading; his collider stays at the safe standing spot.
  aim: Aim | null = null
  // Where everything was before the last step, so drawing can land between two steps.
  // As things stood before the last step, for the view to draw between steps. stride: Fish's stride distance.
  prev: { fish: V3; stride: number; npcs: Map<string, V3>; props: Map<string, { t: V3; r: { x: number; y: number; z: number; w: number } }> } = { fish: { x: 0, y: 0, z: 0 }, stride: 0, npcs: new Map(), props: new Map() }
  preview: Aim | null = null // What the Task picked on the quick strip would do. Set while paused.
  // The room's walkable grid (nav.ts), for anyone who has to find their way to Fish.
  private nav: Nav | null = null
  private blockedAt = -1
  private blocked: Uint8Array | null = null
  // Write-Off: the thing in flight, who it's going for, and who it has already hit.
  writeOff: { prop: string; target: string | null; hit: string[]; until: number } | null = null
  foeAim: Aim | null = null
  drop: V3 | null = null // Where the held thing would land if Fish put it down.
  private hinted = new Set<string>()
  private leftDoors = new Set<number>() // Doors Fish has stepped out of since arriving.
  private fighting: CombatKind = null
  private tpDrainSteps = 0
  private levelFrom: number | null = null // The level before any level-up still waiting for a fight to end.
  // Room 702's Inventory, while it's on (inventory.ts): whether Fish has read it his finding, when
  // the listing last argued, whether its last line has been read out, when the door last said no.
  inventory: { read: boolean; argued: number; lastLine: boolean; doorAt: number } | null = null
  // Guy's desk, while its terminal is up (attendance.ts): when it last argued, when the door last said no.
  attendance: { argued: number; doorAt: number } | null = null
  private inWater = false

  private out: Ev[] = []
  private rng: number
  private owners = new Map<number, Owner>()
  private pieceColliders = new Map<string, RAPIER.Collider>()
  private queue = new RAPIER.EventQueue(true)
  private fishBody: RAPIER.RigidBody
  readonly fishCollider: RAPIER.Collider
  private fishKcc: RAPIER.KinematicCharacterController

  // Call initPhysics() once before constructing.
  constructor(room: Room, opts: SimOptions = {}) {
    this.room = room
    this.rng = (opts.seed ?? 1) >>> 0 || 1
    const carry = opts.carry ?? freshCarry()
    this.forms = { ...carry.forms }
    this.ledger = [...carry.ledger]
    this.book = opts.book ?? freshBook()
    // A save from before the room was rebuilt describes a different place: start it fresh.
    const save = opts.save && layoutFits(room, opts.save.layout) ? opts.save : undefined
    const world = (this.world = new RAPIER.World({ x: 0, y: WORLD_G, z: 0 }))
    world.timestep = DT

    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    for (const piece of room.pieces) {
      const c = world.createCollider(pieceShape(piece).setFriction(0.8).setRestitution(piece.bounce ? 0.5 : 0), fixed)
      this.owners.set(c.handle, { type: 'piece', piece })
      this.pieceColliders.set(piece.id, c)
    }

    if (save) {
      for (const p of save.props) {
        if (p.gone) continue
        this.addProp(p.id, p.kind, { x: p.p.x, y: p.p.y - propSpecs[p.kind].size.y / 2, z: p.p.z }, p.known, p.bolted, p.form, p.from, p.rotation)
      }
      this.printed = new Set(save.printed)
      this.hinted = new Set(save.hinted)
    }
    this.pickups = (save?.pickups ?? []).map((p) => ({ ...p, at: { ...p.at } }))
    const savedPickups = new Set(this.pickups.map((p) => p.id))
    for (const p of room.pickups) if (!savedPickups.has(p.id)) this.pickups.push({ ...p, at: { ...p.at }, taken: false })
    if (!save || save.layout !== room.layout) {
      const savedProps = new Set(save?.props.map((p) => p.id))
      for (const place of room.props) {
        if (!save || (place.setMesh && !savedProps.has(place.id))) {
          this.addProp(place.id, place.kind, place.at, place.known ?? true, place.bolted ?? false, place.form, undefined, place.rotation)
        }
      }
    }

    // Things placed since this save was made that the room can't do without.
    if (save) for (const place of room.props) if (place.always && !this.props.has(place.id) && !save.props.some((p) => p.id === place.id))
      this.addProp(place.id, place.kind, place.at, place.known ?? true, place.bolted ?? false, place.form, undefined, place.rotation)

    for (const s of room.spots) {
      const st = save?.spots[s.id]
      this.spots.set(s.id, { spot: s, hits: st?.hits ?? 0, known: st?.known ?? false, door: st?.door ?? false })
    }

    for (const place of room.npcs) {
      const st = save?.npcs[place.id]
      // Reopening or re-entering mid-struggle starts another safe attempt from the bed of lilies.
      this.addNpc(place, place.id === STIR && !this.book.cases.stir.heard ? undefined : st)
    }
    const guy = this.npcs.get(outToLunch.guy)
    this.guyWalk = save?.guyWalk
    if (guy && this.ledger.includes(guy.id)) guy.known = true
    if (guy && !this.guyWalk) {
      if (room.key === 'office' && guyAtLunch(this.book.cases['out-to-lunch'])) this.sendGuyOut(guy)
      if (room.key === 'diner' && !save?.npcs[guy.id]) {
        this.placeNpc(guy, this.guyDoor())
        this.guyWalk = 'toStation'
      }
    }

    // Fish: a kinematic capsule moved by a character controller.
    const s = opts.at ?? room.arrive ?? room.fishStart
    this.fishBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(s.x, s.y + FISH_HALF + 0.01, s.z))
    this.fishCollider = world.createCollider(RAPIER.ColliderDesc.capsule(FISH_HH, FISH_R).setCollisionGroups(FISH_GROUPS).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), this.fishBody)
    this.owners.set(this.fishCollider.handle, { type: 'fish' })
    this.fishKcc = world.createCharacterController(0.02)
    this.fishKcc.setUp({ x: 0, y: 1, z: 0 })
    this.fishKcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180)
    // Stairs (0.3 a step) are walked up; parapets (0.4), stools and poufs still need a jump.
    this.fishKcc.enableAutostep(0.33, 0.15, false)
    this.fishKcc.enableSnapToGround(0.12)
    this.fishKcc.setApplyImpulsesToDynamicBodies(false) // Fish shoves things himself; see moveFish.
    this.fishKcc.setCharacterMass(3)
    this.fish = {
      pos: { ...s },
      vel: { x: 0, z: 0 },
      vy: 0,
      rising: null,
      facing: opts.facing ? { ...opts.facing } : { x: 0, z: -1 },
      grounded: false,
      onBed: false,
      coyote: 0,
      buffer: 0,
      hp: carry.hp,
      mp: carry.mp,
      tp: carry.tp,
      exp: carry.exp,
      held: null,
      swing: 0,
      combo: { id: '', n: 0, at: -9 },
      hitBuffer: 0,
      swingLanded: false,
      cooldown: 0,
      invuln: 0,
      stun: 0,
      knock: { x: 0, z: 0, t: 0 },
      moving: 0,
      strideDistance: 0,
      stepRemaining: 0,
      push: null,
      defUntil: 0,
      brace: 0,
      pose: null,
      poison: carry.poison ?? 0,
      poisonTick: 0,
      shadowNormal: { x: 0, y: 1, z: 0 },
      shadowY: 0,
    }
    this.remember() // Nothing has moved yet.
    // Somebody here may come after Fish: work out the floor now, while the room loads.
    if ([...this.npcs.values()].some((n) => this.fights(n) && n.state !== 'gone')) this.navigation()
  }

  private addProp(id: string, kind: PropKind, at: V3, known: boolean, bolted: boolean, form?: FormId, from?: string, rotation = IDENT) {
    const spec = propSpecs[kind]
    const still = bolted || !known
    const desc = (still ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
      .setTranslation(at.x, at.y + spec.size.y / 2, at.z)
      .setRotation(rotation)
      .setLinearDamping(spec.soft ? 1.6 : 0.25)
      .setAngularDamping(spec.soft ? 2 : 0.6)
      .setCcdEnabled(true)
    if (spec.standee || spec.lockRotation) desc.lockRotations()
    const body = this.world.createRigidBody(desc)
    const { x, y, z } = spec.size
    const seat = spec.seat
    const shape = seat
      ? RAPIER.ColliderDesc.compound(
          [new RAPIER.Cuboid(x / 2, seat.height / 2, z / 2), new RAPIER.Cuboid(x / 2, (y - seat.height) / 2, seat.backDepth / 2)],
          [{ x: 0, y: (seat.height - y) / 2, z: 0 }, { x: 0, y: seat.height / 2, z: seat.backZ }],
          [IDENT, IDENT],
        )
      : spec.shape === 'box' ? RAPIER.ColliderDesc.cuboid(x / 2, y / 2, z / 2) : RAPIER.ColliderDesc.cylinder(y / 2, x / 2)
    const collider = this.world.createCollider(
      shape
        .setMass(spec.mass)
        .setFriction(0.7)
        .setRestitution(spec.bounce ? 0.4 : spec.metal ? 0.35 : spec.soft ? 0 : 0.12)
        .setSensor(!known) // Not on record: Fish's hand goes through it.
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body,
    )
    this.owners.set(collider.handle, { type: 'prop', id })
    const p: Prop = { id, kind, spec, body, collider, known, bolted, held: false, gone: false, burning: 0, form, from, safeFromFish: 0, speed: 0, lastSound: -1, struck: {}, shadowY: 0 }
    this.props.set(id, p)
    return p
  }

  private addNpc(place: NpcPlace, st?: RoomSave['npcs'][string]) {
    // A modelled neighbour's capsule is sized from the model; sprites from their frame.
    const tall = 'model' in place.look || 'battler' in place.look ? place.look.height : (place.look.size ?? place.look.frame / 48) >= 3 ? 2.7 : 1.1
    const r = tall > 2 ? 0.45 : 0.3,
      hh = Math.max(0.1, Math.min(tall, 2.7) / 2 - r)
    const half = r + hh
    const saved = st?.p
    // Move a receiver still standing on the old handoff mark with the parcel.
    // Keep the position of a neighbor Fish has already moved elsewhere.
    const oldHandoff = place.id === 'fishland4:gift' && saved && Math.abs(saved.y) < 0.15 &&
      Math.hypot(saved.x - 8.2, saved.z - 7.05) < 0.02
    const at = oldHandoff ? place.at : saved ?? place.at
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + half + 0.01, at.z))
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(hh, r)
        .setCollisionGroups(this.fights(place) ? ENEMY_GROUPS : NPC_GROUPS)
        .setSensor(place.kind === 'soul') // The soul is not on this plane yet.
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body,
    )
    this.owners.set(collider.handle, { type: 'npc', id: place.id })
    const kcc = this.world.createCharacterController(0.02)
    kcc.setUp({ x: 0, y: 1, z: 0 })
    kcc.enableSnapToGround(0.2)
    kcc.setApplyImpulsesToDynamicBodies(true) // It shoves furniture aside.
    kcc.setCharacterMass(tall > 2 ? 12 : 5)
    const foe: FoeKind = place.foe ?? (place.kind === 'uhh' ? 'uhh' : 'neighbor')
    const spec = foes[foe]
    const n: Npc = {
      id: place.id,
      place,
      kind: place.kind,
      foe,
      r,
      half,
      body,
      collider,
      kcc,
      pos: { ...at },
      facing: { ...place.facing },
      hp: st?.hp ?? spec.hp,
      maxHp: spec.hp,
      hits: st?.hits ?? 0,
      known: st?.known ?? false,
      hostile: false,
      state: st?.gone ? 'gone' : 'idle',
      t: 0,
      move: null,
      strikeCd: 0,
      burning: 0,
      burnTick: 0,
      defDown: 0,
      walking: false,
      shadowY: 0,
      holding: null,
      goal: null,
      fetchCd: 0,
      scan: (place.at.x * 7.3 + place.at.z * 3.1) % 7,
      goalAt: -9,
      path: null,
      pathGoal: null,
      pathAt: -9,
      pathReached: false,
      stuck: 0,
      sidestep: null,
      lost: 0,
      homeward: false,
      vantage: null,
      vantageAt: -9,
      shotAt: -9,
      shotClear: false,
      hurtAt: -9,
      accountedAt: -9,
      noticedAt: -9,
      liftedAt: -9,
      released: null,
      knock: null,
      guardedAt: -9,
      meleeAt: 0,
    }
    if (st?.gone) collider.setEnabled(false)
    this.npcs.set(place.id, n)
  }

  // --- Between rooms ----------------------------------------------------------------
  settlePrev() {
    this.remember()
  }
  carry(): Carry {
    const f = this.fish
    return { hp: f.hp, mp: f.mp, tp: f.tp, exp: f.exp, forms: { ...this.forms }, ledger: [...this.ledger], poison: f.poison > 0 ? f.poison : undefined }
  }
  snapshot(leaving = false): RoomSave {
    const props: RoomSave['props'] = []
    for (const p of this.props.values()) {
      const valid = p.body.isValid()
      const t = valid ? p.body.translation() : { x: 0, y: 0, z: 0 }
      // Something Fish carries out of the room is set down where he left.
      const at = p.held && !p.heldBy ? up(this.fish.pos, p.spec.size.y / 2 + 0.05) : { x: t.x, y: t.y, z: t.z }
      props.push({ id: p.id, kind: p.kind, p: at, rotation: valid && !p.held ? p.body.rotation() : undefined, known: p.known, bolted: p.bolted, gone: p.gone, from: p.from, form: p.form })
    }
    const npcs: RoomSave['npcs'] = {}
    for (const n of this.npcs.values()) {
      // A quicksave freezes his walk. Leaving the room lets him finish offscreen.
      const settled = n.begone || (leaving && n.id === outToLunch.guy && this.guyWalk)
      npcs[n.id] = { hits: n.hostile ? 0 : n.hits, known: n.known, gone: n.state === 'gone' && !n.begone, hp: n.hp, p: { ...(settled ? n.place.at : n.pos) } }
    }
    const spots: RoomSave['spots'] = {}
    for (const s of this.spots.values()) spots[s.spot.id] = { hits: s.hits, known: s.known, door: s.door }
    return { ...(!leaving && this.guyWalk ? { guyWalk: this.guyWalk } : {}), props, npcs, spots, printed: [...this.printed], pickups: this.pickups.map((p) => ({ ...p })), hinted: [...this.hinted], layout: this.room.layout }
  }

  // --- Stepping ---------------------------------------------------------------------
  step(input: Input) {
    if (this.fallen) return
    this.remember()
    this.time += DT
    const f = this.fish
    f.swing = Math.max(0, f.swing - DT)
    f.cooldown = Math.max(0, f.cooldown - DT)
    f.invuln = Math.max(0, f.invuln - DT)
    f.stun = Math.max(0, f.stun - DT)

    if (this.stirHold) input = this.struggleInput(input)
    else {
      if (input.use) this.use()
      // A press a moment early still comes out when the last swing is over, so a row of three
      // doesn't drop a blow to timing.
      if (input.hit) f.hitBuffer = HIT_BUFFER
      if (f.hitBuffer > 0) {
        if (f.cooldown <= 0 && f.stun <= 0) {
          f.hitBuffer = 0
          this.hit()
        } else f.hitBuffer -= DT
      }
      if (input.account) this.account()
    }

    // Before anyone moves: the characters' controllers nudge loose things aside, which
    // would otherwise turn a thrown stool away a hair before it lands.
    this.sweepImpacts()
    this.moveFish(input)
    if (this.stirHold?.gripped) this.fish.facing = { x: 1, z: 0 }
    this.catchFall()
    this.holdProp()
    for (const n of this.npcs.values()) this.updateNpc(n)
    this.carryForNpcs()
    this.steerWriteOff()
    this.burn()
    this.poisonTick()

    for (const p of this.props.values()) {
      if (p.gone || !p.body.isDynamic()) {
        p.speed = 0
        continue
      }
      const v = p.body.linvel()
      p.speed = Math.hypot(v.x, v.y, v.z)
    }
    this.world.step(this.queue)
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return
      const a = this.owners.get(h1),
        b = this.owners.get(h2)
      if (!a || !b || a.type === 'fish' || a.type === 'npc' || b.type === 'fish' || b.type === 'npc') return
      if (a.type === 'prop') this.impact(a.id, b)
      if (b.type === 'prop') this.impact(b.id, a)
    })

    this.collectPickups()
    this.hints()
    this.seeGuy()
    this.fightMusic()
    if (this.fighting || f.tp <= 0) this.tpDrainSteps = 0
    else if (++this.tpDrainSteps >= TP_DRAIN_STEPS) {
      f.tp = Math.max(0, f.tp - 1)
      this.tpDrainSteps = 0
    }
    const from = up(f.pos, 0.05)
    const ground = this.world.castRayAndGetNormal(new RAPIER.Ray(from, { x: 0, y: -1, z: 0 }), 20, true, EXCLUDE_SENSORS, FISH_GROUPS, this.fishCollider)
    f.shadowY = ground ? from.y - ground.timeOfImpact : 0
    f.shadowNormal = ground && ground.normal.y > 0.01 ? ground.normal : { x: 0, y: 1, z: 0 }
    for (const n of this.npcs.values()) if (n.state !== 'gone') n.shadowY = this.groundBelow(up(n.pos, 0.05), n.collider)
    for (const p of this.props.values()) {
      if (p.gone) continue
      const t = p.body.translation()
      p.shadowY = this.groundBelow({ x: t.x, y: t.y - p.spec.size.y / 2 + 0.02, z: t.z }, p.collider)
    }
    this.target = this.pickTarget()
    this.aim = this.computeAim()
    const striker = [...this.npcs.values()].find((n) => n.state === 'windup' && (n.move?.kind === 'strike' || n.move?.kind === 'fling'))
    this.foeAim = striker ? (striker.move!.kind === 'fling' ? this.flingPreview(striker) : this.strikePreview(striker.move!)) : null
    this.drop = f.held ? this.dropSpot(this.props.get(f.held)!) : null
    this.doors()
  }

  remember() {
    this.prev.fish = { ...this.fish.pos }
    this.prev.stride = this.fish.strideDistance
    for (const n of this.npcs.values()) this.prev.npcs.set(n.id, { ...n.pos })
    for (const p of this.props.values()) {
      if (p.gone || !p.body.isValid()) continue
      const t = p.body.translation(),
        r = p.body.rotation()
      this.prev.props.set(p.id, { t: { x: t.x, y: t.y, z: t.z }, r: { x: r.x, y: r.y, z: r.z, w: r.w } })
    }
  }

  drain(): Ev[] {
    const out = this.out
    this.out = []
    return out
  }

  // Nothing in a room is this far down. If Fish ever ends up here, put him back where he last stood.
  private catchFall() {
    const f = this.fish
    if (f.grounded && f.pos.y > -3) this.safe = { ...f.pos }
    else if (f.pos.y < -6) {
      this.debugPlaceFish(this.safe ?? this.room.arrive ?? this.room.fishStart)
      this.out.push({ t: 'pop', at: up(f.pos, 1.4), text: 'whoops', tone: 'info' })
    }
  }

  // Stepping into a door's box leaves the room. A door Fish arrived in has to be left first.
  private doors() {
    if (this.stirHold?.gripped) return
    const c = up(this.fish.pos, 0.1)
    this.room.doors.forEach((d, i) => {
      const inDoor = inside(d.box, c)
      if (!inDoor) this.leftDoors.add(i)
      else if (this.attendance && this.leftDoors.has(i)) {
        if (this.time - this.attendance.doorAt > 1.2) {
          this.attendance.doorAt = this.time
          this.out.push({ t: 'se', name: 'Buzzer3', vol: 0.5 }, { t: 'pop', at: up(this.fish.pos, 1.7), text: attendanceLines.door, tone: 'info' })
        }
      } else if (this.inventory && this.leftDoors.has(i)) {
        // Room 702 is in the doorway: nobody leaves with its plant unsettled.
        if (this.time - this.inventory.doorAt > 1.2) {
          this.inventory.doorAt = this.time
          this.out.push({ t: 'se', name: 'Buzzer3', vol: 0.5 }, { t: 'pop', at: up(this.fish.pos, 1.7), text: 'Room 702 is collecting', tone: 'info' })
        }
      } else if (this.leftDoors.has(i) && !this.out.some((e) => e.t === 'door')) {
        this.out.push({ t: 'se', name: 'Move1' }, { t: 'door', to: d.to, at: d.at })
      }
    })
  }

  private moveFish(input: Input) {
    const f = this.fish
    let mx = input.mx,
      mz = input.mz
    const len = Math.hypot(mx, mz)
    if (len > 1) {
      mx /= len
      mz /= len
    }
    if (f.stun > 0) mx = mz = 0
    if (len > 0.2 && f.stun <= 0) f.facing = flat(mx, mz)
    const speed = FISH_SPEED[input.pace]
    if ((!f.grounded || (input.keyboardMove && f.stun <= 0)) && Math.hypot(mx, mz) > 0.01) {
      // Along the way he's heading: ease up to speed, brake firmly when reversing on the ground.
      // Across it: shed the old direction quickly, so turns are crisp without a skid.
      const m = Math.hypot(mx, mz)
      const ux = mx / m,
        uz = mz / m
      const along = f.vel.x * ux + f.vel.z * uz
      const acrossX = f.vel.x - along * ux,
        acrossZ = f.vel.z - along * uz
      const rate = f.grounded ? (along < 0 ? ACCEL_GROUND : ACCEL_KEYBOARD) : ACCEL_AIR
      const nextAlong = approach(along, m * speed, rate * DT)
      const across = Math.hypot(acrossX, acrossZ)
      const keep = across > 0 ? Math.max(0, across - (f.grounded ? TURN_GROUND : TURN_AIR) * DT) / across : 0
      f.vel.x = ux * nextAlong + acrossX * keep
      f.vel.z = uz * nextAlong + acrossZ * keep
    } else if (!f.grounded) {
      // Letting go in the air: slow down, but not so hard he stalls mid-jump.
      f.vel.x = approach(f.vel.x, 0, ACCEL_AIR * DT)
      f.vel.z = approach(f.vel.z, 0, ACCEL_AIR * DT)
    } else {
      f.vel.x = approach(f.vel.x, mx * speed, ACCEL_GROUND * DT)
      f.vel.z = approach(f.vel.z, mz * speed, ACCEL_GROUND * DT)
    }
    let vx = f.vel.x,
      vz = f.vel.z
    const push = f.push
    const prop = push && this.props.get(push.id)
    const canPush = f.grounded && f.stun <= 0 && f.knock.t <= 0 && !input.jump && !input.hit && !input.use && !f.held
    if (push && (!canPush || !prop || prop.gone || prop.held || len <= 0.3 ||
        mx * push.inward.x + mz * push.inward.z < -0.12 * Math.min(1, len))) {
      f.push = null
    } else if (push && prop && push.t > SHOVE_LEAN) {
      // Follow the prop loosely. Sideways input also slides Fish along its face.
      const n = push.inward
      const slide = prop.body.linvel()
      const pressure = 0.35 + speed * Math.max(0, mx * n.x + mz * n.z)
      const along = Math.min(speed, Math.max(0.25, slide.x * n.x + slide.z * n.z + pressure))
      const slip = (mz * n.x - mx * n.z) * speed * 0.12
      const shoveSpeed = this.shoveSpeed(prop, push.t)
      const tangent = -slide.x * n.z + slide.z * n.x
      const steer = (mz * n.x - mx * n.z) * shoveSpeed
      const across = tangent + 0.45 * (steer - tangent) + slip
      vx = n.x * along - n.z * across
      vz = n.z * along + n.x * across
      // Preserve the sideways drift when he lets go.
      f.vel.x = Math.max(-3, Math.min(3, slide.x)) - n.z * slip
      f.vel.z = Math.max(-3, Math.min(3, slide.z)) + n.x * slip
    }
    const pose = f.pose
    if (f.swing > 0 || (pose && this.time - pose.at < attackPoseSeconds[pose.task])) {
      vx *= ATTACK_MOVE_SCALE
      vz *= ATTACK_MOVE_SCALE
    }
    if (f.knock.t > 0) {
      f.knock.t -= DT
      vx = f.knock.x
      vz = f.knock.z
    }

    // Jumping forgives a late press after leaving a ledge and an early press before landing.
    f.buffer = input.jump ? BUFFER : Math.max(0, f.buffer - DT)
    f.coyote = f.grounded ? COYOTE : Math.max(0, f.coyote - DT)
    if (f.buffer > 0 && f.coyote > 0 && f.stun <= 0) {
      f.vy = JUMP_V * (f.onBed ? BED_JUMP : 1)
      f.rising = 'jump'
      f.buffer = 0
      f.coyote = 0
      f.grounded = false
      this.out.push({ t: 'se', name: 'fish-jump', vol: 0.55, pitch: f.onBed ? 1.06 : 1 })
    }
    // Letting go of jump early cuts the rise short.
    if (!input.jumpHeld && f.rising === 'jump' && f.vy > JUMP_V * 0.4) f.vy = JUMP_V * 0.4
    const hang = f.rising === 'jump' && input.jumpHeld && Math.abs(f.vy) < HANG_V ? HANG_G : 1
    f.vy = Math.max(-MAX_FALL, f.vy - (f.vy > 0 ? G_UP : G_DOWN) * hang * DT)
    // A held jump stays a jump just past the top, so the hang covers both sides of it.
    if (f.vy <= (f.rising === 'jump' && input.jumpHeld ? -HANG_V : 0)) f.rising = null

    const center = up(f.pos, FISH_HALF + 0.01)
    // Let Fish step out if an older save or a newly hostile resident puts him inside an enemy.
    const canBlock = vx || vz ? (c: RAPIER.Collider) => {
      const owner = this.owners.get(c.handle)
      if (owner?.type !== 'npc') return true
      const n = this.npcs.get(owner.id)!
      const dx = f.pos.x - n.pos.x, dz = f.pos.z - n.pos.z
      if (dx * vx + dz * vz < 0) return true
      // Measure between the capsules' vertical center segments.
      const dy = Math.max(0, f.pos.y + FISH_R - (n.pos.y + 2 * n.half - n.r),
        n.pos.y + n.r - (f.pos.y + 2 * FISH_HALF - FISH_R))
      return Math.hypot(dx, dy, dz) >= FISH_R + n.r
    } : undefined
    this.fishKcc.computeColliderMovement(this.fishCollider, { x: vx * DT, y: f.vy * DT, z: vz * DT }, EXCLUDE_SENSORS, FISH_GROUPS, canBlock)
    const mv = this.fishKcc.computedMovement()
    const wasGrounded = f.grounded
    f.grounded = this.fishKcc.computedGrounded()
    let bed = false,
      ceiling = false,
      leaning: { id: string; inward: { x: number; z: number } } | null = null
    for (let i = 0; i < this.fishKcc.numComputedCollisions(); i++) {
      const c = this.fishKcc.computedCollision(i)
      if (!c) continue
      const owner = c.collider ? this.owners.get(c.collider.handle) : undefined
      const springy = (owner?.type === 'piece' && owner.piece.bounce) || (owner?.type === 'prop' && this.props.get(owner.id)?.spec.bounce)
      if (c.normal1.y > 0.7 && springy) bed = true
      if (c.normal1.y < -0.7) ceiling = true
      if (Math.abs(c.normal1.y) < 0.35) {
        const into = flat(-c.normal1.x, -c.normal1.z)
        if (owner?.type === 'prop' && canPush && f.grounded && len > 0.3) {
          const continuing = f.push?.id === owner.id && f.push.t > SHOVE_LEAN
          const alignment = (into.x * mx + into.z * mz) / Math.min(1, len)
          if (continuing || (!leaning && alignment > 0.6)) leaning = { id: owner.id, inward: into }
        }
      }
    }
    this.shove(leaning, mx, mz)
    const next = { x: center.x + mv.x, y: center.y + mv.y, z: center.z + mv.z }
    const feet = up(next, -FISH_HALF - 0.01)
    const wet = this.waterAt(feet)
    f.onBed = f.grounded && bed
    if (f.grounded && f.vy < 0) {
      if (!wasGrounded && bed && f.vy < -7) {
        // Landing on a bed springs Fish back up. A jump timed on landing goes higher still.
        f.vy = f.buffer > 0 ? JUMP_V * BED_JUMP * 1.08 : Math.min(-f.vy * 0.62, 12.5)
        f.rising = f.buffer > 0 ? 'jump' : 'bounce'
        f.buffer = 0
        f.grounded = false
        this.out.push(f.rising === 'jump'
          ? { t: 'se', name: 'fish-jump', vol: 0.55, pitch: 1.06 }
          : { t: 'se', name: 'Push', vol: 0.6, pitch: 1.3 })
      } else {
        if (!wet && !wasGrounded && f.vy < -10) this.out.push({ t: 'se', name: 'Knock', vol: 0.35, pitch: 0.8 })
        f.vy = -2
        f.rising = null
      }
    }
    if (ceiling && f.vy > 0) f.vy = 0
    this.fishBody.setNextKinematicTranslation(next)
    f.pos = feet
    f.moving = f.grounded ? Math.hypot(mv.x, mv.z) / DT : 0
    f.strideDistance += f.moving * DT
    if (wet && !this.inWater) {
      this.out.push({ t: 'se', name: 'water-splash', vol: 1, pitch: 0.88 })
      f.stepRemaining = FISH_STEP_DISTANCE
    }
    this.inWater = wet
    if (f.moving > (wet ? 0.5 : 1.5)) {
      f.stepRemaining -= DT * f.moving
      if (f.stepRemaining <= 0) {
        f.stepRemaining += FISH_STEP_DISTANCE
        this.out.push(wet ? { t: 'step', water: true } : { t: 'step' })
      }
    } else if (wet) {
      // After standing still, the first wading step should sound right away.
      f.stepRemaining = Math.max(0, f.stepRemaining - DT * FISH_STEP_DISTANCE / 0.3)
    }
  }

  private waterAt({ x, y, z }: V3): boolean {
    return this.room.water?.some((surface) => {
      if (y >= surface.y - 0.02 || (surface.bottom !== undefined && y < surface.bottom - 0.05)) return false
      // Crossing a polygon edge toggles membership. Interior rings cut holes out of the water.
      let inside = false
      for (const ring of surface.rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, zi] = ring[i], [xj, zj] = ring[j]
          if ((zi > z) !== (zj > z) && x < xi + (z - zi) * (xj - xi) / (zj - zi)) inside = !inside
        }
      }
      return inside
    }) ?? false
  }

  // Walking into a loose thing stops Fish against it. Keep pushing for a moment and he
  // starts shoving it, lighter things faster. A brief nudge to face something does nothing,
  // so a stool stacked on a cabinet stays put while he lines up to climb it.
  private shoveSpeed(prop: Prop, leanTime: number) {
    return 2.4 * Math.min(1, (leanTime - SHOVE_LEAN) / 0.24) / Math.sqrt(prop.spec.mass)
  }

  private shove(contact: { id: string; inward: { x: number; z: number } } | null, mx: number, mz: number) {
    const f = this.fish
    if (!contact) {
      // A tumbling edge can leave the capsule for a few ticks. Keep the lean,
      // but only apply motion on frames where Fish is actually in contact.
      if (f.push && f.rising === null && Math.hypot(mx, mz) > 0.3 && f.push.gap < 0.09) f.push.gap += DT
      else f.push = null
      return
    }
    const { id, inward } = contact
    const p = this.props.get(id)!
    if (!p.known || p.held || !p.body.isDynamic() || p.body.translation().y - p.spec.size.y / 2 > f.pos.y + 0.3) {
      f.push = null
      return
    }
    if (f.push?.id !== id) f.push = { id, t: 0, gap: 0, inward }
    else f.push.inward = inward
    f.push.gap = 0
    f.push.t += DT
    if (f.push.t <= SHOVE_LEAN) return
    if (f.push.t - DT <= SHOVE_LEAN) this.out.push({ t: 'se', name: 'Push', vol: 0.48 })

    // Build pressure over the first quarter-second and keep analog steering.
    const speed = this.shoveSpeed(p, f.push.t)
    const v = p.body.linvel()
    p.body.setLinvel({ x: mx * speed, y: v.y, z: mz * speed }, true)
  }

  // --- Using things -----------------------------------------------------------------
  private use() {
    const f = this.fish
    if (f.stun > 0) return
    if (f.held) return this.putDown()
    const t = this.target
    if (!t) return
    if (t.kind === 'prop') {
      const p = this.props.get(t.id)!
      if (!p.known) return this.accountProp(p) // The only thing anyone can do to an unfiled thing.
      if (this.casework('use', t)) return
      if (p.kind === 'printer') return this.print(p.id, p.form)
      if (p.kind === 'vending') return void this.out.push({ t: 'se', name: 'Cursor3' }, { t: 'shop', id: p.id })
      if (p.kind === 'table') return this.lines(this.propLines(p).slice(0, 1))
      if (p.bolted || !p.spec.liftable) {
        this.out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: this.top(p), text: p.bolted ? setLines.bolted : 'too heavy to lift', tone: 'info' })
        return
      }
      p.held = true
      f.held = p.id
      p.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
      p.collider.setSensor(true)
      this.out.push({ t: 'se', name: 'Equip1' })
      return
    }
    if (t.kind === 'npc') {
      const n = this.npcs.get(t.id)!
      if (n.hostile) return
      n.facing = flat(f.pos.x - n.pos.x, f.pos.z - n.pos.z)
      if (this.casework('use', t)) return
      this.lines(this.npcTalk(n), n.id)
      if (this.fights(n)) this.notice(n, false)
      return
    }
    if (t.kind === 'spot') {
      const s = this.spots.get(t.id)!
      if (this.casework('use', t)) return
      if (s.door && s.spot.becomesDoor) {
        this.out.push({ t: 'se', name: 'Door1' }, { t: 'door', to: s.spot.becomesDoor.to, at: s.spot.becomesDoor.at })
        return
      }
      return this.lines(this.spotTalk(s), s.spot.speaker ?? s.spot.id)
    }
    const piece = this.piece(t.id)!
    if (this.casework('use', t)) return void (piece.id === poolPlant.desk && this.rest())
    if (piece.use === 'print') return this.print(piece.id, piece.form)
    if (piece.use === 'rest') return this.lieDown()
    this.lines(piece.account?.slice(0, 1) ?? [])
  }

  // At a Forms machine (vending.ts): pay from the balance, get the Form. False if he can't afford it.
  buy(form: FormId): boolean {
    const price = PRICES[form]
    if (this.book.balance < price) {
      this.out.push({ t: 'se', name: 'Buzzer3' })
      this.lines(vendingLines.broke(form, this.book.balance))
      return false
    }
    this.book.balance -= price
    this.forms[form]++
    this.out.push({ t: 'se', name: 'Item3' }, { t: 'pop', at: up(this.fish.pos, 1.8), text: vendingLines.bought(form), tone: 'ledger' }, { t: 'case' })
    return true
  }

  private print(id: string, form?: FormId) {
    if (!form || this.printed.has(id)) return this.lines([them('*the printer is out of paper*')])
    this.printed.add(id)
    this.forms[form]++
    this.out.push({ t: 'me', name: 'printer' })
    this.lines([them(`Got ${form} Form`)])
  }

  private npcTalk(n: Npc): Line[] {
    const pl = n.place
    if (n.hits > 0 && n.hits <= pl.hit.length) return pl.hit[n.hits - 1]
    if (n.known && pl.known) return pl.known
    return pl.talk
  }
  private spotTalk(s: SpotState): Line[] {
    const sp = s.spot
    if (s.hits > 0 && sp.hit.length) return sp.hit[Math.min(s.hits, sp.hit.length) - 1]
    if (s.known && sp.known) return sp.known
    return sp.talk
  }

  private holdProp() {
    const f = this.fish
    if (!f.held) return
    const p = this.props.get(f.held)!
    p.body.setNextKinematicTranslation({ x: f.pos.x, y: f.pos.y + 2 * FISH_HALF + p.spec.size.y / 2 + 0.06, z: f.pos.z })
    p.body.setNextKinematicRotation(IDENT)
  }

  // Set the held thing down in front of Fish, on whatever surface is there.
  private putDown() {
    const f = this.fish
    const p = this.props.get(f.held!)!
    const at = this.dropSpot(p)
    if (!at) {
      this.out.push({ t: 'pop', at: up(f.pos, 1.6), text: setLines.noRoom, tone: 'info' })
      return
    }
    this.release(p, at)
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.out.push({ t: 'se', name: 'Push' })
  }

  // Where Use would set the held thing down. Facing a piece of furniture low enough to
  // reach, it goes on top of that piece, so "Put on filing cabinet" means what it says.
  dropSpot(p: Prop): V3 | null {
    const f = this.fish
    const half = Math.max(p.spec.size.x, p.spec.size.z) / 2
    const reach = FISH_R + half + 0.12
    const spots: { x: number; z: number }[] = []
    const t = this.target
    if (t?.kind === 'piece') {
      const pc = this.piece(t.id)!
      if (pc.max.y <= f.pos.y + 1.6) {
        const fit = (v: number, a: number, b: number) => (a + half + 0.02 <= b - half - 0.02 ? clamp(v, a + half + 0.02, b - half - 0.02) : (a + b) / 2)
        spots.push({ x: fit(f.pos.x + f.facing.x * reach, pc.min.x, pc.max.x), z: fit(f.pos.z + f.facing.z * reach, pc.min.z, pc.max.z) })
      }
    }
    for (const extra of [0, 0.3]) spots.push({ x: f.pos.x + f.facing.x * (reach + extra), z: f.pos.z + f.facing.z * (reach + extra) })
    for (const { x, z } of spots) {
      const from = f.pos.y + 1.7
      const hit = this.world.castRay(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 6, true, EXCLUDE_SENSORS, undefined, this.fishCollider)
      if (!hit || hit.timeOfImpact < 1e-3) continue
      const at = { x, y: from - hit.timeOfImpact + p.spec.size.y / 2 + 0.02, z }
      if (this.world.intersectionWithShape(at, IDENT, p.collider.shape, EXCLUDE_SENSORS, undefined, this.fishCollider)) continue
      return at
    }
    return null
  }

  private release(p: Prop, at: V3) {
    p.held = false
    this.fish.held = null
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
    p.collider.setSensor(false)
    p.body.setTranslation(at, true)
    p.body.setRotation(IDENT, true)
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  }

  // --- Hitting and throwing -----------------------------------------------------------
  private hit() {
    const f = this.fish
    if (f.cooldown > 0 || f.stun > 0) return
    if (f.held) return this.throwHeld()
    f.swing = 0.22
    f.cooldown = 0.3
    // The swing covers the same heights targeting does, and always includes the target,
    // so the label on the button never promises a hit that misses.
    const c = { x: f.pos.x + f.facing.x * (FISH_R + 0.42), y: f.pos.y + 0.55, z: f.pos.z + f.facing.z * (FISH_R + 0.42) }
    const touched = new Map<number, RAPIER.Collider>()
    this.world.intersectionsWithShape(c, IDENT, new RAPIER.Cuboid(0.45, 0.95, 0.45), (col) => (touched.set(col.handle, col), true), undefined, undefined, this.fishCollider)
    const tc = this.targetCollider()
    if (tc) touched.set(tc.handle, tc)
    let landed = false,
      ghost: Prop | null = null
    // A painted voice or fixture Fish is facing takes the blow too.
    const t = this.target
    if (t?.kind === 'spot') {
      landed = true
      this.hitSpot(this.spots.get(t.id)!)
    }
    for (const col of touched.values()) {
      const o = this.owners.get(col.handle)
      if (!o) continue
      if (o.type === 'piece' && o.piece.max.y <= f.pos.y + 0.05) continue // The floor, or what he stands on.
      if (o.type === 'prop') {
        const p = this.props.get(o.id)!
        if (p.held || p.gone) continue
        if (!p.known) {
          ghost = p
          continue
        }
        landed = true
        if (p.kind === 'printer') this.out.push({ t: 'pop', at: this.top(p), text: '*clunk* *whirr*', tone: 'info' })
        if (p.bolted) {
          if (p.kind === 'picture') {
            // It comes off the wall.
            this.unbolt(p)
            p.body.applyImpulse({ x: f.facing.x * 1.5, y: 1.5, z: Math.max(0.8, f.facing.z * 1.5) }, true)
            this.out.push({ t: 'se', name: 'Crash' }, { t: 'pop', at: this.top(p), text: 'knocked loose', tone: 'info' })
          } else this.out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: this.top(p), text: setLines.bolted, tone: 'info' })
          continue
        }
        p.body.applyImpulse({ x: f.facing.x * HIT_J, y: HIT_J * HIT_LIFT, z: f.facing.z * HIT_J }, true)
        if (!p.spec.standee) p.body.setAngvel({ x: f.facing.z * 5, y: (this.roll() - 0.5) * 4, z: -f.facing.x * 5 }, true)
        p.safeFromFish = this.time + 0.3
        this.out.push({ t: 'se', name: p.spec.metal ? 'Blow3' : 'Blow1' })
        this.noise(p.body.translation(), 5)
      } else if (o.type === 'npc') {
        landed = true
        this.strikeNpc(this.npcs.get(o.id)!, 'review', 0)
      } else if (o.type === 'piece') {
        landed = true
        const pc = o.piece
        this.out.push({ t: 'se', name: pc.noise ?? 'Knock', vol: pc.structural ? 0.4 : 0.8 })
        if (!pc.structural && pc.hit?.[0]) this.out.push({ t: 'pop', at: up(f.pos, 1.5), text: pc.hit[0].text, tone: 'info' })
        this.noise(c, pc.structural ? 3 : 6)
      }
    }
    if (ghost && !landed) {
      this.out.push({ t: 'pop', at: this.top(ghost), text: 'not on record', tone: 'info' })
      this.lines([them("*Fish's hand goes through it.*")])
    }
    f.swingLanded = landed
    if (!landed && !ghost) this.out.push({ t: 'se', name: 'Attack3', vol: 0.6, pitch: 1.2 })
  }

  private hitSpot(s: SpotState) {
    s.hits++
    const sp = s.spot
    this.out.push({ t: 'se', name: sp.noise ?? 'Blow3' }, { t: 'shake', s: 1 })
    if (sp.hit.length) this.lines(sp.hit[Math.min(s.hits, sp.hit.length) - 1], sp.kind === 'voice' ? sp.speaker ?? sp.id : undefined)
  }

  // Something struck a person: Fish's own blow, or a thing that flew into them.
  // tp: what the blow pays Fish. His own blows pay by where they fall in the three (COMBO.tp); a
  // thrown thing pays 5; a skill pays nothing, having cost TP or MP to use.
  private strikeNpc(n: Npc, how: 'review' | 'impact' | 'fire', damage: number, burn = false, tp = 5) {
    if (n.state === 'gone') return
    const pl = n.place
    if (n.id === STIR && this.stirHold) return
    if (n.kind === 'soul') return this.lines(pl.hit[0] ?? [], n.id)
    n.hurtAt = this.time // Everyone flinches the same way on screen.
    const impactSound = how === 'review' ? 'review-hit' : 'Crash'
    if (n.kind === 'voice') {
      // A neighbour flinches and says so, every time. They never fight back.
      n.hits = Math.min(n.hits + 1, Math.max(1, pl.hit.length))
      n.facing = flat(this.fish.pos.x - n.pos.x, this.fish.pos.z - n.pos.z)
      n.state = 'stagger'
      n.t = 0.35
      this.out.push({ t: 'se', name: impactSound }, { t: 'shake', s: 1 })
      this.lines(pl.hit[n.hits - 1] ?? [], n.id)
      return
    }
    if (n.kind === 'resident' && !n.hostile) {
      // People react. After the last reaction, they fight back.
      n.hits++
      n.facing = flat(this.fish.pos.x - n.pos.x, this.fish.pos.z - n.pos.z)
      this.out.push({ t: 'se', name: impactSound }, { t: 'shake', s: 2 })
      this.lines(pl.hit[Math.min(n.hits, pl.hit.length) - 1] ?? [], n.id)
      if (n.hits >= pl.hit.length) this.notice(n, true)
      return
    }
    const spec = foes[n.foe]
    if (how !== 'review') return this.hurtNpc(n, damage, how, burn, tp)
    // One, two, three: the third blow in a row on the same foe is the finisher (foes.ts: COMBO).
    const f = this.fish
    const c = f.combo
    c.n = c.id === n.id && this.time - c.at <= COMBO.window ? c.n + 1 : 1
    c.id = n.id
    c.at = this.time
    const finisher = c.n >= 3
    const pays = COMBO.tp[c.n - 1]
    if (finisher) {
      c.n = 0
      f.cooldown = COMBO.recovery
    }
    const guarded = n.state === 'windup' && n.foe !== 'listing'
    const base = this.vary(this.stats.atk * 4 - spec.def * 2)
    this.out.push({ t: 'shake', s: finisher ? 3 : 1 }, { t: 'impact', power: finisher ? 3 : 1 })
    this.hurtNpc(n, Math.round(base * (finisher ? COMBO.finisher : 1) * (guarded ? COMBO.guard : 1)), how, burn, pays)
    if ((n.state as NpcState) === 'gone') return
    if (guarded) {
      if (this.time - n.guardedAt > 1.5) this.out.push({ t: 'pop', at: up(this.head(n), 0.3), text: 'guarded', tone: 'info' })
      n.guardedAt = this.time
    } else if (finisher && n.foe !== 'listing' && n.foe !== 'terminal') this.launch(n)
  }

  // Sent back across the floor by the finisher. It reels where it lands, then comes straight back
  // with its next move: the telegraph Fish has to answer.
  private launch(n: Npc) {
    const f = this.fish
    const dir = flat(n.pos.x - f.pos.x, n.pos.z - f.pos.z)
    const speed = COMBO.launch * (heavy(n.foe) ? 0.5 : 1)
    n.knock = { x: dir.x * speed, z: dir.z * speed, left: COMBO.flight }
    n.dash = null
    n.state = 'stagger'
    n.t = COMBO.flight + COMBO.reel
    n.strikeCd = 0
    n.fetchCd = 0
    n.meleeAt = 0
    n.path = null
    this.out.push({ t: 'se', name: 'Blow1', pitch: 1.25 }, { t: 'fx', fx: { kind: 'finisher', at: up(n.pos, n.half), floor: { ...n.pos, y: n.shadowY } } })
  }

  throwStart(p: Prop): V3 {
    const f = this.fish
    const reach = FISH_R + Math.max(p.spec.size.x, p.spec.size.z) / 2 + 0.12
    return { x: f.pos.x + f.facing.x * reach, y: f.pos.y + 1.05, z: f.pos.z + f.facing.z * reach }
  }
  throwVel(p: Prop): V3 {
    const h = THROW_H / Math.sqrt(p.spec.mass)
    return { x: this.fish.facing.x * h, y: THROW_V, z: this.fish.facing.z * h }
  }
  private hitVel(p: Prop, dir: { x: number; z: number }, j = HIT_J): V3 {
    const m = p.spec.mass
    return { x: (dir.x * j) / m, y: (j * HIT_LIFT) / m, z: (dir.z * j) / m }
  }

  private throwHeld() {
    const f = this.fish
    const p = this.props.get(f.held!)!
    const start = this.throwStart(p)
    if (this.world.intersectionWithShape(start, IDENT, p.collider.shape, EXCLUDE_SENSORS, undefined, this.fishCollider)) {
      this.out.push({ t: 'pop', at: up(f.pos, 1.6), text: 'no room to throw', tone: 'info' })
      return
    }
    this.release(p, start)
    p.body.setLinvel(this.throwVel(p), true)
    if (!p.spec.standee) p.body.setAngvel({ x: f.facing.z * 6, y: 0, z: -f.facing.x * 6 }, true)
    p.safeFromFish = this.time + 0.35
    f.swing = 0.22
    f.cooldown = 0.3
    this.out.push({ t: 'se', name: 'Attack3' })
  }

  // Fast things about to reach Fish or someone else this step.
  private sweepImpacts() {
    const people = new Map<number, string>([[this.fishCollider.handle, 'fish']])
    for (const n of this.npcs.values()) if (n.state !== 'gone' && n.kind !== 'soul') people.set(n.collider.handle, n.id)
    for (const p of this.props.values()) {
      if (p.gone || p.held || !p.body.isDynamic()) continue
      const v = p.body.linvel()
      const speed = Math.hypot(v.x, v.y, v.z)
      if (speed < 3) continue
      const hit = this.world.castShape(p.body.translation(), p.body.rotation(), v, p.collider.shape, 0.06, DT * 2, true, EXCLUDE_SENSORS, undefined, p.collider, undefined, (c) => people.has(c.handle))
      if (!hit) continue
      const who = people.get(hit.collider.handle)!
      if (this.time - (p.struck[who] ?? -9) < 0.5) continue
      p.struck[who] = this.time
      p.speed = speed
      this.impact(p.id, who === 'fish' ? { type: 'fish' } : { type: 'npc', id: who })
    }
  }

  // Something moving fast met something else.
  private impact(id: string, other: Owner) {
    const p = this.props.get(id)
    if (!p || p.gone || p.held || p.speed < 3) return
    const at = p.body.translation()
    const loud = this.time - p.lastSound > 0.12
    if (loud) p.lastSound = this.time
    if (other.type === 'npc') {
      const n = this.npcs.get(other.id)!
      this.out.push({ t: 'se', name: 'Crash' }, { t: 'shake', s: 2 }, { t: 'impact', power: this.fights(n) ? 3 : 1 })
      const w = this.writeOff
      if (w?.prop === id && this.fights(n) && !w.hit.includes(n.id)) return this.writtenOffHit(p, n) // Bystanders are only in the way.
      this.strikeNpc(n, 'impact', this.impactDamage(p), p.burning > 0)
      return
    }
    if (other.type === 'fish') {
      if (this.time < p.safeFromFish || p.speed < 4.5) return
      const v = p.body.linvel()
      this.hurtFish(this.impactDamage(p), flat(v.x, v.z), 4)
      return
    }
    if (other.type === 'prop') {
      const q = this.props.get(other.id)
      if (q && p.burning > 0 && q.known && q.spec.flammable && !q.burning) q.burning = 8
      if (loud) this.out.push({ t: 'se', name: p.spec.soft ? 'Push' : 'Blow3', vol: Math.min(1, p.speed / 8) })
      this.noise(at, 5)
      return
    }
    if (loud) this.out.push({ t: 'se', name: p.spec.metal ? 'Blow3' : p.spec.soft ? 'Push' : 'Knock', vol: Math.min(1, p.speed / 9), pitch: p.spec.metal ? 1.3 : 1 })
    if (p.speed > 5) this.noise(at, 6)
  }

  impactDamage(p: Prop): number {
    const base = (40 + 40 * p.spec.mass) * clamp(p.speed / 6.5, 0.35, 1.4) * (p.spec.soft ? 0.5 : 1)
    return Math.round(base + (p.burning > 0 ? 50 : 0))
  }

  // --- Accounting -----------------------------------------------------------------------
  private account() {
    const t = this.target
    if (!t) {
      const fresh = this.record('fish')
      return this.lines(fresh ? [fishSays('Fish status: man.'), fishSays('Accounted.')] : [fishSays('Still man.')])
    }
    if (t.kind === 'prop') {
      const p = this.props.get(t.id)!
      if (!p.known) return this.accountProp(p)
      if (this.casework('account', t)) return void this.record(p.id)
      const fresh = this.record(p.id)
      if (p.kind === 'vending') return this.lines(vendingLines.account(this.book.balance)) // Always worth asking.
      return this.lines(fresh ? this.propLines(p) : [fishSays(p.from ? 'Plant. Already on record.' : 'Already on record.')])
    }
    if (t.kind === 'npc') {
      const n = this.npcs.get(t.id)!
      if (n.id === STIR && this.casework('account', t)) return void this.record(n.id)
      if (n.id === LISTING && this.inventory) return this.readFinding(n)
      n.accountedAt = this.time
      const fresh = this.record(n.id)
      if (!n.known) {
        n.known = true
        this.out.push({ t: 'se', name: 'Book1' })
        this.lines(n.place.account, n.id)
        if (this.fights(n)) this.notice(n, false)
      } else this.lines(fresh ? n.place.account : [fishSays('Already on record.')], n.id)
      return
    }
    if (t.kind === 'spot') {
      const s = this.spots.get(t.id)!
      const fresh = this.record(s.spot.id)
      if (this.casework('account', t)) {
        s.known = true
        return
      }
      if (!s.known) {
        s.known = true
        this.out.push({ t: 'se', name: 'Book1' })
        this.lines(s.spot.account, s.spot.speaker ?? s.spot.id)
        if (s.spot.becomesDoor) {
          s.door = true
          this.out.push({ t: 'se', name: 'Door1' }, { t: 'shake', s: 3 })
        }
      } else this.lines(fresh ? s.spot.account : [fishSays('Already on record.')], s.spot.speaker ?? s.spot.id)
      return
    }
    const piece = this.piece(t.id)!
    if (this.casework('account', t)) return void this.record(piece.id)
    const fresh = this.record(piece.id)
    this.lines(fresh ? (piece.account ?? []) : [fishSays('Already on record.')])
  }

  // Accounting an unfiled thing puts it in the world: it becomes solid and starts to fall.
  private accountProp(p: Prop) {
    p.known = true
    this.record(p.id)
    p.collider.setSensor(false)
    if (!p.bolted) p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
    this.out.push({ t: 'se', name: 'Book1' })
    this.lines([...unknownAccount, ...this.propLines(p)])
  }

  private propLines(p: Prop): Line[] {
    if (p.from) return accountProp.plant
    const placed = this.room.props.find(place => place.id === p.id)
    if (placed?.account) return placed.account
    if (p.kind === 'bin') return setLines.binAccount
    if (p.kind === 'crate' || p.kind === 'bucket') return setLines[p.kind]
    const original: Partial<Record<PropKind, Line[]>> = accountProp
    return p.spec.account ?? original[p.kind] ?? []
  }

  private record(id: string) {
    if (this.ledger.includes(id)) return false
    this.ledger.push(id)
    return true
  }

  // --- Cases --------------------------------------------------------------------------------------
  lunchChairAtDesk() {
    const chair = this.props.get(outToLunch.chair)
    const home = this.room.props.find(p => p.id === outToLunch.chair)
    if (!chair || chair.gone || chair.held || !home || !upright(chair.body.rotation())) return false
    const at = chair.body.translation()
    return Math.hypot(at.x - home.at.x, at.z - home.at.z) < 0.55 && Math.abs(at.y - home.at.y - chair.spec.size.y / 2) < 0.25
  }

  private chairFallback(t: Target) {
    return t.kind === 'piece' && t.id === outToLunch.desk && !this.lunchChairAtDesk()
      && !!useLabel(this.book, 'prop', outToLunch.chair)
  }

  // What a case makes of Fish using or accounting for this (cases.ts). True if a case took it.
  private casework(verb: Touch['verb'], t: Target): boolean {
    // Room 702's listing, checked with the plant's residence established: the Inventory (inventory.ts).
    if (t.kind === 'prop' && t.id === WALL_LISTING && this.room.key === 'porch') {
      const pc = this.book.cases['pool-plant']
      if (inventoryDue(pc) && !this.inventory) {
        this.startInventory(!pc.inventoryTried)
        pc.inventoryTried = true
        this.out.push({ t: 'case' })
        return true
      }
      if (pc.inventory) {
        this.lines(inventoryLines.settled)
        return true
      }
    }
    // Guy's desk, with both findings in hand: entering the correction brings its terminal up.
    const lunchCase = this.book.cases['out-to-lunch']
    if (this.room.key === 'office' && (t.id === outToLunch.desk || t.id === outToLunch.monitor) && this.book.cases['pool-plant'].filed) {
      if (correctionDue(lunchCase) && !this.attendance && verb === 'use') {
        this.startAttendance(!lunchCase.correctedTried)
        lunchCase.correctedTried = true
        this.out.push({ t: 'case' })
        return true
      }
      if (lunchCase.corrected && !lunchCase.filed && verb === 'use') {
        this.lines(attendanceLines.settled)
        return true
      }
    }
    if (verb === 'use') {
      if (t.id === outToLunch.chair && !this.lunchChairAtDesk()) return false
      if (this.chairFallback(t)) t = { kind: 'prop', id: outToLunch.chair }
    }
    const lunch = this.book.cases['out-to-lunch']
    const wasAtLunch = guyAtLunch(lunch)
    const r = respond(this.book, { room: this.room.key, verb, kind: t.kind, id: t.id })
    if (!r) return false
    if (r.startStir) {
      this.stirHold = freshHold()
      this.npc(STIR).homeward = false
    }
    const guy = this.npcs.get(outToLunch.guy)
    if (this.room.key === 'office' && guy && wasAtLunch !== guyAtLunch(lunch)) this.guyTurnsUp(guy, wasAtLunch)
    else if (this.room.key === 'diner' && guy && wasAtLunch && !guyAtLunch(lunch)) {
      this.guyWalk = 'toDoor'
    }
    if (r.sit) this.auditSeat = this.room.props.find(p => p.id === outToLunch.chair)!.at
    for (const id of r.turn ?? []) {
      const n = this.npcs.get(id)
      if (n && n.state !== 'gone' && !n.hostile) n.facing = flat(this.fish.pos.x - n.pos.x, this.fish.pos.z - n.pos.z)
    }
    if (r.se) this.out.push({ t: 'se', name: r.se })
    if (r.pay) this.out.push({ t: 'se', name: 'Item3' }, { t: 'pop', at: up(this.fish.pos, 1.8), text: `+${r.pay}$`, tone: 'ledger' })
    if (r.changed) this.out.push({ t: 'case' })
    this.lines(r.lines)
    return true
  }

  // Once Fish catches up, he gets a shoulder under Stir's sleeve, and it's a struggle (STRUGGLE).
  // Stir pulls one way, then another; Fish leans the other way on the movement controls. Each
  // stretch of good bracing gets Fish through a box on the form, and each box makes Stir pull
  // harder and change direction quicker. Pulled along too long, Stir wrenches free and runs for
  // the gate, and Fish has to catch him again. After the last box Stir stops pulling: pushing on
  // only makes him tense, and what lets him talk is Fish easing off. None of it depends on Fish's
  // stats, HP or Forms.
  private struggleInput(input: Input): Input {
    const hold = this.stirHold!
    const n = this.npc(STIR)
    const f = this.fish
    if (!hold.gripped) {
      hold.elapsed += DT
      const near = Math.hypot(n.pos.x - f.pos.x, n.pos.z - f.pos.z) < 1.30 && Math.abs(f.pos.y - n.pos.y) < 0.65
      if (input.use && near) {
        hold.gripped = true
        hold.strain = 0
        this.turnStir(hold)
        this.debugPlaceFish({ x: Math.max(0.95, n.pos.x - 0.51), y: n.pos.y, z: n.pos.z + 0.14 })
        f.facing = { x: 1, z: 0 }
        this.out.push({ t: 'se', name: 'Move1' })
      } else if ((n.pos.x < 1.30 && hold.elapsed > 1) || hold.elapsed > 14) {
        this.stirHold = null
        n.homeward = true
        this.lines([{ face: '', speaker: STIR, text: 'That’s another hallway. Why is it a hallway? The curb was right there.' },
          fishSays('Come sit with me a second.'), { face: '', speaker: STIR, text: '...Give me a minute, dawg.' }])
      }
      return input
    }

    const push = Math.hypot(input.mx, input.mz)
    const still = { ...noInput() }
    if (hold.beat >= 3) {
      // The last box is done. He has stopped pulling; Fish only has to stay, and not push.
      hold.bracing = false
      if (push > 0.25) {
        if (hold.calm > 0.4) this.out.push({ t: 'pop', at: up(n.pos, 2.1), text: tensed, tone: 'info' })
        hold.calm = 0
      } else hold.calm += DT
      if (hold.calm >= STRUGGLE.calm) {
        this.stirHold = null
        this.book.cases.stir.heard = true
        n.facing = { x: -1, z: 0 }
        this.out.push({ t: 'case' }, { t: 'se', name: 'Book1' })
        this.lines(stirAccount())
      }
      return still
    }

    if (this.time >= hold.turnAt + STRUGGLE.every[hold.beat]) this.turnStir(hold)
    // Leaning against him: pushing, roughly, the opposite way to his pull.
    const against = push > 0.25 && -(input.mx * hold.pull.x + input.mz * hold.pull.z) / push > 0.55
    const along = push > 0.25 && (input.mx * hold.pull.x + input.mz * hold.pull.z) / push > 0.3
    hold.bracing = against
    const leaning = this.time - hold.turnAt < STRUGGLE.grace // He's only just turned: no strain yet.
    if (against) {
      hold.progress += DT
      hold.strain = Math.max(0, hold.strain - DT * 0.5)
    } else if (!leaning) {
      hold.progress = Math.max(0, hold.progress - DT * 0.15)
      hold.strain += DT * STRUGGLE.strain[hold.beat] * (along ? 1.6 : 1)
    }
    if (hold.strain >= 1) {
      // He wrenches free and runs for the gate again; the boxes already done stay done.
      hold.gripped = false
      hold.elapsed = 0
      hold.strain = 0
      hold.progress = 0
      hold.freed++
      this.out.push({ t: 'se', name: 'Blow3' }, { t: 'shake', s: 3 }, { t: 'pop', at: up(n.pos, 2.1), text: 'pulled free', tone: 'hurt' })
      return still
    }
    if (hold.progress >= STRUGGLE.fill) {
      hold.progress = 0
      hold.strain = 0
      this.lines(stirQuestion(hold.beat++))
      if (hold.beat < 3) this.turnStir(hold)
      return still
    }
    if (against || leaning) return still
    // Not braced: he drags them both his way. At the gate Fish's back meets the jamb.
    const mx = hold.pull.x < 0 && f.pos.x < 1.5 ? 0 : hold.pull.x * 0.14
    return { ...still, mx, mz: hold.pull.z * 0.14 }
  }

  // Stir pulls a new way: mostly for the gate, more and more off to the sides as he tires of it.
  private turnStir(hold: StirHold) {
    const side = this.roll() < 0.5 ? -1 : 1
    const r = this.roll()
    const sideways = [0.1, 0.3, 0.45][Math.min(2, hold.beat)]
    const diagonal = [0.3, 0.35, 0.35][Math.min(2, hold.beat)]
    let pull = r < sideways ? { x: 0, z: side } : r < sideways + diagonal ? { x: -0.7071, z: 0.7071 * side } : { x: -1, z: 0 }
    // Never the same way twice running, so every pull asks for a change.
    if (pull.x === hold.pull.x && pull.z === hold.pull.z) pull = pull.x === -1 ? { x: 0, z: side } : { x: -1, z: 0 }
    hold.pull = pull
    hold.turnAt = this.time
  }

  // Guy walks in from lunch to his station, or out from it to lunch.
  private guyTurnsUp(guy: Npc, back: boolean) {
    this.guyWalk = back ? 'toStation' : 'toDoor'
    guy.begone = undefined
    guy.state = 'idle'
    guy.collider.setEnabled(true)
    this.placeNpc(guy, back ? this.guyDoor() : guy.place.at)
  }

  // --- Guy's desk (attendance.ts) ---------------------------------------------------------------
  // The terminal comes up off the desk where its monitor stood, and the office clears out.
  private startAttendance(first: boolean) {
    const mon = this.props.get(outToLunch.monitor)
    const desk = this.piece(outToLunch.desk)!
    // Off the desk and hanging in the air beside it, at the height everything else fights at.
    const at = { x: desk.max.x + 0.65, y: 0, z: (desk.min.z + desk.max.z) / 2 }
    if (mon && !mon.gone) mon.collider.setEnabled(false)
    this.begone()
    if (!this.npcs.has(TERMINAL)) this.addNpc(terminalPlace(at))
    const n = this.npcs.get(TERMINAL)!
    this.notice(n, true)
    n.noticedAt = -9
    n.strikeCd = 2.5 // A moment before its first glare,
    n.fetchCd = 6 // and longer before it first clocks the chair in.
    this.attendance = { argued: this.time, doorAt: -9 }
    this.out.push({ t: 'se', name: 'Door1', pitch: 0.7 }, { t: 'shake', s: 2 })
    this.lines(first ? attendanceLines.arrives : attendanceLines.again)
  }

  // The score, for the bar: 100 down to 99 as its HP goes, and whether it is counting someone in.
  attendanceCard(): { score: string; present: boolean } | null {
    const n = this.npcs.get(TERMINAL)
    if (!this.attendance || !n) return null
    return { score: (99 + n.hp / n.maxHp).toFixed(2), present: this.lunchChairAtDesk() }
  }

  // It stays on its desk. It glares when it can see him; with the chair gone from the desk it
  // winds up to clock it back in (a blow interrupts); otherwise it insists.
  private chaseTerminal(n: Npc, dist: number): { x: number; z: number } {
    const a = this.attendance
    if (!a) return { x: 0, z: 0 }
    n.facing = flat(this.fish.pos.x - n.pos.x, this.fish.pos.z - n.pos.z)
    const chair = this.props.get(outToLunch.chair)
    if (chair && !chair.gone && !this.lunchChairAtDesk() && n.fetchCd <= 0 && this.mayAttack()) {
      n.move = { kind: 'clockin', t: 0, dur: 2.2, at: { x: n.pos.x, z: n.pos.z }, r: 0 }
      n.state = 'windup'
      this.out.push({ t: 'pop', at: up(this.head(n), 0.2), text: attendanceLines.clockingIn, tone: 'hurt' }, { t: 'se', name: 'Book1', pitch: 0.7 })
    } else if (n.strikeCd <= 0 && dist > 1.2 && dist < 9 && this.lineOfSight(n) && this.mayAttack()) this.startMove(n, 'glare')
    else if (this.time - a.argued > 3.4) {
      a.argued = this.time
      this.out.push({ t: 'pop', at: up(this.head(n), 0.2), text: attendanceLines.argues[Math.floor(this.roll() * attendanceLines.argues.length)], tone: 'info' })
    }
    return { x: 0, z: 0 }
  }

  // Clocked in: the chair is back at the desk, and the score with it, a little.
  private clockIn(n: Npc) {
    const chair = this.props.get(outToLunch.chair)
    const home = this.room.props.find((p) => p.id === outToLunch.chair)
    n.fetchCd = 7
    if (!chair || chair.gone || !home) return
    if (chair.held) {
      if (chair.heldBy) for (const o of this.npcs.values()) if (o.holding === chair.id) this.letGo(o)
      else this.release(chair, home.at)
    }
    this.debugPlaceProp(chair.id, home.at)
    n.hp = Math.min(n.maxHp, n.hp + Math.round(n.maxHp * 0.1))
    this.out.push({ t: 'shake', s: 2 }, { t: 'se', name: 'Push' }, { t: 'pop', at: up(this.head(n), 0.5), text: attendanceLines.clockedIn, tone: 'hurt' })
  }

  // The score is 99: the correction is in. The monitor sits back down, the office comes back,
  // and Guy walks in from lunch to sign.
  private correct(n: Npc) {
    n.state = 'gone'
    this.setHostile(n, false)
    n.move = null
    n.collider.setEnabled(false)
    this.record(n.id)
    this.attendance = null
    const lunch = this.book.cases['out-to-lunch']
    lunch.corrected = true
    const mon = this.props.get(outToLunch.monitor)
    if (mon && !mon.gone) mon.collider.setEnabled(true)
    for (const o of this.npcs.values()) {
      if (!o.begone || o.id === outToLunch.guy) continue
      o.begone = undefined
      o.state = 'idle'
      o.collider.setEnabled(true)
      this.placeNpc(o, o.place.at)
    }
    const guy = this.npcs.get(outToLunch.guy)
    if (guy) this.guyTurnsUp(guy, true)
    this.out.push({ t: 'se', name: 'Book1' }, { t: 'me', name: 'Papal Hub', seconds: 3 }, { t: 'impact', power: 4 }, { t: 'filed', stamp: 'CORRECTED' }, { t: 'case' })
    this.lines(attendanceLines.corrected)
    this.gainExp(foes[n.foe].exp)
  }

  // --- Room 702's Inventory (inventory.ts) ----------------------------------------------------------
  // Down it comes, everything on the listing, all of it already after Fish.
  private startInventory(first: boolean) {
    for (const place of inventoryPlaces()) {
      if (!this.npcs.has(place.id)) this.addNpc(place)
      const n = this.npcs.get(place.id)!
      this.notice(n, true)
      n.noticedAt = -9 // No jolt: they came down for him.
    }
    this.inventory = { read: false, argued: this.time, lastLine: false, doorAt: -9 }
    this.out.push({ t: 'se', name: 'Door1', pitch: 0.7 }, { t: 'shake', s: 2 })
    // Its first relisting waits a moment: the room has only just got up.
    this.npcs.get(LISTING)!.strikeCd = 5
    this.lines(first ? inventoryLines.arrives : inventoryLines.again)
    this.navigation()
  }

  // Which of the listing's items still stand.
  private standing(): Item[] {
    return ITEMS.filter((k) => this.npcs.get(itemId(k))?.state !== 'gone')
  }
  isInventory(n: Pick<Npc, 'id'>) {
    return n.id.startsWith('pool:inventory:')
  }

  // Accounting the listing mid-fight: Fish reads it his finding, once, and it strikes its own first
  // standing line. The evidence he gathered at the pool is a weapon here.
  private readFinding(n: Npc): void {
    const inv = this.inventory!
    n.known = true
    n.accountedAt = this.time
    const k = this.standing()[0]
    if (inv.read || !k) return this.lines(inventoryLines.findingAgain)
    inv.read = true
    const said = { swimmer: 'Per the swimmer: it came down from the porch and stayed.', bucket: 'Per the bucket: watered here, daily.' } as const
    const basis = this.book.cases['pool-plant'].leads.flatMap((l) => (l === 'swimmer' || l === 'bucket' ? [said[l]] : []))
    this.lines(inventoryLines.finding(basis, k))
    this.strikeOff(this.npcs.get(itemId(k))!)
  }

  // An item struck off the listing: beaten, sunk or testified away.
  private strikeOff(n: Npc) {
    if (n.holding) this.letGo(n)
    n.state = 'gone'
    this.setHostile(n, false)
    n.move = null
    n.dash = null
    n.hurtAt = this.time
    n.collider.setEnabled(false)
    this.record(n.id)
    this.out.push({ t: 'se', name: 'Collapse1' }, { t: 'pop', at: this.head(n), text: 'struck off', tone: 'ledger' }, { t: 'filed', stamp: 'STRUCK OFF' })
    this.gainExp(foes[n.foe].exp)
    if (!this.standing().length && this.inventory && !this.inventory.lastLine) {
      // Said over the fight, not in a box that stops it.
      this.inventory.lastLine = true
      const card = this.npcs.get(LISTING)
      const [said, answer] = inventoryLines.lastLine
      if (card) this.out.push({ t: 'pop', at: up(this.head(card), 0.5), text: said, tone: 'hurt' })
      this.out.push({ t: 'pop', at: up(this.fish.pos, 1.9), text: answer, tone: 'info' })
    }
  }

  // Back on the listing: it finished relisting.
  private relist(k: Item) {
    const n = this.npcs.get(itemId(k))
    if (!n) return
    n.hp = n.maxHp
    n.collider.setEnabled(true)
    this.placeNpc(n, n.place.at)
    n.state = 'idle'
    this.notice(n, true)
  }

  // The listing amended: the plant lives at the pool, on Room 702's own paper. The case can be filed.
  private amend(n: Npc) {
    n.state = 'gone'
    this.setHostile(n, false)
    n.move = null
    n.collider.setEnabled(false)
    if (n.holding) this.letGo(n)
    this.record(n.id)
    this.inventory = null
    this.book.cases['pool-plant'].inventory = true
    this.out.push({ t: 'se', name: 'Book1' }, { t: 'me', name: 'Papal Hub', seconds: 3 }, { t: 'filed', stamp: 'AMENDED' }, { t: 'case' })
    this.lines(inventoryLines.amended)
    this.gainExp(foes[n.foe].exp)
  }

  // The listing keeps its distance and, when Fish has struck something off, winds up to relist
  // it: a blow interrupts. With nothing struck off it argues; with nothing left on it, it waits.
  private chaseListing(n: Npc, dist: number, speed: number): { x: number; z: number } {
    const inv = this.inventory
    if (!inv) return { x: 0, z: 0 }
    n.facing = flat(this.fish.pos.x - n.pos.x, this.fish.pos.z - n.pos.z)
    if (!this.standing().length) {
      // One line left. It shrinks from him.
      return dist < 2.5 ? { x: -n.facing.x * speed * 0.5, z: -n.facing.z * speed * 0.5 } : { x: 0, z: 0 }
    }
    const struck = ITEMS.some((k) => !this.standing().includes(k))
    if (struck && n.strikeCd <= 0 && this.mayAttack()) {
      this.startMove(n, 'relist')
      return { x: 0, z: 0 }
    }
    if (this.time - inv.argued > 3.2) {
      inv.argued = this.time
      this.out.push({ t: 'pop', at: up(this.head(n), 0.2), text: inventoryLines.argues[Math.floor(this.roll() * inventoryLines.argues.length)], tone: 'info' })
    }
    // Out of his reach, not out of his sight: it backs off when he comes close.
    if (dist < 3) return this.steer(n, { x: n.pos.x - n.facing.x * 2, y: n.pos.y, z: n.pos.z - n.facing.z * 2 }, speed * 0.7, 0.2)
    return dist > 6 ? this.steer(n, this.fish.pos, speed * 0.6, 5) : { x: 0, z: 0 }
  }

  // A rocking chair keeps a run-up's distance, rocks back and charges.
  private chaseRocker(n: Npc, dist: number, speed: number): { x: number; z: number } {
    if (n.strikeCd <= 0 && dist > 1.4 && dist < 6.5 && this.lineOfSight(n) && this.mayAttack()) {
      this.startMove(n, 'charge')
      return { x: 0, z: 0 }
    }
    if (dist > 5) return this.steer(n, this.fish.pos, speed, 4.5)
    if (dist < 2) return { x: -n.facing.x * speed * 0.7, z: -n.facing.z * speed * 0.7 }
    return { x: 0, z: 0 }
  }

  // How far a charge can go: to the first solid thing that isn't a person, at a chair's height.
  private chargeReach(n: Npc, dir: { x: number; z: number }): number {
    const from = up(n.pos, 0.45)
    const hit = this.world.castShape(from, IDENT, { x: dir.x, y: 0, z: dir.z }, new RAPIER.Ball(0.3), 0, 6.5, true, EXCLUDE_SENSORS, undefined, n.collider, undefined, (c) => {
      const o = this.owners.get(c.handle)
      return o?.type !== 'fish' && o?.type !== 'npc' && !(o?.type === 'prop' && this.props.get(o.id)?.body.isDynamic())
    })
    return hit ? Math.max(0.6, hit.time_of_impact - 0.1) : 6.5
  }

  // A charge under way: straight on at speed, into Fish if he's still there, shoving loose things.
  private dashing(n: Npc): { x: number; z: number } | null {
    const d = n.dash
    if (!d) return null
    const f = this.fish
    const speed = 9
    d.left -= speed * DT
    const reach = n.r + FISH_R + 0.2
    if (!d.hit && Math.hypot(f.pos.x - n.pos.x, f.pos.z - n.pos.z) < reach && f.pos.y < n.pos.y + FOE_REACH) {
      d.hit = true
      const s = foes[n.foe]
      this.hurtFish(this.vary((s.atk * 4 - this.stats.def * 2) * 1.2), d.dir, 7)
      this.out.push({ t: 'se', name: 'Blow1' }, { t: 'shake', s: 2 })
    }
    if (d.left <= 0 || n.stuck > 0.15) {
      n.dash = null
      n.stuck = 0
      this.out.push({ t: 'se', name: 'Knock', pitch: 0.7 })
      return { x: 0, z: 0 }
    }
    return { x: d.dir.x * speed, z: d.dir.z * speed }
  }

  // Everyone in the room but Fish, gone at once: the Manager's BEGONE (cases.ts). Main says when,
  // as the line comes up. Nobody fighting is sent anywhere, and a save doesn't keep it.
  begone() {
    for (const n of this.npcs.values()) {
      if (n.state === 'gone' || n.hostile) continue
      if (n.holding) this.letGo(n)
      Object.assign(n, { state: 'gone', begone: true, move: null, walking: false })
      n.collider.setEnabled(false)
    }
  }

  // --- Forms -------------------------------------------------------------------------------
  // --- Tasks ------------------------------------------------------------------------------------
  // Why a Task can't be done right now, or null if it can.
  taskBlocked(id: TaskId): string | null {
    if (this.stirHold) return 'catch Stir and brace'
    const k = tasks[id],
      f = this.fish
    if (this.stats.level < skillLevel[id]) return `learned at Lv ${skillLevel[id]}`
    if (k.tp && f.tp < k.tp) return `needs ${k.tp} TP`
    if (k.mp && f.mp < k.mp) return `needs ${k.mp} MP`
    if (id === 'audit' && !this.auditTarget()) return 'no one in line'
    if (id === 'mass' && !this.massTargets().length) return 'no one fighting near'
    if (id === 'befish' && f.brace > this.time) return 'already fish'
    if (id === 'writeoff') {
      const p = this.writeOffThing()
      if (!p) return 'face a loose thing'
      if (this.writeOff) return 'already in flight'
      if (!this.writeOffTarget(p.body.translation(), [], 10)) return 'no one to write it off at'
    }
    if (id === 'transfer' && !this.transferTarget()) return 'nothing in line to swap with'
    return null
  }

  task(id: TaskId) {
    const f = this.fish,
      k = tasks[id]
    const no = this.taskBlocked(id)
    if (no) return this.out.push({ t: 'se', name: 'Buzzer3' }, { t: 'pop', at: up(f.pos, 1.5), text: no, tone: 'info' })
    if (k.tp) f.tp -= k.tp
    if (k.mp) f.mp -= k.mp
    this.out.push({ t: 'filed', stamp: k.stamp, task: id })
    f.pose = { task: id, at: this.time }
    if (id === 'audit') {
      const n = this.auditTarget()!
      const s = foes[n.foe]
      this.out.push({ t: 'fx', fx: { kind: 'audit', from: up(f.pos, 0.75), to: up(n.pos, n.half) } })
      this.out.push({ t: 'se', name: 'Attack3' }, { t: 'impact', power: 3 }, { t: 'pop', at: up(this.head(n), 0.5), text: n.known ? 'AUDIT · on record' : 'AUDIT', tone: 'ledger' })
      this.strikeNpc(n, 'impact', this.vary((this.stats.atk * 5 - s.def * 2) * (n.known ? 1.5 : 1)), false, 0)
    }
    if (id === 'mass') {
      this.out.push({ t: 'se', name: 'Attack3', pitch: 0.8 }, { t: 'shake', s: 3 })
      this.out.push({ t: 'fx', fx: { kind: 'mass', at: { ...f.pos, y: f.shadowY }, r: 4, hits: this.massTargets().map((n) => up(n.pos, n.half)) } })
      for (const n of this.massTargets()) {
        const s = foes[n.foe]
        this.out.push({ t: 'pop', at: up(this.head(n), 0.5), text: n.known ? 'AUDIT · on record' : 'AUDIT', tone: 'ledger' })
        this.strikeNpc(n, 'impact', this.vary((this.stats.atk * 4 - s.def * 2) * (n.known ? 1.5 : 1)), false, 0)
      }
    }
    if (id === 'befish') {
      f.brace = this.time + 4
      this.out.push({ t: 'fx', fx: { kind: 'befish', at: { ...f.pos, y: f.shadowY } } })
      this.out.push({ t: 'se', name: 'Equip1', pitch: 0.7 }, { t: 'pop', at: up(f.pos, 1.6), text: 'Fish status: fish', tone: 'ledger' })
    }
    if (id === 'writeoff') {
      const p = this.writeOffThing()!
      if (f.held === p.id) this.release(p, this.throwStart(p)) // Out of his hands and away.
      const n = this.writeOffTarget(p.body.translation(), [], 10)!
      p.body.setGravityScale(0, true)
      p.safeFromFish = this.time + 4
      this.writeOff = { prop: p.id, target: n.id, hit: [], until: this.time + 2.5 }
      const c = p.body.translation()
      this.out.push({ t: 'fx', fx: { kind: 'writeoff', at: { x: c.x, y: c.y, z: c.z } } })
      this.out.push({ t: 'se', name: 'Attack3', pitch: 1.3 }, { t: 'pop', at: this.top(p), text: 'written off', tone: 'ledger' })
    }
    if (id === 'transfer') this.transfer()
  }

  // What the Task would do, drawn with the game's white aim dots while the strip is open.
  taskAim(id: TaskId): Aim | null {
    const f = this.fish
    const from = up(f.pos, 0.9)
    const line = (to: V3, end: Aim['end']): Aim => {
      const pts: V3[] = []
      for (let i = 0; i <= 12; i++) pts.push({ x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12, z: from.z + ((to.z - from.z) * i) / 12 })
      return { points: pts, end }
    }
    if (this.taskBlocked(id) && !/needs/.test(this.taskBlocked(id)!)) return null
    if (id === 'audit') {
      const n = this.auditTarget()
      return n ? line(up(n.pos, n.half), 'npc') : null
    }
    if (id === 'writeoff') {
      const p = this.writeOffThing()
      const n = p && this.writeOffTarget(p.body.translation(), [], 10)
      if (!p || !n) return null
      const c = p.body.translation(),
        to = up(n.pos, n.half)
      const pts: V3[] = []
      for (let i = 0; i <= 12; i++) pts.push({ x: c.x + ((to.x - c.x) * i) / 12, y: c.y + ((to.y - c.y) * i) / 12, z: c.z + ((to.z - c.z) * i) / 12 })
      return { points: pts, end: 'npc' }
    }
    if (id === 'transfer') {
      const t = this.transferTarget()
      if (!t) return null
      if (t.kind === 'npc') return line(up(t.n.pos, t.n.half), 'npc')
      const c = t.p.body.translation()
      return line({ x: c.x, y: c.y, z: c.z }, 'prop')
    }
    return null
  }

  // The first person along the line Fish faces, up to four tiles, with nothing solid between.
  // Everyone fighting Fish within four tiles.
  private massTargets(): Npc[] {
    const f = this.fish
    return [...this.npcs.values()].filter((n) => n.hostile && n.state !== 'gone' && Math.hypot(n.pos.x - f.pos.x, n.pos.z - f.pos.z) <= 4)
  }

  private auditTarget(): Npc | null {
    const f = this.fish
    let best: Npc | null = null,
      bestAlong = Infinity
    for (const n of this.npcs.values()) {
      if (n.state === 'gone' || n.kind === 'soul') continue
      const dx = n.pos.x - f.pos.x,
        dz = n.pos.z - f.pos.z
      const along = dx * f.facing.x + dz * f.facing.z,
        across = Math.abs(dx * f.facing.z - dz * f.facing.x)
      if (along <= 0 || along > 4.5 || across > n.r + 0.4 || along >= bestAlong) continue
      const from = up(f.pos, 0.6),
        dist = Math.hypot(dx, dz)
      const hit = this.world.castRay(new RAPIER.Ray(from, { x: dx / dist, y: 0, z: dz / dist }), dist, true, EXCLUDE_SENSORS, undefined, this.fishCollider)
      const o = hit ? this.owners.get(hit.collider.handle) : null
      if (hit && !(o?.type === 'npc' && o.id === n.id) && o?.type !== 'npc') continue
      best = n
      bestAlong = along
    }
    return best
  }

  // --- Write-Off -------------------------------------------------------------------------------
  // What Fish would write off: what he holds, or the loose thing in front of him.
  writeOffThing(): Prop | null {
    const f = this.fish
    if (f.held) return this.props.get(f.held) ?? null
    const t = this.target
    const p = t?.kind === 'prop' ? this.props.get(t.id) : undefined
    return p && p.known && !p.bolted && !p.held && !p.gone && p.spec.liftable ? p : null
  }

  // The nearest foe to a point, not one already hit, within reach.
  private writeOffTarget(from: { x: number; z: number }, skip: string[], reach: number): Npc | null {
    let best: Npc | null = null,
      bestD = reach
    for (const n of this.npcs.values()) {
      if (!this.fights(n) || n.state === 'gone' || skip.includes(n.id)) continue
      const d = Math.hypot(n.pos.x - from.x, n.pos.z - from.z)
      if (d < bestD) {
        best = n
        bestD = d
      }
    }
    return best
  }

  // In flight, it steers for its foe, weightless, until it has hit three or runs out of time.
  private steerWriteOff() {
    const w = this.writeOff
    if (!w) return
    const p = this.props.get(w.prop)
    const n = w.target ? this.npcs.get(w.target) : undefined
    if (!p || p.gone || p.held || this.time > w.until || !n || n.state === 'gone') return this.endWriteOff()
    const t = p.body.translation()
    const aim = up(n.pos, n.half)
    const d = { x: aim.x - t.x, y: aim.y - t.y, z: aim.z - t.z }
    const len = Math.hypot(d.x, d.y, d.z) || 1
    p.body.setLinvel({ x: (d.x / len) * WRITE_OFF_SPEED, y: (d.y / len) * WRITE_OFF_SPEED, z: (d.z / len) * WRITE_OFF_SPEED }, true)
  }

  private writtenOffHit(p: Prop, n: Npc) {
    const w = this.writeOff!
    w.hit.push(n.id)
    // Each one it bounces on to hits a little softer.
    const dmg = this.vary((30 + 30 * p.spec.mass + this.stats.mat) * Math.pow(0.8, w.hit.length - 1) * (p.burning > 0 ? 1.3 : 1))
    this.out.push({ t: 'pop', at: up(this.head(n), 0.5), text: w.hit.length > 1 ? `WRITTEN OFF ×${w.hit.length}` : 'WRITTEN OFF', tone: 'ledger' })
    this.out.push({ t: 'fx', fx: { kind: 'ricochet', at: up(n.pos, n.half), n: w.hit.length } })
    this.strikeNpc(n, 'impact', dmg, p.burning > 0)
    const next = w.hit.length < 3 ? this.writeOffTarget(p.body.translation(), w.hit, 7) : null
    if (!next) return this.endWriteOff()
    w.target = next.id
    w.until = this.time + 2
  }

  private endWriteOff() {
    const w = this.writeOff
    this.writeOff = null
    const p = w && this.props.get(w.prop)
    if (!p || p.gone) return
    p.body.setGravityScale(1, true)
    const v = p.body.linvel()
    p.body.setLinvel({ x: v.x * 0.3, y: Math.min(v.y, 1), z: v.z * 0.3 }, true)
  }

  // --- Transfer --------------------------------------------------------------------------------
  // The first thing along Fish's line, up to six tiles, that he could trade places with.
  transferTarget(): { kind: 'npc'; n: Npc } | { kind: 'prop'; p: Prop } | null {
    const f = this.fish
    const from = up(f.pos, FISH_HALF)
    const hit = this.world.castShape(from, IDENT, { x: f.facing.x, y: 0, z: f.facing.z }, new RAPIER.Ball(0.3), 0, TRANSFER_REACH, true, EXCLUDE_SENSORS, undefined, this.fishCollider, undefined, (c) => {
      const o = this.owners.get(c.handle)
      return !(o?.type === 'piece' && o.piece.max.y <= f.pos.y + 0.12) && !(o?.type === 'prop' && this.props.get(o.id)?.held)
    })
    const o = hit ? this.owners.get(hit.collider.handle) : undefined
    if (o?.type === 'npc') {
      const n = this.npcs.get(o.id)!
      return n.state !== 'gone' && n.kind !== 'soul' && n.id !== STIR ? { kind: 'npc', n } : null
    }
    if (o?.type === 'prop') {
      const p = this.props.get(o.id)!
      return p.known && !p.bolted && !p.gone ? { kind: 'prop', p } : null
    }
    return null
  }

  private transfer() {
    const f = this.fish
    const t = this.transferTarget()!
    const mine = { ...f.pos }
    let theirs: V3
    if (t.kind === 'npc') {
      const n = t.n
      theirs = { ...n.pos }
      this.placeNpc(n, mine)
      this.prev.npcs.set(n.id, { ...mine })
      n.facing = flat(theirs.x - mine.x, theirs.z - mine.z)
      if (this.fights(n)) {
        // It doesn't know where it is for a moment.
        n.state = 'stagger'
        n.t = 0.6
        n.move = null
        if (n.holding) this.letGo(n)
      }
      this.out.push({ t: 'pop', at: up(this.head(n), 0.4), text: 'transferred', tone: 'ledger' })
    } else {
      const p = t.p
      const c = p.body.translation()
      theirs = { x: c.x, y: c.y - p.spec.size.y / 2, z: c.z }
      p.body.setTranslation(up(mine, p.spec.size.y / 2 + 0.02), true)
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      this.out.push({ t: 'pop', at: this.top(p), text: 'transferred', tone: 'ledger' })
    }
    this.debugPlaceFish(theirs)
    f.vel = { x: 0, z: 0 }
    this.out.push({ t: 'fx', fx: { kind: 'transfer', from: mine, to: theirs } })
    this.out.push({ t: 'se', name: 'Move1', pitch: 1.3 }, { t: 'shake', s: 1 })
  }

  fileForm(form: FormId, onSelf: boolean) {
    const f = this.fish
    if (this.forms[form] <= 0) return
    const t = onSelf ? null : this.target
    const prop = t?.kind === 'prop' ? this.props.get(t.id)! : null
    const npc = t?.kind === 'npc' ? this.npcs.get(t.id)! : null
    const foe = npc && npc.hostile && npc.state !== 'gone' ? npc : null
    const spot = t?.kind === 'spot' ? this.spots.get(t.id)! : null
    const use = () => {
      this.forms[form]--
      this.out.push({ t: 'se', name: 'Book1' }, { t: 'filed' })
    }
    const refuse = (text: string) => this.out.push({ t: 'se', name: 'Buzzer3' }, { t: 'pop', at: up(f.pos, 1.5), text, tone: 'info' })
    if (this.stirHold) return refuse('hands full')
    if (prop && !prop.known && form !== 'MED-p') return refuse('not on record')
    switch (form) {
      case 'MED-5':
        if (onSelf) {
          if (f.hp >= this.stats.hp) return refuse('HP is full')
          use()
          const healed = Math.min(500, this.stats.hp - f.hp)
          f.hp += healed
          return this.out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: up(f.pos, 1.3), text: `+${healed}`, tone: 'heal' })
        }
        if (prop?.from) {
          // The plant is filed back as a person.
          use()
          const n = this.npcs.get(prop.from)
          const at = prop.body.translation()
          this.removeProp(prop)
          if (n) {
            Object.assign(n, { state: 'idle', hostile: false, hits: 0, hp: n.maxHp, move: null, burning: 0, defDown: 0 })
            n.collider.setEnabled(true)
            this.placeNpc(n, { x: at.x, y: 0, z: at.z })
            this.out.push({ t: 'se', name: 'Recovery' }, { t: 'say', line: them('*the plant is reclassified*') })
            this.lines(n.place.restored ?? [], n.id)
          }
          return
        }
        if (prop?.burning) {
          use()
          prop.burning = 0
          return this.out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: this.top(prop), text: 'put out', tone: 'heal' })
        }
        if (foe) {
          use()
          const healed = Math.min(500, foe.maxHp - foe.hp)
          foe.hp += healed
          return this.out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: this.head(foe), text: `+${healed}`, tone: 'heal' })
        }
        if (npc && npc.hits > 0) {
          use()
          npc.hits = 0
          return this.out.push({ t: 'se', name: 'Recovery' }, { t: 'say', line: them('*they feel mended*') })
        }
        if (spot && spot.hits > 0) {
          use()
          spot.hits = 0
          return this.out.push({ t: 'se', name: 'Recovery' }, { t: 'say', line: withSpeaker(them('*gentle humming resumes*'), spot.spot.id) })
        }
        return refuse('nothing to mend')
      case 'DEF-a2':
        if (onSelf) {
          use()
          f.defUntil = this.time + 10
          return this.out.push({ t: 'se', name: 'Equip1' }, { t: 'pop', at: up(f.pos, 1.3), text: 'DEF up', tone: 'heal' })
        }
        if (prop && !prop.bolted && !prop.held) {
          // Bolted where it is, even halfway through the air.
          use()
          prop.bolted = true
          prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true)
          return this.out.push({ t: 'se', name: 'Equip1' }, { t: 'pop', at: this.top(prop), text: 'bolted', tone: 'info' })
        }
        return refuse('nothing to bolt')
      case 'DEF-b2':
        if (prop?.bolted) {
          use()
          this.unbolt(prop)
          return this.out.push({ t: 'se', name: 'Open1' }, { t: 'pop', at: this.top(prop), text: 'unbolted', tone: 'info' })
        }
        if (foe) {
          use()
          foe.defDown = this.time + 10
          return this.out.push({ t: 'se', name: 'Equip1' }, { t: 'pop', at: this.head(foe), text: 'DEF down', tone: 'info' })
        }
        return refuse(onSelf ? 'needs a target' : 'nothing bolted')
      case 'ART-f':
        if (npc && npc.state !== 'gone' && npc.kind !== 'soul') {
          use()
          const s = foes[npc.foe]
          this.strikeNpc(npc, 'fire', this.vary(100 + this.stats.mat * 2 - s.mdf * 2), true)
          return
        }
        if (prop) {
          if (!prop.spec.flammable) return refuse("doesn't catch")
          use()
          prop.burning = 8
          return this.out.push({ t: 'se', name: 'Crash' }, { t: 'pop', at: this.top(prop), text: 'burning', tone: 'fire' })
        }
        if (spot) return refuse('the paint is fireproof')
        return refuse(onSelf ? 'needs a target' : 'nothing to burn')
      case 'MED-p':
        if (onSelf && f.poison > 0) {
          use()
          f.poison = 0
          return this.out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: up(f.pos, 1.3), text: 'poison cured', tone: 'heal' })
        }
        use()
        return this.lines([fishSays(onSelf ? 'Fish status: not poisoned. Accounted.' : 'It was not poisoned either.')])
    }
  }

  private unbolt(p: Prop) {
    p.bolted = false
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
  }

  private removeProp(p: Prop) {
    p.gone = true
    if (this.fish.held === p.id) this.fish.held = null
    this.world.removeRigidBody(p.body)
  }

  private burn() {
    for (const p of this.props.values()) {
      if (p.gone || p.burning <= 0) continue
      p.burning -= DT
      if (p.burning <= 0) {
        const at = this.top(p)
        p.burning = 0
        this.removeProp(p)
        this.out.push({ t: 'se', name: 'Crash' }, { t: 'pop', at, text: 'burned away', tone: 'fire' })
      }
    }
  }

  // --- People ------------------------------------------------------------------------------
  private setHostile(n: Npc, hostile: boolean) {
    n.hostile = hostile
    if (!this.fights(n)) n.collider.setCollisionGroups(hostile ? ENEMY_GROUPS : NPC_GROUPS)
  }

  private notice(n: Npc, immediate: boolean) {
    if (n.state === 'gone' || n.hostile || n.kind === 'soul') return
    this.setHostile(n, true)
    n.state = immediate ? 'chase' : 'notice'
    n.t = 0.6
    n.noticedAt = this.time
    n.homeward = false
    n.lost = 0
    const cry = n.foe === 'uhh' ? 'Uhh.' : n.foe === 'eye' ? '*seen*' : n.foe === 'hand' ? '*reaches*' : null
    if (cry) this.out.push({ t: 'pop', at: this.head(n), text: cry, tone: 'info' }, { t: 'se', name: 'Buzzer3', vol: 0.5, pitch: n.foe === 'eye' ? 1.4 : 0.8 })
  }

  // The ones that fight: the Uhh, and the Eyes and Hands placed as foes. Residents only fight back.
  fights(n: Pick<Npc, 'kind'>) {
    return n.kind === 'uhh' || n.kind === 'foe'
  }

  // Is anyone fighting Fish (or is a boss on)? The view settles the warp while so.
  get inFight(): boolean {
    return this.fighting !== null
  }

  // Fish's level and what it gives him (foes.ts).
  get stats(): FishStats {
    return fishStats(this.fish.exp)
  }

  // The boss takes precedence while its encounter is active.
  private fightMusic() {
    const hostile = [...this.npcs.values()].some((n) => n.hostile && n.state !== 'gone')
    const now = this.stirHold || this.inventory || this.attendance ? 'boss' : hostile ? 'battle' : null
    if (now !== this.fighting) this.out.push({ t: 'combat', kind: now })
    this.fighting = now
    if (!now && this.levelFrom !== null) this.levelUp()
  }

  // Loud things draw an idle Uhh's attention.
  private noise(at: { x: number; y: number; z: number }, radius: number) {
    for (const n of this.npcs.values()) {
      if (!this.fights(n) || n.state !== 'idle') continue
      if (Math.hypot(at.x - n.pos.x, at.z - n.pos.z) <= radius) this.notice(n, false)
    }
  }

  private updateNpc(n: Npc) {
    if (n.state === 'gone') return
    const f = this.fish
    if (n.burning > 0) {
      n.burning -= DT
      n.burnTick += DT
      if (n.burnTick >= 1) {
        n.burnTick = 0
        const dmg = Math.round(n.maxHp * 0.1)
        n.hp = Math.max(1, n.hp - dmg)
        this.out.push({ t: 'pop', at: this.head(n), text: `${dmg}`, tone: 'fire' })
      }
    }
    const dx = f.pos.x - n.pos.x,
      dz = f.pos.z - n.pos.z
    const dist = Math.hypot(dx, dz)
    const reachable = f.pos.y < n.pos.y + FOE_REACH
    const prof = profiles[n.foe]
    const speed = this.fights(n) ? prof.speed : 2.4
    const near = n.r + FISH_R + 0.85 // Close enough to land a blow.
    n.fetchCd -= DT
    let want = { x: 0, z: 0 }
    switch (n.state) {
      case 'idle':
        if (this.fights(n) && f.hp > 0 && this.sees(n, dist, reachable)) this.notice(n, false)
        else if (n.homeward) {
          // Gave up on him: back to where it waits, then on watch again.
          want = this.steer(n, n.place.at, speed * 0.6, 0.2)
          if (Math.hypot(n.place.at.x - n.pos.x, n.place.at.z - n.pos.z) < 0.25) {
            n.homeward = false
            n.facing = { ...n.place.facing }
          } else if (Math.hypot(want.x, want.z) > 0.05) n.facing = flat(want.x, want.z)
        } else if (glares(n.foe) && n.state === 'idle') {
          // An Eye on watch looks one way, then the other.
          n.scan += DT
          const a = Math.sin((n.scan / 7) * Math.PI * 2) * ((prof.cone ?? 50) * Math.PI) / 180
          const b = Math.atan2(n.place.facing.z, n.place.facing.x) + a
          n.facing = { x: Math.cos(b), z: Math.sin(b) }
        }
        if (n.id === STIR && this.stirHold) {
          const hold = this.stirHold
          n.facing = { x: -1, z: 0 }
          if (hold.gripped) {
            // Keep his sleeve in Fish's grasp while Fish takes a step back.
            want = { x: clamp((f.pos.x + 0.51 - n.pos.x) * 10, -1.5, 1.5), z: clamp((f.pos.z - 0.14 - n.pos.z) * 10, -1.5, 1.5) }
          } else if (hold.elapsed > 0.35) want = this.steer(n, { x: 0.98, y: 0, z: 4.45 }, 2.45, 0.08)
        }
        if (n.id === outToLunch.guy && this.guyWalk) {
          const goal = this.guyWalk === 'toDoor' ? this.guyDoor() : n.place.at
          if (Math.hypot(goal.x - n.pos.x, goal.z - n.pos.z) < 0.22) {
            if (this.guyWalk === 'toDoor') return this.sendGuyOut(n)
            this.guyWalk = undefined
            n.facing = { ...n.place.facing }
          } else {
            want = this.steer(n, goal, 1.45, 0.18)
            if (want.x || want.z) n.facing = flat(want.x, want.z)
          }
        }
        if (n.place.strollTo) {
          // A break from the washtub. Stop to listen when Fish comes close.
          const away = this.time % 24 >= 10 && this.time % 24 < 18
          const goal = away ? n.place.strollTo : n.place.at
          const gx = goal.x - n.pos.x, gz = goal.z - n.pos.z
          if (dist < 1.35) n.facing = flat(dx, dz)
          else if (Math.hypot(gx, gz) > 0.08) {
            n.facing = flat(gx, gz)
            want = { x: n.facing.x * 0.8, z: n.facing.z * 0.8 }
          } else n.facing = n.place.facing
        }
        break
      case 'notice':
        n.facing = flat(dx, dz)
        n.t -= DT
        if (n.t <= 0) n.state = 'chase'
        break
      case 'chase': {
        n.facing = flat(dx, dz)
        n.strikeCd -= DT
        if (!this.isInventory(n) && n.foe !== 'terminal' && this.losesFish(n, dist)) break
        if (n.foe === 'listing') {
          want = this.chaseListing(n, dist, speed)
          break
        }
        if (n.foe === 'rocker') {
          want = this.chaseRocker(n, dist, speed)
          break
        }
        if (n.foe === 'terminal') {
          want = this.chaseTerminal(n, dist)
          break
        }
        if (glares(n.foe)) {
          want = this.chaseEye(n, dist, speed)
          break
        }
        if (n.foe === 'hand') {
          want = this.chaseHand(n, dist, speed, near, reachable)
          break
        }
        const strike = n.foe === 'uhh' && n.strikeCd <= 0 ? this.findStrike(n) : null
        if (dist < near && reachable && this.time >= n.meleeAt && this.mayAttack()) this.startMove(n, slams(n.foe) && this.roll() >= (n.foe === 'bed' ? 0.35 : 0.55) ? 'bodyslam' : 'review')
        else if (strike && this.mayAttack()) this.startMove(n, 'strike', strike)
        else if (dist > near - 0.35) want = this.steer(n, f.pos, speed, near - 0.4)
        break
      }
      case 'windup': {
        const m = n.move!
        m.t += DT
        if (m.t >= m.dur) {
          this.resolve(n, m)
          n.released = { kind: m.kind, at: this.time }
          n.move = null
          if (n.state === 'windup') {
            n.state = 'recover'
            n.t = 0.55
          }
          // A blow up close leaves an opening before the next one.
          if (m.kind === 'review' || m.kind === 'bodyslam' || m.kind === 'venom') n.meleeAt = this.time + 0.55 + COMBO.opening
        }
        break
      }
      case 'recover':
      case 'stagger':
        n.t -= DT
        if (n.t <= 0) n.state = n.hostile ? 'chase' : 'idle'
        break
    }
    const dash = this.dashing(n)
    if (n.knock) {
      // Sliding back from the finisher, slowing as it goes.
      const k = n.knock
      const ease = Math.min(1, k.left / COMBO.flight)
      want = { x: k.x * ease * 2, z: k.z * ease * 2 }
      k.left -= DT
      if (k.left <= 0) n.knock = null
    } else if (dash) want = dash
    else if (this.fights(n) || n.hostile) want = this.makeRoom(n, want, speed)
    const center = up(n.pos, n.half + 0.01)
    n.kcc.computeColliderMovement(n.collider, { x: want.x * DT, y: -2 * DT, z: want.z * DT }, EXCLUDE_SENSORS, n.collider.collisionGroups())
    const mv = n.kcc.computedMovement()
    const next = { x: center.x + mv.x, y: center.y + mv.y, z: center.z + mv.z }
    n.body.setNextKinematicTranslation(next)
    n.pos = up(next, -n.half - 0.01)
    n.walking = Math.hypot(mv.x, mv.z) > 0.005
    // Wanting to go and not going: something's in the way that the plan didn't know about.
    const wanted = Math.hypot(want.x, want.z)
    if (wanted > 0.3 && Math.hypot(mv.x, mv.z) < wanted * DT * 0.25) n.stuck += DT
    else n.stuck = Math.max(0, n.stuck - DT * 2)
    if (n.stuck > 0.45 && !n.dash) {
      const side = this.roll() < 0.5 ? 1 : -1
      const d = flat(want.x, want.z)
      n.sidestep = { x: -d.z * side, z: d.x * side, until: this.time + 0.45 }
      n.path = null
      n.stuck = 0
    }
  }

  private guyDoor(): V3 {
    const { min, max } = this.room.doors[0].box
    return this.room.key === 'office'
      ? { x: (min.x + max.x) / 2, y: 0, z: min.z + 0.16 }
      : { x: min.x + 0.16, y: 0, z: (min.z + max.z) / 2 }
  }

  private sendGuyOut(guy: Npc) {
    this.guyWalk = undefined
    guy.state = 'gone'
    guy.begone = true
    guy.walking = false
    guy.collider.setEnabled(false)
  }

  // --- Getting about --------------------------------------------------------------------------
  navigation(): Nav {
    return (this.nav ??= navFor(this.room, pieceShape))
  }

  // What's in the way this step, besides walls: people standing about, and things that won't
  // move (bolted, or too heavy to shove). Foes on the move get round each other as they go.
  // except: someone who is finding its own way, and isn't in it (worked out fresh, not kept).
  private navBlocked(nav: Nav, except?: Npc): Uint8Array {
    if (!except && this.blockedAt === this.time && this.blocked) return this.blocked
    const b = !except && this.blocked && this.blocked.length === nav.n ? this.blocked.fill(0) : new Uint8Array(nav.n)
    for (const o of this.npcs.values()) {
      // Only those standing about: anyone on the move is stepped round as they go (makeRoom).
      if (o === except || (o.id === outToLunch.guy && this.guyWalk) || o.state === 'gone' || o.kind === 'soul' || o.hostile || o.homeward || o.place.strollTo) continue
      blockDisc(nav, b, o.pos, o.r + 0.35)
    }
    for (const p of this.props.values()) {
      if (p.gone || p.held) continue
      if (p.body.isDynamic() && p.spec.mass < 4) continue // Shoved aside on the way.
      const t = p.body.translation()
      blockDisc(nav, b, { x: t.x, y: t.y - p.spec.size.y / 2, z: t.z }, Math.max(p.spec.size.x, p.spec.size.z) / 2 + 0.25)
    }
    if (except) return b
    this.blocked = b
    this.blockedAt = this.time
    return b
  }

  // The way for someone to walk right up to Fish, round the furniture and whoever is standing
  // about: the corners to turn at, the last one where he stands. For a skit's approach, which the
  // view acts out while the room waits on the talk; nobody actually moves. Null if there's none.
  wayToFish(id: string): V3[] | null {
    const n = this.npcs.get(id)
    if (!n || n.state === 'gone') return null
    const nav = this.navigation()
    return findPath(nav, n.pos, this.fish.pos, this.navBlocked(nav, n))?.points ?? null
  }

  // Which way to go to get to goal: straight if it can, else along a path round what's in the
  // way, worked out again every so often and whenever the goal moves on.
  private steer(n: Npc, goal: V3, speed: number, stopAt = 0.25): { x: number; z: number } {
    const dx = goal.x - n.pos.x,
      dz = goal.z - n.pos.z
    if (Math.hypot(dx, dz) <= stopAt) {
      n.path = null
      return { x: 0, z: 0 }
    }
    if (n.sidestep) {
      if (this.time < n.sidestep.until) return { x: n.sidestep.x * speed, z: n.sidestep.z * speed }
      n.sidestep = null
    }
    const nav = this.navigation()
    const blocked = this.navBlocked(nav)
    let aim: { x: number; z: number } = goal
    if (!straight(nav, n.pos, goal, blocked)) {
      const moved = !n.pathGoal || Math.hypot(n.pathGoal.x - goal.x, n.pathGoal.z - goal.z) > 0.8
      if (!n.path || moved || this.time - n.pathAt > 0.75) {
        const p = findPath(nav, n.pos, goal, blocked)
        n.path = p?.points ?? null
        n.pathReached = !!p?.reached
        n.pathGoal = { ...goal }
        n.pathAt = this.time
      }
      while (n.path && n.path.length > 1 && Math.hypot(n.path[0].x - n.pos.x, n.path[0].z - n.pos.z) < 0.3) n.path.shift()
      if (n.path?.length) aim = n.path[0]
      if (n.path && n.path.length === 1 && !n.pathReached && Math.hypot(n.path[0].x - n.pos.x, n.path[0].z - n.pos.z) < 0.3) return { x: 0, z: 0 } // As near as it can get.
    } else n.path = null
    const d = flat(aim.x - n.pos.x, aim.z - n.pos.z)
    return { x: d.x * speed, z: d.z * speed }
  }

  // Not walking into each other: a little push away from anyone close.
  private makeRoom(n: Npc, want: { x: number; z: number }, speed: number) {
    if (!want.x && !want.z) return want
    let x = want.x,
      z = want.z
    for (const o of this.npcs.values()) {
      if (o === n || o.state === 'gone' || o.kind === 'soul') continue
      const ox = n.pos.x - o.pos.x,
        oz = n.pos.z - o.pos.z
      const d = Math.hypot(ox, oz),
        reach = n.r + o.r + 0.55
      if (d < 1e-3 || d > reach) continue
      const k = ((reach - d) / reach) * speed * 0.9
      x += (ox / d) * k
      z += (oz / d) * k
    }
    const l = Math.hypot(x, z)
    return l > speed ? { x: (x / l) * speed, z: (z / l) * speed } : { x, z }
  }

  // Two blows wound up at once is plenty to watch for: the others wait their turn.
  private mayAttack(): boolean {
    let n = 0
    for (const o of this.npcs.values()) if (o.state === 'windup') n++
    return n < 2
  }

  // Out of sight and no way to him for long enough: it gives up and goes back to waiting.
  private losesFish(n: Npc, dist: number): boolean {
    const above = this.fish.pos.y > n.pos.y + FOE_REACH + 0.5 // Up where it can't follow.
    const lost = !this.lineOfSight(n) && (dist > 12 || above || (n.path !== null && !n.pathReached))
    n.lost = lost ? n.lost + DT : Math.max(0, n.lost - DT * 2)
    if (n.lost < 7) return false
    this.setHostile(n, false)
    n.state = 'idle'
    n.move = null
    n.homeward = true
    n.lost = 0
    n.path = null
    if (n.holding) this.letGo(n)
    this.out.push({ t: 'pop', at: up(this.head(n), 0.3), text: '?', tone: 'info' })
    return true
  }

  // Somewhere to fight from: in range, a clear view of Fish with nobody standing in the line, and
  // a walk it can make. The nearest one. Eyes watch from there; Hands throw from there.
  private vantagePoint(n: Npc, range = profiles.eye.range!): V3 | null {
    const f = this.fish
    if (n.vantage && this.time - n.vantageAt < 1.2) return n.vantage
    const nav = this.navigation()
    const blocked = this.navBlocked(nav)
    const [lo, hi] = range
    const eyeY = Math.max(0.5, n.half * 1.4)
    let best: V3 | null = null,
      bestD = Infinity
    for (const r of [(lo + hi) / 2, lo + 0.3, hi - 0.4])
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        const u = nodeAt(nav, { x: f.pos.x + Math.cos(a) * r, y: f.pos.y, z: f.pos.z + Math.sin(a) * r }, blocked)
        if (u < 0) continue
        const q = nodePos(nav, u)
        const d = Math.hypot(q.x - n.pos.x, q.z - n.pos.z)
        if (d >= bestD) continue
        const from = up(q, eyeY),
          to = up(f.pos, FISH_HALF)
        const v = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
        const len = Math.hypot(v.x, v.y, v.z)
        const hit = this.world.castRay(new RAPIER.Ray(from, { x: v.x / len, y: v.y / len, z: v.z / len }), len, true, EXCLUDE_SENSORS, undefined, n.collider)
        if (hit && this.owners.get(hit.collider.handle)?.type !== 'fish') continue
        if (this.bystanderNear(n, q, f.pos)) continue
        best = q
        bestD = d
      }
    n.vantage = best
    n.vantageAt = this.time
    return best
  }

  // --- How the Eye and the Hand fight ---------------------------------------------------------
  // Whether a foe that hasn't noticed Fish does now: near enough, or (an Eye) looking his way
  // with nothing in between.
  private sees(n: Npc, dist: number, reachable: boolean): boolean {
    if (this.time < 0.1) return false // The room's first moments: its queries aren't built yet.
    const prof = profiles[n.foe]
    if (prof.notice === 'radius') return dist < prof.radius && reachable
    if (dist > prof.radius) return false
    const f = this.fish
    const d = flat(f.pos.x - n.pos.x, f.pos.z - n.pos.z)
    const cos = d.x * n.facing.x + d.z * n.facing.z
    if (cos < Math.cos(((prof.cone ?? 50) * Math.PI) / 180)) return false // An Eye can't see behind itself.
    return this.lineOfSight(n)
  }

  // Nothing solid between a foe's eyes and Fish.
  private lineOfSight(n: Npc): boolean {
    const f = this.fish
    const from = up(n.pos, Math.max(0.5, n.half * 1.4))
    const to = up(f.pos, FISH_HALF)
    const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
    const len = Math.hypot(d.x, d.y, d.z)
    if (len < 1e-3) return true
    const hit = this.world.castRay(new RAPIER.Ray(from, { x: d.x / len, y: d.y / len, z: d.z / len }), len, true, EXCLUDE_SENSORS, undefined, n.collider)
    if (!hit) return true
    return this.owners.get(hit.collider.handle)?.type === 'fish'
  }

  // An Eye keeps its distance and glares, wherever it can see him. When it can't, or he's come
  // too close, it finds somewhere it can watch him from, in its range, and goes there.
  private chaseEye(n: Npc, dist: number, speed: number) {
    const prof = profiles[n.foe].range ? profiles[n.foe] : profiles.eye
    const [lo, hi] = prof.range!
    const sees = this.lineOfSight(n)
    if (n.strikeCd <= 0 && sees && dist <= prof.radius && this.mayAttack()) {
      this.startMove(n, 'glare')
      return { x: 0, z: 0 }
    }
    if (sees && dist >= lo && dist <= hi) {
      n.path = null
      return { x: 0, z: 0 }
    }
    const spot = this.vantagePoint(n, prof.range)
    if (spot) return this.steer(n, spot, sees && dist < lo ? speed * 1.25 : speed, 0.3)
    // Nowhere better: back off if he's close, else edge toward him.
    return dist < lo ? { x: -n.facing.x * speed, z: -n.facing.z * speed } : this.steer(n, this.fish.pos, speed, hi)
  }

  // A Hand fetches something loose and throws it; up close, or with nothing to throw, venom.
  private chaseHand(n: Npc, dist: number, speed: number, near: number, reachable: boolean) {
    const f = this.fish
    if (n.holding) {
      // From where it is, if it can see him with nobody in the way; else from somewhere it can.
      const clear = dist < 7.5 && dist > 2 && this.lineOfSight(n) && this.clearShot(n)
      if (clear) {
        n.vantage = null
        if (n.strikeCd <= 0 && this.mayAttack()) this.startMove(n, 'fling')
        return { x: 0, z: 0 }
      }
      const spot = this.vantagePoint(n, [3, 5.5])
      return spot ? this.steer(n, spot, speed * 0.85, 0.3) : this.steer(n, f.pos, speed * 0.85, 3)
    }
    if (dist < near && reachable) {
      if (this.time >= n.meleeAt && this.mayAttack()) this.startMove(n, 'venom')
      return { x: 0, z: 0 }
    }
    // A new thing to fetch now and then, not every step; the one it's after, while it's still there.
    let goal = n.goal ? this.props.get(n.goal) : undefined
    if (goal && (goal.gone || goal.held || goal.speed > 2)) goal = undefined
    if (n.fetchCd <= 0 && (!goal || this.time - n.goalAt > 1.5)) {
      goal = this.fetchable(n, dist) ?? undefined
      n.goalAt = this.time
    }
    n.goal = goal?.id ?? null
    if (!goal) return dist > near - 0.35 ? this.steer(n, f.pos, speed, near - 0.4) : { x: 0, z: 0 }
    const t = goal.body.translation()
    const gd = Math.hypot(t.x - n.pos.x, t.z - n.pos.z)
    if (gd < n.r + Math.max(goal.spec.size.x, goal.spec.size.z) / 2 + 0.4) {
      this.pickUp(n, goal)
      return { x: 0, z: 0 }
    }
    const want = this.steer(n, { x: t.x, y: t.y - goal.spec.size.y / 2, z: t.z }, speed, 0)
    if (want.x || want.z) n.facing = flat(want.x, want.z)
    return want
  }

  // Picked up: held over its head, out of everyone's way.
  private pickUp(n: Npc, goal: Prop) {
    n.holding = goal.id
    n.goal = null
    goal.held = true
    goal.heldBy = n.id
    goal.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true)
    goal.collider.setSensor(true)
    n.state = 'recover'
    n.t = 0.35
    n.strikeCd = Math.max(n.strikeCd, 0.5)
    n.liftedAt = this.time
    n.path = null
    this.out.push({ t: 'se', name: 'Equip1', pitch: 0.8 })
  }

  // The nearest loose thing a Hand can lift and walk to: the shortest walk, not much further than
  // Fish himself is.
  private fetchable(n: Npc, fishDist: number): Prop | null {
    const near: { p: Prop; d: number }[] = []
    for (const p of this.props.values()) {
      if (p.gone || p.held || !p.known || p.bolted || !p.spec.liftable || !p.body.isDynamic()) continue
      if (this.writeOff?.prop === p.id || p.speed > 2) continue // Nothing in flight: it can't catch.
      const t = p.body.translation()
      if (t.y > n.pos.y + 1.2 || t.y < n.pos.y - 0.6) continue
      const d = Math.hypot(t.x - n.pos.x, t.z - n.pos.z)
      if (d <= 7 && d <= fishDist + 2.5) near.push({ p, d })
    }
    near.sort((a, b) => a.d - b.d)
    const nav = this.navigation()
    const blocked = this.navBlocked(nav)
    let best: Prop | null = null,
      bestLen = Infinity
    for (const { p, d } of near.slice(0, 4)) {
      if (d >= bestLen) break
      const t = p.body.translation()
      const at = { x: t.x, y: t.y - p.spec.size.y / 2, z: t.z }
      const len = straight(nav, n.pos, at, blocked) ? d : (() => {
        const path = findPath(nav, n.pos, at, blocked, 2500)
        const end = path?.points[path.points.length - 1]
        return path && end && Math.hypot(end.x - at.x, end.z - at.z) < 0.9 ? path.length : Infinity
      })()
      if (len <= 8 && len <= fishDist + 3 && len < bestLen) {
        best = p
        bestLen = len
      }
    }
    return best
  }

  // What Hands carry goes with them.
  private carryForNpcs() {
    for (const n of this.npcs.values()) {
      if (!n.holding) continue
      const p = this.props.get(n.holding)
      if (!p || p.gone || p.heldBy !== n.id) {
        n.holding = null
        continue
      }
      p.body.setNextKinematicTranslation({ x: n.pos.x, y: n.pos.y + 2 * n.half + p.spec.size.y / 2 + 0.08, z: n.pos.z })
      p.body.setNextKinematicRotation(IDENT)
    }
  }

  // A Hand lets go of what it holds: dropped where it is, or thrown.
  private letGo(n: Npc, vel?: V3, at?: V3) {
    const p = n.holding ? this.props.get(n.holding) : undefined
    n.holding = null
    if (!p || p.gone || p.heldBy !== n.id) return
    p.held = false
    p.heldBy = undefined
    const t = p.body.translation()
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
    p.collider.setSensor(false)
    p.body.setTranslation(at ?? { x: t.x, y: t.y, z: t.z }, true)
    p.body.setRotation(IDENT, true)
    p.body.setLinvel(vel ?? { x: 0, y: 0, z: 0 }, true)
    p.struck[n.id] = this.time + 0.6 // It doesn't hit the Hand that threw it.
  }

  private flingFrom(n: Npc, p: Prop, dir: { x: number; z: number }): V3 {
    const reach = n.r + Math.max(p.spec.size.x, p.spec.size.z) / 2 + 0.15
    return { x: n.pos.x + dir.x * reach, y: n.pos.y + Math.max(1.1, 2 * n.half), z: n.pos.z + dir.z * reach }
  }

  // How a Hand would throw what it holds: up a little, then down onto where Fish will be if he
  // keeps going the way he is. It leads him by half his step, so walking on in a straight line
  // isn't safe, and turning is.
  private flingPlan(n: Npc): { dir: { x: number; z: number }; vel: V3; start: V3; p: Prop } | null {
    const f = this.fish
    const p = n.holding ? this.props.get(n.holding) : undefined
    if (!p) return null
    const vy = 3.2
    // How he's really moving (pushing at a wall isn't walking).
    const v = { x: (f.pos.x - this.prev.fish.x) / DT, z: (f.pos.z - this.prev.fish.z) / DT }
    let aim = { x: f.pos.x, z: f.pos.z },
      dir = flat(aim.x - n.pos.x, aim.z - n.pos.z),
      start = this.flingFrom(n, p, dir),
      t = 0.5
    for (let i = 0; i < 2; i++) {
      const drop = start.y - (f.pos.y + 0.6)
      t = (vy + Math.sqrt(vy * vy + 2 * -WORLD_G * Math.max(0, drop))) / -WORLD_G
      aim = { x: f.pos.x + v.x * (t + 0.85) * 0.5, z: f.pos.z + v.z * (t + 0.85) * 0.5 }
      dir = flat(aim.x - n.pos.x, aim.z - n.pos.z)
      start = this.flingFrom(n, p, dir)
    }
    const h = Math.min(15, Math.max(1, Math.hypot(aim.x - start.x, aim.z - start.z)) / t)
    return { dir, vel: { x: dir.x * h, y: vy, z: dir.z * h }, start, p }
  }

  // Somebody other than this foe standing close to the line from a to b.
  private bystanderNear(n: Npc, a: V3, b: V3): boolean {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const l2 = dx * dx + dz * dz || 1
    for (const o of this.npcs.values()) {
      if (o === n || o.state === 'gone' || o.kind === 'soul') continue
      const k = clamp(((o.pos.x - a.x) * dx + (o.pos.z - a.z) * dz) / l2, 0, 1)
      if (Math.hypot(a.x + dx * k - o.pos.x, a.z + dz * k - o.pos.z) < o.r + 0.6) return true
    }
    return false
  }

  // Would a throw now get to Fish, or land on somebody in the way?
  private clearShot(n: Npc): boolean {
    if (n.shotAt > this.time - 0.15) return n.shotClear
    n.shotAt = this.time
    n.shotClear = this.clearShotNow(n)
    return n.shotClear
  }
  private clearShotNow(n: Npc): boolean {
    const plan = this.flingPlan(n)
    if (!plan) return false
    const aim = this.predict(plan.start, plan.vel, plan.p, n.collider)
    if (aim.end === 'npc') return false
    // The thing itself is wider than the probe: keep the whole arc clear of anybody.
    const half = Math.max(plan.p.spec.size.x, plan.p.spec.size.z) / 2,
      tall = plan.p.spec.size.y / 2
    for (const o of this.npcs.values()) {
      if (o === n || o.state === 'gone' || o.kind === 'soul') continue
      for (const q of aim.points)
        if (Math.hypot(q.x - o.pos.x, q.z - o.pos.z) < o.r + half + 0.2 && q.y - tall < o.pos.y + 2 * o.half + 0.2 && q.y + tall > o.pos.y - 0.2) return false
    }
    return true
  }

  private flingPreview(n: Npc): Aim | null {
    const m = n.move!
    const p = m.prop ? this.props.get(m.prop) : undefined
    if (!p || p.gone || p.heldBy !== n.id) return null
    return this.predict(this.flingFrom(n, p, m.dir!), m.vel!, p, n.collider)
  }

  // Poison takes a little of Fish's HP every so often, never the last of it.
  private poisonTick() {
    const f = this.fish
    if (f.poison <= 0) return
    f.poison -= DT
    f.poisonTick += DT
    if (f.poisonTick >= POISON.every && f.hp > 1) {
      f.poisonTick = 0
      const dmg = Math.min(f.hp - 1, Math.max(1, Math.round(this.stats.hp * POISON.share)))
      f.hp -= dmg
      this.out.push({ t: 'pop', at: up(f.pos, 1.3), text: `${dmg}`, tone: 'poison' })
    }
    if (f.poison <= 0) {
      f.poison = 0
      this.out.push({ t: 'pop', at: up(f.pos, 1.5), text: 'poison wore off', tone: 'info' })
    }
  }

  // Is there anything to restore?
  private rested(): boolean {
    const f = this.fish
    return f.hp >= this.stats.hp && f.mp >= this.stats.mp && f.poison <= 0
  }

  // His own bed, on the way to work: the commute's one place to recover, so a fall isn't the
  // quickest way to feel better. Not with a fight on.
  private lieDown() {
    if (this.fighting) return this.lines([fishSays('Not now.')])
    if (this.rested()) return this.lines([fishSays('Bed status: mine. Made, mostly.'), fishSays('Not tired. Yet.')])
    this.rest()
    this.lines([them('*Fish lies down on top of the covers. Just for a minute.*'), fishSays('...'), fishSays('Okay. Better.')])
  }

  // At his desk: HP and MP come back.
  private rest() {
    const f = this.fish
    const st = this.stats
    if (this.rested()) return
    f.hp = st.hp
    f.mp = st.mp
    f.poison = 0
    this.out.push({ t: 'se', name: 'Recovery' }, { t: 'pop', at: up(f.pos, 1.5), text: 'rested · HP and MP restored', tone: 'heal' })
  }

  // A loose thing between the Uhh and Fish: it will knock it at him.
  private findStrike(n: Npc): Prop | null {
    const f = this.fish
    const df = { x: f.pos.x - n.pos.x, z: f.pos.z - n.pos.z }
    const fd = Math.hypot(df.x, df.z)
    if (fd > 8 || f.pos.y > n.pos.y + 2) return null
    let best: Prop | null = null,
      bestD = Infinity
    for (const p of this.props.values()) {
      if (p.gone || p.held || !p.known || p.bolted || !p.body.isDynamic()) continue
      const t = p.body.translation()
      const dp = { x: t.x - n.pos.x, z: t.z - n.pos.z }
      const pd = Math.hypot(dp.x, dp.z)
      if (pd > 1.5 || pd > fd - 0.8 || t.y > n.pos.y + 1.2) continue
      if ((dp.x * df.x + dp.z * df.z) / (pd * fd) < 0.88) continue
      if (pd < bestD) {
        best = p
        bestD = pd
      }
    }
    return best
  }

  private startMove(n: Npc, kind: Move['kind'], prop?: Prop) {
    n.state = 'windup'
    const f = this.fish
    if (kind === 'glare') {
      // Locked in at the start: a strip from the Eye toward Fish, as far as the first solid thing
      // that isn't a person. He can step out of it, or put something in it.
      const dir = flat(f.pos.x - n.pos.x, f.pos.z - n.pos.z)
      const len = this.glareReach(n, dir)
      n.move = { kind, t: 0, dur: 0.95, at: { x: n.pos.x + (dir.x * len) / 2, z: n.pos.z + (dir.z * len) / 2 }, r: 0.32, dir, len }
      return
    }
    if (kind === 'relist') {
      n.move = { kind, t: 0, dur: 2.4, at: { x: n.pos.x, z: n.pos.z }, r: 0 }
      this.out.push({ t: 'pop', at: up(this.head(n), 0.2), text: inventoryLines.relisting, tone: 'hurt' }, { t: 'se', name: 'Book1', pitch: 0.7 })
      return
    }
    if (kind === 'charge') {
      // Rocks back, the strip it will run marked on the floor, aimed where Fish stood.
      const dir = flat(f.pos.x - n.pos.x, f.pos.z - n.pos.z)
      const len = this.chargeReach(n, dir)
      n.move = { kind, t: 0, dur: 0.9, at: { x: n.pos.x + (dir.x * len) / 2, z: n.pos.z + (dir.z * len) / 2 }, r: 0.4, dir, len }
      return
    }
    if (kind === 'fling') {
      const plan = this.flingPlan(n)!
      n.move = { kind, t: 0, dur: 0.85, at: { x: n.pos.x, z: n.pos.z }, r: 0, prop: n.holding!, dir: plan.dir, vel: plan.vel }
      return
    }
    if (kind === 'venom') {
      const reach = 0.95
      n.move = { kind, t: 0, dur: 0.85, at: { x: n.pos.x + n.facing.x * reach, z: n.pos.z + n.facing.z * reach }, r: 0.85 }
      return
    }
    if (kind === 'strike' && prop) {
      const t = prop.body.translation()
      const dir = flat(this.fish.pos.x - t.x, this.fish.pos.z - t.z)
      n.move = { kind, t: 0, dur: 0.8, at: { x: t.x, z: t.z }, r: 0.5, prop: prop.id, dir }
      return
    }
    const big = n.r > 0.4
    const reach = (kind === 'review' ? 1.05 : 1.1) * (big ? 1 : 0.8)
    n.move = {
      kind,
      t: 0,
      dur: kind === 'review' ? 0.8 : 0.95,
      at: { x: n.pos.x + n.facing.x * reach, z: n.pos.z + n.facing.z * reach },
      r: (kind === 'review' ? 0.8 : 1.2) * (big ? 1 : 0.8),
    }
  }

  // The marked area is where the blow lands, even if Fish has moved.
  private resolve(n: Npc, m: Move) {
    const f = this.fish
    const s = foes[n.foe]
    if (m.kind === 'glare') return this.glare(n, m)
    if (m.kind === 'clockin') return this.clockIn(n)
    if (m.kind === 'relist') {
      n.strikeCd = 7
      const k = ITEMS.find((i) => !this.standing().includes(i))
      if (!k) return
      this.relist(k)
      this.out.push({ t: 'shake', s: 2 }, { t: 'pop', at: up(this.head(n), 0.5), text: inventoryLines.relisted(k), tone: 'hurt' })
      return
    }
    if (m.kind === 'charge') {
      n.dash = { dir: m.dir!, left: m.len!, hit: false }
      n.strikeCd = 1.6 + this.roll()
      this.out.push({ t: 'se', name: 'Attack3', pitch: 0.6 })
      return
    }
    if (m.kind === 'fling') {
      const p = m.prop ? this.props.get(m.prop) : undefined
      n.strikeCd = 1.4
      n.fetchCd = 0.8
      if (!p || p.gone || p.heldBy !== n.id) return
      this.letGo(n, m.vel, this.flingFrom(n, p, m.dir!))
      p.safeFromFish = 0
      if (!p.spec.standee) p.body.setAngvel({ x: m.dir!.z * 7, y: 0, z: -m.dir!.x * 7 }, true)
      this.out.push({ t: 'se', name: 'Attack3', pitch: 0.8 })
      return
    }
    if (m.kind === 'venom') {
      this.out.push({ t: 'se', name: 'Push', pitch: 0.7 })
      const inArea = Math.hypot(f.pos.x - m.at.x, f.pos.z - m.at.z) < m.r + FISH_R * 0.5 && f.pos.y < n.pos.y + 0.9
      if (!inArea) return
      this.hurtFish(this.vary(s.atk * 3 - this.stats.def * 2), flat(f.pos.x - n.pos.x, f.pos.z - n.pos.z), 3)
      if (f.hp > 0 && f.brace <= this.time) {
        f.poison = POISON.seconds
        f.poisonTick = 0
        this.out.push({ t: 'pop', at: up(f.pos, 1.7), text: 'poisoned', tone: 'poison' })
      }
      return
    }
    if (m.kind === 'strike') {
      const p = m.prop ? this.props.get(m.prop) : undefined
      n.strikeCd = 3
      if (!p || p.gone || p.held || !p.body.isDynamic()) return
      p.body.applyImpulse({ x: m.dir!.x * HIT_J * 1.1, y: HIT_J * HIT_LIFT, z: m.dir!.z * HIT_J * 1.1 }, true)
      p.safeFromFish = 0
      this.out.push({ t: 'se', name: 'Blow1' })
      return
    }
    const slam = m.kind === 'bodyslam'
    this.out.push({ t: 'se', name: slam ? 'Blow1' : 'Attack3' }, { t: 'shake', s: slam ? 3 : 1 })
    // Anything loose in the area gets shoved away.
    for (const p of this.props.values()) {
      if (p.gone || p.held || !p.body.isDynamic()) continue
      const t = p.body.translation()
      if (Math.hypot(t.x - m.at.x, t.z - m.at.z) > m.r + 0.2 || t.y > n.pos.y + 1.5) continue
      const d = flat(t.x - n.pos.x, t.z - n.pos.z)
      const k = p.spec.mass * (slam ? 5.5 : 3)
      p.body.applyImpulse({ x: d.x * k, y: p.spec.mass * 2, z: d.z * k }, true)
    }
    const hitFish = Math.hypot(f.pos.x - m.at.x, f.pos.z - m.at.z) < m.r + FISH_R * 0.5 && f.pos.y < n.pos.y + 0.9
    if (!hitFish) return
    const raw = s.atk * 4 - this.stats.def * 2
    const d = flat(f.pos.x - n.pos.x, f.pos.z - n.pos.z)
    this.hurtFish(this.vary(raw * (slam ? 1.3 : 1)), d, slam ? 7.5 : 4.5)
    if (slam && f.hp > 0) {
      if (f.held) {
        // The bodyslam knocks it out of his hands.
        const p = this.props.get(f.held)!
        this.release(p, { x: f.pos.x, y: f.pos.y + 2 * FISH_HALF + p.spec.size.y / 2 + 0.06, z: f.pos.z })
        p.body.setLinvel({ x: d.x * 2, y: 2, z: d.z * 2 }, true)
        p.safeFromFish = this.time + 1
      }
      if (this.roll() < 0.5) {
        f.stun = 0.5
        this.out.push({ t: 'pop', at: up(f.pos, 1.6), text: 'lost balance', tone: 'info' })
      }
    }
  }

  // How far a glare goes: to the first solid thing that isn't a person.
  private glareReach(n: Npc, dir: { x: number; z: number }): number {
    const from = up(n.pos, GLARE_Y)
    const max = profiles.eye.radius + 0.5
    const hit = this.world.castShape(from, IDENT, { x: dir.x, y: 0, z: dir.z }, new RAPIER.Ball(GLARE_R), 0, max, true, EXCLUDE_SENSORS, undefined, n.collider, undefined, (c) => {
      const o = this.owners.get(c.handle)
      return o?.type !== 'fish' && o?.type !== 'npc'
    })
    return hit ? Math.max(0.6, hit.time_of_impact) : max
  }

  // The glare lands on the first thing in its strip: Fish, someone else, or something in the way,
  // which takes it instead and, if it can, catches fire. A thing Fish holds up in front of him
  // is a shield.
  private glare(n: Npc, m: Move) {
    const f = this.fish
    const s = foes[n.foe]
    const dir = m.dir!
    n.strikeCd = 1.5 + this.roll() * 1.2
    const from = up(n.pos, GLARE_Y)
    this.out.push({ t: 'se', name: 'Equip1', pitch: 0.55 }, { t: 'shake', s: 1 })
    const hit = this.world.castShape(from, IDENT, { x: dir.x, y: 0, z: dir.z }, new RAPIER.Ball(GLARE_R), 0, m.len! + 0.2, true, EXCLUDE_SENSORS, undefined, n.collider)
    const o = hit ? this.owners.get(hit.collider.handle) : undefined
    const at = hit ? { x: from.x + dir.x * hit.time_of_impact, y: from.y, z: from.z + dir.z * hit.time_of_impact } : null
    const dmg = this.vary(s.mat * 4 - this.stats.mdf * 2)
    if (o?.type === 'fish') {
      const held = f.held ? this.props.get(f.held) : undefined
      if (held && f.facing.x * -dir.x + f.facing.z * -dir.z > 0.35) {
        this.out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: this.top(held), text: 'blocked', tone: 'info' })
        if (held.spec.flammable && !held.burning) {
          held.burning = 8
          this.out.push({ t: 'pop', at: up(this.top(held), 0.3), text: 'scorched', tone: 'fire' })
        }
        return
      }
      this.hurtFish(dmg, dir, 3)
      return
    }
    if (o?.type === 'npc') {
      const other = this.npcs.get(o.id)
      if (other && other.state !== 'gone') this.strikeNpc(other, 'fire', dmg)
      return
    }
    if (o?.type === 'prop' && at) {
      const p = this.props.get(o.id)!
      if (p.body.isDynamic()) p.body.applyImpulse({ x: dir.x * 2 * p.spec.mass, y: p.spec.mass, z: dir.z * 2 * p.spec.mass }, true)
      if (p.known && p.spec.flammable && !p.burning) {
        p.burning = 8
        this.out.push({ t: 'pop', at: this.top(p), text: 'scorched', tone: 'fire' })
      } else this.out.push({ t: 'pop', at: this.top(p), text: 'blocked', tone: 'info' })
      return
    }
    const end = at ?? { x: from.x + dir.x * m.len!, y: from.y, z: from.z + dir.z * m.len! }
    this.out.push({ t: 'pop', at: end, text: '*zzt*', tone: 'fire' })
  }

  private hurtNpc(n: Npc, raw: number, how: 'review' | 'impact' | 'fire', burn = false, tp = 5) {
    if (n.state === 'gone') return
    if (n.foe === 'listing' && this.standing().length) {
      // Its items stand for it: a blow does it no harm, but it does break off a relisting.
      n.hurtAt = this.time
      const relisting = n.state === 'windup' && n.move?.kind === 'relist'
      n.state = 'stagger'
      n.t = 0.6
      n.move = null
      n.strikeCd = Math.max(n.strikeCd, relisting ? 3 : 1)
      this.out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: this.head(n), text: relisting ? 'interrupted' : inventoryLines.listed, tone: 'info' })
      return
    }
    if (n.foe === 'terminal') {
      // A blow breaks off a clocking-in. While the chair is at the desk, somebody is present,
      // and nothing done to the terminal counts.
      n.hurtAt = this.time
      if (n.state === 'windup' && n.move?.kind === 'clockin') {
        n.state = 'stagger'
        n.t = 0.6
        n.move = null
        n.fetchCd = 4
        this.out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: up(this.head(n), 0.3), text: 'interrupted', tone: 'info' })
      }
      if (this.lunchChairAtDesk()) {
        this.out.push({ t: 'se', name: 'Knock' }, { t: 'pop', at: this.head(n), text: attendanceLines.present, tone: 'info' })
        return
      }
    }
    // Caught before it noticed him: half again as hard.
    const unaware = this.fights(n) && !n.hostile
    if (unaware) raw = Math.round(raw * 1.5)
    if (!n.hostile) this.notice(n, true)
    if (unaware) this.out.push({ t: 'pop', at: up(this.head(n), 0.35), text: 'off guard', tone: 'info' })
    n.hurtAt = this.time
    if (n.holding) this.letGo(n) // A Hand that's hit drops what it's holding.
    const dmg = n.defDown > this.time ? Math.round(raw * 1.5) : raw
    n.hp = Math.max(0, n.hp - dmg)
    this.fish.tp = Math.min(100, this.fish.tp + tp)
    const sound = how === 'review' ? 'review-hit' : how === 'fire' ? 'Crash' : 'Damage4'
    this.out.push({ t: 'se', name: sound }, { t: 'pop', at: this.head(n), text: `${dmg}`, tone: how === 'fire' || burn ? 'fire' : 'hurt' })
    if (how === 'review') this.out.push({ t: 'review' })
    if (burn && this.roll() < 0.5) n.burning = 3
    if (n.hp <= 0) return this.defeat(n)
    // A solid hit from something thrown breaks a wind-up. Fish's own blows don't.
    if (how === 'impact' && dmg >= 60 && n.state === 'windup' && n.move?.kind !== 'strike' && n.move?.kind !== 'fling') {
      n.state = 'stagger'
      n.t = 0.6
      n.move = null
      this.out.push({ t: 'pop', at: up(this.head(n), 0.3), text: 'interrupted', tone: 'info' })
    }
  }

  private defeat(n: Npc) {
    if (n.foe === 'listing') return this.amend(n)
    if (n.foe === 'terminal') return this.correct(n)
    if (this.isInventory(n)) return this.strikeOff(n)
    const s = foes[n.foe]
    if (n.holding) this.letGo(n)
    n.state = 'gone'
    this.setHostile(n, false)
    n.move = null
    n.collider.setEnabled(false)
    this.record(n.id)
    this.out.push({ t: 'se', name: 'Collapse1' }, { t: 'me', name: 'Papal Hub', seconds: 3 }, { t: 'impact', power: 4 }, { t: 'shake', s: 4 }, { t: 'fx', fx: { kind: 'down', at: up(n.pos, n.half) } })
    if (this.fights(n)) {
      // The Uhh always leaves its Form; Eyes and Hands, more often than not.
      const drops = !!s.drop && (n.foe === 'uhh' || this.roll() < 0.6)
      if (drops) this.pickups.push({ id: `${n.id}-form`, form: s.drop!, at: { x: n.pos.x, y: n.pos.y + 0.45, z: n.pos.z }, taken: false })
      this.lines([them(`${n.place.name} accounted for.`), them(`${s.exp} EXP received.`), ...(drops ? [them('It dropped a Form.')] : [])])
      return this.gainExp(s.exp)
    }
    // People who lose a fight here are reclassified. Most plants used to be someone.
    this.addProp(`${n.id}:plant`, 'plant', { x: n.pos.x, y: n.pos.y, z: n.pos.z }, true, false, undefined, n.id)
    this.lines([them(`${n.place.name} is classified as "plant".`), them(`${s.exp} EXP received.`)])
    this.gainExp(s.exp)
  }

  // EXP, and the levels it brings: HP and MP back to full, and a skill at some levels.
  private gainExp(exp: number) {
    const f = this.fish
    const was = levelOf(f.exp)
    f.exp += exp
    if (levelOf(f.exp) <= was) return
    // Mid-fight, the level-up waits for the fight to end, so it neither stops the fight with a
    // box of lines nor refills him halfway through it.
    this.levelFrom = Math.min(this.levelFrom ?? was, was)
    if (!this.fighting) this.levelUp()
  }

  // Announce the levels gained since levelFrom: refill, stamp, and say what he learned.
  private levelUp() {
    const was = this.levelFrom
    this.levelFrom = null
    const f = this.fish
    const now = levelOf(f.exp)
    if (was === null || now <= was) return
    const st = this.stats
    f.hp = st.hp
    f.mp = st.mp
    this.out.push({ t: 'se', name: 'Item3', pitch: 1.2 }, { t: 'pop', at: up(f.pos, 1.9), text: `LEVEL UP · Lv ${now}`, tone: 'ledger' }, { t: 'filed', stamp: `LEVEL ${now}` })
    const learned: Line[] = []
    for (let l = was + 1; l <= now; l++) if (LEARNED[l]) learned.push(them(LEARNED[l].line))
    this.lines([them(`Fishbusinessman is now level ${now}.`), them(`HP ${st.hp} · MP ${st.mp}. Both restored.`), ...learned])
  }

  private hurtFish(raw: number, dir: { x: number; z: number }, knock: number) {
    const f = this.fish
    if (f.invuln > 0 || f.hp <= 0) return
    const braced = f.brace > this.time
    let dmg = f.defUntil > this.time ? Math.round(raw * 0.67) : raw
    if (braced) dmg = Math.round(dmg * 0.5)
    f.hp = Math.max(0, f.hp - dmg)
    f.tp = Math.min(100, f.tp + Math.floor((50 * dmg) / this.stats.hp) + (braced ? 10 : 0))
    f.invuln = 0.5
    if (!braced) {
      f.knock = { x: dir.x * knock, z: dir.z * knock, t: 0.18 }
      f.vy = Math.max(f.vy, 3.5)
    } else this.out.push({ t: 'pop', at: up(f.pos, 1.7), text: 'held his ground', tone: 'ledger' }, { t: 'fx', fx: { kind: 'braced', at: { ...f.pos, y: f.shadowY } } })
    this.out.push({ t: 'se', name: 'Damage4' }, { t: 'shake', s: 4 }, { t: 'impact', power: 2 }, { t: 'pop', at: up(f.pos, 1.3), text: `${dmg}`, tone: 'hurt' })
    if (f.hp <= 0) {
      this.fallen = true
      if (f.held) this.release(this.props.get(f.held)!, up(f.pos, 1.4))
      f.poison = 0
      for (const n of this.npcs.values()) {
        if (n.holding) this.letGo(n)
        if (n.hostile) {
          this.setHostile(n, false)
          Object.assign(n, { state: 'idle', move: null, hp: n.maxHp })
        }
      }
      this.out.push({ t: 'se', name: 'Collapse1' }, { t: 'say', line: them('Fishbusinessman has fallen!') }, { t: 'fall' })
    }
  }

  // The first good look Fish gets at Guy, up close, wherever: he can't help himself (outToLunch.ts).
  private seeGuy() {
    const f = this.fish,
      guy = this.npcs.get(outToLunch.guy)
    const c = this.book.cases['out-to-lunch']
    if (!guy || c.seenGuy || !f.grounded || guy.state === 'gone' || guy.hostile || guy.walking) return
    if (Math.hypot(guy.pos.x - f.pos.x, guy.pos.z - f.pos.z) > SIGHTING_RANGE || Math.abs(guy.pos.y - f.pos.y) > 1) return
    const lines = guySighting(c)
    if (!lines) return
    guy.facing = flat(f.pos.x - guy.pos.x, f.pos.z - guy.pos.z)
    this.out.push({ t: 'case' })
    this.lines(lines)
  }

  // Fish thinks out loud the first time he stands somewhere that matters.
  private hints() {
    const f = this.fish
    if (!f.grounded) return
    for (const h of this.room.hints) {
      if (this.hinted.has(h.id) || !inside(h.feet, f.pos)) continue
      this.hinted.add(h.id)
      this.lines(h.lines)
    }
  }

  // --- Pickups ---------------------------------------------------------------------------------
  private collectPickups() {
    const f = this.fish
    for (const p of this.pickups) {
      if (p.taken) continue
      if (Math.hypot(p.at.x - f.pos.x, p.at.z - f.pos.z) > 0.6 || Math.abs(p.at.y - (f.pos.y + FISH_HALF)) > 0.9) continue
      p.taken = true
      this.forms[p.form]++
      this.out.push({ t: 'se', name: 'Item3' })
      this.lines(p.id === 'shelf-form' ? setLines.shelfForm(p.form) : [them(`Got ${p.form} Form`)])
    }
  }

  // --- What Fish is facing ----------------------------------------------------------------------
  private pickTarget(): Target | null {
    const f = this.fish
    const c = up(f.pos, FISH_HALF)
    let best: Target | null = null,
      bestScore = Infinity
    const consider = (t: Target, b: Box, bias: number, tabletop = false) => {
      const px = clamp(c.x, b.min.x, b.max.x),
        py = clamp(c.y, b.min.y, b.max.y),
        pz = clamp(c.z, b.min.z, b.max.z)
      const dx = px - c.x,
        dz = pz - c.z
      const dh = Math.hypot(dx, dz)
      if (dh > FISH_R + 0.8 || Math.abs(py - c.y) > 0.95) return
      if (b.max.y <= f.pos.y + 0.08 && dh < FISH_R) return // What he is standing on.
      const dot = dh < 1e-3 ? 1 : (dx * f.facing.x + dz * f.facing.z) / dh
      if (dot < 0.3) return
      // Looking straight at a small reachable item on a table selects the item above its support.
      const score = dh - 0.5 * dot + bias - (tabletop ? 0.65 * Math.max(0, (dot - 0.85) / 0.15) : 0)
      if (score < bestScore) {
        bestScore = score
        best = t
      }
    }
    for (const p of this.props.values()) {
      if (p.gone || p.held || (this.inventory && p.id === WALL_LISTING)) continue // Off its wall and fighting.
      const b = this.propBox(p)
      consider({ kind: 'prop', id: p.id }, b, 0, !!p.spec.smallLooseItem && b.min.y > f.pos.y + 0.22)
    }
    for (const n of this.npcs.values()) if (n.state !== 'gone') consider({ kind: 'npc', id: n.id }, this.npcBox(n), -0.1)
    for (const { spot } of this.spots.values()) {
      const onCounter = spot.kind === 'fixture' && spot.box.min.y > f.pos.y + 0.22
      consider({ kind: 'spot', id: spot.id }, spot.box, 0.15, onCounter)
    }
    for (const pc of this.room.pieces) if (!pc.structural) consider({ kind: 'piece', id: pc.id }, pc, 0.25)
    if (best) return best
    // Voices answer from underfoot too.
    for (const s of this.spots.values()) if (inside({ min: { ...s.spot.box.min, y: -1 }, max: s.spot.box.max }, f.pos)) return { kind: 'spot', id: s.spot.id }
    return null
  }

  propBox(p: Prop): Box {
    const t = p.body.translation()
    const s = p.spec.size
    // Rotation-proof: a box that holds the object however it has landed.
    const q = p.body.rotation()
    const tumbled = !p.spec.standee && !upright(q)
    const r = tumbled ? Math.max(s.x, s.y, s.z) / 2 : 0
    const rotatedBox = p.spec.shape === 'box' && !p.spec.standee
    const cos = rotatedBox ? Math.abs(1 - 2 * (q.y * q.y + q.z * q.z)) : 1
    const sin = rotatedBox ? Math.abs(2 * (q.x * q.z + q.w * q.y)) : 0
    const hx = r || (cos * s.x + sin * s.z) / 2,
      hy = r || s.y / 2,
      hz = r || (sin * s.x + cos * s.z) / 2
    return { min: { x: t.x - hx, y: t.y - hy, z: t.z - hz }, max: { x: t.x + hx, y: t.y + hy, z: t.z + hz } }
  }

  npcBox(n: Npc): Box {
    const e = n.pos
    return { min: { x: e.x - n.r, y: e.y, z: e.z - n.r }, max: { x: e.x + n.r, y: e.y + 2 * n.half, z: e.z + n.r } }
  }
  private targetCollider(): RAPIER.Collider | null {
    const t = this.target
    if (!t || t.kind === 'spot') return null
    if (t.kind === 'prop') return this.props.get(t.id)?.collider ?? null
    if (t.kind === 'npc') {
      const n = this.npcs.get(t.id)!
      return n.state === 'gone' ? null : n.collider
    }
    return this.pieceColliders.get(t.id) ?? null
  }

  targetBox(): Box | null {
    const t = this.target
    if (!t) return null
    if (t.kind === 'prop') return this.propBox(this.props.get(t.id)!)
    if (t.kind === 'npc') return this.npcBox(this.npcs.get(t.id)!)
    if (t.kind === 'spot') return this.spots.get(t.id)!.spot.box
    return this.piece(t.id)!
  }

  // --- Previews ------------------------------------------------------------------------------------
  // Where a throw or strike would carry something, up to whatever it meets first.
  private computeAim(): Aim | null {
    const f = this.fish
    if (f.held) {
      const p = this.props.get(f.held)!
      return this.predict(this.throwStart(p), this.throwVel(p), p, this.fishCollider)
    }
    const t = this.target
    if (t?.kind !== 'prop') return null
    const p = this.props.get(t.id)!
    if (!p.known || p.bolted || !p.body.isDynamic()) return null
    return this.predict(p.body.translation(), this.hitVel(p, f.facing), p, this.fishCollider)
  }

  private strikePreview(m: Move): Aim | null {
    const p = m.prop ? this.props.get(m.prop) : undefined
    if (!p || p.gone || p.held) return null
    const striker = [...this.npcs.values()].find((n) => n.move === m)
    return this.predict(p.body.translation(), this.hitVel(p, m.dir!, HIT_J * 1.1), p, striker?.collider ?? this.fishCollider)
  }

  private predict(start: V3, vel: V3, p: Prop, thrower: RAPIER.Collider): Aim {
    const step = 1 / 30
    const ball = new RAPIER.Ball(Math.min(p.spec.size.x, p.spec.size.y, p.spec.size.z) * 0.45)
    const points: V3[] = [{ x: start.x, y: start.y, z: start.z }]
    let pos = { ...points[0] },
      v = { ...vel }
    for (let i = 0; i < 45; i++) {
      const next = { x: pos.x + v.x * step, y: pos.y + v.y * step + 0.5 * WORLD_G * step * step, z: pos.z + v.z * step }
      const seg = { x: next.x - pos.x, y: next.y - pos.y, z: next.z - pos.z }
      const hit = this.world.castShape(pos, IDENT, seg, ball, 0, 1, false, EXCLUDE_SENSORS, undefined, p.collider, undefined, (c) => c.handle !== thrower.handle)
      if (hit) {
        const k = hit.time_of_impact
        points.push({ x: pos.x + seg.x * k, y: pos.y + seg.y * k, z: pos.z + seg.z * k })
        const o = this.owners.get(hit.collider.handle)
        return { points, end: o ? o.type : null }
      }
      points.push(next)
      pos = next
      v = { x: v.x, y: v.y + WORLD_G * step, z: v.z }
    }
    return { points, end: null }
  }

  // --- Readouts -----------------------------------------------------------------------------------
  // What each button will do right now. null: nothing useful.
  verbs(): { use: string | null; hit: string; account: string; jump: string } {
    return { ...this.handVerbs(), jump: 'Jump' }
  }
  private handVerbs(): { use: string | null; hit: string; account: string } {
    if (this.stirHold) return { use: this.stirHold.gripped ? null : 'Catch him', hit: '—', account: '—' }
    const f = this.fish
    const t = this.target
    const name = this.targetName(true)
    if (f.held) {
      const held = this.props.get(f.held)!.spec.name.toLowerCase()
      const onto = t?.kind === 'piece' ? `Put on ${this.piece(t.id)!.name.toLowerCase()}` : 'Put down'
      return { use: onto, hit: `Throw ${held}`, account: t ? `Account ${name}` : 'Account self' }
    }
    if (!t) return { use: null, hit: 'Hit', account: 'Account self' }
    if (t.kind === 'prop') {
      const p = this.props.get(t.id)!
      if (!p.known) return { use: 'Account it', hit: 'Hit', account: 'Account it' }
      const caseUse = p.id === outToLunch.chair && !this.lunchChairAtDesk() ? null : useLabel(this.book, 'prop', p.id)
      const use = caseUse ?? (p.kind === 'printer' ? (this.printed.has(p.id) ? 'Print (empty)' : 'Print')
        : p.kind === 'vending' ? 'Buy Forms'
        : p.kind === 'table' ? `Examine ${name}` : p.bolted || !p.spec.liftable ? null : `Lift ${name}`)
      return { use, hit: p.bolted && p.kind === 'picture' ? `Knock ${name} loose` : `Hit ${name}`, account: `Account ${name}` }
    }
    if (t.kind === 'npc') {
      const n = this.npcs.get(t.id)!
      const record = this.book.cases.stir
      const account = t.id === STIR && record.heard && !record.filed ? 'Reread testimony' : `Account ${name}`
      return { use: n.hostile ? null : useLabel(this.book, 'npc', t.id) ?? 'Talk', hit: `Hit ${name}`, account }
    }
    if (t.kind === 'spot') {
      const s = this.spots.get(t.id)!
      const use = useLabel(this.book, 'spot', t.id) ?? (s.door ? 'Go through' : s.spot.kind === 'voice' ? 'Listen' : `Examine ${name}`)
      return { use, hit: `Hit ${name}`, account: `Account ${name}` }
    }
    const pc = this.piece(t.id)!
    if (this.chairFallback(t)) return { use: 'Pull up Guy’s chair', hit: `Hit ${name}`, account: `Account ${name}` }
    const use = useLabel(this.book, 'piece', pc.id) ?? (pc.use === 'print' ? (this.printed.has(pc.id) ? 'Print (empty)' : 'Print') : pc.use === 'rest' ? 'Lie down' : `Examine ${name}`)
    return { use, hit: `Hit ${name}`, account: `Account ${name}` }
  }

  targetName(lower = false): string {
    const t = this.target
    if (!t) return ''
    let n = '',
      proper = false
    if (t.kind === 'prop') {
      const p = this.props.get(t.id)!
      n = !p.known ? 'Something' : p.from ? 'Plant' : p.spec.name
    } else if (t.kind === 'npc') {
      const npc = this.npcs.get(t.id)!
      n = npc.place.name
      proper = npc.foe === 'uhh'
    } else if (t.kind === 'spot') {
      const s = this.spots.get(t.id)!
      n = s.door ? 'Door' : s.spot.name
    } else n = this.piece(t.id)!.name
    return lower && !proper ? n.toLowerCase() : n
  }

  describe(): string {
    const t = this.target
    if (!t) return this.fish.held ? `Holding ${this.props.get(this.fish.held)!.spec.name.toLowerCase()}` : ''
    if (t.kind === 'prop') {
      const p = this.props.get(t.id)!
      if (!p.known) return 'Something · not on record'
      if (p.kind === 'printer') return `Printer · ${this.printed.has(p.id) ? 'out of paper' : 'ready'}`
      if (p.kind === 'vending') return `Forms machine · ${this.book.balance}$ to spend`
      const bits = [p.from ? 'Plant (was a resident)' : p.spec.name, p.bolted ? 'bolted' : p.spec.liftable ? `loose · mass ${p.spec.mass}` : 'heavy']
      if (p.burning) bits.push('burning')
      return bits.join(' · ')
    }
    if (t.kind === 'npc') {
      const n = this.npcs.get(t.id)!
      if (n.hostile) return n.known ? `${n.place.name} · ${n.hp}/${n.maxHp} HP` : `${n.place.name} · not on record`
      return n.known ? `${n.place.name} · on record` : n.place.name
    }
    if (t.kind === 'spot') {
      const s = this.spots.get(t.id)!
      return `${s.spot.name}${s.door ? ' · door' : s.known ? ' · on record' : ''}`
    }
    const pc = this.piece(t.id)!
    if (pc.use === 'print') return `Printer · ${this.printed.has(pc.id) ? 'out of paper' : 'ready'}`
    if (pc.use === 'rest') return `${pc.name} · ${this.rested() ? 'made' : 'restores HP and MP'}`
    return `${pc.name} · fixed`
  }

  // The nearest person fighting Fish, for the readout in the corner.
  focusFoe(): Npc | null {
    let best: Npc | null = null,
      d = Infinity
    for (const n of this.npcs.values()) {
      if (!n.hostile || n.state === 'gone') continue
      const dd = Math.hypot(n.pos.x - this.fish.pos.x, n.pos.z - this.fish.pos.z)
      if (dd < d) {
        d = dd
        best = n
      }
    }
    return best
  }
  // Room 702's listing, as the fight's bar: its lines, struck through as Fish strikes them off.
  inventoryCard(): { text: string; struck: boolean }[] | null {
    if (!this.inventory) return null
    const standing = this.standing()
    return [...ITEMS.map((k) => ({ text: LINE_TEXT[k], struck: !standing.includes(k) })), { text: '1 PLANT, POTTED, ON THE PORCH', struck: false }]
  }

  intentOf(n: Npc): string {
    const thing = (id?: string | null) => this.props.get(id ?? '')?.spec.name.toLowerCase() ?? 'something'
    if (n.state === 'windup' && n.move) {
      const k = n.move.kind
      if (k === 'strike') return `Strike the ${thing(n.move.prop)} at Fish`
      if (k === 'fling') return `Throw the ${thing(n.move.prop)} at Fish`
      if (k === 'glare') return 'Glare at Fish'
      if (k === 'clockin') return 'Clock the chair in'
      if (k === 'charge') return 'Charge at Fish'
      if (k === 'relist') return `Relist ${LINE_TEXT[ITEMS.find((i) => !this.standing().includes(i)) ?? 'bed'].toLowerCase()}`
      if (k === 'venom') return 'Venom'
      return k === 'review' ? 'Review Fish' : 'Bodyslam Fish'
    }
    if (n.state === 'stagger') return 'Lost balance'
    if (n.state === 'recover') return n.holding ? `Lift the ${thing(n.holding)}` : 'Recovering'
    if (n.foe === 'terminal') return this.lunchChairAtDesk() ? 'Count the chair' : 'Look for the chair'
    if (n.foe === 'listing') return !this.standing().length ? 'Wait to be amended' : ITEMS.some((k) => !this.standing().includes(k)) ? 'Relist what was struck off' : 'Insist'
    if (n.holding) return `Carry the ${thing(n.holding)}`
    if (n.goal) return `Reach for the ${thing(n.goal)}`
    if (glares(n.foe)) return this.lineOfSight(n) ? 'Watch Fish' : 'Look for Fish'
    return 'Close in on Fish'
  }

  // --- Helpers -----------------------------------------------------------------------------------
  piece(id: string) {
    return this.room.pieces.find((p) => p.id === id)
  }
  private head(n: Npc): V3 {
    return up(n.pos, 2 * n.half + 0.2)
  }
  private top(p: Prop): V3 {
    const t = p.body.translation()
    return { x: t.x, y: t.y + p.spec.size.y / 2 + 0.2, z: t.z }
  }
  private lines(ls: Line[], speaker?: string) {
    for (const line of ls) this.out.push({ t: 'say', line: withSpeaker(line, speaker) })
  }
  groundBelow(from: V3, exclude: RAPIER.Collider): number {
    const hit = this.world.castRay(new RAPIER.Ray(from, { x: 0, y: -1, z: 0 }), 20, true, EXCLUDE_SENSORS, undefined, exclude)
    return hit ? from.y - hit.timeOfImpact : 0
  }
  private placeNpc(n: Npc, at: V3) {
    n.pos = { ...at }
    n.body.setTranslation(up(at, n.half + 0.01), true)
    n.body.setNextKinematicTranslation(up(at, n.half + 0.01))
  }
  private roll() {
    this.rng = (Math.imul(1664525, this.rng) + 1013904223) >>> 0
    return this.rng / 0x100000000
  }
  private vary(n: number) {
    return Math.max(0, Math.round(n * (0.8 + this.roll() * 0.4)))
  }

  // For tests and the console.
  npc(id: string) {
    return this.npcs.get(id)!
  }
  // Room 702's Inventory, settled as if fought: everything struck off, then the listing amended.
  debugSettleInventory() {
    if (!this.inventory) return
    for (const k of this.standing()) this.strikeOff(this.npcs.get(itemId(k))!)
    this.amend(this.npcs.get(LISTING)!)
  }
  debugAlert(id = 'uhh') {
    this.notice(this.npcs.get(id)!, true)
  }
  debugPlaceFish(at: V3) {
    this.fish.pos = { ...at }
    this.prev.fish = { ...at } // A jump, not a slide.
    this.fish.vy = 0
    this.fishBody.setTranslation(up(at, FISH_HALF + 0.01), true)
    this.fishBody.setNextKinematicTranslation(up(at, FISH_HALF + 0.01))
  }
  // For tests: Guy's desk settled as if fought.
  debugSettleAttendance() {
    const n = this.npcs.get(TERMINAL)
    if (n && this.attendance) this.correct(n)
  }
  debugPlaceProp(id: string, at: V3) {
    const p = this.props.get(id)!
    p.body.setTranslation(up(at, p.spec.size.y / 2 + 0.01), true)
    p.body.setRotation(IDENT, true)
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
  }
  debugPlaceNpc(id: string, at: V3) {
    this.placeNpc(this.npcs.get(id)!, at)
  }
}
