// Every room of the commute. The Uhh's house is built by hand (room.ts); every other map
// is converted from the original RPG Maker project's baked art, per-tile passage and
// events (commute-data.json), with the commute's extra lines (content.ts).
//
// Converting a map: walkable tiles become floor with the original art. Solid tiles become
// raised blocks. A block's front face shows the tiles painted above it, the way RPG Maker's
// three-quarter view draws a wall, so a house's painted back wall stands up as a wall.
import baked from '../commute/commute-data.json' with { type: 'json' }
import { fixtures, formByItem, npcExtras, say, voiceExtras, type Line } from '../commute/content.ts'
import elevatorSet from './rooms/elevator.json' with { type: 'json' }
import faceroomSet from './rooms/faceroom.json' with { type: 'json' }
import fishlandSet from './rooms/fishland.json' with { type: 'json' }
import fishland2Set from './rooms/fishland2.json' with { type: 'json' }
import fishland3Set from './rooms/fishland3.json' with { type: 'json' }
import fishland4Set from './rooms/fishland4.json' with { type: 'json' }
import homeSet from './rooms/home.json' with { type: 'json' }
import { MACHINES } from './vending.ts'
import house1Set from './rooms/house1.json' with { type: 'json' }
import house2Set from './rooms/house2.json' with { type: 'json' }
import house3Set from './rooms/house3.json' with { type: 'json' }
import house4Set from './rooms/house4.json' with { type: 'json' }
import house5Set from './rooms/house5.json' with { type: 'json' }
import house7Set from './rooms/house7.json' with { type: 'json' }
import house8Set from './rooms/house8.json' with { type: 'json' }
import barSet from './rooms/bar.json' with { type: 'json' }
import gardenSet from './rooms/garden.json' with { type: 'json' }
import corridorSet from './rooms/corridor.json' with { type: 'json' }
import dinerSet from './rooms/diner.json' with { type: 'json' }
import doublebookingSet from './rooms/doublebooking.json' with { type: 'json' }
import insomniacSet from './rooms/insomniac.json' with { type: 'json' }
import laundrySet from './rooms/laundry.json' with { type: 'json' }
import lobbySet from './rooms/lobby.json' with { type: 'json' }
import loungeSet from './rooms/lounge.json' with { type: 'json' }
import lostpropertySet from './rooms/lostproperty.json' with { type: 'json' }
import nightclerkSet from './rooms/nightclerk.json' with { type: 'json' }
import poolSet from './rooms/pool.json' with { type: 'json' }
import porchSet from './rooms/porch.json' with { type: 'json' }
import songwriterSet from './rooms/songwriter.json' with { type: 'json' }
import accountsSet from './rooms/accounts.json' with { type: 'json' }
import hallwaySet from './rooms/hallway.json' with { type: 'json' }
import officeSet from './rooms/office.json' with { type: 'json' }
import officelobbySet from './rooms/officelobby.json' with { type: 'json' }
import recordsSet from './rooms/records.json' with { type: 'json' }
import supplySet from './rooms/supply.json' with { type: 'json' }
import { towerPreviousLayouts } from './tower.ts'
import { businessPreviousLayouts } from './business.ts'
import { setResidents, residentArt } from './residents.ts'
import { foeAccount, foes, profiles, type FoeKind } from './foes.ts'
import { encounters } from './encounters.ts'
import { box, uhhHouse, type Box, type Door, type NpcPlace, type Pickup, type Piece, type PropKind, type PropPlace, type Room, type Spot, type V3 } from './room.ts'

const { fish, them } = say

type BakedMap = (typeof baked.maps)[keyof typeof baked.maps]
const maps = baked.maps as Record<string, BakedMap>

