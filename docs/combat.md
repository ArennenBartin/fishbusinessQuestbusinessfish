# Combat

Real time, telegraphed, in the rooms themselves: every blow is marked on the floor before it lands,
and the furniture is part of the fight. The foes are fbq-1's three (its `Enemies.json`): the Uhh,
the Eye and the Hand, each with one trick the room can answer. The rules are in `src/set/sim.ts`,
the numbers in `src/set/foes.ts`, where each one stands in `src/set/encounters.ts`; the tests are
`tests/combat.test.ts`.

## The foes

| Foe | HP | Finds Fish | Fights | Drops |
| --- | --- | --- | --- | --- |
| **Uhh** | 520 | Within 2.4 tiles, or a noise | Review, Bodyslam, Strike (knocks a loose thing at him) | ART-f |
| **Eye** | 330 | **By sight**: 7.5 tiles, 55° either side of where it looks, nothing in between. On watch it looks one way, then the other. | Keeps 3–6 tiles off and **glares**: a strip from the Eye toward Fish, marked on the floor and filling for 0.95 s, aimed where he stood. It stops at the first solid thing. | MED-5 (60%) |
| **Hand** | 400 | Within 3.4 tiles, or a noise | **Fetches** the nearest loose thing it can walk straight to and **throws** it (the red path shows where); up close, or with nothing to throw, **venom** (a circle, 0.85 s) that poisons. | MED-p (60%) |

## Fights have a rhythm

Fish's blows come in threes (`COMBO` in `src/set/foes.ts`):

