// Rooms for the 3D engine. A room is either authored by hand (the Uhh's house, with its
// shelf and cabinet) or converted from an original RPG Maker map (see maps.ts).
// Units are tiles: 1 unit = 48 px. x runs east, y up, z south toward the camera.
import { fishBase, say, type FormId, type Line } from '../commute/content.ts'
import type { FoeKind } from './foes.ts'

const { fish, them } = say

export type V3 = { x: number; y: number; z: number }
export type Box = { min: V3; max: V3 }
export type WaterSurface = { y: number; bottom?: number; rings: [number, number][][] }

export type Look = 'floor' | 'wall' | 'desk' | 'crt' | 'printer' | 'cabinet' | 'shelf' | 'bed' | 'none'

// Set pieces are fixed boxes. Everything Fish can stand on, examine or bang on.
export type Piece = Box & {
  id: string
  name: string
  look: Look
  account?: Line[]
  hit?: Line[]
  noise?: string
  bounce?: boolean // Landing on it springs Fish back up, and jumps from it go higher.
  use?: 'print' | 'rest' // rest: Fish's own bed, where HP and MP come back on the way to work.
  form?: FormId // What a printer prints.
  structural?: boolean // Floors and walls: not a target.
  // Walls, terraces and ramps that don't run along the grid (structural pieces only):
  yaw?: number // Degrees about the box's centre; positive turns its south face toward the east.
  hull?: number[] // A convex solid from these points (x, y, z, x, y, z, ...); min and max bound it.
}

export type PropKind = 'stool' | 'pouf' | 'bin' | 'picture' | 'bed' | 'tree' | 'lamp' | 'printer' | 'plant' | 'crate' | 'bucket'
  | 'chair' | 'swivelChair' | 'monitor' | 'laptop' | 'deskPrinter' | 'fileBox' | 'television' | 'trunk'
  | 'barStool' | 'armchair' | 'sideTable' | 'diningTable' | 'luggageCart' | 'linenCart' | 'laundryBin' | 'coatRack' | 'towels' | 'mug' | 'suitcase' | 'hatbox' | 'brimHat' | 'hotelTrunk' | 'channelTV'
  | 'poolPlant' | 'listing' | 'briefcase' | 'table' | 'vending'
