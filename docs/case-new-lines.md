# Field assignments: new lines

Dialogue for the pool plant and Out to Lunch. The Manager's skit lines keep the recovered
RPG Maker events (Office1, events 3 and 4) where they fit, marked *(fbq-1)*; everything else is new.
All of it lives in `src/set/cases.ts`, except the Manager's accounting, which is with the rest of
the staff in `src/set/business.ts`. Rewrite freely.

## The brief: Fish's desk, before the case

*(fbq-1, "The Office Assignment", adapted)*

- **Manager** Greetings office! *(fbq-1)*
- **Worker at the first desk** Morning. *(fbq-1)*
- **Worker at the wall** Mornin' *(fbq-1)*
- **Worker by the plants** \*Yawn\* *(fbq-1)*
- **Fish** morning. *(fbq-1)*
- **Manager** Manager manager manager manager manager manager *(fbq-1)*
- **Manager** As your manager, I manager that today's assignments... *(fbq-1)*
- **Manager** Will be as usual thank you for your time. *(fbq-1)*
- **Manager** Hi FishyWishy. *(fbq-1)*
- **Manager** It looks like the days have been short, and the nights long, yes? *(fbq-1)*
- **Fish** Yes manager. *(fbq-1)*
- **Manager** he hoo! *(fbq-1)*
- **Manager** I have just the tasks for you today. Field accounting. *(fbq-1)*
- **Manager** Room 702 lists one plant. Potted. On the porch.
- **Manager** Somebody has seen it at the pool.
- **Manager** Does it live there now? Find out. Then file it.

Then one of three endings:

- Nothing found yet: **Fish** Yes. I could stretch legs. *(fbq-1)* / **Manager** Then what are you doing here? Go! Begone! *(fbq-1)*
- Plant already seen: **Fish** I have seen it. At the pool. The pot says 702. / **Manager** Seeing is a start. Living is a whole thing. / then as above.
- Seen and verified: **Fish** I have seen it. At the pool. The pot says 702. / **Fish** It lives there. Residence: established. / **Manager** Then file it, FishyWishy! Right there! he hoo! / **Fish** Yes manager.

— \*A folder lands in the in-tray.\*

## The in-tray, while the case isn't ready

- **Fish** Case: the pool plant.
- **Fish** Listed: Room 702, the Porch. One plant, potted.
- **Fish** Question: does it live at the pool now?
- **Fish** Plant: not seen yet. Reported at the pool. / Plant: seen at the pool. That is presence.
- **Fish** Residence: not established. / Residence: established. Per the swimmer (and the bucket).
- Unverified: **Fish** Somebody at the pool might know. Or something there might show it.
- Verified, not seen: **Fish** I should see it myself before I file.
- **Fish** Not ready to file.

Account (R) on the desk while the case is open: **Fish** Desk status: mine. / In-tray: one case. The pool plant.

## Filing: Fish's desk, ready

*("Field Accounting and Payout", adapted)*

- **Fish** Case: the pool plant.
- **Fish** Finding: it lives at the pool now.
- **Fish** Room 702 is listing a plant it does not have.
- **Fish** Per the swimmer: it came down from the porch and stayed. *(if she was asked)*
- **Fish** Per the bucket: watered here, daily. *(if it was read)*
- — \*accounts logged\* *(fbq-1)*
- — \*100$ has been deposited into your account\* *(fbq-1, the amount changed)*
- **Manager** ...
- **Manager** COUGH COUGH COUGH COUGH COUGH *(fbq-1)*
- **Manager** IF YOU AREN'T FISH BEGONE. *(fbq-1)*
- **Fish** Yes manager, I will do more field accounting. *(fbq-1)*
- — *An envelope slips out from under the plant folder. GUY, TOP ACCOUNTANT. For Fish.*

Using the desk again opens Guy’s letter and accepts Out to Lunch.

## The Manager

- Before the brief: **Manager** FishyWishy! Your desk is over there. / Your in-tray is on it. Go and look in it. he hoo!
- Case open: **Manager** The plant, FishyWishy. Does it live there now? / What are you doing here? Go! Begone! *(the second, fbq-1)*
- Ready to file: **Manager** You have the look of a filed case. File it! At your desk!
- Pool case filed: the Manager confirms he circled Guy’s noons and points Fish to the letter. After Guy signs: **Manager** He signed it himself! he hoo! / **Fish** Yes manager.
- Account: **Fish** Manager status: managing. / Manager.
- On record: As your manager, I am on record. Manager.
- Hit: he hoo! / BEGONE.

## The plant (pool:plant)

- Seen before the brief: **Fish** Plant status: poolside. / The pot is tagged: ROOM 702. / This is not Room 702.
- Seen with the case open: **Fish** Plant status: here. / The pot is tagged: ROOM 702. This is the listed plant. / It is wearing a swim ring. / Presence: confirmed. Residence: not established. / Being here is not living here.
- Seen after the witness or schedule already established residence: the last two lines become **Fish** Presence: confirmed. Residence: already established. / Ready to file.
- Again: **Fish** Plant status: here. Residence: not established. / Plant status: home. / Plant status: home. Filed.

## The swimmer (pool:sun)

Once Fish knows there's a case (he has the brief, or has seen the plant):

