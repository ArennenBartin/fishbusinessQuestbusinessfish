// Everything the commute knows about its places, people, objects and forms.
// Baked map data (tiles, passage, original events and dialogue) comes from the RPG Maker
// project through tools/bake_commute.py. This file adds what the new verbs need.
import baked from './commute-data.json' with { type: 'json' }

export type Dir = 2 | 4 | 6 | 8
export type Pos = { x: number; y: number }
// Baked dialogue has no speaker ID. A null speaker marks narration within an NPC exchange.
export type Line = { face: string; text: string; speaker?: string | null; cue?: Cue }
// How the speaker acts its line out in a set (src/set/view.ts), beyond the talking bounce.
// approach: walks right up to Fish, round what's in the way, and stays there till the talk ends.
// begone: everyone in the room but Fish is gone the moment it's said (for this visit).
export type Cue = 'hop' | 'yawn' | 'jabber' | 'cough' | 'shout' | 'begone' | 'approach' | 'lunch-pay' | 'stir-ending'

type BakedMap = (typeof baked.maps)[keyof typeof baked.maps]
export type MapKey = keyof typeof baked.maps | 'lobby'
export const maps = baked.maps as Record<string, BakedMap>

export const GAME_NAME = 'fishbusinessQuestbusinessfish'
export const TILE = 48
export const SCREEN_W = 816
export const SCREEN_H = 624

// --- Forms ------------------------------------------------------------------------------
// Item ids, names and combat effects follow Items.json in the original project.
export type FormId = 'DEF-a2' | 'DEF-b2' | 'ART-f' | 'MED-5' | 'MED-p'
export const formByItem: Record<number, FormId> = { 2: 'DEF-a2', 3: 'DEF-b2', 4: 'ART-f', 7: 'MED-5', 13: 'MED-p' }
export const forms: Record<FormId, { combat: string; field: string }> = {
  'DEF-a2': {
    combat: "Increase Fish's defense 2 turns. Gain 10 TP.",
    field: 'Filed on an object: bolts it in place. Nothing can move it.',
  },
  'DEF-b2': {
    combat: 'Decrease enemy defense 5 turns. Gain 10 TP.',
    field: 'Filed on a bolted object: unbolts it. It can be moved.',
  },
  'ART-f': {
    combat: 'Do flame damage to an enemy (chance of inflicting burning).',
    field: 'Filed on an object: sets it on fire. Burning objects hurt what they hit.',
  },
  'MED-5': {
    combat: 'Restores HP by 500.',
    field: 'Filed on a thing or a person: mends it. Undoes damage and some classifications.',
  },
  'MED-p': {
    combat: 'Cures poison.',
    field: 'Filed on anything: removes poison. Most things are not poisoned.',
  },
}

// --- Fish (Accountant class, level 1) and the Uhh (Enemies.json #1) ----------------------
export const fishBase = { hp: 544, mp: 41, atk: 19, def: 17, mat: 15, mdf: 17, agi: 29, luk: 27 }
export type FoeKind = 'uhh' | 'neighbor'
export const foes: Record<FoeKind, { name: string; hp: number; atk: number; def: number; mat: number; mdf: number; exp: number; drop?: FormId }> = {
  uhh: { name: 'Uhh', hp: 250, atk: 30, def: 20, mat: 20, mdf: 20, exp: 25, drop: 'ART-f' },
  neighbor: { name: 'Neighbor', hp: 120, atk: 18, def: 15, mat: 20, mdf: 20, exp: 10 }, // A resident, not a fighter.
}

// --- Physical objects -------------------------------------------------------------------
export type PropKind = 'picture' | 'stool' | 'pouf' | 'bed' | 'tree' | 'lamp' | 'printer' | 'plant'
export type PropSpec = {
  name: string
  mass: number // Strike force 5, throw force 6. Travel is force minus mass.
  liftable: boolean
  bolted: boolean // Bolted objects never move until a DEF-b2 Form unbolts them.
  flammable: boolean
  soft?: boolean // Soft objects land quietly and do half damage.
  height: number // Tiles drawn above the base tile.
  footprint?: Pos[] // Extra tiles blocked, relative to the base.
}
export const propSpecs: Record<PropKind, PropSpec> = {
  picture: { name: 'Picture', mass: 1, liftable: true, bolted: true, flammable: true, height: 1 },
  stool: { name: 'Stool', mass: 2, liftable: true, bolted: false, flammable: true, height: 1 },
  pouf: { name: 'Pouf', mass: 1, liftable: true, bolted: false, flammable: true, soft: true, height: 1 },
  bed: { name: 'Bed', mass: 5, liftable: false, bolted: true, flammable: true, height: 2, footprint: [{ x: 0, y: -1 }] },
  tree: { name: 'Potted tree', mass: 3, liftable: false, bolted: false, flammable: true, height: 3 },
  lamp: { name: 'Lamp', mass: 3, liftable: false, bolted: true, flammable: false, height: 2 },
  printer: { name: 'Printer', mass: 3, liftable: false, bolted: false, flammable: false, height: 1 },
  plant: { name: 'Plant', mass: 2, liftable: true, bolted: false, flammable: true, height: 1 },
}