export type PropSpec = {
  name: string
  mass: number
  shape: 'box' | 'cyl'
  size: V3 // Full size. For cylinders x is the diameter.
  liftable: boolean
  lockRotation?: boolean // A platform stays level while Fish pushes it.
  smallLooseItem?: boolean // Prefer this over its shelf or table when aimed at directly.
  soft?: boolean // Lands quietly, slows fast, does half damage.
  flammable: boolean
  metal?: boolean
  bounce?: boolean // A bed.
  standee?: string // Drawn as this upright sprite from public/commute/props.
  standeePx?: number // The standee's pixels to a tile: 48 for the original RPG Maker art.
  model?: string // Named mesh in the commute's shared painted prop set.
  seat?: { height: number; backDepth: number; backZ: number } // A seat with room above it and a separate back.
  account?: Line[]
}
export const propSpecs: Record<PropKind, PropSpec> = {
  stool: { name: 'Stool', mass: 2, shape: 'box', size: { x: 0.6, y: 0.55, z: 0.6 }, liftable: true, flammable: true, model: 'stool' },
  pouf: { name: 'Pouf', mass: 1, shape: 'cyl', size: { x: 0.72, y: 0.42, z: 0.72 }, liftable: true, soft: true, flammable: true, model: 'pouf' },
  bin: { name: 'Metal bin', mass: 1, shape: 'cyl', size: { x: 0.5, y: 0.62, z: 0.5 }, liftable: true, flammable: false, metal: true, model: 'bin' },
  picture: { name: 'Picture', mass: 1, shape: 'box', size: { x: 0.8, y: 0.62, z: 0.1 }, liftable: true, flammable: true },
  bed: { name: 'Bed', mass: 5, shape: 'box', size: { x: 0.95, y: 0.55, z: 1.9 }, liftable: false, flammable: true, bounce: true },
  tree: { name: 'Potted tree', mass: 3, shape: 'cyl', size: { x: 0.7, y: 2.4, z: 0.7 }, liftable: false, flammable: true, standee: '9-146', model: 'pottree' },
  lamp: { name: 'Lamp', mass: 3, shape: 'cyl', size: { x: 0.5, y: 1.9, z: 0.5 }, liftable: false, flammable: false, standee: '10-779' },
  printer: { name: 'Printer', mass: 3, shape: 'box', size: { x: 0.9, y: 0.8, z: 0.7 }, liftable: false, flammable: false, metal: true, model: 'printer' },
  plant: { name: 'Plant', mass: 2, shape: 'cyl', size: { x: 0.6, y: 0.95, z: 0.6 }, liftable: true, flammable: true, standee: 'plant' },
  crate: { name: 'Crate', mass: 2, shape: 'box', size: { x: 0.75, y: 0.75, z: 0.75 }, liftable: true, flammable: true, model: 'crate' },
  bucket: { name: 'Bucket', mass: 1, shape: 'cyl', size: { x: 0.52, y: 0.5, z: 0.52 }, liftable: true, flammable: true, model: 'bucket' },
  chair: {
    name: 'Chair', mass: 2, shape: 'box', size: { x: 0.46, y: 0.92, z: 0.46 }, liftable: true, flammable: true,
    seat: { height: 0.47, backDepth: 0.06, backZ: -0.2 }, account: [fish('Chair status: available.')],
  },
  barStool: {
    name: 'Bar stool', mass: 2, shape: 'cyl', size: { x: 0.48, y: 0.92, z: 0.48 }, liftable: true,
    flammable: false, metal: true, account: [fish('Seat status: available.')],
  },
  armchair: {
    name: 'Tub chair', mass: 3, shape: 'box', size: { x: 0.84, y: 0.78, z: 0.82 }, liftable: true,
    flammable: true, soft: true, account: [fish('I like this chair.')],
    seat: { height: 0.4, backDepth: 0.1, backZ: -0.36 },
  },
  sideTable: {
    name: 'Brass side table', mass: 2, shape: 'cyl', size: { x: 0.6, y: 0.65, z: 0.6 }, liftable: true,
    flammable: false, metal: true, account: [fish('A retrofuturistic table?')],
  },
  diningTable: {
    name: 'Dining table', mass: 4, shape: 'cyl', size: { x: 1.1, y: 0.76, z: 1.1 }, liftable: true,
    flammable: true, account: [fish('Table status: set for nobody.')],
  },
  table: {
    name: 'Table', mass: 3, shape: 'box', size: { x: 1, y: 0.78, z: 0.8 }, liftable: false,
    flammable: false, lockRotation: true, account: [fish('Table status: set for one. Coffee: cold.')],
  },
  luggageCart: {
    name: 'Luggage cart', mass: 4, shape: 'box', size: { x: 1.12, y: 1.82, z: 0.6 }, liftable: false,
    flammable: false, metal: true, account: [fish('Cart status: awaiting baggage.')],
    seat: { height: 0.22, backDepth: 0.06, backZ: -0.27 },
  },
  linenCart: {
    name: 'Linen cart', mass: 4, shape: 'box', size: { x: 0.9, y: 1.51, z: 0.6 }, liftable: false,
    flammable: false, metal: true, account: [fish('Linen status: in transit.')],
  },
  laundryBin: {
    name: 'Laundry bin', mass: 3, shape: 'box', size: { x: 1.14, y: 0.86, z: 0.74 }, liftable: true,
    flammable: false, metal: true, account: [fish('Bin status: accepting laundry.')],
  },
  coatRack: {
    name: 'Coat rack', mass: 4, shape: 'box', size: { x: 1.88, y: 1.72, z: 0.5 }, liftable: false,
    flammable: false, metal: true, account: [fish('Coats present. Owners absent.')],
  },
  towels: {
    smallLooseItem: true, name: 'Folded towels', mass: 1, shape: 'box', size: { x: 0.56, y: 0.26, z: 0.36 }, liftable: true,
    flammable: true, soft: true, account: [fish('Towels accounted for. Still folded.')],
  },
  mug: {
    smallLooseItem: true, name: 'Mug', mass: 1, shape: 'cyl', size: { x: 0.11, y: 0.1, z: 0.11 }, liftable: true,
    flammable: false, account: [fish('Cup status: between refills.')],
  },
  briefcase: {
    name: 'Briefcase', mass: 1.6, shape: 'box', size: { x: 0.56, y: 0.42, z: 0.22 }, liftable: true,
    flammable: true, account: [fish('One briefcase. Empty.'), fish('Good. Room for work.')],
  },
  suitcase: {
    smallLooseItem: true, name: 'Suitcase', mass: 2, shape: 'box', size: { x: 0.52, y: 0.45, z: 0.19 }, liftable: true,
    flammable: true, account: [fish('Destination unknown.')],
  },
  hatbox: {
    smallLooseItem: true, name: 'Hat box', mass: 1, shape: 'cyl', size: { x: 0.36, y: 0.22, z: 0.36 }, liftable: true,
    flammable: true, account: [fish('Box status: hat-shaped.')],
  },
  brimHat: {
    smallLooseItem: true, name: 'Hat', mass: 1, shape: 'cyl', size: { x: 0.34, y: 0.13, z: 0.34 }, liftable: true,
    flammable: true, soft: true, account: [fish('Head absent.')],
  },
  hotelTrunk: {
    smallLooseItem: true, name: 'Luggage trunk', mass: 4, shape: 'box', size: { x: 0.8, y: 0.48, z: 0.46 }, liftable: true,
    flammable: true, account: [fish('The label only says HERE.')],
  },
  swivelChair: {
    name: 'Swivel chair', mass: 2, shape: 'box', size: { x: 0.52, y: 0.96, z: 0.54 }, liftable: true, flammable: true,
    seat: { height: 0.52, backDepth: 0.09, backZ: 0.225 }, account: [fish('Chair status: free to turn.')],
  },
  monitor: {
    name: 'Computer', mass: 3, shape: 'box', size: { x: 0.44, y: 0.42, z: 0.54 }, liftable: true, flammable: false, metal: true,
    account: [fish('Computer status: on. The screen says to wait.')],
  },
  laptop: {
    name: 'Laptop', mass: 1, shape: 'box', size: { x: 0.34, y: 0.25, z: 0.25 }, liftable: true, flammable: false, metal: true,
    account: [fish('Laptop status: open.')],
  },
  deskPrinter: {
    name: 'Desk printer', mass: 2, shape: 'box', size: { x: 0.44, y: 0.2, z: 0.34 }, liftable: true, flammable: false, metal: true,
    account: [fish('Printer status: last job complete.')],
  },
  fileBox: {
    name: 'File box', mass: 2, shape: 'box', size: { x: 0.68, y: 0.49, z: 0.48 }, liftable: true, flammable: true,
    account: [fish('Box status: full of folders.'), fish('Every one of them is labelled IN.')],
  },
  channelTV: {
    name: 'Television', mass: 3, shape: 'box', size: { x: 0.62, y: 0.52, z: 0.52 }, liftable: true,
    flammable: false, metal: true, account: [fish('The tv is playing some psychadelic nonsense')],
  },
  television: {
    name: 'Television', mass: 3, shape: 'box', size: { x: 0.6, y: 0.5, z: 0.62 }, liftable: true, flammable: false, metal: true,
    account: [fish('Television status: no signal.')],
  },
  trunk: {
    name: 'Trunk', mass: 4, shape: 'box', size: { x: 0.94, y: 0.55, z: 0.54 }, liftable: false, flammable: true,
    account: [fish('Trunk status: full. Too heavy to carry.')],
  },
  // The pool plant's case (cases.ts says what both of these say). The plant is too wet to burn and
  // too rooted to carry, so nothing that happens to it can lose the case.
  poolPlant: {
    name: 'Potted plant', mass: 5, shape: 'cyl', size: { x: 0.8, y: 1.1, z: 0.8 }, liftable: false,
    flammable: false, standee: 'poolplant', standeePx: 165,
  },
  listing: {
    name: 'Room listing', mass: 1, shape: 'box', size: { x: 0.44, y: 0.56, z: 0.05 }, liftable: true,
    flammable: true, standee: 'listing', standeePx: 320,
  },
  // A Forms machine (vending.ts): bolted where it stands; Use buys.
  vending: { name: 'Forms machine', mass: 8, shape: 'box', size: { x: 0.9, y: 1.85, z: 0.7 }, liftable: false, flammable: false, metal: true },
}

