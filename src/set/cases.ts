// Field assignments: the cases Fish takes at his desk, works in the open Tower and files back at
// the desk. A case's progress is its own record, the casebook, kept apart from the Ledger: what
// Fish has put on record is one thing, what he has established is another. The rules here never
// touch the physics; the Sim asks them what a touch means for a case (docs/cases.md).
//
// The first case is the pool plant. Room 702 (the Porch) lists a plant; it is at the pool. The
// question is whether it lives there now. Seeing it is not an answer: Fish verifies residence by
// asking the swimmer, who is always at the pool, or by accounting the pool's bucket, which has
// the plant's watering schedule taped to it. Either is enough. Every line is new writing except
// the Manager's, which keep the recovered RPG Maker skits ("The Office Assignment", "Field
// Accounting and Payout") where they still fit. All of them: docs/case-new-lines.md.
import type { Cue, Line } from '../commute/content.ts'
import { correctionDue, lunchBrief, lunchFieldwork, lunchFiling, lunchReady, lunchRecord, lunchReport, outToLunch, readLunch, type LunchState } from './outToLunch.ts'
import { STIR, gardenBrief, readStir, stirDesk, stirReport, stirVisit, type StirState } from './stirAudit.ts'
export { correctionDue, outToLunch, lunchReady } from './outToLunch.ts'

type PaidCase = 'pool-plant' | 'out-to-lunch'
export type CaseId = PaidCase | 'stir'
// Things Fish can look into for a case. Stable: saves keep them.
export type Lead = 'listing' | 'swimmer' | 'bucket'
export type Finding = { answer: string; basis: Lead[] }
export type CaseState = {
  accepted: boolean // He took the brief at his desk.
  found: boolean // He has seen the subject himself.
  verified: boolean // He has established the answer.
  filed: boolean // Filed at the desk, once.
  inventory?: boolean // Room 702's Inventory beaten: the listing amended (inventory.ts).
  inventoryTried?: boolean // He has fought it before: it skips the long introduction.
  leads: Lead[] // What he has looked into, in the order he did.
  finding: Finding | null // What he filed.
}
export type Casebook = { cases: { 'pool-plant': CaseState; 'out-to-lunch': LunchState; stir: StirState }; balance: number; paid: string[] }

export const CASE_IDS: CaseId[] = ['pool-plant', 'out-to-lunch', 'stir']
// A first guess, to be tuned once there is something to spend it on (docs/cases.md).
export const PAY: Record<PaidCase, number> = { 'pool-plant': 100, 'out-to-lunch': 100 }
// What proves residence, as against what only points the way.
const PROOF: Lead[] = ['swimmer', 'bucket']

// The things in the Tower the pool plant's case reads.
export const poolPlant = {
  desk: 'office-desk-4',
  manager: 'office:manager',
  plant: 'pool:plant',
  swimmer: 'pool:sun',
  bucket: 'pool:bucket:0',
  listing: 'porch:listing',
}

const freshCase = (): CaseState => ({ accepted: false, found: false, verified: false, filed: false, leads: [], finding: null })
export const freshBook = (): Casebook => ({ cases: { 'pool-plant': freshCase(), 'out-to-lunch': readLunch(), stir: readStir() }, balance: 0, paid: [] })

// A casebook from a save, or a fresh one for a save from before there were cases. Anything that
// isn't what it should be is left at its fresh value rather than trusted.
export function readBook(v: unknown): Casebook {
  const book = freshBook()
  const src = v as Partial<Casebook> | null
  if (!src || typeof src !== 'object') return book
  if (typeof src.balance === 'number' && Number.isFinite(src.balance)) book.balance = src.balance
  if (Array.isArray(src.paid)) book.paid = src.paid.filter((p): p is string => typeof p === 'string')
  const c = src.cases?.['pool-plant']
  if (c && typeof c === 'object') {
    const into = book.cases['pool-plant']
    for (const k of ['accepted', 'found', 'verified', 'filed'] as const) into[k] = c[k] === true
    if (c.inventory === true || into.filed) into.inventory = true
    if (c.inventoryTried === true) into.inventoryTried = true
    into.leads = Array.isArray(c.leads) ? [...new Set(c.leads.filter((l): l is Lead => l === 'listing' || PROOF.includes(l as Lead)))] : []
    const f = c.finding
    into.finding = f && typeof f.answer === 'string' && Array.isArray(f.basis) ? { answer: f.answer, basis: f.basis.filter((l) => PROOF.includes(l)) } : null
  }
  if (book.cases['pool-plant'].filed) book.cases['out-to-lunch'] = readLunch(src.cases?.['out-to-lunch'])
  // Fish can meet Guy before there's a case about him; that first look is kept either way.
  else book.cases['out-to-lunch'].seenGuy = src.cases?.['out-to-lunch']?.seenGuy === true
  if (book.cases['out-to-lunch'].trayChecked) book.cases.stir = readStir(src.cases?.stir)
  // Filed means paid for: a save made between the two is settled here, not paid twice.
  for (const id of CASE_IDS) {
    if (id === 'stir') continue // The final file carries a statement, without a pay transaction.
    if (id === 'out-to-lunch' && book.cases[id].awaitingPay) continue
    if (book.cases[id].filed && !book.paid.includes(`pay:${id}`)) book.paid.push(`pay:${id}`)
  }
  return book
}