// How tall the stood-up walls are, in tiles.
const WALL_H: Record<string, number> = { home: 2, fishland: 1.5, fishland2: 1.5, fishland3: 1.5, fishland4: 1.5, elevator: 2.5 }
const characterSheets: Record<string, { sheet: string; size: number }> = {
  'fishland2:12': { sheet: 'CrossingNeighbor', size: 1 },
  'fishland2:15': { sheet: 'CrossingSoul', size: 2 },
  'house1:2': { sheet: 'ResidentNormal', size: 1 },
  'house2:2': { sheet: 'ResidentSensing', size: 1 },
  'house4:2': { sheet: 'ResidentHost', size: 1 },
  'house5:2': { sheet: 'ResidentTower', size: 1 },
  'house6:2': { sheet: 'Uhh', size: 3.15 },
}
const FRAME: Record<string, number> = { Actor1: 48, Monster: 48, $soul1: 96, People1: 144, '!Chest': 48 }

const center = (x: number, y: number, h = 0): V3 => ({ x: x + 0.5, y: h, z: y + 0.5 })
const facingOf = (d: number) => (d === 4 ? { x: -1, z: 0 } : d === 6 ? { x: 1, z: 0 } : d === 8 ? { x: 0, z: -1 } : { x: 0, z: 1 })

// Solid tiles merged into as few boxes as possible: runs along each row, then stacked.
function solidBoxes(W: number, H: number, solid: (x: number, y: number) => boolean, h: number): Box[] {
  const runs: { x0: number; x1: number; y0: number; y1: number }[] = []
  let open: typeof runs = []
  for (let y = 0; y < H; y++) {
    const row: typeof runs = []
    for (let x = 0; x < W; ) {
      if (!solid(x, y)) {
        x++
        continue
      }
      const x0 = x
      while (x < W && solid(x, y)) x++
      row.push({ x0, x1: x, y0: y, y1: y + 1 })
    }
    const next: typeof runs = []
    for (const r of row) {
      const prev = open.find((o) => o.x0 === r.x0 && o.x1 === r.x1 && o.y1 === y)
      if (prev) {
        prev.y1 = y + 1
        next.push(prev)
      } else {
        runs.push(r)
        next.push(r)
      }
    }
    open = next
  }
  return runs.map((r) => box(r.x0, 0, r.y0, r.x1, h, r.y1))
}

const BIT: Record<string, number> = { s: 1, w: 2, e: 4, n: 8 }

// A short fingerprint of a room's colliders: a save made in another layout doesn't fit this one.
function layoutOf(pieces: Piece[]) {
  let h = 2166136261
  for (const c of JSON.stringify(pieces.map((p) => [p.min, p.max, p.yaw ?? 0, p.hull ?? 0]))) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0).toString(36)
}

type BakedNpc = BakedMap['npcs'][number]
// A person drawn from an RPG Maker character sheet, with the commute's lines.
function spriteNpc(n: BakedNpc, at: V3, facing: { x: number; z: number }): NpcPlace {
  const x = npcExtras[n.id]
  return {
    id: n.id,
    name: x?.name ?? 'Someone',
    kind: x?.intangible ? 'soul' : 'resident',
    at,
    facing,
    look: characterSheets[n.id] ? { ...characterSheets[n.id], index: 0, frame: 192 } : { sheet: n.sprite, index: n.index, frame: FRAME[n.sprite] ?? 48 },
    talk: (n.say.length ? n.say : (x?.account ?? [])) as Line[],
    account: x?.account ?? [fish('Resident status: home.')],
    known: x?.known,
    hit: x?.hit ?? [[them('Ow.')]],
    restored: x?.restored,
  }
}

// One of the fighting kinds, standing in a room: drawn with its battle sprite (public/commute/enemies).
const foeTalk: Partial<Record<FoeKind, Line[]>> = { eye: [them('*it blinks, slowly*')], hand: [them('*its fingers drum*')] }
export function foePlace(id: string, foe: FoeKind, at: V3, facing: { x: number; z: number }): NpcPlace {
  return {
    id,
    name: foes[foe].name,
    kind: 'foe',
    foe,
    at,
    facing,
    look: { battler: foe, height: profiles[foe].height },
    talk: foeTalk[foe] ?? [them('...')],
    account: foe === 'eye' || foe === 'hand' ? foeAccount[foe] : [fish(`${foes[foe].name} status: unaccounted for. I will account.`)],
    hit: [],
  }
}

