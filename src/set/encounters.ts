// Where Fish meets the Eyes and the Hands: every area of the game, from the first street to the
// business floors (docs/combat.md). Each is placed on floor Fish can walk to, clear of doors and
// people, with what it needs nearby: an Eye a long view to watch, a Hand loose things to throw.
// A foe Fish defeats stays defeated: the room remembers. The Uhh has its own house (room.ts).
import type { FoeKind } from './foes.ts'
import type { V3 } from './room.ts'

export type Encounter = { id: string; foe: FoeKind; at: V3; facing: { x: number; z: number } }
const E = (id: string, foe: FoeKind, x: number, z: number, fx: number, fz: number, y = 0): Encounter => ({ id, foe, at: { x, y, z }, facing: { x: fx, z: fz } })

export const encounters: Record<string, Encounter[]> = {
  // Fishland. A Hand by the buckets on the first street: the first fight, a minute from home.
  fishland: [E('fishland:hand:0', 'hand', 8.6, 15.9, 0, -1)],
  // The canal quarter: two Eyes watching the quays.
  fishland2: [E('fishland2:eye:0', 'eye', 16.9, 2.6, 0, 1), E('fishland2:eye:1', 'eye', 25.1, 15.9, -1, 0)],
  // The swirl-painted path: a Hand by the crate, an Eye at the far end looking back down it.
  fishland3: [E('fishland3:hand:0', 'hand', 25.6, 13.4, 1, 0), E('fishland3:eye:0', 'eye', 9.9, 14.1, 1, 0)],
  fishland4: [E('fishland4:eye:0', 'eye', 21.4, 8.6, -1, 0)],
  // The chamber inside the big face: an Eye guarding the Form on the ledge.
  faceroom: [E('faceroom:eye:0', 'eye', 9.9, 7.4, -1, 0)],
  // The Moon Tower. The atrium, the diner, the pool and the guest rooms stay calm.
  bar: [E('bar:hand:0', 'hand', 1.4, 5.4, 1, 0)],
  lounge: [E('lounge:eye:0', 'eye', 13.9, 1.9, -1, 0), E('lounge:eye:1', 'eye', 12.6, 9.9, -1, 0)],
  lostproperty: [E('lostproperty:hand:0', 'hand', 10.6, 8.9, -1, 0)],
  laundry: [E('laundry:hand:0', 'hand', 10.6, 4.4, -1, 0)],
  // At the far end of the guest corridor, past the open doors, an Eye looks back along it.
  corridor: [E('corridor:eye:0', 'eye', 24.9, 5.1, -1, 0)],
  // The business floors: fbq-1's Eyes in the hallway and the waiting room, Hands in the back offices.
  hallway: [E('hallway:eye:0', 'eye', 15.6, 3.4, 1, 0), E('hallway:eye:1', 'eye', 8.6, 3.9, 1, 0)],
  officelobby: [E('officelobby:eye:0', 'eye', 15.4, 12.9, -1, 0)],
  accounts: [E('accounts:hand:0', 'hand', 12.9, 7.1, -1, 0)],
  supply: [E('supply:hand:0', 'hand', 5.1, 8.6, 0, -1), E('supply:hand:1', 'hand', 10.9, 7.1, -1, 0)],
}