// --- New lines --------------------------------------------------------------------------
// Original dialogue lives in commute-data.json, copied from the RPG Maker events.
// Everything below is new writing for the new verbs. See docs/commute-new-lines.md.
const fish = (text: string): Line => ({ face: 'Actor1', text })
const them = (text: string): Line => ({ face: '', text })
export const say = { fish, them }

export const accountProp: Record<PropKind, Line[]> = {
  picture: [fish('Picture of a place. The place is not on file.')],
  stool: [fish('Stool status: stool. Three legs. Accounted.')],
  pouf: [fish('Pouf. Soft. On record now.')],
  bed: [fish('Bed status: slept in. Someone is tired here.')],
  tree: [fish('Tree status: indoors. It does not mind.')],
  lamp: [fish('Lamp status: bolted. It lights the walk to work.')],
  printer: [fish('Printer status: working. It knows me.')],
  plant: [fish('Plant status: plant.'), fish('...Probably.')],
}

// A thing that is not on record cannot be touched. Accounting it puts it in the world.
export const unknownTouch: Line[] = [them("*Fish's hand goes through it.*"), fish("It isn't on record.")]
export const unknownAccount: Line[] = [fish('Status is unaccounted for. I will account.')]

export type Fixture = {
  id: string
  name: string
  tiles: Pos[]
  account: Line[]
  hit: Line[]
  noise?: string
}

export const fixtures: Record<string, Fixture[]> = {
  home: [
    {
      id: 'home:fridge',
      name: 'Fridge',
      tiles: [{ x: 5, y: 6 }],
      account: [fish('Fridge status: "empty".'), fish('That classification is accurate.')],
      hit: [them('*thunk*'), them('Nothing falls out.')],
      noise: 'Knock',
    },
    {
      id: 'home:window',
      name: 'Window',
      tiles: [{ x: 6, y: 6 }],
      account: [fish('Window status: same window.'), fish('I have looked out of it at every age.')],
      hit: [them('*tink*'), fish("I won't break my window. It's the only one.")],
      noise: 'Knock',
    },
    {
      id: 'home:flowers',
      name: 'Flowers',
      tiles: [{ x: 7, y: 6 }],
      account: [fish('Flower status: red.'), fish('Did not choose home either.')],
      hit: [them('*a petal comes off*'), fish('Sorry, man.')],
      noise: 'Push',
    },
  ],
  elevator: [
    {
      id: 'elevator:door',
      name: 'Pink door',
      tiles: [{ x: 4, y: 2 }],
      account: [fish('Door status: open. Goes back out to Fishland.')],
      hit: [them('*knock knock*'), them('Nobody is on the other side yet.')],
      noise: 'Knock',
    },
  ],
}

// Voices painted into the scenery. Lines are keyed by the voice's first event id.
export type VoiceExtra = {
  name: string
  account: Line[]
  known?: Line[] // What they say once Fish has accounted for them.
  hit: Line[][] // One reaction per hit. The last one repeats.
  becomesDoor?: { to: MapKey; tx: number; ty: number }
}
const humming: VoiceExtra = {
  name: 'Hummers',
  account: [fish('Neighbor status: humming.'), fish('Accounted.')],
  known: [them('*gentle humming, on record*')],
  hit: [[them('*the humming stops*')], [them('*very quiet humming, further away*')]],
}
export const voiceExtras: Record<string, VoiceExtra> = {
  'fishland:24': { ...humming, name: 'The face that hums' },
  'fishland:17': { ...humming },
  'fishland:6': {
    name: 'Watchers',
    account: [fish('Neighbor status: watching.'), fish('Accounted for.')],
    known: [them('Oh. We get accounted for too?'), them('Neat.')],
    hit: [[them('Fishbusinessman "Fish" accounted for. Hitting.')], [them('Noted.')]],
  },
  'fishland:4': {
    name: 'Morning voice',
    account: [fish('Neighbor status: hopeful. Accounted.')],
    known: [them('Work works out for ya. I can tell. hehe.')],
    hit: [[them('Ow... hehe?')], [them('...')]],
  },
  'fishland:12': {
    name: 'Door voice',
    account: [fish('Neighbor status: knows about doors.')],
    known: [them('The doors lead anywhere. Even the ones that hum.')],
    hit: [[them('Doors do that too.')], [them('Okay.')]],
  },
  'fishland:11': {
    name: 'Walk voice',
    account: [fish('Neighbor status: watching me walk.'), fish('Accounted.')],
    known: [them('So lively. And on record.')],
    hit: [[them('Less lively.')], [them('...I still like to see you.')]],
  },
  'fishland2:19': { ...humming },
  'fishland2:18': {
    name: 'Waiting figure',
    account: [fish('Resident status: waiting.'), fish('Duration: unaccounted for.')],
    known: [them('Being on record makes the waiting shorter. I think.')],
    hit: [[them('That was something to wait through.')], [them('...')]],
  },
  'fishland2:17': {
    name: 'For now',
    account: [fish('Resident status: for now.')],
    known: [them('For now still.')],
    hit: [[them('For now.')], [them('For now.')]],
  },
  'fishland2:16': {
    name: 'Garden figure',
    account: [fish('Resident status: pending garden clearance.')],
    known: [them("They say you come back as a plant. I'd like a big pot.")],
    hit: [[them("Hey. I'm not cleared yet.")], [them('...')]],
  },
  'fishland3:4': {
    ...humming,
    name: 'The big face',
    account: [fish('Face status: unaccounted for. I will account.'), fish('...'), fish('Status: door.')],
    known: [them('*gentle humming, like a door*')],
    becomesDoor: { to: 'fishland4', tx: 14, ty: 8 },
  },
  'fishland4:3': {
    ...humming,
    name: 'Lone hummer',
    known: [them('*gentle humming*'), them('Nobody accounts out here. Thank you.')],
  },
}

