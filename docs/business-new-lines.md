# The business floors: new lines

Everything a player can read on the business floors. fbq-1's own lines for its office staff are
lost (the Drive copy of the project has the rooms but not the people), so all of it is new, in the
tone of the tower's residents. What each person says first is in `tools/blender/business.py`;
their names, Fish's accounting, what they say once on record and their reactions to being hit
are in `src/set/business.ts`; the fixtures' lines are in `business.py`. Rewrite freely.

Each entry: the nameplate, then what they say first, **Account** (what Fish says when he puts them
on record), **On record** (what they say after that) and **Hit** (their reaction to the first and
second blow).

## The staff

### The hallway

- **Waiting worker**, in the bay under the clock  
  I'm next. I've been next since the clock said this.  
  Account: **Fish** Worker status: waiting. / Wait: on record.  
  On record: Still next. It's an honour, being next.  
  Hit: Ow. Now I've lost my place. / ...I'm still next.

### The office lobby

- **Worker with a ticket**, among the chairs  
  My number was called. Not out loud. I just know.  
  Account: **Fish** Worker status: called. / Number: pending.  
  On record: On record, and still in the chair. That's how you know it's working.  
  Hit: That's not how they call you. / ...Is it?
- **Early worker**, by the chairs  
  I came in early to be early. Now I'm early for tomorrow.  
  Account: **Fish** Worker status: early. / Lateness: none on file.  
  On record: Early, and accounted. I could cry.  
  Hit: Ow. Early, and bruised. / ...Still early.

### The central office

- **Worker at the first desk**  
  The screen says I'm doing well. It doesn't say at what.  
  Account: **Fish** Worker status: typing. / Output: unclear.  
  On record: You put me on record. The screen agrees.  
  Hit: Careful. I'll have to type that up. / ...Typed.
- **Worker at the wall**  
  There used to be a window here. I still look out of it.  
  Account: **Fish** Worker status: looking out. / Window: not on record.  
  On record: Nice view today. Of the wall.  
  Hit: That's the window gone. / ...
- **Worker by the plants**  
  I water them. They water me back. It's a system.  
  Account: **Fish** Worker status: watering. / System: noted.  
  On record: The plants approve of your filing.  
  Hit: Ow. The plants saw. / ...They're sulking.

### The records office

- **Records clerk**, typing at the end desk  
  Name. Floor. Reason for existing. Speak slowly, I'm typing it.  
  Account: **Fish** Clerk status: recording. / Records: recording him back.  
  On record: You're on file. You were on file before you came in. I just found you.  
  Hit: That's going in the record. / It's in.
- **Filing worker**  
  Everything's filed under F. F for filed.  
  Account: **Fish** Worker status: filing. / Under: F.  
  On record: Filed you under F. For Fish.  
  Hit: Ow. Under O, for ow. / ...
- **Worker with copies**  
  I make copies of the copies. The originals are resting.  
  Account: **Fish** Worker status: copying. / Originals: resting.  
  On record: I made a copy of you. Don't worry, it's resting.  
  Hit: Now there's two of that. / ...Three.

### The accounts office

- **Worker doing sums**  
  It comes to the same number every time. That's what worries me.  
  Account: **Fish** Worker status: adding. / Total: the same.  
  On record: You're in the total now. It hasn't changed.  
  Hit: Carry the ow. / ...
- **Worker with a stamp**  
  Approved. Approved. Approved. Sorry, it's a habit.  
  Account: **Fish** Worker status: approving. / Approval: approved.  
  On record: Approved.  
  Hit: Denied. / ...Approved.

### The supply rooms

- **Worker fetching toner**  
  They sent me for toner. I've been sent for a while.  
  Account: **Fish** Worker status: fetching. / Toner: unaccounted for.  
  On record: Tell them I'm still fetching it. They'll understand.  
  Hit: Ow. I'll be back with the toner. / ...

### The Manager

- **Manager**, in his crescent-moon chair behind the top middle desk of the central office. What he
  says depends on Fish's case: see [case-new-lines.md](case-new-lines.md).  
  Account: **Fish** Manager status: managing. / Manager.  
  On record: As your manager, I am on record. Manager.  
  Hit: he hoo! / BEGONE.

## Fixtures

- **Your desk** (office-desk-4), the middle of the central office's front row. Its in-tray holds
  Fish's case ([case-new-lines.md](case-new-lines.md)).  
  Account: **Fish** Desk status: mine. / In-tray: empty. For now.  
  Hit: — *thud*. The chair spins round once on its own.
- **Planter** (officelobby:planter), the waiting room's plant with an eye  
  Account: **Fish** Plant status: watching. / It blinks when I write.  
  Hit: — The eye shuts. It opens again when you stop.
- **File box** (records:filebox), on the records office floor  
  Account: **Fish** Box status: full of folders. / Every one of them is labelled IN.  
  Hit: — The folders shuffle themselves back into order.

The printers in the central office, the accounts office and both supply rooms print a Form once,
as the commute's do.