export const ready = (c: CaseState) => c.accepted && c.found && c.verified && !!c.inventory && !c.filed
// Once Fish has seen the plant at the pool and established that it lives there, Room 702's listing
// needs amending: checking it there brings on the Inventory (inventory.ts).
export const inventoryDue = (c: CaseState) => c.found && c.verified && !c.inventory && !c.filed

// --- Lines -------------------------------------------------------------------------------------
const fish = (text: string): Line => ({ face: 'Actor1', text })
const by = (speaker: string) => (text: string): Line => ({ face: '', text, speaker })
const told = (text: string): Line => ({ face: '', text, speaker: null }) // Narration: nobody's portrait.
const manager = by(poolPlant.manager)
// A line acted out: see Cue.
const acted = (line: Line, cue: Cue): Line => ({ ...line, cue })
const swimmer = by(poolPlant.swimmer)

const basisLine: Record<Lead, string> = {
  listing: '',
  swimmer: 'Per the swimmer: it came down from the porch and stayed.',
  bucket: 'Per the bucket: watered here, daily.',
}
const basisName: Record<Lead, string> = { listing: 'the listing', swimmer: 'the swimmer', bucket: 'the bucket' }

// "The Office Assignment", adapted: the Manager greets the office, then gives Fish the case.
function brief(c: CaseState): Line[] {
  const lines = [
    acted(manager('Greetings office!'), 'hop'),
    by('office:typist')('Morning.'),
    by('office:window')("Mornin'"),
    acted(by('office:plants')('*Yawn*'), 'yawn'),
    fish('morning.'),
    acted(manager('Manager manager manager manager manager manager'), 'jabber'),
    manager("As your manager, I manager that today's assignments..."),
    manager('Will be as usual thank you for your time.'),
    acted(manager('Hi FishyWishy.'), 'approach'),
    manager('It looks like the days have been short, and the nights long, yes?'),
    fish('Yes manager.'),
    acted(manager('he hoo!'), 'hop'),
    manager('I have just the tasks for you today. Field accounting.'),
    manager('Room 702 lists one plant. Potted. On the porch.'),
    manager('Somebody has seen it at the pool.'),
    manager('Does it live there now? Find out. Then file it.'),
  ]
  // Fish may have been there already: what he knows comes with him.
  if (c.found) lines.push(fish('I have seen it. At the pool. The pot says 702.'))
  if (inventoryDue(c)) lines.push(fish('It lives there. Room 702 still lists it on the porch.'), manager('Then go and check on Room 702, FishyWishy! Up you go!'), fish('Yes manager.'))
  else if (c.found && c.verified) lines.push(fish('It lives there. Residence: established.'), acted(manager('Then file it, FishyWishy! Right there! he hoo!'), 'hop'), fish('Yes manager.'))
  else if (c.found) lines.push(manager('Seeing is a start. Living is a whole thing.'), fish('Yes. I could stretch legs.'), acted(manager('Then what are you doing here? Go! Begone!'), 'shout'))
  else lines.push(fish('Yes. I could stretch legs.'), acted(manager('Then what are you doing here? Go! Begone!'), 'shout'))
  lines.push(told('*A folder lands in the in-tray.*'))
  return lines
}

