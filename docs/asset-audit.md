# Asset audit: RPG Maker material

Fish Business Quest began as an RPG Maker MZ game (fbq-1). The RPG Maker MZ licence (Article 2)
says its bundled "Company Assets" (the RTP: its sounds, music, tiles, sprites and system pictures)
"may be used only in User Games produced with This Software". This rebuild is Three.js, so none of
them can ship. The OpenGame Game Jam's rule 07 says we must own or license everything we ship.

This audit lists every file the game ships (`public/` is copied into the build whole, so a file
there ships even if no code loads it), where it came from, whether it is RPG Maker's, where the game
uses it, and what was done. Audited on 28 November 2026 against commit `71d72a7`.

## Summary

| | Files |
|---|---|
| Shipped files checked | 238 tracked in `public/`, plus 7 untracked files other sessions are adding (see the last section) |
| From RPG Maker's RTP | **23**: 19 sound effects copied byte for byte, 1 sound sliced from one, 3 pictures (2 repainted, 1 posterized) |
| Replaced in this change | 3 pictures: `system/Balloon.png`, `characters/_Chest.png`, `props/8-745.png` |
| Sound effects | **Done after this audit.** All 20 were regenerated with ElevenLabs on 28 November (commits `8e07653` and `8df4b8d`); each one's generation id and prompt is in `references/audio/sfx/manifest.json`. Checked on 1 December: none of the 20 files matches the copy this audit flagged. |
| Named like RTP, but the user's own drawings | `characters/Actor1.png`, `Monster.png`, `People1.png`, `faces/Actor1.png` and the tower sheets painted from `Monster.png`. fbq-1 saved its own art under RPG Maker's file names. They stay. |
| Not RTP, but check the licence | `fonts/yoster.ttf` (a third-party font), the music (no record of who made it), and the ElevenLabs sounds once made (their terms depend on the plan) |

## How it was checked

- **Hashes.** Every file under `public/`, `references/`, `tools/` and `src/`, and the 203 images
  embedded in the `public/sets` GLBs, against all 16,621 picture, sound and font files in the RPG
  Maker MZ install (its `newdata` RTP and DLC) and the RPG Maker MV install (MV's RTP carries the
  same kind of licence).
- **Pictures.** Each RTP-named picture against the MZ and MV original, cell by cell. Every 48 px
  block of the props, the character and face sheets, the maps and fbq-1's own tile sheets against
  every 48 px block of every RTP picture (103,236 blocks): by colour, by outline and by silhouette,
  with each close hit looked at by eye. This is how the computer on the old printer desk was found.
  Apart from the three pictures below, no block with any detail in it correlates above 0.58 with an
  RTP block (a copy, even posterized, scores above 0.9).
- **Maps.** `tools/bake_commute.py` was changed to refuse RPG Maker's tile sheets
  (`World_*`, `Inside_*`, `Outside_*`, `Dungeon_*` and their `SF_` versions), then re-run from
  fbq-1. Every map and prop it wrote is identical, pixel for pixel, to the shipped one, so no map
  draws an RPG Maker tile. The bed was the only furniture lifted from one.
- **Sounds.** Each sound with no hash match, cross-correlated against every MZ and MV sound effect
  and jingle at nine pitches (a re-encoded copy scores about 1.0). Each piece of music, three
  3-second windows against every MZ and MV track, ambience and jingle.
- **Uses.** `src/` searched for each file. The game that runs is `src/main.ts` → `src/set/`. The
  old 2D commute (`src/commute/main.ts`, `scene.ts`, `rules.ts`, in Phaser) is no longer imported,
  so files only it loads still ship but are never loaded.

## Every file

"RTP?" says whether the file is RPG Maker's or made from it: **yes**, **no**, or **unsure**.

### Sound effects: `public/commute/audio/se`

The first 19 are RPG Maker MZ's own files, byte for byte, copied from fbq-1 by
`tools/bake_commute.py`. Each is remade by `tools/sfx_elevenlabs.py` under the same name, trimmed
and levelled to the old one's length and loudness, so no code changes.

