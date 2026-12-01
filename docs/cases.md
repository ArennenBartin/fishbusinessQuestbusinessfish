# Field assignments

Fish takes a case at his desk, works it in the open Tower, and files what he established back at
the desk. The pool plant comes first. Its payout uncovers a signed request from Guy, the top accountant. Its lines
are in [case-new-lines.md](case-new-lines.md); the rules are in `src/set/cases.ts`; the route is
tested in `tests/cases.test.ts`.

## The loop

| Step | Where | What happens |
| --- | --- | --- |
| Brief | Fish's desk (`office-desk-4`), central office | Use says **Check in-tray**. The Manager greets the office and gives Fish the case ("The Office Assignment", adapted). A folder lands in the in-tray. |
| Read the case | Fish's desk | Use says **Read case**. The in-tray says what's listed, the question, what Fish has and what's missing, and ends **Not ready to file.** |
| Listing | Room 702, the Porch: a card by the door (`porch:listing`) | Lists one plant, potted, on the porch. There is no plant on the porch. A lead; not needed to file. |
| Find | The pool (`pool:plant`) | Examine or Account the plant: its pot is tagged ROOM 702. **Presence, not residence**: "Being here is not living here." |
| Verify | The pool | Either route establishes residence; the other corroborates. 1. Talk to the **swimmer** (`pool:sun`), who is always at the pool: it came down from the porch and stayed. 2. Account the pool's **bucket** (`pool:bucket:0`): a watering schedule is taped to it, WATER THE PLANT. DAILY. HERE. |
| Settle | Room 702, the Porch | Once the plant is both seen and verified, Fish goes up to check on Room 702's listing, which still lists it on the porch. Checking it brings on **Room 702's Inventory**, the boss (docs/bosses.md). The door holds until the listing is amended to *at the pool*. If he falls, the listing is back on its wall for another go. |
| File | Fish's desk | Use says **File case** once the plant is seen, verified and settled. Fish states the finding and its basis, then payday ("Field Accounting and Payout", adapted): accounts logged, 100$ deposited once, the Manager's coughs. |
| After | Fish's desk, the Manager | The desk says the case is filed; no second skit, no second pay. |

Only those things count. Accounting a different plant (the waiting room's planter, a resident
classified as a plant, the office plant) does nothing for the case, and where the plant stands
doesn't either: the case reads what Fish has established, never positions. Nothing can lose the
case: the plant is too wet to burn and too heavy to carry, the swimmer never fights or leaves,
and evidence once gathered is on file in the casebook whatever happens to the bucket after.

Out of order works. Seen before the brief, the plant is "poolside, tagged ROOM 702"; once Fish has
seen it he can ask the swimmer or read the bucket before he's been told to. The brief then says what
he already knows, and if he has both, the Manager tells him to file it now. Verified without seeing
the plant, the desk asks Fish to go and see it himself.

## The casebook

The case's progress is its own record in the save (`WorldSave.book`, version 2), apart from the
Ledger, which still lists what Fish has put on record. Per case, by stable id (`pool-plant`):
`accepted`, `found`, `verified` and `filed`, each on its own; the leads followed (`listing`,
`swimmer`, `bucket`); and the finding that was filed (answer and basis). Alongside: the account
balance and the transactions already paid (`pay:pool-plant`), so pay happens once.

The game saves whenever a case moves on (the brief, finding, each piece of evidence, filing), as
well as at doors, so reloading a phone tab never loses evidence or pays twice. A version 1 save
loads with a fresh casebook; rooms it saved before the plant and the listing were placed get them
(`PropPlace.always`).

The menu's **Case** page shows the open case: the question, what Fish knows (the listing, the
plant, residence) and whether it's ready to file. Field markers point to the next connecting door or the subject the case names (the plant, the listing, Stir, Fish's desk). By default (**Quest markers: Doors**) they never mark a lead: once the plant is seen, which witness to ask or what to read at the pool is the player's to work out, and the same goes for Guy's chair and the diner's counter. **All** marks the leads too; **Off** marks nothing. Filing the plant case reveals the marker for Guy’s letter. Filing Guy’s correction clears the markers. The menu cycles Doors, All and Off; a setting saved as On before reads as Doors. **Status** shows the
balance.

## The people and things

- **The Manager** (`office:manager`) sits in his crescent-moon chair behind the top middle desk,
  facing the office, as fbq-1 seats him. His sprite is fbq-1's own `$manager.png`, painted by
  `python3 tools/paint_sprites.py --manager <fbq-1 img/characters>`. His illustrated portrait draws on the original Map016
  dialogue face (Actor3, index 1) and the crescent chair. He turns to Fish for the brief and payday. Talked to, he points Fish at his
  desk, reminds him of the question, or tells him to begone.
- **The skits are acted.** Each line can carry a cue (`Cue` in `src/commute/content.ts`) that the
  set's view acts out while the room waits on the talk. Everyone bobs on their words, and the
  office turns to whoever is talking. "Greetings office!" and "he hoo!" hop, the plant worker's
  "*Yawn*" stretches, "Manager manager…" jabbers and the coughs double him over. On "Hi
  FishyWishy." he walks round the desks (`Sim.wayToFish`) right up into Fish's face, stays there
  for the brief, and walks back after. "IF YOU AREN'T FISH BEGONE." empties the office at once
  (`Sim.begone`), him included. That lasts only for the visit, since saves don't keep it.