// What the in-tray says while the case is open and not ready: the question, what he has, what's missing.
function record(c: CaseState): Line[] {
  const basis = c.leads.filter((l) => PROOF.includes(l))
  const lines = [
    fish('Case: the pool plant.'),
    fish('Listed: Room 702, the Porch. One plant, potted.'),
    fish('Question: does it live at the pool now?'),
    fish(c.found ? 'Plant: seen at the pool. That is presence.' : 'Plant: not seen yet. Reported at the pool.'),
    fish(c.verified ? `Residence: established. Per ${basis.map((l) => basisName[l]).join(' and ')}.` : 'Residence: not established.'),
  ]
  if (!c.verified) lines.push(fish('Somebody at the pool might know. Or something there might show it.'))
  else if (!c.found) lines.push(fish('I should see it myself before I file.'))
  else if (!c.inventory) lines.push(fish('Room 702: still lists it on the porch.'), fish('I should check on Room 702 before I file.'))
  lines.push(fish('Not ready to file.'))
  return lines
}

// "Field Accounting and Payout", adapted: what Fish established goes on file, then payday.
function file(c: CaseState, paid: boolean): Line[] {
  const basis = c.leads.filter((l) => PROOF.includes(l))
  return [
    fish('Case: the pool plant.'),
    fish('Finding: it lives at the pool now.'),
    fish('Room 702 is listing a plant it does not have.'),
    ...basis.map((l) => fish(basisLine[l])),
    told('*accounts logged*'),
    ...(paid ? [told(`*${PAY['pool-plant']}$ has been deposited into your account*`)] : []),
    manager('...'),
    acted(manager('COUGH COUGH COUGH COUGH COUGH'), 'cough'),
    acted(manager("IF YOU AREN'T FISH BEGONE."), 'begone'),
    fish('Yes manager, I will do more field accounting.'),
    told('*An envelope slips out from under the plant folder. GUY, TOP ACCOUNTANT. For Fish.*'),
  ]
}

// --- What a touch means for a case ---------------------------------------------------------------
export type Touch = { room?: string; verb: 'use' | 'account'; kind: 'prop' | 'npc' | 'spot' | 'piece'; id: string }
export type Reply = {
  lines: Line[]
  changed: boolean // The casebook changed: save now.
  turn?: string[] // People who turn to face Fish.
  pay?: number // Deposited, once.
  startStir?: true // The garden conversation leads straight into the attempt to leave.
  sit?: boolean // Sit in the tested chair while the attendance display answers.
  se?: string
}

const addLead = (c: CaseState, l: Lead) => {
  if (c.leads.includes(l)) return false
  c.leads.push(l)
  return true
}

function deposit(book: Casebook, id: PaidCase): number {
  const tx = 'pay:' + id
  if (book.paid.includes(tx)) return 0
  book.paid.push(tx)
  book.balance += PAY[id]
  return PAY[id]
}

// The receipt is the transaction boundary. A reload during the skit leaves payday at the desk.
export function collectLunchPay(book: Casebook): number {
  const lunch = book.cases['out-to-lunch']
  if (!lunch.filed || !lunch.awaitingPay) return 0
  lunch.awaitingPay = false
  return deposit(book, 'out-to-lunch')
}

