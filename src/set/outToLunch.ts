// Guy asks Fish to check his own attendance. The two pieces of evidence can
// be collected in either order; the desk experiment requires sitting in the chair.
// Guy is a genuinely human man, earnest and good at his job; that isn't a reveal. Fish, who is
// sure he is human too, is a little in awe of him.
import { say, type Line } from '../commute/content.ts'
import type { Readout, Reply, Touch } from './cases.ts'

export const outToLunch = {
  guy: 'office:guy',
  chair: 'office-desk-3-chair',
  desk: 'office-desk-3',
  monitor: 'office-desk-3-monitor0',
  lunch: 'diner:lunch',
  cook: 'diner:cook',
}
export type LunchState = {
  accepted: boolean
  lunchSeen: boolean
  chairTested: boolean
  filed: boolean
  awaitingPay: boolean
  trayChecked: boolean
  seenGuy: boolean // Fish has had his first good look at him (guySighting).
  corrected: boolean // Guy's desk took the correction: its terminal beaten (attendance.ts).
  correctedTried?: boolean // He has fought it before: a shorter introduction.
}

export function readLunch(saved?: Partial<LunchState> | null): LunchState {
  const filed = saved?.filed === true
  return {
    accepted: filed || saved?.accepted === true,
    lunchSeen: filed || saved?.lunchSeen === true,
    chairTested: filed || saved?.chairTested === true,
    filed,
    awaitingPay: filed && saved?.awaitingPay === true,
    trayChecked: filed && saved?.trayChecked === true,
    seenGuy: saved?.seenGuy === true,
    corrected: filed || saved?.corrected === true,
    correctedTried: saved?.correctedTried === true || undefined,
  }
}

const { fish } = say
const guy = (text: string): Line => ({ face: '', speaker: outToLunch.guy, text })
const cook = (text: string): Line => ({ face: '', speaker: outToLunch.cook, text })
const paper = (text: string): Line => ({ face: '', speaker: null, text })
export const lunchReady = (c: LunchState) => c.accepted && c.lunchSeen && c.chairTested && c.corrected && !c.filed
// Both findings in hand, and Guy's desk still says present: the correction has to be entered there.
export const correctionDue = (c: LunchState) => c.accepted && c.lunchSeen && c.chairTested && !c.corrected && !c.filed

export const guyAtLunch = (c: LunchState) => c.accepted && !c.filed && !(c.lunchSeen && c.chairTested && c.corrected)

// The first time Fish is near enough to Guy to get a good look at him, wherever that is.
export const SIGHTING_RANGE = 2.2
export function guySighting(c: LunchState): Line[] | null {
  if (c.seenGuy) return null
  c.seenGuy = true
  return [
    fish('...'),
    fish('His skin... so smooth...'),
    fish('I wish I could wear it.'),
    guy('A great day to be human! :)'),
    fish('Yeah, man.'),
  ]
}

export function lunchBrief(c: LunchState): Reply {
  c.accepted = true
  return {
    changed: true, se: 'Book1',
    lines: [
      paper('*The envelope says FISH. Under that, smaller: Guy, Top Accountant.*'),
      fish('Oh. The other accountant.'),
      paper('Fish,'),
      paper('The Manager circled my noons. My desk says I was here for every one of them.'),
      paper('I wasn’t. I take lunch, twelve to one, every day. That hour is in my attendance score.'),
      paper('So my score is wrong, and it’s wrong in my favour. Would you audit me?'),
      paper('The diner can tell you where I eat. My chair can tell you how the desk counts.'),
      paper('Thanks. Guy.'),
      fish('He sits two desks away.'),
      fish('He wants me to audit him. Against himself.'),
      fish('I thought it would be the other way around.'),
      { ...guy('You got it! Thanks, Fish. It’s noon, so that’s me off to lunch.'), cue: 'hop' },
    ],
  }
}

export function lunchReport(c: LunchState, pay: number): Readout {
  return {
    title: 'Out to Lunch',
    question: 'Was Guy at his desk at noon?',
    known: [
      { text: c.lunchSeen ? 'Guy eats his usual in the diner at noon.' : 'Catch Guy at lunch or ask at the diner counter.', done: c.lunchSeen },
      { text: c.chairTested ? 'Fish sat in Guy’s chair. The desk recorded Guy present.' : 'Sit in Guy’s office chair and read the attendance display.', done: c.chairTested },
      ...(c.lunchSeen && c.chairTested ? [{ text: c.corrected ? 'Guy’s desk took the correction.' : 'Enter the correction at Guy’s desk.', done: c.corrected }] : []),
    ],
    filing: c.awaitingPay ? 'Correction signed. Collect your pay at your desk.' : c.filed ? `Filed. Attendance corrected and signed by Guy. ${pay}$ paid.` : lunchReady(c) ? 'Ready to file at your desk.' : correctionDue(c) ? 'Guy’s desk still says present.' : 'Return to your desk with both findings.',
  }
}

