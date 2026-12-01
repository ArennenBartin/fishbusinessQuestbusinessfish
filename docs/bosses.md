# Boss fights: a plan

Status: Room 702's Inventory and Guy's desk are built, and Stir's scene is built as a struggle. One boss per field assignment, each fought in the case's own
rooms and with its own question. The local GDD says an audit is secured "by defeating its guard,
or by reaching the subject while the guard is drawn away by a noise". Each boss below is that
guard. The Drive GDD's rule still holds: the fights use the rooms. Every boss has a trick the
furniture answers, and every case can be closed more than one way.

## What all three share

- **A boss is a foe with phases.** It gets a new `FoeKind`, a list of phases (each with its moves
  and the HP or condition that ends it), and a name bar. Moves reuse what `sim.ts` already
  telegraphs: strips, circles, throws and wind-ups. It also reuses the turn-taking rule, at most
  two wind-ups at once.
- **The bar reads as an account.** Each boss's health is a record Fish is correcting, drawn on
  the HUD as paper:
  - the listing, with line items struck through;
  - the attendance score, counting down;
  - Stir's account, filling in.
- **The room holds.** The doors stay shut while the fight is on. A cue on the line that starts it
  shuts them, using the same `cue` mechanism as the skits.
- **Losing is the existing fall.** Fish comes round at his desk, 20% of his balance docked. The
  boss resets, and the evidence he collected is kept.
- **Winning is part of filing.** The case's filing skit names how it was won, as the pool plant's
  already names which evidence he used.