| File | Source | RTP? | Where the game uses it | Status |
|---|---|---|---|---|
| `Attack3.ogg` | MZ RTP `se/Attack3.ogg` | yes | Fish's audit strike and miss: `src/set/sim.ts:989`, `:1057`, `:1238`, `:1623` | To do: prompt ready |
| `Blow1.ogg` | MZ RTP `se/Blow1.ogg` | yes | Soft prop hit, slam: `src/set/sim.ts:971`, `:1619`, `:1623` | To do: prompt ready |
| `Blow3.ogg` | MZ RTP `se/Blow3.ogg` | yes | Metal prop hit, a review: `src/set/sim.ts:971`, `:995`, `:1010`, `:1025` | To do: prompt ready |
| `Book1.ogg` | MZ RTP `se/Book1.ogg` | yes | Reading files, case beats: `src/set/sim.ts:1134`, `:1145`; `src/set/cases.ts:179` | To do: prompt ready |
| `Buzzer3.ogg` | MZ RTP `se/Buzzer3.ogg` | yes | Refusals ("needs 10 TP"): `src/set/sim.ts:1231`, `:1347`; `src/set/room.ts:335` | To do: prompt ready |
| `Cancel2.ogg` | MZ RTP `se/Cancel2.ogg` | yes | Menu back: `src/commute/ui.ts:141`, `:156` | To do: prompt ready |
| `Collapse1.ogg` | MZ RTP `se/Collapse1.ogg` | yes | Fish falls, a resident is beaten: `src/set/sim.ts:1679`, `:1704` | To do: prompt ready |
| `Crash.ogg` | MZ RTP `se/Crash.ogg` | yes | Things knocked loose or burnt: `src/set/sim.ts:963`, `:1659`; room data (`bar.json`, `lostproperty.json`) | To do: prompt ready |
| `Cursor3.ogg` | MZ RTP `se/Cursor3.ogg` | yes | Menu cursor: `src/commute/ui.ts:55` | To do: prompt ready |
| `Damage4.ogg` | MZ RTP `se/Damage4.ogg` | yes | Taking a hit: `src/set/sim.ts:1659`, `:1699` | To do: prompt ready |
| `Decision2.ogg` | MZ RTP `se/Decision2.ogg` | yes | Menu confirm: `src/commute/ui.ts:58` | To do: prompt ready |
| `Door1.ogg` | MZ RTP `se/Door1.ogg` | yes | Doors: `src/set/sim.ts:832`, `:1149` | To do: prompt ready |
| `Equip1.ogg` | MZ RTP `se/Equip1.ogg` | yes | Forms, bolting, DEF up: `src/set/sim.ts:817`, `:1252`, `:1399` | To do: prompt ready |
| `Item3.ogg` | MZ RTP `se/Item3.ogg` | yes | Pay, level up: `src/set/sim.ts:1196`, `:1727` | To do: prompt ready |
| `Knock.ogg` | MZ RTP `se/Knock.ogg` | yes | Bolted, too heavy: `src/set/sim.ts:670`, `:810`; `src/set/room.ts:317`; `noise` in most room files | To do: prompt ready |
| `Move1.ogg` | MZ RTP `se/Move1.ogg` | yes | Walking through a door: `src/set/sim.ts:576` | To do: prompt ready |
| `Open1.ogg` | MZ RTP `se/Open1.ogg` | yes | Unbolting: `src/set/sim.ts:1413` | To do: prompt ready |
| `Push.ogg` | MZ RTP `se/Push.ogg` | yes | Pushing furniture: `src/set/sim.ts:668`, `:711`; `src/set/room.ts:364`; room data | To do: prompt ready |
| `Recovery.ogg` | MZ RTP `se/Recovery.ogg` | yes | Healing, putting out fires: `src/set/sim.ts:1356`–`:1392` | To do: prompt ready |
| `SE hover.ogg` | fbq-1: a 0.115 s slice of RPG Maker **MV**'s `se/Laugh.ogg`, pitched up 1.29× (correlation 0.92; nothing else scores above 0.73) | yes | The dialogue text blip: `src/commute/audio.ts:154` | To do: prompt ready |
| `fish-jump.ogg` | Added in this rebuild (`06d5a2d`); who made it isn't recorded | no (best RTP match 0.69) | Fish's jump and landing: `src/set/sim.ts` | Keep |
| `walk_sound1.ogg` | fbq-1 | no (best RTP match 0.58) | Footsteps: `src/commute/audio.ts:158` | Keep |

