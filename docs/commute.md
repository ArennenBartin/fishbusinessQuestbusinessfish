# The commute

The opening of the original Fish Business Quest, rebuilt on the new engine: the monologue, Fish's home, Fishland 1 to 4, the eight neighbourhood houses, the elevator room, ending at the lobby doors. Maps, events and dialogue come straight from the RPG Maker MZ project. The aim is that every space feels real, every object can be acted on, and Forms work in and out of a fight.

## What came from the original

| Source | Where it went |
| --- | --- |
| Map001–015, Map019 tile layers | Baked to `public/commute/maps/` with RPG Maker's own sheet math. Star tiles are drawn above characters. |
| Tile passage flags | Per-tile passage in `commute-data.json`, checked the way `Game_Map.checkPassage` does, both on leaving and entering a tile. |
| Event dialogue, transfers, printers, NPC sprites | Extracted from the event lists. Text is verbatim. Neighbouring "voice" tiles that say the same thing are grouped into one speaker. |
| Fish (Accountant, Lv 1), Uhh, item effects | Stats and damage formulas from `Actors.json`, `Classes.json`, `Enemies.json`, `Items.json`, `Skills.json`. |
| Audio | intro, Fishies, moon tower, BattleDOS, printer and Papal Hub MEs, and the custom `walk_sound` footsteps. |
| Screen warp | `Cyberdelic.js` and `SpatialDistortion_MZ.js` ported to WebGL in `src/commute/fx.ts` with their shader math and the values from `plugins.js` (ripple speed 5.0, frequency 40.0, strength 0.01, fisheye bulge 1.2), in the same order. Cyberdelic still reads the music through a 512-point analyser. |
| Yoster font, window look, Fish's face | Font copied; windows restyled to match the RPG Maker windows. |

To bake again after editing the old project: `python3 tools/bake_commute.py "<path to fbq1>" public/commute` (needs Pillow).

## Changes to the original

- **The 20 RPG Maker sound effects were replaced with ElevenLabs cues.** Combat uses warped paper and steel impacts. The menus use office clicks and stamps, and dialogue gets a short typewriter blip. The filenames still match the original event cues. [Generation details](../references/audio/sfx/manifest.json)
- **Furniture became objects.** Stools, poufs, pictures, beds, the elevator room's potted trees and Fishland 4's lamps were painted into tiles. They are lifted out of the paint and placed as props with mass. Printers are props too.
- **Neighbourhood houses are solid.** In Fishland 2 the painted houses could be walked through; now only their doors can. The rest of the passage is as the original had it.
- **The Uhh notices Fish** two tiles away and the fight happens on the map, not on a battle screen.
- **The Uhh drops an ART-f Form every time** (the original had a 1-in-2 chance) so fire can be tried in the commute.
- **Residents can be fought.** They had no battle stats in the original. At the Hand's 250 HP a fight with one was a ten-turn slog that Fish often lost, so residents have 120 HP and only Review.

## Verbs

| Verb | Key | What it does |
| --- | --- | --- |
| Walk / push | Arrows, WASD | Walking into a loose object pushes it one tile if there is room behind it. Hold Shift to run, hold C to turn in place. |
| Use | Space, E | Talk, print, lift a light object, put it down in front. Voices answer from in front or underfoot. |
| Review | F | Hit what's in front. People react; the Uhh takes `atk × 4 − def × 2`. Loose objects slide `5 − mass` tiles. Bolted things just make noise. The wall picture comes off into Fish's hands. |
| Throw | F while holding | Throw with force 6. An object that hits someone deals `40 + 40 × mass` (soft things half, +50 if burning). Remaining travel passes into a loose object it strikes. |
| Account | R | Put what's in front on record. It goes in the ledger with a line in Fish's voice. |
| Forms | G | File a Form on Fish or on what's in front. |
| Be Fish | B | Guard (half damage) and +5 TP. Outside a fight it just waits a turn. |
| Audit | X | 10 TP, `atk × 5 − def × 2` along Fish's facing line up to four tiles. ×1.5 if the target is on record. |

A committed action is one turn. In a fight the enemy answers every turn, and its next move is shown before Fish commits: red hatching for where it will hit, the move named in the top-right panel. A white dotted path shows where a hit or throw will send things before you press the key.

## Accounting

Things not on record can't be touched. The poufs in every house start unfiled: Fish's hand goes through them and they shimmer. Accounting one makes it physical. It can then be pushed, lifted, thrown or set on fire. A "?" balloon over Fish's head marks something in front of him that needs accounting.

Accounting a voice puts them on record and changes what they say. Accounting the Uhh before or during the fight makes Audit hit harder. The big face in Fishland 3 is filed as **"door"** when accounted, and becomes a door to the elevator yard in Fishland 4.

Residents who lose a fight are reclassified as **"plant"**. The plant can be lifted and thrown like any plant. A MED-5 Form files them back as a person.

## Forms

Each Form keeps its original fight effect and gets a physical use.

| Form | In a fight (original) | Anywhere |
| --- | --- | --- |
| MED-5 | Restores 500 HP | Mends: calms someone Fish hit, puts out a fire, starts the humming again, turns a plant back into a resident |
| DEF-a2 | Fish's DEF up 2 turns, +10 TP | Bolts an object. Nothing can push, strike or lift it |
| DEF-b2 | Enemy DEF down 5 turns, +10 TP | Unbolts an object: the pictures, the bed, Fishland 4's lamps |
| ART-f | Fire damage, 50% chance to burn | Sets a flammable object burning for six turns. Burning objects hit harder and ignite what they touch, then burn away |
| MED-p | Cures poison | Nothing is poisoned in the commute |

Printers give the Forms from the original table: house 1, 7 and 8 MED-5; houses 2, 3 and 6 DEF-b2; house 4 DEF-a2.

## Placeholders and open items

- The opening shots (Fish as a child, teenager, adult at the window) are text cards until the art exists.
- The elevator room's south door ends the slice with a card. The lobby is next.
- No levels yet: EXP is counted but Fish stays Lv 1.
- Text boxes and menus are drawn crisp over the warp. The original warped them too; switching that back is a small change in `main.ts`.