- **Art.** fbq-1 has no boss battlers; its only custom ones are the Uhh, the Eye and the Hand.
  Each boss needs new art: a Meshy model with the puppet rig (as Fishland's neighbours have), or a
  painted sprite.
  - About 21 Meshy credits a model, by this session's chandelier: 6 for the reference image and
    15 for the model.
  - A rigged and animated model costs more. Meshy's rigging and animation credits haven't been
    priced in this session.

## 1. The pool plant: Room 702's Inventory (built)

**The question:** does the plant live at the pool now?
**The boss:** Room 702, the Porch, won't have its listing amended.

**When.** Fish has seen the plant at the pool and established that it lives there, whichever came
second. The case then sends him up to Room 702 to check on its listing, which still lists the
plant on the porch:
- the Manager says so at the brief;
- the desk says so when he reads the case;
- the case readout and the quest marker say so: "Check on Room 702", then "Check the listing".

When he checks the listing:
1. It comes off the wall: "NO."
2. The room's bed, rocking chair and painting get up behind it.
3. The door shuts.

He can't leave until he has won. If he falls, he wakes at his desk, the listing is back on its
wall, and checking it starts the fight again with a shorter introduction. The plant can't be filed
until the listing is amended.

> 1 bed · 1 rocking chair · 1 painting · 1 plant, potted, on the porch

**How it fights.**

| Item | Does | The room's answer |
| --- | --- | --- |
| **1 Bed** | Review and Bodyslam, as the Uhh's | Its circles are big. The raised porch in the middle has railings and steps to fight round. |
| **1 Rocking chair** | Keeps a run-up's distance, rocks back (its strip marked on the floor) and charges along it. Shoves loose things as it goes. | The charge stops at the first solid thing. Step out of the strip, jump it, or put a crate in it. |
| **1 Painting** | Floats and glares, as an Eye. Its eye is the painted noon sun. | The glare stops at the first solid thing and sets alight whatever burns. A glare at another item hurts it. |
| **The listing** | Keeps out of reach and argues. Once Fish has struck something off, it winds up for 2.4 s ("RELISTING…") and puts it back. | It can't be hurt while any item stands, but any blow breaks off a relisting ("interrupted"). |

**Things to play with.** The Porch has nine loose things for this fight, in the open strip inside
the door and along the corridors: two stools, two poufs, two crates, two buckets and a bin.
- Throw them.
- Write them off, ricocheting through the furniture.
- Shove them into the rocking chair's path.
- Hold one up against the painting's glare. The crates and stools burn.

They're listed in `tools/blender/tower.py` and `src/set/rooms/porch.json`. Old saves get them too.

**Ways through.**
- Fight the three items. Each one struck off is struck through on the bar (the listing card in the
  foe panel) and gives EXP. The fight is never stopped by a box of lines: "struck off", "RELISTED"
  and the last line float over the fight, and a level-up waits until it's won. The listing's
  sprite is never mirrored, so its writing always reads.
- **Read it the finding.** Account the listing mid-fight. Fish reads it what he established at the
  pool ("Per the bucket: watered here, daily."). Once a fight, the listing strikes its own first
  standing line.
- **Keep it from relisting.** Stay in reach of the listing and hit it whenever it winds up.
- **Amend it.** With the three gone, the listing is left with one line, and one blow amends it:
  *1 PLANT, POTTED, AT THE POOL*. Afterwards the listing on the wall reads that way.

**Files.**
- `src/set/inventory.ts`: who stands where, and the lines.
- `src/set/sim.ts`: the rules, under "Room 702's Inventory".
- `src/set/foes.ts`: the stats.
- `tools/paint_inventory.py`: the four sprites, in `public/commute/enemies/inventory-*.png`.
- `tests/cases.test.ts`: the fight's test.

## 2. Out to Lunch: Guy's desk (built)

Guy (Present), below, was not built: the boss of Guy's case isn't Guy. It's the attendance
terminal on his desk, the one that said GUY: PRESENT when Fish sat down, which is already a voice
in the case ("The desk counts the chair"). Like the listing, it is a record that won't be
corrected, and it speaks in the terminal's capitals.

**The question:** was Guy at his desk at noon?
**The boss:** Guy's desk won't take the correction.

**When.** Fish has both findings (the diner, the chair). His own desk says Guy's still says
present, and the marker reads "Enter the correction" over Guy's desk. Using the desk types it in;
the terminal refuses ("FISH: NOT ON FILE AT THIS DESK."), comes up off the desk, and the office
finds somewhere else to be. The door holds. Guy stays at lunch until it's settled, then walks in
for the signing skit, which is unchanged.

**How it fights.** "The desk counts the chair."

| It | Does | The room's answer |
| --- | --- | --- |
| **Counts the chair** | While Guy's chair is at his desk, somebody is present: nothing done to the terminal counts ("PRESENT"). | Get the chair away: knock it, carry it off, throw it (at the terminal, for one), burn it. |
| **Glares** | As an Eye: a strip marked on the floor, 0.95 s. | Step out, jump it, or put furniture in it. |
| **Clocks in** | With the chair away, winds up for 2.2 s ("CLOCKING IN…") and puts the chair back at the desk, with a tenth of its score. | Any blow breaks it off. A burnt chair can't be clocked in. |

**The bar is the attendance score**, 100.00 down to 99.00: the fight is over one point, the point
the filing skit then writes down ("ATTENDANCE SCORE: 100 → 99."). It stays on its desk; the
finisher doesn't shift it.

**Losing** is the fall: Fish comes round at his desk, a few steps away, and entering the
correction again starts it with a shorter introduction.

**Files.** `src/set/attendance.ts` (where it stands, its lines), `src/set/sim.ts` under "Guy's
desk", `src/set/foes.ts`, `tools/paint_terminal.py` (its sprite), `tests/cases.test.ts`.

### The earlier proposal, not built: Guy (Present)

The Perfect Record was dropped: chairs as weapons was the Inventory again. This one is a duel
instead, and it's about Fish.

**The question:** was Guy at his desk at noon?
**The boss:** the desk's own Guy. When Fish sat in Guy's chair, the desk recorded GUY: PRESENT. The
person it recorded was Fish. So the record's Guy is Fish's shape wearing Guy's smooth skin. It's
Fish's line made literal: "I wish I could wear it."

**When.** Fish runs the chair test and stands up. Somebody stays in the chair.

> Fish: ...
> Guy (Present): GUY: PRESENT.
> Fish: It's wearing him.
> Fish: It looks good on me.

**How it fights.** It's a recording, so it can only do what it recorded.
- **Echo.** It repeats what Fish did 1.5 s ago, from where it stands, aimed back at him: his hit,
  his Audit's line, his Write-Off, his Transfer. Attack it, and the same attack comes back on a
  delay, so the fight has a rhythm: hit, then get out of your own way. Fish's echoes can catch it
  too. Write-Off a thing into a wall behind it, and its copy of the throw comes from the wrong side.
- **Clocked in.** While it's at Guy's desk, every second Fish does nothing heals it, because
  present is all it has to be. It's always strongest at the desk.
- **Out of office.** The record only counts at Guy's desk. Lure it away (it follows Fish to stay
  in range to echo) and it thins out. The further it gets, the more damage it takes. At the
  office door it's out of office and staggers.