- **One, two, THREE.** The third blow in a row on the same foe (within 0.8 s of each other) is the
  finisher: a quarter harder, and it sends the foe back across the floor (a heavy one, the Uhh or
  the bed, half as far). The foe reels where it lands, then comes straight back with its next
  move. Fish pauses a moment after it (0.5 s; a blow's is 0.3). The three swings are drawn
  differently: one way, back the other, then wide and orange.
- **A row of three pays for an Audit.** The blows pay 2, 3 and 5 TP. A thrown thing that lands
  pays 5. A skill's own hit pays nothing: it cost TP or MP to use.
- **A foe winding up has its guard up.** Fish's bare blows do it half ("guarded") and don't shift
  it, so standing there punching gets him hit. A thrown thing and a skill go through a guard as
  they always did; a thrown thing that does 60 or more still breaks the wind-up.
- **Then it leaves an opening.** After a blow up close (Review, Bodyslam, venom) a foe recovers
  for 0.55 s and can't start another for 0.9 s more: time for a row of three.
- **The game holds still on a blow**: 34 ms for a blow, 70 when Fish is hurt, 105 for a finisher, a
  thrown thing or an Audit landing, 150 when a foe goes down (in a shower of paper).

So a fight goes: get in, hit, get out of the way of what comes back, hit again; or use the room.
Wind-ups up close were lengthened to be answerable on sight (Review 0.8 s, venom 0.85 s), and
HP raised so a fight lasts two or three of the foe's own moves.

Tuned by bots in an open room (lowest HP Fish reached, at Lv 1, reacting in 0.3 s):

| Foe | Punching and never dodging | Dodging, punching in the openings | Dodging, with Audit |
| --- | --- | --- | --- |
| Hand | 5.6 s, down to 82% | 7.3 s, 94% | 5.4 s, untouched |
| Eye | 4.2 s, 89% | 5.1 s, untouched | 5.1 s, untouched |
| Uhh | 9.1 s, down to 43% | 12 s, 76% | 7.6 s, untouched |
| Room 702's Inventory | 23 s, down to 25%, lost 1 in 6 | 16 s, 70% | 16 s, 72% |

Before this, punching and never dodging beat every foe in 2 to 4 seconds, before it had moved,
and each blow paid for an Audit.

What the room does to a fight:

- **The glare is blockable.** Anything solid in the strip takes it: a chair, a crate, a resident. A
  flammable thing it hits catches fire, and a burning thing hits harder when thrown. Something Fish
  holds up in front of him is a shield (it may catch too). The glare runs at chest height, so a
  jump clears it.
- **Eyes can't see behind themselves.** Get round one and it hasn't noticed you.
- **Hands throw what's lying about.** Stools at the bar, hat boxes in lost property, monitors in the
  accounts office, a whole dining table if that's what's nearest. A Hand that's hit drops what
  it's holding. Bolt things down (DEF-a2) and there's nothing to throw.
- **Friendly fire.** A glare or a thrown thing lands on whoever is in the way: other foes, and the
  residents, who say so.
- **Off guard.** Any blow on a foe that hasn't noticed Fish is half again as hard.
- **Poison** takes 3.5% of Fish's HP every 1.5 s for 9 s, never the last point. MED-p cures it.
- A thrown thing that does 60 or more interrupts a wind-up (not a throw's).

Defeated foes stay defeated: the room remembers.

## How they get about and pick their moments

Every room with foes in it gets a walkable grid (`src/set/nav.ts`): its fixed colliders sampled
every 0.4 m, a cell being floor with room above it for a body, a column allowed more than one
floor, cells joined where a stair's rise or less separates them. It's built while the room
loads, once per layout. Foes then:

- **Find their way** with A* round walls and furniture, and round anyone standing about: residents
  and anything bolted or too heavy to shove are marked out for each search. Light things in the
  way are shoved aside as before. They head straight for where they're going whenever a straight
  walk stays on floor, and keep a little room between each other as they go.
- **Get unstuck.** Wanting to move and not moving for half a second, they sidestep and plan again.
- **Eyes find a vantage point**: somewhere in their 3–6 tile range with a clear view of Fish and
  nobody standing in the line, the nearest walk away. Behind the pool tank or a wall, they come
  round to where they can see him; too close, they back off to one.
- **Hands fetch what they can walk to**: the shortest walk to something loose, round walls if need
  be, not much further than Fish. With something in hand, they won't throw through anybody: they
  move round to a clear shot first. And they lead him by half his step, so walking on in a
  straight line isn't safe, and turning is.
- **Take turns**: no more than two wind-ups at once in a room, so a fight stays readable.
- **Give up**: seven seconds without sight of Fish and without a way to him (he's up a shelf, or
  somewhere they can't get), and they go back to where they wait, and on watch again.

## How they move

Every foe acts out every move, rubber-hose style, with squash, stretch and a real skew of the
sprite (sheared, feet planted; `act()` in `src/set/view.ts`):

| When | How |
| --- | --- |
| Waiting | Breathing; an Eye bobs in the air |
| Walking | Hopping along, leaning into the way it's going |
| Notices Fish | A jolt upward |
| Winding up a blow (Review, venom, Strike) | Down low, wide, leaning back, trembling at the end |
| Winding up a Bodyslam | Down low, then up into the air |
| Winding up a glare | Swelling, throbbing faster as the strip fills |
| Winding up a throw | Cocked back, stretched up with the thing held high |
| Letting go | A lunge forward (blows), flat as a pancake (Bodyslam), a recoil (glare), a whip forward (throw) |
| Picking something up | Down under the weight, then up with it |
| Carrying it | A waddle |
| Hit | Squished back from the blow, flushed red (residents too) |
| Reeling | Wobbling side to side |
| Defeated | Up on its toes, then flat, then gone |

Fish's skill poses got the same skew: he winds back and throws himself into an Audit, flicks
a Write-Off away, wobbles back in after a Transfer, leans into the turn of a Mass Audit and
stamps down, puffs up to Be Fish.

## Where

Every area, Fishland to the business floors (`src/set/encounters.ts`): a Hand on the first street,
a minute from home; Eyes on the canal quays; a Hand and an Eye on the swirl path; an Eye in
Fishland 4 and one guarding the Form inside the big face; the Uhh in its house. In the Tower, a
Hand in the bar, lost property and the laundry, two Eyes in the television lounge, one at the far
end of the guest corridor. On the business floors, fbq-1's two Eyes in the hallway and one in the
waiting room, a Hand in the accounts office and two in the supply rooms. The atrium, the diner,
the pool (the case), the guest rooms, the central office and the records office stay calm. That's
11 Eyes, 8 Hands and the Uhh: about 610 EXP, Lv 6 going on 7.

## Fish

**Levels.** EXP (Uhh 40, Eye 30, Hand 30, a resident who fought back 10) raises his level at 40,
100, 190, 320, 500, 750 and 1100 EXP, up to Lv 8. Each level: +48 HP, +6 MP, +3 ATK and MAT, +2 DEF
and MDF. A level-up refills HP and MP and stamps the screen. EXP gained mid-fight counts at once, but
the level-up waits for the fight to end: no box of lines stops the fight, and no refill halfway
through it.

**Skills**, on the quick strip (hold Q) as he learns them. Each is used a different way: Audit aims
his line, Write-Off aims a thing, Transfer moves him, Mass Audit is all round him, Be Fish is a
stance. (Write-Off and Transfer replaced Static Charge and Double Entry in November 2026.)

| Skill | Cost | From | Does |
| --- | --- | --- | --- |
| Audit | 10 TP | Lv 1 | The first foe along his line, four tiles. |
| **Write-Off** | 5 MP | Lv 1 | Aim a thing: the loose thing in front of Fish, or the one in his hands, flies at the nearest foe, then ricochets to the next, three in all, each hit a little softer. Bystanders in the way just get bumped. The preview draws its path; a yellow ruling follows it in flight. |
| **Transfer** | 6 MP | Lv 1 | Swap places with the first thing along his line, up to six tiles: a foe (which reels for 0.6 s and drops what it holds), a loose thing, a resident. Swap a Hand into an Eye's glare, or get across the room. |
| **Mass Audit** | 25 TP | **Lv 3** | Every foe fighting him within four tiles (fbq-1 taught it at Lv 3). |
| **Be Fish** | 6 MP | **Lv 5** | 4 s holding his ground: blows do half, can't knock him back, and pay 10 TP each. The old guard command, back. |

**How they look** (`src/set/skillfx.ts`, Fish's poses in `src/set/view.ts`). Each skill is
animated in the room, drawn in office supplies, and Fish acts it out:

| Skill | Fish | In the room |
| --- | --- | --- |
| Audit | Lunges along his line | A ruled red line (with its blue copy a hair off) inks out to the foe; a rubber stamp, AUDITED, comes down on it; paper flies. |
| Write-Off | Flicks it away: back, then forward | The thing is struck through in red pen as it lifts; red ink and paper trail behind it; each hit bursts paper, gold after the first, a WRITTEN OFF stamp on the third. A dashed ruling shows who it's going for. |
| Transfer | Pops back in, thin and tall, then himself with a wobble | A cyan carbon copy of him lifts off where he stood (over whoever is there now); carbon slips fly across; a ring closes in where he lands. |
| Mass Audit | Turns round on the spot, then stamps down | A gold ledger ring with tick marks runs out across the floor, a red one inside it; a ruled line and a stamp to each foe it audits. |
| Be Fish | Puffs up, then holds a wide stance | A splash ring of scales, then a ring of scales round his feet for as long as it lasts, with bubbles rising; it flashes gold whenever he holds his ground. |

The screen stamp and the warp's flick still go off for every skill, as before. To look closely,
`fbqSet.view.skillFx.slow(10)` in the console plays the effects ten times slower.

**Recovery.** Using his desk refills HP and MP and cures poison, and so does lying down on his own
bed at home ("Lie down"), so the commute has somewhere to recover that isn't a fall. Not with a
fight on. MED-5 heals; a level-up refills.

**Telling foes apart.** Every foe has a ring at its feet in the red of an enemy's aim: faint while
it waits, pulsing while it's after Fish, when its sprite is outlined in the same red too. Residents
and neighbours never get either, so a neighbour holding something never reads as the threat. While
anyone is fighting Fish the screen warp settles at the edges (less colour split, wobble and
ripple), and eases back after.

**Falling.** On the way to work he wakes at home, as before. In the Tower (business floors
included) he comes round at his desk, 20% of his balance docked.

## Still open

- Tuning: damage, HP, cooldowns, notice ranges. A thrown table hits for about 100; a glare for 60.
- Whether foes come back (a new shift?), so EXP and Forms aren't finite.
- Foes with more than one trick each, and the rest of fbq-1's battler art (gloom, squid, treebird).