// What happens when Fish uses or accounts for something a case cares about. null: nothing to do
// with any case, and the thing does what it always does.
export function respond(book: Casebook, t: Touch): Reply | null {
  const c = book.cases['pool-plant']
  const known = c.accepted || c.found // He knows there is something to look into.
  const id = t.id

  if (c.filed) {
    const lunch = book.cases['out-to-lunch']
    if (t.kind === 'piece' && id === poolPlant.desk) {
      if (t.verb === 'account') {
        if (lunch.trayChecked) return { lines: [fish(book.cases.stir.filed ? 'Case status: filed.' : book.cases.stir.heard ? 'Stir’s account: ready to file.' : 'One open file. Garden arrival.')], changed: false }
        const note = !lunch.accepted ? 'In-tray: one letter. From Guy.' : lunch.filed ? 'In-tray: empty.' : 'In-tray: Out to Lunch.'
        return { lines: [fish(note)], changed: false }
      }
      if (!lunch.accepted) return lunchBrief(lunch)
      if (lunch.awaitingPay) return lunchFiling(PAY['out-to-lunch'], true)
      if (lunch.filed) {
        if (lunch.trayChecked) return stirDesk(book.cases.stir)
        lunch.trayChecked = true
        return gardenBrief()
      }
      if (!lunchReady(lunch)) return lunchRecord(lunch)
      lunch.filed = true
      lunch.awaitingPay = true
      return lunchFiling(PAY['out-to-lunch'])
    }
    if (lunch.trayChecked && t.kind === 'npc' && id === STIR) return stirVisit(book.cases.stir, t.verb)
    if (t.kind === 'npc' && t.verb === 'use' && id === poolPlant.manager) {
      if (lunch.trayChecked) return { changed: false, lines: [manager(book.cases.stir.filed ? 'It’s all in there. Even the back.' : book.cases.stir.heard ? 'Did he tell you? Write it down at your desk, Fish.' : 'Garden! Guest corridor, seven oh three.')] }
      if (lunch.filed) return { lines: [manager('He signed it himself! he hoo!'), fish('Yes manager.')], changed: false }
      const line = lunch.accepted ? 'Guy is never out! His desk told me so. What does the diner say?' : 'Guy has perfect attendance. Guy has lunch. I circled the noons. He wrote to you.'
      return { lines: [manager(lunchReady(lunch) ? 'He had lunch? Put that in writing, FishyWishy!' : line)], changed: false }
    }
    const reply = lunchFieldwork(lunch, t)
    if (reply) return reply
  }

  if (t.kind === 'piece' && id === poolPlant.desk) {
    if (t.verb === 'account') {
      if (!c.accepted || c.filed) return null
      return { lines: [fish('Desk status: mine.'), fish('In-tray: one case. The pool plant.')], changed: false }
    }
    if (!c.accepted) {
      const lines = brief(c)
      c.accepted = true
      return { lines, changed: true, turn: [poolPlant.manager], se: 'Book1' }
    }
    if (!ready(c)) return { lines: record(c), changed: false }
    const paid = deposit(book, 'pool-plant')
    c.filed = true
    c.finding = { answer: 'lives at the pool', basis: c.leads.filter((l) => PROOF.includes(l)) }
    return { lines: file(c, paid > 0), changed: true, turn: [poolPlant.manager], pay: paid || undefined, se: 'Book1' }
  }

  if (t.kind === 'npc' && id === poolPlant.manager && t.verb === 'use') {
    if (!c.accepted) return { lines: [manager('FishyWishy! Your desk is over there.'), acted(manager('Your in-tray is on it. Go and look in it. he hoo!'), 'hop')], changed: false }
    if (ready(c)) return { lines: [manager('You have the look of a filed case. File it! At your desk!')], changed: false }
    return { lines: [manager('The plant, FishyWishy. Does it live there now?'), acted(manager('What are you doing here? Go! Begone!'), 'shout')], changed: false }
  }

  if (t.kind === 'prop' && id === poolPlant.plant) {
    if (c.found) {
      const status = c.filed ? 'Plant status: home. Filed.' : c.verified ? 'Plant status: home.' : 'Plant status: here. Residence: not established.'
      return { lines: [fish(status)], changed: false }
    }
    c.found = true
    const lines = c.accepted
      ? [
          fish('Plant status: here.'),
          fish('The pot is tagged: ROOM 702. This is the listed plant.'),
          fish('It is wearing a swim ring.'),
          ...(c.verified
            ? [fish('Presence: confirmed. Residence: already established.')]
            : [fish('Presence: confirmed. Residence: not established.'), fish('Being here is not living here.')]),
        ]
      : [fish('Plant status: poolside.'), fish('The pot is tagged: ROOM 702.'), fish('This is not Room 702.')]
    return { lines, changed: true, se: 'Book1' }
  }

  if (t.kind === 'prop' && id === poolPlant.listing) {
    const lines = [
      fish('Room 702. Listing.'),
      told('1 bed · 1 rocking chair · 1 painting · 1 plant, potted, on the porch'),
      fish('Plant status: not on the porch.'),
    ]
    return { lines, changed: addLead(c, 'listing') }
  }

  if (!known) return null

  if (t.kind === 'npc' && id === poolPlant.swimmer && t.verb === 'use') {
    if (c.leads.includes('swimmer')) return { lines: [swimmer("It's still there. So am I.")], changed: false }
    const lines = [
      fish('Question. The plant from Room 702.'),
      swimmer('The plant? It came down from the porch.'),
      swimmer('It said it was always noon up there.'),
      swimmer("It hasn't gone back. Same spot, every night. I'm always here. I'd know."),
      fish('Witness status: always here.'),
      fish(c.verified ? 'Residence: corroborated.' : 'Residence: established.'),
    ]
    if (!c.found) lines.push(fish('Plant: not seen yet. I should see it myself.'))
    addLead(c, 'swimmer')
    c.verified = true
    return { lines, changed: true, turn: [poolPlant.swimmer], se: 'Book1' }
  }

  if (t.kind === 'prop' && id === poolPlant.bucket && t.verb === 'account') {
    if (c.leads.includes('bucket')) return { lines: [fish('Bucket status: full. Schedule: daily.')], changed: false }
    const lines = [
      fish('Bucket status: full. Pool water.'),
      fish('A schedule is taped to it.'),
      told('WATER THE PLANT. DAILY. HERE. — THE POOL'),
      fish('Routine status: daily.'),
      fish(c.verified ? 'Residence: corroborated.' : 'Residence: established.'),
    ]
    if (!c.found) lines.push(fish('Plant: not seen yet. I should see it myself.'))
    addLead(c, 'bucket')
    c.verified = true
    return { lines, changed: true, se: 'Book1' }
  }

  return null
}