- **The real Guy comes back from lunch** partway through, sandwich half in wax paper: "Hi! Is that
  me?" With both Guys in one room the record can't be both. While they're near each other, it
  glitches, stalls its echoes and takes double damage. Guy just walks to his desk and is never in
  danger. The player chooses whether to fight near him.

**The bar** is the attendance score, 100. When it hits 0, the screen reads **GUY: AT LUNCH**, the
copy is gone, and Guy signs the correction as already written.

**Why it's different.** The Inventory is a crowd and a race to the door. This is one opponent who
is Fish, in a fight about timing and position. It also pays off the skin line and Fish believing
he's human, both set up this session.

**New work:**
- an input log of Fish's last 1.5 s, replayed as foe moves (hit to Review; Audit to a line strike;
  Write-Off to a fling of the nearest loose thing; Transfer to a swap);
- a heal-while-idle rule and damage that grows with distance from the desk;
- Guy returning mid-fight;
- a sprite: Fish's sheet, repainted in Guy's skin tones and suit, by `tools/paint_sprites.py`.

Size: medium to large. The echo is the new system; the rest reuses Fish's skills and the foe
moves.


## 3. The garden: Stir

**The question:** who arrived in the garden? It's the in-tray's next lead, already written.

**Not a boss to beat.** By the Drive GDD, Stir is newly dead and doesn't know it. Fish breaks the
news badly. Stir bolts, because someone is waiting for him, and Fish holds him back with his
whole body. The fight is the struggle, and it ends when Stir's account is told, not when his HP
runs out.

**Built, differently.** The garden is built (door 703, off the guest corridor), and Stir's scene
is a struggle, not the three-phase fight planned below: Fish catches him and leans against his
pulls while reading him the form (docs/cases.md, "How it plays"). The plan is kept for reference.

**When.** In the garden, where the neighbours wait for "garden clearance". The scene starts with Fish's fragments in a normal text box:

> Fish: You. Are. In the. The Tower. Moon. Arrived. File.
> Stir: What?

On one word, Stir runs. The doc leaves open what that word is. A suggestion is **"arrival"**: he
hears "you've arrived" and his last memory is leaving.

**How it fights.** Stir runs for the garden gate. Fish has to stay between him and it.

| Phase | Stir | Fish |
| --- | --- | --- |
| **Bolting** | Runs a path to the gate, shoving whatever's in the way | Get ahead (Transfer onto the path), block it (knock furniture across it), or catch him. A catch is a hold: Use near him. |
| **Angry** | Turns on Fish. Shoves come with knockback, and he throws garden pots. | Be Fish holds his ground and takes no knockback. This is the stance the doc describes. |
| **Grieving** | Stops. Sits. Swings now and then, slowly. | Audit. Each one lands as a question, and he answers with a piece of his account. |

**The bar is his account**, a form with blank lines. Holding him and landing Audits fill it in.
Damage doesn't, because Stir has no HP to lose. When it's full, the fight ends and he gives his
account in dialogue. The doc's finale is Fish accounting coldly while Stir grieves.

The pots have a cost. The Drive GDD says most plants are reincarnated people, so a broken pot is a
person. Each one is written into Fish's ledger. The filing skit counts them, and the Manager
notices.

**Losing.** Stir reaches the gate. He doesn't die again; he's gone into Fishland. Fish comes round
at his desk, and Stir is back in the garden, a little calmer: Bolting is shorter on the retry.

**New work:**
- the garden room;
- Stir's art and portrait;
- a foe who flees, using nav paths to the gate;
- a hold verb;
- an HP-less bar that fills from Audits and holds;
- breakable pots that count.

Size: large. It's the finale, and it needs the most new pieces.

## Order and size

18 days to the jam (18 December).

1. **Room 702's Inventory: built.**
2. **Stir, about 6 days.** The ending, and the one the Drive GDD says the game is about. Building
   the garden is most of the risk.
3. **Guy (Present), about 4 days,** if time is left. Lunch already plays and files without a
   fight, so it's the one that can ship without its boss.

A day or two of tuning and the art pass are left over.

## Open questions

- Bosses give EXP (the Inventory: 35 an item, 60 for the listing). Should they drop Forms too?
- The Inventory is required before the plant can be filed. Should it be optional for a gentler
  first case?
- What word makes Stir bolt, and what does Stir look like?