### Jingles and music: `public/commute/audio/me`, `public/commute/audio/bgm`

None matches any RPG Maker MZ or MV track (best correlation 0.36; a copy scores about 1.0), and none
has an RTP name. Who made each isn't recorded in the repo; list the composer in the credits.

| File | Source | RTP? | Where the game uses it | Status |
|---|---|---|---|---|
| `me/Papal Hub.ogg` | fbq-1 | no | Defeat: `src/set/sim.ts:1679` | Keep |
| `me/printer.ogg` | fbq-1 | no | Printing a Form: `src/set/sim.ts:847` | Keep |
| `bgm/intro.ogg`, `bgm/Fishies.ogg`, `bgm/moon tower.ogg`, `bgm/BattleDOS.ogg` | fbq-1 | no | Room music from `src/commute/commute-data.json` via `src/set/maps.ts` | Keep |
| `bgm/light-in-my-heart.ogg`, `bgm/battle-corporate.ogg` | This rebuild (`c3b8a0d`) | no | Commute and battle themes: `src/set/main.ts:18`, `:20` | Keep |
| `bgm/office.ogg` | This rebuild (`f60300b`) | no | Office theme: `src/set/main.ts:19` | Keep |

### Pictures that were RPG Maker's

| File | Source | RTP? | Where the game uses it | Status |
|---|---|---|---|---|
| `system/Balloon.png` | fbq-1's copy of RPG Maker's `img/system/Balloon.png`, roughened: the same ten icons in the same places | yes | Bubbles over heads in the old 2D commute only (`src/commute/scene.ts:84`) | **Replaced**: drawn fresh in crayon, same 8 × 15 grid, by `python3 tools/paint_props.py balloon` |
| `characters/_Chest.png` | fbq-1's `!Chest.png`: RPG Maker MZ's chest sheet (seven chests, shadows edited), with RPG Maker MZ's computer and printer (`SF_Inside_B`) put on a desk as character 0, fbq-1's printer | yes | The printer desk in the old 2D commute only (`src/commute/scene.ts:20`, `:206`). The 3D printer is drawn in code. | **Replaced**: a crayon printer desk, same layout (rows 0–2 screen on, row 3 off), by `python3 tools/paint_props.py printer`. The chests are gone. |
| `props/8-745.png` | The bed, lifted out of fbq-1's house maps: RPG Maker MZ `SF_Inside_B` tiles 737 and 745, posterized | yes | The top of every house bed: `src/set/view.ts:437`, `:563`, `:615` | **Replaced**: a crayon bed (wooden frame, pillow, plum blanket with a fish on it), 48 × 96, by `python3 tools/paint_props.py bed` |

### Characters named like RTP, drawn by the user: `public/commute/characters`

fbq-1 drew its own characters over RPG Maker's sheet files and kept the names. None shares pixels
with the MZ or MV sheet of the same name.