- **Fish** Question. The plant from Room 702.
- **Swimmer** The plant? It came down from the porch.
- **Swimmer** It said it was always noon up there.
- **Swimmer** It hasn't gone back. Same spot, every night. I'm always here. I'd know.
- **Fish** Witness status: always here.
- **Fish** Residence: established. *(or, if the bucket came first: Residence: corroborated.)*
- Not seen yet: **Fish** Plant: not seen yet. I should see it myself.

Again: **Swimmer** It's still there. So am I.

## The bucket (pool:bucket:0)

Accounted (R) once Fish knows there's a case:

- **Fish** Bucket status: full. Pool water.
- **Fish** A schedule is taped to it.
- — WATER THE PLANT. DAILY. HERE. — THE POOL
- **Fish** Routine status: daily.
- **Fish** Residence: established. *(or: Residence: corroborated.)*
- Not seen yet: **Fish** Plant: not seen yet. I should see it myself.

Again: **Fish** Bucket status: full. Schedule: daily.

## Room 702's listing (porch:listing)

- **Fish** Room 702. Listing.
- — 1 bed · 1 rocking chair · 1 painting · 1 plant, potted, on the porch
- **Fish** Plant status: not on the porch.


## Out to Lunch

The first time Fish comes within a couple of metres of Guy, in the office or the diner, before or during the case, he gets a good look at him. It happens once, and saves keep it.

- **Fish** ...
- **Fish** His skin... so smooth...
- **Fish** I wish I could wear it.
- **Guy** A great day to be human! :)
- **Fish** Yeah, man.

Guy signs a letter to Fish after the pool plant deposit. The Manager circled the noons when Guy was at his desk according to his attendance record. Guy says he took lunch and asks Fish to check the error in his favor. Fish recognizes the name on the envelope.

At the diner, half a cheese sandwich waits on a plate. The cook has wrapped the other half for Guy to take upstairs. Fish can speak to Guy in person about his lunch, or ask the cook about yesterday. The cook remembers the day the paper was forgotten and Guy took the plate. At the office Fish sits in Guy’s chair and reads **GUY: PRESENT**. For a second, Fish is top accountant for doing nothing. Either scene can come first.

Fish files the two findings together. Guy signs the one-point attendance correction. The Manager congratulates the chair and demands a speech before Fish receives the fieldwork rate of 100$. Inspecting the empty tray afterward brings up the call from the garden. The exact dialogue, including the signed letter, receipt and repeat interactions, lives in [Out to Lunch](../src/set/outToLunch.ts).

Guy now comes over for the filing with a pen, since his greeting belongs to the first look. The greeting and filing exchange come from [the current GDD](https://docs.google.com/document/d/1er8YqW4uf14y0r6uNY1Cd_BpotBo-DlbmZNqYRFqTP0/edit).

- **Guy** A great day to be human! :)
- **Fish** Yeah, man.
- **Guy** Good. I thought I was gonna have to stop taking lunch.
- **Fish** You could’ve just let it count.
- **Guy** Yeah, but I wasn’t here.

## Guy's desk: the attendance terminal (Out to Lunch's boss)

All new, in `src/set/attendance.ts`. The terminal speaks only in its own capitals, after the two
lines it already had in the chair test (GUY: PRESENT, TOP ACCOUNTANT: GUY). Rewrite freely.

- At Fish's desk, with both findings and the correction not yet entered: **Fish** His desk: still says present. / I should enter the correction there before I file.
- Entering it: — \*Fish types it in. GUY: AT LUNCH, 12 TO 1.\* / **Terminal** GUY: PRESENT / **Fish** He was at the diner. The cook has his plate. / **Terminal** CHAIR: OCCUPIED. GUY: PRESENT. / **Fish** The chair was me. / **Terminal** FISH: NOT ON FILE AT THIS DESK. / — \*The screen comes up off the desk. The office finds somewhere else to be.\*
- Entering it again after a fall: **Fish** Correction. Again. / **Terminal** GUY: PRESENT / — \*The screen comes up off the desk.\*
- Over the fight, floating: PRESENT (a blow while the chair is at the desk) · CLOCKING IN… · CLOCKED IN · ATTENDANCE: PERFECT. · NOON: ACCOUNTED FOR. · CHAIR: COUNTED. · GUY: PRESENT. · at the door: correction pending
- The score reaches 99: — \*The cursor blinks for a while.\* / **Terminal** GUY: AT LUNCH, 12 TO 1. / **Terminal** CORRECTION: PENDING SIGNATURE. / **Fish** Correction: entered. / — \*The screen sits back down on the desk. The office comes back in, one at a time.\*
- At Guy's desk afterwards: — GUY: AT LUNCH, 12 TO 1. CORRECTION: PENDING SIGNATURE. / **Fish** Entered.
- Account: **Fish** Terminal status: counting. / It counts the chair.
- The case page: Enter the correction at Guy's desk. / Guy's desk took the correction. / Guy's desk still says present.

## Stir, to match his sprite

Two descriptions said "apron"; his sprite wears a purple cap and a blue jacket.

- — \*A man in a purple cap stands in the dirt, looking at the gate. There are leaves in his hair.\* *(was: in a bar apron)*
- The case page: A bartender, by his own account. Somebody is waiting on him. *(was: by his apron)*