export type PropRotation = V3 & { w: number }
// always: a save from before it was placed gets it too (a case's subject or evidence).
export type PropPlace = { id: string; kind: PropKind; at: V3; known?: boolean; bolted?: boolean; form?: FormId; rotation?: PropRotation; setMesh?: string; account?: Line[]; always?: boolean }
export type Pickup = { id: string; form: FormId; at: V3 }
// floor: the ground under it, where its reflection lies. reflect: false for dry floors.
export type Glow = { at: V3; color: string; r: number; floor: number; reflect?: boolean }

// How a character is drawn: a frame from an RPG Maker character sheet, or a side-view
// battle sprite (a single image, mirrored to face left or right).
// A modelled character comes from public/sets/neighbours.glb.
export type Look2D = { sheet: string; index: number; frame: number; size?: number } | { battler: string; height: number; lettered?: boolean } | { model: string; height: number; file?: string }

// voice: a neighbour who talks and reacts but never fights (the painted voices, made physical).
// foe: one of the fighting kinds in foes.ts (an Eye, a Hand), placed in a room to fight.
export type NpcKind = 'uhh' | 'resident' | 'soul' | 'voice' | 'foe'
export type NpcPlace = {
  id: string
  name: string
  kind: NpcKind
  at: V3
  facing: { x: number; z: number }
  look: Look2D
  strollTo?: { x: number; z: number }
  talk: Line[]
  account: Line[]
  known?: Line[] // Once on record.
  hit: Line[][] // One reaction per hit. Residents fight back after the last one.
  restored?: Line[] // After a MED-5 Form turns them back from a plant.
  foe?: FoeKind // What a foe fights as.
}

