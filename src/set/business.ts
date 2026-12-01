// The business floors' people: fbq-1's office workers and the records clerk, drawn as 2D sprites
// standing in the sets the way Fish does (docs/business-brief.md). fbq-1's own lines for them are
// lost, so everything they say is new: what each says first is in its room's JSON
// (tools/blender/business.py); their names, Fish's accounting, what they say once on record and
// how they take being hit are here. All of it is collected in docs/business-new-lines.md.
import { guest, type TowerGuest } from './tower.ts'

// Before loose furniture replaced fixed colliders, the rooms had the same walls and entrances.
export const businessPreviousLayouts: Record<string, string> = {
  hallway: '14rc498', officelobby: 'lh1h8v', office: '1hbj601',
  records: 'clt5t7', accounts: 'bv28hv', supply: '1k3wusw',
}

export const businessStaff: Record<string, TowerGuest> = {
  // The hallway.
  'hallway:waiting': guest('Waiting worker', ['Worker status: waiting.', 'Wait: on record.'], "Still next. It's an honour, being next.", ['Ow. Now I\'ve lost my place.', "...I'm still next."], 1.25),
  // The office lobby.
  'officelobby:ticket': guest('Worker with a ticket', ['Worker status: called.', 'Number: pending.'], "On record, and still in the chair. That's how you know it's working.", ["That's not how they call you.", '...Is it?'], 1.25),
  'officelobby:early': guest('Early worker', ['Worker status: early.', 'Lateness: none on file.'], 'Early, and accounted. I could cry.', ['Ow. Early, and bruised.', '...Still early.'], 1.25),
  // The central office.
  'office:guy': guest('Guy', ['Guy status: employed.', 'Job: same as mine.'], 'Oh, good. You got me down.', ['Ow. Fish?', 'Can we just talk?'], 1.75),
  'office:typist': guest('Worker at the first desk', ['Worker status: typing.', 'Output: unclear.'], 'You put me on record. The screen agrees.', ["Careful. I'll have to type that up.", '...Typed.'], 1.25),
  'office:window': guest('Worker at the wall', ['Worker status: looking out.', 'Window: not on record.'], 'Nice view today. Of the wall.', ["That's the window gone.", '...'], 1.25),
  'office:plants': guest('Worker by the plants', ['Worker status: watering.', 'System: noted.'], 'The plants approve of your filing.', ['Ow. The plants saw.', "...They're sulking."], 1.25),
  // fbq-1's manager, in his crescent-moon chair. What he says depends on Fish's case (cases.ts).
  'office:manager': guest('Manager', ['Manager status: managing.', 'Manager.'], 'As your manager, I am on record. Manager.', ['he hoo!', 'BEGONE.'], 1.9),
  // The records office.
  'records:clerk': guest('Records clerk', ['Clerk status: recording.', 'Records: recording him back.'], "You're on file. You were on file before you came in. I just found you.", ["That's going in the record.", "It's in."], 1.6),
  'records:filing': guest('Filing worker', ['Worker status: filing.', 'Under: F.'], 'Filed you under F. For Fish.', ['Ow. Under O, for ow.', '...'], 1.25),
  'records:copies': guest('Worker with copies', ['Worker status: copying.', 'Originals: resting.'], "I made a copy of you. Don't worry, it's resting.", ["Now there's two of that.", '...Three.'], 1.25),
  // The accounts office.
  'accounts:sums': guest('Worker doing sums', ['Worker status: adding.', 'Total: the same.'], "You're in the total now. It hasn't changed.", ['Carry the ow.', '...'], 1.25),
  'accounts:stamp': guest('Worker with a stamp', ['Worker status: approving.', 'Approval: approved.'], 'Approved.', ['Denied.', '...Approved.'], 1.25),
  // The supply rooms.
  'supply:toner': guest('Worker fetching toner', ['Worker status: fetching.', 'Toner: unaccounted for.'], "Tell them I'm still fetching it. They'll understand.", ["Ow. I'll be back with the toner.", '...'], 1.25),
}