// --- Modelled rooms ---------------------------------------------------------------------------------
// Built in Blender (tools/blender/), which writes colliders and markers to src/set/rooms/*.json.
type SetJson = {
  key: string
  name: string
  size: Room['size']
  model: string
  light?: Room['light']
  bgm: string
  camera: Room['camera']
  fishStart: V3
  pieces: Piece[]
  doors: Door[]
  entrances: NonNullable<Room['entrances']>
  props: PropPlace[]
  // A neighbour new to the commute carries its own lines; the rest come from the original map.
  // A tower resident is a sprite, with CMT's line in the JSON and the rest in tower.ts.
  // A foe (an Eye, a Hand) is drawn with its battle sprite and fights (foes.ts).
  npcs: { id: string; at: V3; facing: { x: number; z: number }; model?: string; sprite?: string; foe?: FoeKind; name?: string; talk?: Line[]; account?: Line[]; hit?: Line[][] }[]
  pickups: Pickup[]
  hints: Room['hints']
  glows?: Room['glows']
  water?: Room['water']
  // Painted voices that stay part of the set, like the big face; in the tower, a voice set into
  // the furniture (the bartender answering across his counter) carries its own lines.
  spots?: { id: string; box: Box; opensTo?: string; kind?: 'voice' | 'fixture'; of?: string; name?: string; talk?: Line[]; account?: Line[]; known?: Line[]; hit?: Line[][]; noise?: string }[]
}
// How tall each modelled neighbour stands, for its collider.
const MODEL_H: Record<string, number> = {
  hummers: 1.1, waiting: 1.6, fornow: 2.25, garden: 1.7,
  laundry: 2.25, hum_violet: 1.1, hum_pink: 1.1, clerk: 2.25, doorman: 2.1, morning: 2.25, giver: 2.1, receiver: 2.25,
}
const streetModels = new Set(['laundry', 'hum_violet', 'hum_pink', 'clerk', 'morning', 'receiver'])