| File | Source | RTP? | Where the game uses it | Status |
|---|---|---|---|---|
| `Actor1.png` | fbq-1 `Actor1.png`: Fish and three others, the user's scribbles | no | NPC sheet named in `commute-data.json` (`src/set/maps.ts:64`) | Keep |
| `Monster.png` | fbq-1 `Monster.png` (the same sheet is in Crimson Moon Tower): the mouth, the green drip, the mouse girl, the purple blob, the sheet ghost | no | As above | Keep |
| `People1.png` | fbq-1 `People1.png`: a green figure, 1728 × 1152 | no | As above | Keep |
| `_soul1.png` | fbq-1 `$soul1.png` (RPG Maker has no such sheet) | no | As above | Keep |
| `Fishbusinessman.png`, `CrossingNeighbor.png`, `CrossingSoul.png`, `ResidentHost.png`, `ResidentNormal.png`, `ResidentSensing.png`, `ResidentTower.png`, `Uhh.png` | The user's own sheets, made for this rebuild | no | Fish and the commute's residents: `src/set/view.ts:1033`, `src/set/maps.ts:55` | Keep |

`faces/Actor1.png` is fbq-1's face sheet holding the user's own Fish portrait (no RPG Maker face
on it). Nothing loads it now; the dialogue's `face: 'Actor1'` is only a speaker key for the
painted portraits in `portraits/fish`. RTP? no. Keep, or delete it as unused.

### Tower and office residents

| File | Source | RTP? | Status |
|---|---|---|---|
| `characters/tower/`: `Npc1`, `Npc2`, `Npc2Dusk`, `Bartender`, `Singer`, `Mouth`, `Sheet`, `Girl`, `GirlAmber`, `GirlDusk`, `GirlFrost`, `GirlMoss`, `GirlPlum`, `GirlRose`, `GirlSea` | `tools/paint_sprites.py --tower` from Crimson Moon Tower's `$npc1`, `$npc2`, `$fnpc2`, `$soul2` and `Monster.png`. CMT's `Monster.png` is the user's scribble sheet above, not RPG Maker's (no shared pixels with MZ or MV `Monster.png`), so `Mouth`, `Sheet` and the eight `Girl*` sheets are the user's characters. | no | Keep |
| `characters/tower/`: `bar-bartender`, `bar-spiders`, `corridor-walls`, `diner-maddness`, `diner-peace`, `laundry-wheel`, `lobby-chandeliers`, `lobby-lights`, `lobby-updown`, `lostproperty-lost`, `lounge-beanbags`, `lounge-furniture`, `lounge-lookup`, `lounge-showing`, `lounge-singer`, `lounge-static`, `pool-sun` | Crayon repaints of those same characters, one per resident (`3a85555`) | no | Keep |
| `characters/business/`: `Worker`, `WorkerCoral`, `WorkerCream`, `WorkerLilac`, `Clerk`, `office-manager` | `tools/paint_sprites.py --business` and `--manager`: from `ResidentNormal.png`, a drawn clerk, and fbq-1's own `$manager.png` | no | Keep |
| `characters/business/`: `accounts-stamp`, `accounts-sums`, `hallway-waiting`, `office-plants`, `office-typist`, `office-window`, `officelobby-early`, `officelobby-ticket`, `records-clerk`, `records-copies`, `records-filing`, `supply-toner` | Crayon repaints of the office workers (`3a85555`) | no | Keep |

### Maps and props: `public/commute/maps`, `public/commute/props`

| File | Source | RTP? | Where the game uses it | Status |
|---|---|---|---|---|
| `maps/`: `intro`, `home`, `fishland`, `fishland2`, `fishland3`, `fishland4`, `fishland4-upper`, `elevator`, `house1`–`house8` | Baked from fbq-1's maps. Every tile comes from fbq-1's own painted sheets (`236 - Copy`, `237 - Copy`, `238 - Copy`, `240 - Copy`, `286 - Copy`, `Rpg maker moon tower (2)`, `room tileset`, `garden1`, `167`); a re-bake that refuses RPG Maker's sheets matches them pixel for pixel | no | Room floors (`src/set/view.ts:1039`); `house6.png` also gives the house walls (`src/set/view.ts:437`, `:501`) | Keep |
| `props/8-274.png` (picture), `8-284.png` (stool), `8-297.png` (pouf) | fbq-1's `room tileset` | no | Furniture in the houses; `8-274` is the picture's face (`src/set/view.ts:564`), `8-284` goes into `public/sets/prop-surfaces.webp` | Keep |
| `props/9-146.png` (tree), `plant.png` | fbq-1's `Rpg maker moon tower (2)` sheet, the user's painting despite its name | no | Furniture; `plant.png` is what beaten neighbours become | Keep |
| `props/10-779.png` (lamp) | fbq-1's `garden1` | no | Furniture | Keep |
| `props/poolplant.png`, `props/listing.png` | Drawn by `tools/paint_props.py` | no | The pool plant's case | Keep |

