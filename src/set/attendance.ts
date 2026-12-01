// Guy's desk won't take the correction: the boss of Out to Lunch (docs/bosses.md). It isn't Guy.
// It's the attendance terminal on his desk, the one that said GUY: PRESENT when Fish sat down.
// "The desk counts the chair": while Guy's chair is at the desk, somebody is present and nothing
// Fish does to the terminal counts. Get the chair away (knock it, carry it, throw it, burn it)
// and the terminal can be hurt. It glares like an Eye, and winds up to clock the chair back in,
// which a blow interrupts. Its bar is the attendance score, 100 down to 99: the fight is over one
// point. The rules are in sim.ts ("Guy's desk"); this is where it stands and what it says.
import { say, type Line } from '../commute/content.ts'
import { profiles } from './foes.ts'
import { outToLunch } from './outToLunch.ts'
import type { NpcPlace } from './room.ts'

export const TERMINAL = 'office:terminal'
export const terminalSprite = 'enemies/attendance-terminal.png'
const { fish, them } = say
const screen = (text: string): Line => ({ face: '', speaker: TERMINAL, text })

// Beside Guy's desk, up off it.
export const terminalPlace = (at: { x: number; y: number; z: number }): NpcPlace => ({
  id: TERMINAL,
  name: 'Attendance terminal',
  kind: 'foe',
  foe: 'terminal',
  at,
  facing: { x: 0, z: 1 },
  look: { battler: 'attendance-terminal', height: profiles.terminal.height, lettered: true },
  talk: [them('...')],
  account: [fish('Terminal status: counting.'), fish('It counts the chair.')],
  hit: [],
})

export const attendanceLines = {
  // Fish enters the correction at Guy's desk, with both findings.
  arrives: [
    them('*Fish types it in. GUY: AT LUNCH, 12 TO 1.*'),
    screen('GUY: PRESENT'),
    fish('He was at the diner. The cook has his plate.'),
    screen('CHAIR: OCCUPIED. GUY: PRESENT.'),
    fish('The chair was me.'),
    screen('FISH: NOT ON FILE AT THIS DESK.'),
    them('*The screen comes up off the desk. The office finds somewhere else to be.*'),
  ],
  again: [fish('Correction. Again.'), screen('GUY: PRESENT'), them('*The screen comes up off the desk.*')],
  // Said over the fight, floating, never in a box.
  present: 'PRESENT', // A blow while the chair is at the desk.
  clockingIn: 'CLOCKING IN…',
  clockedIn: 'CLOCKED IN',
  argues: ['ATTENDANCE: PERFECT.', 'NOON: ACCOUNTED FOR.', 'CHAIR: COUNTED.', 'GUY: PRESENT.'],
  door: 'correction pending',
  // The score reaches 99.
  corrected: [
    them('*The cursor blinks for a while.*'),
    screen('GUY: AT LUNCH, 12 TO 1.'),
    screen('CORRECTION: PENDING SIGNATURE.'),
    fish('Correction: entered.'),
    them('*The screen sits back down on the desk. The office comes back in, one at a time.*'),
  ],
  // At Guy's desk afterwards.
  settled: [them('GUY: AT LUNCH, 12 TO 1. CORRECTION: PENDING SIGNATURE.'), fish('Entered.')],
}
export const deskIds = [outToLunch.desk, outToLunch.chair, outToLunch.monitor]