function modelled(data: SetJson): Room {
  // A room new to the 3D commute (inside the face) has no original map behind it.
  const m = maps[data.key] ?? { npcs: [], voices: [], transfers: [] }
  const npcs: NpcPlace[] = data.npcs.map((n) => {
    if (n.foe) return foePlace(n.id, n.foe, n.at, n.facing)
    if (n.sprite) {
      // The tower's residents talk and flinch but never fight, like the commute's neighbours.
      const g = setResidents[n.id]
      return {
        id: n.id,
        name: n.name ?? g?.name ?? 'Resident',
        kind: 'voice',
        at: n.at,
        facing: n.facing,
        look: { sheet: residentArt(n.id), index: 0, frame: 192, size: g.size },
        talk: n.talk ?? [],
        account: n.account ?? g?.account ?? [fish('Resident status: resident. Accounted.')],
        known: g?.known,
        hit: n.hit ?? g?.hit ?? [[them('...')]],
      }
    }
    if (!n.model) return spriteNpc(m.npcs.find((o) => o.id === n.id)!, n.at, n.facing)
    // A painted voice, made into someone standing in the street.
    const v = m.voices.find((o) => o.id === n.id)
    const rigged = data.key === 'fishland2' || n.model === 'giver' || n.model === 'doorman'
    const file = streetModels.has(n.model) ? `sets/commute/${n.model}.glb`
      : rigged ? `sets/crossing/${n.model === 'hummers' ? 'hummer-classic' : n.model}.glb` : undefined
    const x = voiceExtras[n.id]
    return {
      id: n.id,
      name: n.name ?? x?.name ?? 'Neighbour',
      kind: 'voice',
      at: n.at,
      facing: n.facing,
      strollTo: n.model === 'hummers' ? { x: 30.0, z: 22.05 } : undefined,
      look: { model: n.model, height: MODEL_H[n.model] ?? 1.6, file },
      talk: n.talk ?? ((v?.say ?? []) as Line[]),
      account: n.account ?? x?.account ?? [fish('Neighbour status: neighbour. Accounted.')],
      known: x?.known,
      hit: n.hit ?? x?.hit ?? [[them('...')]],
    }
  })
  // Fixtures from the original (the fridge, the pink door) keep their lines on the modelled piece.
  const fixed = new Map((fixtures[data.key] ?? []).map((f) => [f.id, f]))
  const pieces = data.pieces.map((p) => {
    const f = fixed.get(p.id)
    return f ? { ...p, name: f.name, account: f.account, hit: f.hit, noise: f.noise, structural: false } : p
  })
  // Voices painted into the set itself: they talk, and some open (the big face).
  const spots: Spot[] = (data.spots ?? []).map(({ id, box, opensTo, of, ...own }) => {
    const v = m.voices.find((o) => o.id === id)
    // of: somebody answering from behind their counter or desk speaks in their own words.
    const x = of ? setResidents[of] : voiceExtras[id]
    const door = of ? undefined : voiceExtras[id]?.becomesDoor
    return {
      id,
      speaker: of,
      kind: own.kind ?? 'voice', // A fixture is a thing to examine that Fish walks through (a guest's leftovers)
      name: own.name ?? x?.name ?? 'Voice',
      box,
      talk: own.talk ?? ((v?.say ?? []) as Line[]),
      account: own.account ?? x?.account ?? [fish('Voice status: voice. Accounted.')],
      known: own.known ?? x?.known,
      hit: own.hit ?? x?.hit ?? [[them('...')]],
      noise: own.noise,
      becomesDoor: door && { to: opensTo ?? door.to, at: center(door.tx, door.ty) },
    }
  })
  // Where Fish arrives is the next room's business (see arrival()), not the old map's. A door to
  // a room that isn't built yet isn't there.
  const doors = data.doors.filter((d) => d.to === 'house6' || d.to in sets || d.to in maps)
  // A Forms machine, where the room has one (vending.ts).
  const props = MACHINES[data.key] && !data.props.some((p) => p.id === MACHINES[data.key].id) ? [...data.props, MACHINES[data.key]] : data.props
  return { ...data, props, light: data.light ?? 'night', layout: layoutOf(data.pieces),
    previousLayout: data.key === 'home' ? 'lb1lox' : businessPreviousLayouts[data.key] ?? towerPreviousLayouts[data.key],
    compatibleLayouts: data.key === 'home' ? ['ykfcq8'] : undefined, pieces, doors, npcs, spots, arrive: data.fishStart }
}


