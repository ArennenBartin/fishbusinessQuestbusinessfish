// Room 702's Inventory: the pool plant's boss (docs/bosses.md). Once Fish has seen the plant at the
// pool and established that it lives there, he goes up to Room 702, the Porch, to check its listing,
// which still lists the plant on the porch. The listing won't be amended: it comes off the wall,
// the room's bed, rocking chair and painting get up behind it, and the door shuts until it's
// settled. The listing can't be hurt while anything it lists still stands: the bed slams like the
// Uhh, the rocking chair rocks back and charges, the painting glares like an Eye, and the listing
// winds up to relist whatever Fish has struck off (a blow interrupts it). Strike off all three and
// one blow amends it: the plant lives at the pool. The rules are in sim.ts; this is who stands
// where and what they say.
import { say, type Line } from '../commute/content.ts'
import { profiles, type InventoryKind } from './foes.ts'
import type { NpcPlace, V3 } from './room.ts'

const { fish, them } = say
export const LISTING = 'pool:inventory:listing'
const card = (text: string): Line => ({ face: '', text, speaker: LISTING })

// What the listing lists, in its order: the order they're struck off by testimony, too.
export const ITEMS = ['bed', 'rocker', 'painting'] as const satisfies readonly InventoryKind[]
export type Item = (typeof ITEMS)[number]
export const itemId = (k: Item) => `pool:inventory:${k}`
export const LINE_TEXT: Record<Item, string> = { bed: '1 BED', rocker: '1 ROCKING CHAIR', painting: '1 PAINTING' }

// The Porch's listing, on the wall by its door: what Fish checks, and what comes off the wall.
export const WALL_LISTING = 'porch:listing'

const at = (x: number, z: number): V3 => ({ x, y: 0, z })
const where: Record<InventoryKind, { at: V3; facing: { x: number; z: number } }> = {
  // In the open strip inside the Porch's door; the painting off by the wall it hangs on.
  listing: { at: at(4.45, 1.3), facing: { x: 0, z: 1 } }, // Just under where it hung.
  bed: { at: at(9.8, 2.2), facing: { x: -1, z: 0 } },
  rocker: { at: at(7.4, 3.0), facing: { x: -1, z: 0 } },
  painting: { at: at(2.4, 7.0), facing: { x: 0, z: -1 } },
}
const names: Record<InventoryKind, string> = { listing: 'Room 702 listing', bed: '1 Bed', rocker: '1 Rocking chair', painting: '1 Painting' }
const account: Record<InventoryKind, Line[]> = {
  listing: [fish('Listing status: disputing.'), fish('It lists a plant it does not have.')],
  bed: [fish('Bed status: made.'), fish('It wants to be slept in. Not by me.')],
  rocker: [fish('Rocking chair status: rocking.'), fish('Nobody in it.')],
  painting: [fish('Painting status: hanging. In the air.'), fish('It is a painting of a porch at noon.')],
}

export function inventoryPlace(kind: InventoryKind): NpcPlace {
  const w = where[kind]
  return {
    id: kind === 'listing' ? LISTING : itemId(kind as Item),
    name: names[kind],
    kind: 'foe',
    foe: kind,
    at: { ...w.at },
    facing: { ...w.facing },
    look: { battler: `inventory-${kind}`, height: profiles[kind].height, lettered: kind === 'listing' }, // Its writing must read.
    talk: [them('...')],
    account: account[kind],
    hit: [],
  }
}
export const inventoryPlaces = (): NpcPlace[] => (['listing', ...ITEMS] as const).map(inventoryPlace)
export const inventorySprites = (['listing', ...ITEMS] as const).map((k) => `enemies/inventory-${k}.png`)

export const inventoryLines = {
  // Fish checks the listing, with the plant's residence established.
  arrives: [
    fish('Room 702. Listing.'),
    them('1 bed · 1 rocking chair · 1 painting · 1 plant, potted, on the porch'),
    fish('The plant lives at the pool now. This needs amending.'),
    them('*The listing comes off the wall.*'),
    card('NO.'),
    them('*Behind it, the room gets up.*'),
    card('ROOM 702. 1 BED. 1 ROCKING CHAIR. 1 PAINTING. 1 PLANT, POTTED, ON THE PORCH.'),
    fish('It is not on the porch.'),
    card('IT IS LISTED ON THE PORCH.'),
    fish('Then the listing is wrong.'),
    card('THE LISTING IS NEVER WRONG.'),
    them('*The door shuts.*'),
  ],
  // Back again, after it got the better of him.
  again: [fish('Room 702. Listing.'), them('*The listing comes off the wall again.*'), card('STILL ON THE PORCH.'), them('*The door shuts.*')],
  // After: the listing on the wall, as amended.
  settled: [fish('Room 702. Listing.'), them('1 bed · 1 rocking chair · 1 painting · 1 plant, potted, at the pool'), fish('Amended.')],
  listed: 'listed', // A blow on the listing while its items stand.
  // Said over the fight as it goes (floating, not in a box), so nothing stops it.
  relisted: (k: Item): string => `RELISTED: ${LINE_TEXT[k]}`,
  // Accounting the listing mid-fight: Fish reads it his finding, once, and it strikes a line.
  finding: (basis: string[], k: Item): Line[] => [
    fish('For the record.'),
    ...basis.map((b) => fish(b)),
    card('...'),
    them(`*The listing strikes a line: ${LINE_TEXT[k]}.*`),
  ],
  findingAgain: [fish('I have said it.'), card('THE LISTING IS NEVER WRONG.')],
  lastLine: ['1 PLANT, POTTED, ON THE PORCH.', 'One line left. Amend it.'],
  amended: [
    them('*The listing amends itself.*'),
    card('1 PLANT, POTTED, AT THE POOL.'),
    fish('Residence: defended.'),
  ],
  argues: ['IT IS LISTED.', 'PORCH PROPERTY.', 'ROOM 702 IS INCOMPLETE.', 'NEVER WRONG.'],
  relisting: 'RELISTING…',
}