export function lunchRecord(c: LunchState): Reply {
  return { changed: false, lines: [
    fish('Case: Out to Lunch.'),
    fish(c.lunchSeen ? 'Lunch: Guy eats in the diner at noon.' : 'Lunch: ask at the diner.'),
    fish(c.chairTested ? 'Chair: I sat in it. Guy got the hour.' : 'Chair: sit in it while he’s out of it.'),
    ...(correctionDue(c) ? [fish('His desk: still says present.'), fish('I should enter the correction there before I file.')] : []),
    fish(lunchReady(c) ? 'Ready to file.' : 'Not ready to file.'),
  ] }
}

export function lunchFieldwork(c: LunchState, t: Touch): Reply | null {
  if (!c.accepted || c.filed) return null
  if (t.kind === 'npc' && t.id === outToLunch.guy && t.verb === 'use') {
    if (t.room === 'diner') {
      if (c.lunchSeen) return { changed: false, lines: [guy('I always wrap the other half. Otherwise I eat it.')] }
      c.lunchSeen = true
      return { changed: true, se: 'Book1', lines: [
        paper('*Guy folds wax paper over half a cheese sandwich.*'),
        guy('Fish! You came down.'),
        fish('Do you always come down at noon?'),
        guy('Every day. Twelve to one. Half here, and half for later.'),
        fish('And who is at your desk?'),
        guy('Nobody. That’s what I need you to write down.'),
        fish('Guy: at lunch.'),
      ] }
    }
    return { changed: false, lines: [guy(lunchReady(c) ? 'Got it? I brought a pen.' : 'Thank you for doing this. The chair is free.')] }
  }
  if ((t.kind === 'spot' && t.id === outToLunch.lunch) || (t.kind === 'npc' && t.id === outToLunch.cook && t.verb === 'use')) {
    if (c.lunchSeen) return { changed: false, lines: [cook('His other half is wrapped. He takes it back upstairs.')] }
    c.lunchSeen = true
    return { changed: true, se: 'Book1', lines: [
      paper('*Half a cheese sandwich on a plate. The other half is wrapped in wax paper.*'),
      cook('That’s Guy’s. Don’t unwrap it.'),
      fish('He ordered already?'),
      cook('Never has to. Twelve o’clock, same stool. Half here, half upstairs.'),
      fish('Every day?'),
      cook('Every day. Yesterday I forgot the paper, so he took the plate. I’d like that back.'),
      fish('Guy: at lunch.'),
    ] }
  }
  if (t.kind === 'prop' && t.id === outToLunch.chair && t.verb === 'use' && !c.chairTested) {
    c.chairTested = true
    return { changed: true, sit: true, se: 'Book1', lines: [
      paper('*Fish sits. The chair gives a little. The screen wakes up.*'),
      paper('GUY: PRESENT'),
      fish('...'),
      fish('I haven’t done anything yet.'),
      paper('TOP ACCOUNTANT: GUY'),
      fish('For a second there, I was top accountant.'),
      fish('Person in chair: me. Person on record: Guy.'),
      fish('The desk counts the chair.'),
    ] }
  }
  return null
}

export function lunchFiling(pay: number, resume = false): Reply {
  return { changed: true, turn: [outToLunch.guy], se: 'Book1', lines: [
    ...(resume ? [] : [
      { ...guy('Is that mine? I brought a pen.'), cue: 'approach' as const },
      fish('Finding: at noon, Guy was at lunch. Per the diner.'),
      fish('I sat in his chair, and his desk counted me as him.'),
      fish('The desk counts the chair, not the accountant.'),
      paper('ATTENDANCE SCORE: 100 → 99.'),
      paper('*Guy signs on the line.*'),
      guy('Good. I thought I was gonna have to stop taking lunch.'),
      fish('You could’ve just let it count.'),
      guy('Yeah, but I wasn’t here.'),
      paper('*accounts logged*'),
    ]),
    { face: '', speaker: 'office:manager', cue: 'approach', text: 'Which one of you was my best accountant at twelve?' },
    fish('The chair, manager.'),
    { face: '', speaker: 'office:manager', cue: 'hop', text: 'Congratulations, chair!' },
    paper('*The Manager waits for the chair to say a few words.*'),
    { face: '', speaker: 'office:manager', cue: 'jabber', text: 'Speech. Speech. SPEECH.' },
    guy('It swivels.'),
    { face: '', speaker: 'office:manager', cue: 'shout', text: 'IT MAY DO SO ON ITS OWN TIME.' },
    { face: '', speaker: 'office:manager', text: 'FishyWishy. Take your pay before it gets that too.' },
    { ...paper(`*${pay}$ has been deposited into your account*`), cue: 'lunch-pay' },
    fish('One more assignment.'),
    paper('*The bottom of the in-tray is showing.*'),
  ] }
}