export function convert(key: string): Room {
  const m = maps[key]
  const W = m.width,
    H = m.height
  const wallH = WALL_H[key] ?? 2
  const pass = m.passage as number[]
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : pass[y * W + x])
  const solid = (x: number, y: number) => at(x, y) === 0

  const pieces: Piece[] = solidBoxes(W, H, solid, wallH).map((b, i) => ({ id: `solid-${i}`, name: 'Wall', look: 'none', structural: true, ...b }))
  // The map's edge.
  pieces.push(
    { id: 'edge-n', name: 'Edge', look: 'none', structural: true, ...box(-1, -1, -1, W + 1, 6, 0) },
    { id: 'edge-s', name: 'Edge', look: 'none', structural: true, ...box(-1, -1, H, W + 1, 6, H + 1) },
    { id: 'edge-w', name: 'Edge', look: 'none', structural: true, ...box(-1, -1, 0, 0, 6, H) },
    { id: 'edge-e', name: 'Edge', look: 'none', structural: true, ...box(W, -1, 0, W + 1, 6, H) },
    { id: 'ground', name: 'Floor', look: 'none', structural: true, ...box(-1, -1, -1, W + 1, 0, H + 1) },
  )
  // Tiles that can only be left or entered from some sides: a thin fence on the closed edge.
  let fence = 0
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = at(x, y)
      if (!a) continue
      const east = at(x + 1, y),
        south = at(x, y + 1)
      if (east && (!(a & BIT.e) || !(east & BIT.w)))
        pieces.push({ id: `fence-${fence++}`, name: 'Edge', look: 'none', structural: true, ...box(x + 0.95, 0, y, x + 1.05, wallH, y + 1) })
      if (south && (!(a & BIT.s) || !(south & BIT.n)))
        pieces.push({ id: `fence-${fence++}`, name: 'Edge', look: 'none', structural: true, ...box(x, 0, y + 0.95, x + 1, wallH, y + 1.05) })
    }

  const props: PropPlace[] = m.props.map((p, i) => {
    const kind = p.kind as PropKind
    const id = `${key}:${kind}:${i}`
    if (kind === 'picture' && solid(p.x, p.y)) return { id, kind, at: { x: p.x + 0.5, y: 1.0, z: p.y + 1.06 }, bolted: true }
    if (kind === 'bed') return { id, kind, at: { x: p.x + 0.5, y: 0, z: p.y }, bolted: true }
    if (kind === 'lamp') return { id, kind, at: center(p.x, p.y), bolted: true }
    return { id, kind, at: center(p.x, p.y), known: kind !== 'pouf' }
  })
  for (const p of m.printers) props.push({ id: p.id, kind: 'printer', at: center(p.x, p.y), form: formByItem[p.item] })

  const npcs: NpcPlace[] = m.npcs.map((n) => spriteNpc(n, center(n.x, n.y), facingOf(n.dir)))

  // A spot's box: its tiles, as tall as the wall if they are part of one.
  const spotBox = (tiles: { x: number; y: number }[]): Box => {
    const xs = tiles.map((t) => t.x),
      ys = tiles.map((t) => t.y)
    const walled = tiles.every((t) => solid(t.x, t.y))
    return box(Math.min(...xs), 0, Math.min(...ys), Math.max(...xs) + 1, walled ? wallH : 1.2, Math.max(...ys) + 1)
  }
  const spots: Spot[] = m.voices.map((v) => {
    const x = voiceExtras[v.id]
    const door = x?.becomesDoor
    return {
      id: v.id,
      kind: 'voice',
      name: x?.name ?? 'Voice',
      box: spotBox(v.tiles.map(([tx, ty]) => ({ x: tx, y: ty }))),
      talk: v.say as Line[],
      account: x?.account ?? [fish('Voice status: voice. Accounted.')],
      known: x?.known,
      hit: x?.hit ?? [[them('...')]],
      becomesDoor: door && { to: door.to, at: center(door.tx, door.ty) },
    }
  })
  for (const f of fixtures[key] ?? [])
    spots.push({ id: f.id, kind: 'fixture', name: f.name, box: spotBox(f.tiles), talk: f.account.slice(0, 1), account: f.account, hit: [f.hit], noise: f.noise })

  const doors: Door[] = m.transfers.map((t) => ({
    box: box(t.x, -0.5, t.y, t.x + 1, 2, t.y + 1),
    to: t.to,
    at: t.to === 'house6' || t.to === 'lobby' ? null : center(t.tx, t.ty),
  }))

  // Small rooms get the camera closer.
  let x0 = W,
    x1 = 0,
    y0 = H,
    y1 = 0
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (!solid(x, y)) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x + 1)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y + 1)
      }
  const extent = Math.max((x1 - x0) * 0.75, y1 - y0)
  const distance = Math.min(19, Math.max(12, 8 + extent * 1.2))

  const first = m.transfers[0]
  return {
    key,
    name: key,
    size: { w: W, d: H, h: wallH },
    pieces,
    props,
    pickups: [],
    npcs,
    spots,
    doors,
    fishStart: first ? center(first.tx, first.ty) : center(W >> 1, H >> 1),
    grid: { image: key, width: W, height: H, passage: pass, wallH },
    bgm: m.bgm,
    hints: [],
    camera: { pitchDeg: 34, fovDeg: 30, distance },
  }
}