// Voices and fixtures painted into the scenery: tiles that talk or can be examined.
export type Spot = {
  speaker?: string
  id: string
  kind: 'voice' | 'fixture'
  name: string
  box: Box
  talk: Line[]
  account: Line[]
  known?: Line[]
  hit: Line[][]
  noise?: string
  becomesDoor?: { to: string; at: V3 } // The big face in Fishland 3.
}

// Stepping into a door's box takes Fish to another room.
export type Door = { box: Box; to: string; at: V3 | null } // null: the target room's own arrival point.

// An original RPG Maker map: its art and per-tile passage, stood up into 3D.
export type Grid = { image: string; width: number; height: number; passage: number[]; wallH: number }

export type Room = {
  key: string
  name: string
  size: { w: number; d: number; h: number }
  pieces: Piece[]
  props: PropPlace[]
  pickups: Pickup[]
  npcs: NpcPlace[]
  spots: Spot[]
  doors: Door[]
  arrive?: V3 // Where Fish appears when a door doesn't say.
  // Where Fish appears coming from each room, overriding what that room's door says.
  entrances?: Record<string, { at: V3; facing: { x: number; z: number } }>
  model?: string // A modelled set: public/<model>, baked, drawn unlit.
  light?: 'night' | 'indoor' // How sprites are lit to sit in the set. Indoor by default.
  layout?: string // Changes when the room is rebuilt, so saves of the old layout are set aside.
  previousLayout?: string // An earlier layout with the same walkable structure.
  compatibleLayouts?: string[] // Older layouts whose saves can also be loaded here.
  glows?: Glow[] // Lit lanterns and windows: a halo, and a reflection on wet ground.
  water?: WaterSurface[]
  fishStart: V3
  grid?: Grid
  bgm: string
  hints: { id: string; feet: Box; lines: Line[] }[]
  // past: how far beyond the room's edges (metres) the camera may look, where the place goes on.
  // centre: a round room's middle. The camera hangs there and turns to look out at Fish as he
  // goes round (the tower's atrium); everywhere else it faces north and never turns.
  camera: { pitchDeg: number; fovDeg: number; distance: number; past?: number; centre?: { x: number; z: number } }
}

