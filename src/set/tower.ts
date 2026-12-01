// The Moon Tower's residents: Crimson Moon Tower's people, drawn as 2D sprites standing in the
// sets the way Fish does. What each says first is CMT's own line, copied verbatim into the room's
// JSON by tools/blender/tower.py. Their names, Fish's accounting, what they say once on record
// and how they take being hit are new (docs/tower-new-lines.md).
import { say, type Line } from '../commute/content.ts'

const { fish, them } = say

export type TowerGuest = { size: number; name: string; account: Line[]; known: Line[]; hit: Line[][] }
export const guest = (name: string, account: string[], known: string, hit: [string, string], size = 1): TowerGuest => ({
  name, size,
  account: account.map(fish),
  known: [them(known)],
  hit: hit.map((h) => [them(h)]),
})

// Layouts before freestanding hotel furnishings became physics props.
export const towerPreviousLayouts: Record<string, string> = {
  corridor: '1919p5', lobby: 'rxyboo', bar: 'bwm7c1', diner: 'op9t0b', lounge: '1hkmmg5', lostproperty: 'b85mux', laundry: '1dvexnt',
}

export const towerGuests: Record<string, TowerGuest> = {
  'garden:stir': guest('Stir', ['Stir. Bartender.'], 'Hey, Fish. Got a minute?', ['Hey, dawg.', 'Easy.'], 1.58),
  // The atrium.
  'lobby:chandeliers': guest('Chandelier watcher', ['Resident status: looking up.', 'Accounted.'], 'They weep less with you watching.', ["Now I'm weeping.", '...drip.'], 2),
  'lobby:updown': guest('Stair sitter', ['Resident status: between floors.', 'Floor: unaccounted for.'], 'Put me down as down. Or up. Either.', ['Down, then.', '...still the same.']),
  'lobby:lights': guest('Lamp watcher', ['Resident status: suspicious of lamps.'], 'See? It flickered. You understood something.', ['The lights saw that.', '...']),
  // The bar.
  'bar:bartender': guest('Bartender', ['Bartender status: working.', 'Drinks: not on record.'], "Your drink's on record. Now get the hell away from me.", ["Do that again and you're barred.", 'Barred.'], 2),
  'bar:spiders': guest('Regular', ['Resident status: drinking.', 'Spiders: unaccounted for.'], 'If you account the spiders, tell me how many.', ['Was that a spider?', 'It was a spider.']),
  // The diner.
  'diner:cook': guest('Diner cook', ['Cook status: on shift.', 'One plate short.'], 'Let me know if you find that plate.', ['Hey. Hot pan.', 'Still hot.'], 1.55),
  'diner:maddness': guest('Overwhelmed diner', ['Resident status: overwhelmed.', 'Sense: made. Filed.'], 'You filed it? All of it? ...Okay. Okay.', ['See! Maddness!', '...']),
  'diner:peace': guest('Soul at the counter', ['Resident status: no peace.', 'Peace: pending.'], 'Pending is closer than I was.', ['Further now.', '...']),
  // The television lounge.
  'lounge:showing': guest('Television watcher', ['Viewer status: wondering.'], 'You put it on record. Now it has to show something.', ['Shh. It was nearly on.', '...']),
  'lounge:static': guest('Static watcher', ['Viewer status: watching static.', 'Faces: unaccounted for.'], 'One of the faces looked like you. Accounting.', ['Now I see stars.', '...static.']),
  'lounge:furniture': guest('Sitter', ['Resident status: furniture.', '...Resident. Correction filed.'], 'Thanks. The chair was starting to think so too.', ["Furniture doesn't flinch. I flinched.", '...']),
  'lounge:beanbags': guest('Bean bag sitter', ['Resident status: sinking.', 'Rate: slow.'], 'Pull me out when you file the next one.', ['Oof. Sinking faster.', '...']),
  'lounge:lookup': guest('Upward resident', ['Resident status: looking up.', "I look at the floor. It's where the accounts are."], 'There are accounts up there too.', ['Ow. That was down.', '...'], 2),
  'lounge:singer': guest('Singer', ['Resident status: singing.', 'Tune: happy. Accounted.'], 'la la la la on the record la la', ['la... la?', '...'], 2),
  // The pool.
  'pool:sun': guest('Swimmer', ['Resident status: dry.', 'Sun: not on file.'], "It's on file? Where? ...Never mind. I remember it.", ["That's not the sun.", '...']),
  // Lost property.
  'lostproperty:lost': guest('Claimant', ['Resident status: missing something.', 'Item: unaccounted for.'], "If you find it, it's mine. Probably.", ["Was it that? It wasn't that.", '...']),
  // The laundry.
  'laundry:wheel': guest('Sheet', ['Resident status: linen.', '...Resident. Spinning.'], 'Forever, filed. Thank you.', ['Spin.', '...spin.']),
  // The guest corridor.
  'corridor:walls': guest('Night guest', ['Resident status: listening to walls.', 'Walls: accounted. Ears pending.'], 'The walls heard you do that.', ['The walls saw that.', '...'], 2),
}