### Everything else

| Files | Source | RTP? | Status |
|---|---|---|---|
| `enemies/uhh.png` | fbq-1's own battler (`sv_enemies/uhh.png`; also `references/art/battlers`) | no | Keep |
| `crossing/`: `exit.png`, `form.png`, `lamplight.png`, `night.jpg`, `reflection.png` | Painted for this rebuild (`06d5a2d`) | no | Keep |
| `portraits/fish/` (8), `portraits/npcs/` (21), `portraits/npcs/business/` (13), `portraits/npcs/tower/` (17) | Painted portraits; no match | no | Keep |
| `public/sets/`: 37 GLB sets, `commute/` (6), `crossing/` (8), `prop-surfaces.webp` | Built in Blender by `tools/blender/` from its own textures (`tools/blender/textures`, `tools/blender/kit`) and the maps above; none of the 203 embedded images matches an RTP file | no | Keep |
| `fonts/yoster.ttf` | Yoster Island, by codeman38 (2003), copied from fbq-1. Not RPG Maker's. | no | **Check** its licence allows shipping it in a game before entry |
| `src/commute/commute-data.json` | Baked from fbq-1's maps and events: the user's map layouts and dialogue, and five Form names. No RPG Maker database text. | no | Keep |

### Not shipped

`references/` (concept art, fbq-1 playthrough screenshots that show RPG Maker's window skin and
tiles, the user's battlers) and `dist/` (build output) are not part of the game. Don't copy the
playthrough screenshots into `public/`.

### Being added by other sessions (untracked in the shared checkout, not on this branch)

`commute/opening/adult.webp`, `child.webp`, `teen.webp` (new crayon paintings, 1200 × 675),
`commute/enemies/eye.png`, `hand.png` and `portraits/npcs/foes/eye.webp`, `hand.webp`. None matches
an RTP file by hash; they are not RPG Maker's style or size. Check them again when they land.

## Still to do

**The 20 sound effects above.** Every prompt, length and loudness target is in
`tools/sfx_elevenlabs.py`. With an ElevenLabs API key in the environment:

```bash
ELEVENLABS_API_KEY=… uv run --with numpy python3 tools/sfx_elevenlabs.py
```

It writes each raw take to `references/audio/sfx/<name>.<take>.wav`, records the prompt and settings
in `references/audio/sfx/manifest.json`, and encodes the trimmed, levelled sound over
`public/commute/audio/se/<name>.ogg`. `--takes 3` keeps three takes of each, and
`--use Crash=2` swaps in another take without calling the API. It needs `oggenc`
(`brew install vorbis-tools`).

It has run: see the summary. The rows above that say "To do" record the state on 28 November.

ElevenLabs' terms depend on the plan: check that the account's plan covers using the sounds in a
released game, and credit ElevenLabs if it asks for attribution.

## Keeping it clean

- `tools/bake_commute.py` no longer writes anything of RPG Maker's: it skips its tile sheets, the
  bed prop, `!Chest`, `Balloon` and the RTP sounds, and says where their stand-ins come from.
- Don't copy anything from an RPG Maker project's `audio/`, `img/system`, `img/tilesets` or the
  RTP-named `img/characters` sheets without checking it against this list.
- The old 2D commute (`src/commute/main.ts`, `scene.ts`, `rules.ts`) is the only thing that still
  loads `Balloon.png` and `_Chest.png`. If it is deleted, those two files can go with it.