export function layoutFits(room: Room, layout?: string) {
  return layout === room.layout || (layout !== undefined && (layout === room.previousLayout || room.compatibleLayouts?.includes(layout) === true))
}

// The turn of a round room's camera for Fish standing at p: 0 faces north like every other
// room; it grows as he goes round clockwise (as seen from above, north up). Near the middle,
// where his bearing means nothing, it keeps the turn it had.
export function turnAt(room: Pick<Room, 'camera'>, p: { x: number; z: number }, was = 0): number {
  const c = room.camera.centre
  if (!c) return 0
  const dx = p.x - c.x,
    dz = p.z - c.z
  return Math.hypot(dx, dz) < 1 ? was : Math.atan2(dz, dx) + Math.PI / 2
}

// Stick and keys as Fish sees them on screen, turned into the room's directions. Holding right
// in a round room walks him round at the same distance from the middle.
export function turnInput(room: Pick<Room, 'camera'>, p: { x: number; z: number }, mx: number, mz: number, speed: number): { mx: number; mz: number } {
  const c = room.camera.centre
  if (!c || (!mx && !mz)) return { mx, mz }
  const r = Math.max(1, Math.hypot(p.x - c.x, p.z - c.z))
  // One step along the tangent carries him outward; aim half a step's turn inward instead.
  const a = turnAt(room, p) + ((mx * speed) / 60 / r) * 0.5
  const cos = Math.cos(a),
    sin = Math.sin(a)
  return { mx: mx * cos - mz * sin, mz: mx * sin + mz * cos }
}

export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({
  min: { x: x0, y: y0, z: z0 },
  max: { x: x1, y: y1, z: z1 },
})

// --- The Uhh's house, built by hand -----------------------------------------------------
const W = 14,
  D = 8,
  H = 4.5

export const LOFT_TOP = 3.0

