// The Forms machines: where pay turns into Forms (docs/game-design.md, the core loop). A machine is
// a heavy, bolted prop; Use opens its window, and buying spends the casebook's balance (cases.ts)
// and adds the Form to what Fish carries. The rules are in sim.ts (Sim.buy); the menu is in main.ts.
// Prices are first guesses, against 100$ a case.
import { say, type FormId, type Line } from '../commute/content.ts'
import type { PropPlace } from './room.ts'

// Where the machines stand, merged into those rooms as they're built (maps.ts), so rebuilding a
// room in Blender keeps them; always, so saves from before they were installed get them too. Each
// is backed against a wall, faces the camera and stands clear of doors, people and the ways
// through (found with the room's own physics, and checked by the walk-every-door tests).
const machine = (room: string, x: number, z: number): PropPlace => ({ id: `${room}:vending`, kind: 'vending', at: { x, y: 0, z }, bolted: true, known: true, always: true })
export const MACHINES: Record<string, PropPlace> = {
  fishland4: machine('fishland4', 16.0, 6.75), // On the plaza, against the swirl wall, before the tower.
  lostproperty: machine('lostproperty', 12.75, 0.5), // By the claims counter, second gallery.
  corridor: machine('corridor', 21.5, 0.75), // Third gallery, on the way to the garden.
  officelobby: machine('officelobby', 19.0, 0.5), // The waiting room, by the offices.
}

export const PRICES: Record<FormId, number> = { 'MED-5': 40, 'MED-p': 15, 'DEF-a2': 25, 'DEF-b2': 25, 'ART-f': 35 }
export const STOCK: FormId[] = ['MED-5', 'MED-p', 'DEF-a2', 'DEF-b2', 'ART-f']
// What each one is for, on the machine's card, so a player can choose before buying.
export const BLURB: Record<FormId, string> = {
  'MED-5': 'Restores up to 500 HP. Mends what Fish hit.',
  'MED-p': 'Cures poison.',
  'DEF-a2': 'A third less damage for 10 s. Or: bolts a thing down.',
  'DEF-b2': 'A foe takes half again as much. Or: unbolts a thing.',
  'ART-f': 'Fire damage, may burn. Or: sets a thing alight.',
}

const { fish, them } = say
export const vendingLines = {
  // Account on the machine.
  account: (balance: number): Line[] => [fish('Machine status: vending.'), fish(`Balance: ${balance}$. ${balance ? 'Spendable.' : 'Payday is at work.'}`)],
  broke: (form: FormId, balance: number): Line[] => [them('*INSUFFICIENT ACCOUNTS*'), fish(`${form} is ${PRICES[form]}$. I have ${balance}$.`)],
  bought: (form: FormId): string => `+1 ${form} · −${PRICES[form]}$`,
  hit: 'clunk',
}