// Sprite NPCs. Keyed by baked event id.
export type NpcExtra = {
  name: string
  account: Line[]
  known?: Line[]
  hit: Line[][] // After the last reaction they fight back.
  intangible?: boolean
  foe?: FoeKind
  restored?: Line[] // Spoken after a MED-5 Form turns them back from a plant.
}
const resident = (name: string, extra: Partial<NpcExtra>): NpcExtra => ({
  name,
  account: [fish('Resident status: home.')],
  hit: [[them('Ow.')], [them('Stop that.')], [them('Okay.')]],
  foe: 'neighbor',
  restored: [them('I was a plant for a minute.'), them("Don't tell anyone.")],
  ...extra,
})
export const npcExtras: Record<string, NpcExtra> = {
  'fishland2:12': resident('Neighbor', {
    account: [fish('Neighbor status: worried about me.'), fish('Accounted.')],
    known: [them('You are extra on record today. Everything okay?')],
    hit: [[them('Hey! Fish!')], [them('Is this about work?')], [them('Okay. Okay!')]],
  }),
  'fishland2:15': {
    name: 'Soul',
    account: [fish('Soul status: pending.'), fish('Not my department yet.')],
    known: [them('Accountants sure are something. You are something.')],
    hit: [[{ ...them("*Fish's hand goes through it*"), speaker: null }, them('Accountants sure are something.')]],
    intangible: true,
  },
  'house1:2': resident('Resident', {
    account: [fish('Resident status: normal.')],
    known: [them("That's normal. You doing that? Also normal.")],
    hit: [[them("That's... normal.")], [them("That's not normal.")], [them('NOT NORMAL.')]],
  }),
  'house2:2': resident('Resident', {
    account: [fish('Resident status: feeling good?'), fish('Question mark accounted.')],
    known: [them("I can't sense it anymore. You can, though. I can tell.")],
    hit: [[them('Oh. I sensed that.')], [them('I can sense it again!')], [them('Too much!')]],
  }),
  'house4:2': resident('Resident', {
    account: [fish('Resident status: in house.'), fish('Fish status: also in house.')],
    known: [them('Why are you in my house. Officially.')],
    hit: [[them('Why are you hitting me in my house.')], [them('Get out of my house.')], [them('OUT.')]],
  }),
  'house5:2': resident('Resident', {
    account: [fish('Resident status: looking up.')],
    known: [them('The tower keeps going. So do you, I guess.')],
    hit: [[them('The tower would never.')], [them('Going and going.')], [them('Gone.')]],
  }),
  'house6:2': {
    name: 'Uhh',
    account: [fish('Uhh status: unaccounted for. I will account.')],
    hit: [],
    foe: 'uhh',
  },
}

// Printer events: the original gives each Print Supply a Form from this table.
export const printerLines = {
  prompt: them('Print Supply'),
  empty: them('*the printer is out of paper*'),
  hit: them('*clunk* *whirr*'),
}

export const transferNames: Record<string, string> = {
  lobby: 'Crimson Moon Tower · Lobby',
}

export const openingShots = [
  { image: 'child', caption: 'As a child, Fish stood on a stool to see out the window.' },
  { image: 'teen', caption: 'As a teenager, he leaned on the sill.' },
  { image: 'adult', caption: 'Same window. Fish lights a cigarette.' },
] as const

export const startMap: MapKey = 'intro'