export const uhhHouse: Room = {
  key: 'house6',
  name: "The Uhh's house",
  size: { w: W, d: D, h: H },
  bgm: '',
  // Walls and furniture modelled around these boxes (tools/blender/interiors.py house6).
  model: 'sets/house6.glb',
  camera: { pitchDeg: 34, fovDeg: 30, distance: 19 },
  fishStart: { x: 7, y: 0, z: 7.1 },
  arrive: { x: 7, y: 0, z: 7.1 },
  doors: [{ box: box(6.3, -0.5, 7.45, 7.7, 2, 8.5), to: 'fishland2', at: { x: 19.5, y: 0, z: 16.5 } }],
  pieces: [
    { id: 'floor', name: 'Floor', look: 'floor', structural: true, ...box(-1, -1, -1, W + 1, 0, D + 1) },
    { id: 'wall-n', name: 'Wall', look: 'wall', structural: true, ...box(-1, 0, -1, W + 1, H, 0) },
    { id: 'wall-w', name: 'Wall', look: 'wall', structural: true, ...box(-1, 0, 0, 0, H, D) },
    { id: 'wall-e', name: 'Wall', look: 'wall', structural: true, ...box(W, 0, 0, W + 1, H, D) },
    // The cut-away side of the set. Invisible, so Fish can't walk off the stage.
    { id: 'wall-s', name: 'Wall', look: 'none', structural: true, ...box(-1, 0, D, W + 1, H + 3, D + 1) },
    {
      id: 'printer',
      name: 'Printer',
      look: 'printer',
      use: 'print',
      form: 'DEF-b2',
      account: [fish('Printer status: working. It knows me.')],
      hit: [them('*clunk* *whirr*')],
      noise: 'Knock',
      ...box(2.7, 0, 0.15, 3.75, 0.9, 0.95),
    },
    {
      id: 'desk',
      name: 'Desk',
      look: 'desk',
      account: [fish('Desk status: bolted to the floor. Someone works from home.')],
      hit: [them('*thunk*')],
      noise: 'Knock',
      ...box(6.2, 0, 0.1, 8.2, 0.8, 1.2),
    },
    {
      id: 'crt',
      name: 'Computer',
      look: 'crt',
      account: [fish('Computer status: on. It is showing a spreadsheet of the room.')],
      hit: [them('*bzzt*'), fish('Sorry.')],
      noise: 'Buzzer3',
      ...box(6.35, 0.8, 0.2, 7.15, 1.45, 0.95),
    },
    {
      id: 'shelf',
      name: 'High shelf',
      look: 'shelf',
      account: [fish('Shelf status: high. Things filed up there stay filed.')],
      hit: [them('*bonk*')],
      noise: 'Knock',
      ...box(10.4, LOFT_TOP - 0.22, 0, W, LOFT_TOP, 1.6),
    },
    {
      id: 'cabinet',
      name: 'Filing cabinet',
      look: 'cabinet',
      account: [fish('Cabinet status: full. Every drawer says "Uhh".')],
      hit: [them('*CLANG*')],
      noise: 'Knock',
      // Two cabinets side by side: room on top for a stool and Fish both.
      ...box(10.4, 0, 1.75, 12.4, 1.1, 2.75),
    },
    {
      id: 'bed',
      name: 'Bed',
      look: 'bed',
      bounce: true,
      account: [fish('Bed status: slept in. Someone is tired here.'), fish('The springs are very good.')],
      hit: [them('*boing*')],
      noise: 'Push',
      ...box(12.5, 0, 2.9, 13.7, 0.55, 5.1),
    },
  ],
  props: [
    { id: 'picture', kind: 'picture', at: { x: 1.6, y: 1.95, z: 0.05 }, bolted: true },
    { id: 'stool', kind: 'stool', at: { x: 1.7, y: 0, z: 1.7 } },
    { id: 'pouf-a', kind: 'pouf', at: { x: 4.6, y: 0, z: 3.4 }, known: false },
    { id: 'pouf-b', kind: 'pouf', at: { x: 3.6, y: 0, z: 5.2 }, known: false },
    { id: 'bin', kind: 'bin', at: { x: 9.6, y: 0, z: 6.0 } },
  ],
  npcs: [
    {
      id: 'uhh',
      name: 'Uhh',
      kind: 'uhh',
      at: { x: 7, y: 0, z: 3.7 },
      facing: { x: 0, z: 1 },
      look: { sheet: 'Uhh', index: 0, frame: 192, size: 3.15 },
      talk: [them('Uhh.')],
      account: [fish('Uhh status: unaccounted for. I will account.')],
      hit: [],
    },
  ],
  spots: [],
  pickups: [{ id: 'shelf-form', form: 'MED-5', at: { x: 12.6, y: LOFT_TOP + 0.45, z: 0.8 } }],
  // The sconces and the moon in the eye window (tools/blender/interiors.py house6).
  glows: [
    { at: { x: 9.0, y: 2.6, z: 0.28 }, color: '#ffb050', r: 0.55, floor: 0, reflect: false },
    { at: { x: 12.4, y: 2.6, z: 0.28 }, color: '#ffb050', r: 0.55, floor: 0, reflect: false },
    { at: { x: 5.0, y: 2.4, z: 0.1 }, color: '#7aa8ff', r: 1.0, floor: 0, reflect: false },
  ],
  hints: [],
}

// Lines for things the commute's tables don't cover.
export const setLines = {
  binAccount: [fish('Bin status: metal. Empty. Light.')],
  crate: [fish('Crate status: wooden. Nobody has filed what is in it.'), fish('Light enough to carry. Sturdy enough to stand on.')],
  bucket: [fish('Bucket status: wet. Canal water, mostly.')],
  shelfForm: (f: FormId) => [them(`Got ${f} Form`), fish('Someone filed this up high on purpose.')],
  noRoom: 'no room',
  bolted: 'bolted',
}

export const FISH_MAX_HP = fishBase.hp