const cache = new Map<string, Room>()
const sets = {
  home: homeSet,
  fishland: fishlandSet,
  fishland2: fishland2Set,
  fishland3: fishland3Set,
  fishland4: fishland4Set,
  elevator: elevatorSet,
  faceroom: faceroomSet,
  // The ordinary houses: one map in the original, each its own place now. Each keeps what its
  // original map held (picture, stool, poufs, printer, resident); tools/blender/houses.py.
  house1: house1Set,
  house2: house2Set,
  house3: house3Set,
  house4: house4Set,
  house5: house5Set,
  house7: house7Set,
  house8: house8Set,
  // The Moon Tower: the lobby is the floor of a round atrium, its rooms off the galleries above
  // (tools/blender/tower.py).
  lobby: lobbySet,
  bar: barSet,
  diner: dinerSet,
  lounge: loungeSet,
  pool: poolSet,
  lostproperty: lostpropertySet,
  laundry: laundrySet,
  corridor: corridorSet,
  garden: gardenSet,
  // Guest rooms off the corridor, from MoonTower's (the creator's guest-room paintings).
  songwriter: songwriterSet,
  nightclerk: nightclerkSet,
  porch: porchSet,
  doublebooking: doublebookingSet,
  insomniac: insomniacSet,
  // The business floors, through the atrium's west door (tools/blender/business.py).
  hallway: hallwaySet,
  officelobby: officelobbySet,
  office: officeSet,
  records: recordsSet,
  accounts: accountsSet,
  supply: supplySet,
} as unknown as Record<string, SetJson>

export function room(key: string): Room {
  if (key === 'house6') return uhhHouse
  let r = cache.get(key)
  if (!r) cache.set(key, (r = withFoes(sets[key] ? modelled(sets[key]) : convert(key))))
  return r
}

export const BATTLE_BGM = 'FBQCombat'
export const BOSS_BGM = 'FBQBoss'
export const TITLE_BGM = 'Fish Business Man'
const BUSINESS_ROOMS = new Set(['hallway', 'officelobby', 'office', 'records', 'accounts', 'supply'])

export function roomBgm(room: Pick<Room, 'key' | 'bgm'>): string {
  if (BUSINESS_ROOMS.has(room.key)) return 'FBQOffice'
  if (room.bgm === 'Fishies' || room.key === 'home' || /^house[1-8]$/.test(room.key)) return 'Fishland'
  if (room.bgm === 'moon tower') return 'FBQMoonTower'
  return 'light-in-my-heart'
}

// The room's people, and the Eyes and Hands that wait in it (encounters.ts).
function withFoes(r: Room): Room {
  const here = encounters[r.key] ?? []
  return here.length ? { ...r, npcs: [...r.npcs, ...here.map((e) => foePlace(e.id, e.foe, e.at, e.facing))] } : r
}

// Where Fish appears coming into one room from another. A room that says where each door lets
// out decides; a modelled room otherwise puts him just inside the door that leads back where he
// came from. Only a converted map trusts the coordinates the door carried from the original.
export function arrival(to: string, from: string, at: V3 | null): { at: V3 | null; facing?: { x: number; z: number } } {
  const r = room(to)
  const e = r.entrances?.[from]
  if (e) return e
  if (r.grid) return { at }
  const back = r.doors.find((d) => d.to === from)
  if (!back) return { at: null }
  const b = back.box
  const cx = (b.min.x + b.max.x) / 2,
    cz = (b.min.z + b.max.z) / 2
  let dx = r.size.w / 2 - cx,
    dz = r.size.d / 2 - cz
  const l = Math.hypot(dx, dz) || 1
  dx /= l
  dz /= l
  return { at: { x: cx + dx * 1.3, y: Math.max(0, b.min.y + 0.5), z: cz + dz * 1.3 }, facing: { x: dx, z: dz } }
}

export const roomKeys = Object.keys(maps).filter((k) => k !== 'intro')
export const opening = {
  monologue: (maps.intro.autorun?.say ?? []) as Line[],
  // Fish wakes by his bed.
  get home() {
    return { key: 'home', at: room('home').fishStart, facing: { x: 0, z: 1 } }
  },
}