// What Use will do to something a case cares about, for the button's label. null: its usual label.
export function useLabel(book: Casebook, kind: Touch['kind'], id: string): string | null {
  const c = book.cases['pool-plant']
  if (c.filed) {
    const lunch = book.cases['out-to-lunch']
    if (kind === 'piece' && id === poolPlant.desk) {
      if (!lunch.accepted) return 'Open Guy’s letter'
      if (lunch.awaitingPay) return 'Collect pay'
      if (lunch.trayChecked) return book.cases.stir.filed ? 'Read filed account' : book.cases.stir.heard ? 'File Stir’s account' : 'Read garden case'
      if (lunch.filed) return 'Check empty tray'
      return lunchReady(lunch) ? 'File correction' : 'Read case'
    }
    if (lunch.trayChecked && kind === 'npc' && id === STIR) return book.cases.stir.heard ? 'Talk to Stir' : 'Talk to the new arrival'
    if (lunch.accepted && !lunch.filed) {
      // Guy's desk, with both findings in hand: the correction goes in there (attendance.ts).
      const atDesk = (kind === 'piece' && id === outToLunch.desk) || (kind === 'prop' && id === outToLunch.monitor)
      if (atDesk && correctionDue(lunch)) return 'Enter correction'
      if (atDesk && lunch.corrected) return 'Read terminal'
      if (kind === 'prop' && id === outToLunch.chair && !lunch.chairTested) return 'Sit in Guy’s chair'
      if (kind === 'spot' && id === outToLunch.lunch) return 'Check Guy’s lunch'
    }
  }
  if (kind === 'piece' && id === poolPlant.desk) return !c.accepted ? 'Check in-tray' : ready(c) ? 'File case' : 'Read case'
  if (kind === 'prop' && id === poolPlant.plant) return 'Examine plant'
  if (kind === 'prop' && id === poolPlant.listing) return 'Read listing'
  return null
}

// --- The readout -----------------------------------------------------------------------------------
// The open case as the menu shows it: the question, what Fish knows, where filing stands. Leads,
// not a route: it names places he has been told about, and never points.
export type Readout = { title: string; question: string; known: { text: string; done: boolean }[]; filing: string }
export function readout(book: Casebook): Readout | null {
  const c = book.cases['pool-plant']
  if (book.cases['out-to-lunch'].trayChecked) return stirReport(book.cases.stir)
  if (c.filed && book.cases['out-to-lunch'].accepted) return lunchReport(book.cases['out-to-lunch'], PAY['out-to-lunch'])
  if (!c.accepted) return null
  const basis = c.leads.filter((l) => PROOF.includes(l))
  return {
    title: 'The pool plant',
    question: 'Does it live at the pool now?',
    known: [
      { text: c.leads.includes('listing') ? "Room 702's listing: one plant, potted, on the porch. It isn't there." : 'Listed in Room 702, the Porch, off the guest corridor.', done: c.leads.includes('listing') },
      { text: c.found ? 'Seen at the pool. The pot is tagged ROOM 702.' : 'Reported at the pool. Not seen yet.', done: c.found },
      { text: c.verified ? `Lives there: established by ${basis.map((l) => basisName[l]).join(' and ')}.` : 'Lives there? Not established. Being there is not living there.', done: c.verified },
      ...(c.found && c.verified ? [{ text: c.inventory ? 'Room 702’s listing, amended: at the pool.' : 'Room 702 still lists it on the porch. Check on its listing.', done: !!c.inventory }] : []),
    ],
    filing: c.filed ? `Filed. ${PAY['pool-plant']}$ paid. A letter from Guy is in your in-tray.` : ready(c) ? 'Ready to file at the desk.' : 'Not ready to file.',
  }
}