- **The plant** is a standee drawn by `python3 tools/paint_props.py`: a leafy plant in a terracotta
  pot, a swim ring round it, a ROOM 702 tag in the soil. It stands poolside south of the tank,
  with the bucket beside it.
- **The listing** is a small framed card, drawn by the same script, on the wall right of the
  Porch's door.

## Decided in this pass

| Question | Decision |
| --- | --- |
| Which guest room | Room 702, the Porch, where it has been noon for a while. |
| The answer | Yes: it lives at the pool now. |
| First route | Ask the swimmer (a witness who is always there). |
| Second route | The bucket's watering schedule (physical evidence of a routine). |
| Pay | 100$, once. It buys Forms at the Forms machines (docs/game-design.md, Forms). |
| What counts as found | Examining or accounting for the plant itself. |
| Filing needs | The plant seen and residence verified. The listing is optional. |

## Out to Lunch

After the pool plant payout, use Fish’s in-tray again to open Guy’s signed request. This also works on a save from before Guy’s assignment was added. The Manager flagged Guy’s perfect attendance. Guy wants the noon entries checked because he takes lunch.

The first time Fish gets near Guy he admires his skin, out loud (once; saves keep it). Either lead can come first. Guy walks out when Fish opens the letter. At the diner Fish can catch him with his sandwich, ask the cook directly, or inspect the plate. In the central office, use Guy’s chair at his desk. Fish sits in it and sees the terminal credit Guy for being present. With both observations, the correction has to be entered at **Guy’s** desk first, which brings on its attendance terminal, the case's boss (docs/bosses.md); Guy stays at lunch until it takes the correction. Then return to **Fish’s** desk. Guy signs the correction. The Manager calls on the chair to give a speech. The $100 deposit happens when the receipt appears. An interrupted payday resumes at the desk. Afterward Fish can examine the empty tray for the lead into the garden assignment.

The opening’s anxious reference to the other accountant, Guy’s greeting, and the signed correction belong to the same story. The current Drive rewrite describes the wider fieldwork plan and Guy’s approved mission. [Game design document](https://docs.google.com/document/d/1er8YqW4uf14y0r6uNY1Cd_BpotBo-DlbmZNqYRFqTP0/edit)

## Stir’s account

Checking the empty tray after Guy’s payday sends Fish to door 703 off the guest corridor. A save from the earlier build that already checked the tray can head straight there. Stir has just arrived in the Spirits Garden. The player hears him out, stays with him when he bolts, and takes his account back to the central office. His testimony records what he remembers of closing the bar and waking in the garden. The cause of death stays unknown.

The scene follows the Drive GDD and Stir's profile (`src/set/stirAudit.ts`).

**Who Stir is.** A dreamer, a bartender on the hunt for the one true love. A listener who can
hear out any idea and riff on it. He calls people "dawg". He'll be a ghostly resident of the
garden for a long while.

**How he died.** After a good date he took her back to his bar to turn off the lights. She
waited on the curb. He went in, put his hand on the switch, and the building went up.

**The scene.**
- **Breaking the news.** Stir doesn't know where he is ("A fish in a suit. Okay. I've seen weirder
  at last call."). Fish's fragments don't land: "What?" Then Stir, being a listener, takes his
  time with them and riffs them ("Like I'm a delivery?" "After the what? Last call?") until he
  works it out himself. Nobody says "dead".
- **Why he runs.** She's on the curb, and he told her one second.
- **The struggle.** Fish holds on, braced, and asks him three questions from the form: his name
  (which Fish doesn't know until then), the last place he remembers (the date, walking her past
  the bar), and the cause ("Hand on the switch. Then it was bright… For a light I was turning
  OFF."). At the cause box Fish puts the pencil away.
- **How it plays** (`struggleInput` in `src/set/sim.ts`, tuned by `STRUGGLE` in `stirAudit.ts`).
  Fish catches Stir with Use. Then Stir pulls: mostly for the gate, more and more off to the
  sides, never the same way twice running, quicker with each box. An arrow from Fish shows which
  way to lean (white while braced, amber while dragged), and a red arc round him fills with
  Stir's strain. About two seconds of leaning against him gets through a box. Go his way or let go
  of the stick and he drags them both, the strain builds, and he wrenches free and runs for the gate. Catch him again; the boxes already done stay done. After the
  cause box he stops pulling. Pushing now only makes him tense; what lets him talk is easing off
  for two seconds. Reacting in about 0.4 s it takes some 12 seconds and he never gets away; slower,
  he pulls free once or twice. If he reaches the gate, he's gone into the hallways for now and
  Fish can try again.
- **The account.** Stir gives it freely once he's let go. On the back of the sheet Fish writes
  what he asks for: "Tell her I didn't stand her up." Stir offers to listen to Fish sometime.
- **Filing.** CAUSE: THE BAR, PROBABLY. The Manager reads the back and doesn't cough.

Filing at Fish’s own desk closes the story. The title screen offers **View ending** on a completed save, including the final exchange at the desk.

## Still open

- Observing the plant's routine as a third route (it leans toward the lamps at night).
- Prices (first guesses in `src/set/vending.ts`), and whether the machines should stock differently.
- How many cases can be open at once, and how cases discovered before their brief are offered
  (here: kept, and acknowledged at the brief).
