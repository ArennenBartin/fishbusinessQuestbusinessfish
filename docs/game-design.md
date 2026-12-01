# fishbusinessQuestbusinessfish

## Game design document v0.3

Fishbusinessman takes accounting assignments in the Moon Tower. FBQ is an immersive sim RPG first and a metroidvania platformer second, played in real time through 3D sets with sprite characters. A player should be able to predict what happens when a stool, a bin or the Uhh gets in the way, then use that knowledge in a different room.

The story, tone and characters are in the [original draft](../references/design/game-design-v0.1.md#tone-and-presentation). v0.3 replaces v0.2's grid and turn rules with the direction decided in November 2026.

| v0.2 | v0.3 |
| --- | --- |
| Grid movement, one tile per action | Free movement in 3D space |
| Turn-based: each action advances the world one tick | Real time everywhere. The world keeps running when Fish stands still. |
| Flat RPG Maker maps | Modelled 3D sets with sprite characters standing in them |
| Top-down exploration | Jumping and climbing are ways to engage with a room, not obstacle courses |
| Two engines (the commute and the Intake Hall) | The 3D commute is the sole playable game. |

## The core loop

Take an assignment at the desk and find the subject. Secure the audit by defeating its guard, or by reaching the subject while the guard is drawn away by a noise. Return to file the audit, receive pay, and restore HP and MP. Buy Forms from vending machines and printers. Furniture positions, carried objects and other changes to a room persist after Fish leaves it.

## Principles

- **Fixed camera angles.** The camera never turns. It slides to follow Fish and stops near a room's edges; where a place goes on past its edges, it may look a little way out. A room may set its own distance and angle; small rooms bring it closer. A fixed view keeps jumps readable and keeps "up" on the stick meaning the same thing. The one exception is a round room, the tower's atrium: there the camera hangs in the middle and turns to look out at Fish as he goes round, and the stick turns with it, so up always walks toward the wall, down toward the railing, and holding right walks him all the way round.
- **Depth must be readable.** A dark shadow sits straight under anything airborne, with a pale ring while it is in the air. Risky jumps run across the screen, not into it. Whatever part of Fish is hidden behind something shows as a flat, dithered cyan silhouette, so he reads as behind it, never in front.
- **Jump height follows the button.** Tap for a short hop or hold for a higher jump. Steer onto furniture and ledges during the jump.
- **Several ways up.** A high place has a platforming route and a systemic one, such as stacking furniture. Sequence-breaking through the simulation is a feature.
- **Telegraphs replace turns.** An enemy marks where a blow will land before it lands. The marked area fills as the wind-up runs out, and the blow lands there even if Fish has moved. He can step out of it or jump over it.
- **Previews are honest.** A white path shows where a hit or throw will carry something, up to the first thing it meets. A red path shows the same for an enemy.
- **Every button says what it will do now.** Labels name the action on the thing in front of Fish: "Lift stool", "Throw stool", "Account it". The FBQ words stay in the writing, the feedback and the names of skills, not on the four main buttons.
- **Ways out are marked.** Every door has a warm pool of light on the floor with chevrons pointing the way: bright for ways out of a room or off the edge of an area, softer for house doors.
- **The rules don't draw.** Physics and rules run without a renderer, so tests can drive any room headlessly, and the same inputs always give the same room.

## Controls

| Button | Keyboard | Does |
| --- | --- | --- |
| Jump | Space | Hold for a higher jump; let go early for a hop. Facing something within reach, climbs onto it. |
| Use | E | Talk, listen, lift, put down, print, go through a door. On something not on record, accounts for it. |
| Hit | Left click or J | Strike what is in front; three in a row end in a finisher (docs/combat.md). While holding something, throw it. |
| Account | R | Put what is in front on record. |
| Skills · Forms | Q (hold) | Pauses the game and opens the quick strip (see Skills). |

Shift runs. The full Forms list (G) and the menu (Esc) sit outside these. On phones: a stick on the left, the four buttons on the right with live labels, a wide Skills · Forms button under them, and a Menu button on screen. In landscape the controls sit either side of the game.

Fish faces the way he moves. What he faces is bracketed on screen and named in the nameplate. Lines of dialogue pause the room while they are on screen.

## Movement

Fish walks at 4.2 tiles a second and runs at 6.6. A held jump rises 1.3 tiles. A late press just after leaving a ledge, or an early one just before landing, still counts. Airborne and pushing into a ledge whose top is within 0.45 tiles of his feet, he pulls himself up.

Beds are springy. Landing on one bounces Fish back up, and a jump from one goes 1.74 times as high. A jump pressed as he lands on a bed goes higher still.

Walking into a loose object stops Fish against it. After about a third of a second of pushing, he starts shoving it, lighter things faster. A brief nudge to face something leaves it where it is.

## Physical objects

Each object has a mass, a shape, and a set of properties the player can discover by examining it.

| Object | Mass | Notes |
| --- | --- | --- |
| Metal bin | 1 | Flies far. Metal: rings when it hits. |
| Pouf | 1 | Soft: slows fast and does half damage. Unfiled in every house. |
| Picture | 1 | Bolted to a wall. A blow or a DEF-b2 Form knocks it loose. |
| Stool | 2 | The standard thing to stack and climb. |
| Plant | 2 | What a defeated resident becomes. |
| Potted tree, lamp, printer | 3 | Too heavy to lift. Lamps are bolted. Printers print once. |
| Bed | 5 | Bolted. Springy. |

A blow is an impulse of 7.5 with a little lift, so the same blow sends a bin about twice as far as a stool. A throw leaves at 8.5 ÷ √mass tiles a second. Something fast that hits a person deals (40 + 40 × mass), scaled by its speed (0.35 to 1.4 times), halved if soft, plus 50 if burning.

Fish can lift any light object, carry it overhead, put it down in front of him, or put it on a piece of furniture he faces. A dashed outline shows where it will land. He can also throw it, and the preview shows its arc.

## Accounting

Things not on record can't be touched. They shimmer, Fish's hand goes through them, and Use accounts for them. Accounting makes an object solid and physical. Accounting a person or a painted voice puts them on record and changes what they say. Accounting the Uhh starts its fight. The big face in Fishland 3 is filed as a door when accounted, and opens onto an optional chamber inside the hill.

## Forms

Each Form keeps its original fight effect and has a physical use.

| Form | On a person in a fight | Anywhere |
| --- | --- | --- |
| MED-5 | Restores up to 500 HP | Mends someone Fish hit, a painted voice, or a fire. Files a plant back as the resident it was. |
| DEF-a2 | Fish takes a third less damage for 10 seconds | Bolts an object where it is, even in mid-air. |
| DEF-b2 | An enemy takes half again as much damage for 10 seconds | Unbolts an object. |
| ART-f | Fire damage, with a chance to burn | Sets a flammable object burning for 8 seconds. It hits harder, ignites what it hits, then burns away. |
| MED-p | Cures poison | Nothing is poisoned yet. |

**Forms machines** (`src/set/vending.ts`) are where pay goes. Four stand about the world: on Fishland 4's plaza before the tower, in lost property, on the guest corridor on the way to the garden, and in the office waiting room. Each is a heavy teal cabinet, bolted, its window lit. Use opens it: every Form, its price and what it does, against Fish's balance. MED-5 40$, MED-p 15$, DEF-a2 and DEF-b2 25$, ART-f 35$; a case pays 100$. Short of money, it says so ("INSUFFICIENT ACCOUNTS"); on the commute, before payday, that's the point. Each purchase saves at once. Account the machine to read the balance. The machines are placed in code, not in the rooms' Blender JSON, so rebuilding a room keeps them, and old saves get them.

## Skills

Hold Q (on a phone, tap Skills · Forms) and the game pauses and dims a little. One strip opens above the verb bar, in the game's own window: three skills, then the five Forms with their counts. Pick with 1–8, the arrows or a tap; releasing Q (or the tap) uses it on whatever the brackets are on, or on Fish when they are on nothing. The line above the strip says what the pick does or why it can't be done now ("needs 10 TP", "doesn't conduct"), and the game's white aim dots preview the skill. Nothing else on screen changes.

| Skill | Cost | Does | Stamp |
| --- | --- | --- | --- |
| Audit | 10 TP | Hits the first person along Fish's line within four tiles, atk × 5 − def × 2, half again as hard if they are on record. From the original game. | AUDITED |
| Write-Off | 5 MP | The loose thing in front of Fish, or in his hands, flies at the nearest foe and ricochets on to the next, three in all. A yellow ruling follows it. | WRITTEN OFF |
| Transfer | 6 MP | Fish swaps places with the first thing along his line, up to six tiles: a foe (which reels), a thing, a resident. | TRANSFERRED |
| Mass Audit | 25 TP, Lv 3 | Every foe fighting Fish within four tiles. | MASS AUDITED |
| Be Fish | 6 MP, Lv 5 | 4 s holding his ground: half damage, no knockback, TP for every blow. | BEING FISH |

A skill punches a rubber stamp onto the screen in the game's font, tilted and inked in split colour, with a small jolt and a half-second flick of the warp's colours; then it lifts away. Results land as numbers split into magenta and cyan. A Form gets only the flick. TP comes from landing blows (a row of three pays for one Audit) and taking hits; MP comes back at his desk, his bed and a level-up. Costs are first guesses.

## People and enemies

**The Uhh** notices Fish within 2.4 tiles, or when something loud lands near it, or when Fish talks to it or accounts for it. It closes in and winds up one of three moves:

| Move | Wind-up | Area | Effect |
| --- | --- | --- | --- |
| Review | 0.8 s | 0.8-tile circle in front | Damage and knockback |
| Bodyslam | 0.95 s | 1.2-tile circle | More damage, a harder knock, may stagger Fish and knock a carried object from his hands |
| Strike | 0.8 s | The path of a loose object between them | Knocks that object at Fish |

Blows shove loose objects out of the area. A blow can't reach Fish if his feet are more than a tile above the Uhh's. A thrown object that deals 60 or more interrupts a wind-up; Fish's own blows don't. The Uhh has 520 HP and drops an ART-f Form. How Fish's blows, a foe's guard and its openings fit together is in docs/combat.md ("Fights have a rhythm"). It is drawn with its side-view battle sprite.

**Residents** talk. Each hit gets a reaction, and after the last one they fight back with Review alone (120 HP). A defeated resident is reclassified as a plant; a MED-5 Form files them back. **The soul** is not on this plane yet: Fish's hand goes through it.

**Neighbours** are the commute's painted voices, made into people standing in the street: the teal one washing at a tub, the blue spiral-eyed one waiting on crates, and two white goggle-eyed figures by the canal. They say the voices' original lines, can be accounted for, and flinch and say so when hit or burned. They never fight back. They are modelled, not sprites.

**The tower's residents** are Crimson Moon Tower's: the hotel's guests, drawn as 2D sprites standing in the sets the way Fish is (CMT's own scribbled sprites with the commute's crayon laid over them). The first thing each says is their CMT line, verbatim; like the neighbours, they can be accounted for and flinch when hit, and never fight back. The bartender answers across his counter, the way CMT put his line on the bar.

**The office staff** are fbq-1's: the workers drawn as fbq-1 draws them, the commute's resident as a crayon outline round a dark body, at their desks or waiting their turn, and the records clerk from the concept painting, in a green suit and black glasses, typing. fbq-1's lines for them are lost, so all they say is new (`docs/business-new-lines.md`). Like the tower's residents they talk, can be accounted for, flinch when hit and never fight back. The manager and his assignments come with the story.

The area theme crossfades into battle music when anyone in the room starts fighting Fish. When combat ends, the area theme returns from where it faded out. On a win, the music crossfades through the three-second victory jingle.

## Four missions

**What is built** is a fixed sequence of three cases in a hand-built Tower: the pool plant (with Room 702's Inventory), Guy's lunch, then Stir's account, which ends the game (docs/cases.md). What follows is the longer plan the draft set out, kept as direction.

Each generated Tower has four accounting missions. The first three are randomized and can be completed in any order. The fourth is always Stir's audit and unlocks after the first three. Between the first three, fixed story skits play when Fish returns to the desk to file and get paid, regardless of which assignment he completed.

**RPG mode.** Generate the Tower once and keep it. On defeat, Fish wakes at home (the commute) or at his desk (the Tower) with his HP restored. The Tower's money penalty is open.

## Rooms

A room is a 3D set: walls, floor, furniture, people, fixtures, and doors to other rooms. Rooms come from three places.

**Modelled.** Reinterpreted as a real place, built in Blender and baked. The original map gives a room its route, people, printers, lines and doors; the space itself is redesigned to be physical: things to climb, stack, knock over and drop into. The whole commute is modelled, from the concept paintings in `references/art/commute/`:

| Room | What it is now |
| --- | --- |
| Home | Inside Fish's own pink house: his bed, the fridge, the flowers and the round window with their original lines, a table set for one, a coat rack with a spare tie, his briefcase by the door, a calendar with the days crossed off |
| Fishland | A hillside street. The wet main street runs past Fish's door at the foot of the hill and climbs a ramp to the blue house; the upper lane runs back along a painted stone terrace past the stitched pink house and down a flight of steps, so the street is a loop. The six painted voices are out on it, one pegging washing by Fish's door |
| Fishland 2 | The canal quarter below Fish's street. A canal runs through it with a branch coming down from under the hill; quays run along both sides and three slab bridges cross. North of the canal a little square holds the market stall, with a Form on its awning that needs a crate to reach; the Uhh's pink house stands across the branch. South of it a row of houses faces a back street. Boats are moored along the quay |
| Fishland 3 | A path along the top of a swirl-painted canal wall, with green dashes down the middle and stairs down the wall's face into the water. The hill above climbs in rock ledges to a house and a Form, with no path up but the ledges. A rocky bluff closes the west end, where a footbridge crosses the river to the way on. The big face is carved into the hillside: it hums, and once it is on record it opens onto an optional chamber inside the hill: a cave with swirl-painted walls, roots hanging in from the rim and violet crystals glowing by the walls, the face's eyes glowing from inside, a glowing pool to hop across on stepping stones, and an ART-f Form on a rock ledge only a crate reaches |
| Fishland 4 | A wet plaza along a long swirl wall under curling iron lamps, one neighbour handing another a present, a green path to the open front of the Moon Tower's lobby with its checkerboard foyer and the elevator, and the tower going up behind it. A canal runs along the south behind a parapet |
| The elevator room | A wet checkerboard floor, riveted walls with pipes, topiary in pink pots, patchwork paintings, and the pink door back out |
| The Moon Tower's lobby | fbq-1's tower lobby as the floor of a round atrium: the orange and blue checkerboard, the yellow carpet with its purple poufs, tub chairs, a front desk with a bell nobody answers, the pink lift doors back to the elevator room and the west door to the hallway and the offices. A railed well drops out of sight in the middle. Three galleries ring the shaft above, crimson boards and brass rails, with flights of stairs climbing round the wall from one to the next, lanterns and bell cages hanging under them, and many more galleries going on up out of reach. The rooms of the tower open off them |
| The business floors | Through the atrium's west door, fbq-1's work floors dressed after their concept paintings: the hallway as the collections hall (orange and blue checkerboard between black walls with red strokes, pink paintings, a bay with a clock and three red waiting chairs), the office lobby as the waiting room (a red carpet bordered in checkerboard, rows of pink plastic chairs, potted trees, a planter with an eye, the exit door under its green sign), and off it the central office with Fish's desk, the records office (a row of desks under a dark wall, the records clerk typing at the end beside a printer whose paper runs down the floor), the accounts office and two supply rooms in yellow carpet |
| The tower's rooms | Off the first gallery, the bar (a long counter carved with a woman's face, a jade back bar under green lamps, brass stools, a balcony over the shaft), the diner (booths at lit windows, an enamel counter), the television lounge (rust tub chairs facing sets that each show their own channel, bean bags, a gallery of doors above) and the pool (a tiled tank hung in the air on chains, steps up to its rim, a diving tower). Off the second, lost property (pipe shelving of luggage and hat boxes, umbrellas full of keys hanging upside down, a claims counter) and the laundry (washers, linen strung across, iron walkways, a giant face under a pink sheet). Off the third, the guest corridor of numbered doors, five of which open onto MoonTower's guest rooms: the songwriter's studio, the night clerk's room, the porch in the dark, the double booking and the pit room |
| The houses | Each of the seven ordinary houses is its own place inside the fish (ribs, an eye window), keeping what its original map held: its picture, stool and poufs, its printer and the Form it prints, its resident. House 1 is a parlour with a stove and a bookcase to climb; house 2 a bath house with a copper tub to climb into; house 3 is being moved out of, everything under dust sheets; house 4 is a tailor's; house 5 belongs to someone who watches the tower, with drawings of it everywhere and a model of it stacked to the roof; house 7 is an archive of files; house 8 a greenhouse with glowing mushrooms and a hammock |

**Places that go on.** Every outdoor area continues past the edges of where Fish can walk: more streets, terraces and houses, the canal and its quays, the hill going up, darkening into the night. What stops Fish at the edge is a real thing: a parapet, a garden wall, a locked gate across a lane, an iron grate across a canal, a rocky bluff. The invisible walls at the edge are only a backup. Roads have mossy kerbs that open where steps, ramps, bridges and doorsteps join them; every door has a doorstep out to a way; terraces are retaining walls of cut stone, some blocks painted pink. When the Blender scripts build an area they also draw it as a plan, and refuse to build it if a house, a terrace or a crate stands on a road, if the ways don't all join up, or if a door has no way to it.

**Converted from the original maps.** None are left in the commute; the converter stays for prototyping new rooms. Walkable tiles become floor with the original art. Solid tiles painted just above a floor stand up as walls whose faces show those painted rows, the way RPG Maker's three-quarter view draws a wall. Other solid tiles stay flat and dark, so nothing in front of Fish hides him. Furniture, printers, people, voices, fixtures and doors come from the original events. Trees, lamps and plants stand up as their original sprites.

**Built by hand.** Rooms where the layout is the point. The Uhh's house is the first: larger than the original, with a high shelf reached by stacking a stool or pouf on the filing cabinets, or by jumping off the bed. Its colliders are written by hand; its walls and furniture are modelled around them.

A modelled room says where each door into it lets out, so Fish steps out of the right house; otherwise he arrives just inside the door that leads back where he came from. Every area can be walked door to door without jumping or swimming, and canals have steps out. If Fish ever falls far below a room, he is put back where he last stood. Rooms remember what Fish did to them, and a save from before a room was rebuilt starts Fish at its arrival rather than the old spot. The game saves at every door.

## Tower generation

A generated layout still needs to feel like a place Fish could work in. Use recognizable rooms with specific jobs, such as a staffed office, a lobby with seating, or service space in Fish Zone. Let the generator vary connections and encounter setups before asking it to invent room layouts from scratch. Rooms are templates, converted or built by hand. The generator connects them and places encounters.

Before accepting a seed, verify that each of the first three jobs can be completed independently from the desk, no required target or prop is out of reach, and the finale can be reached when it unlocks. How far the simulation runs off-screen is open; the plan is full physics in the current room and coarse simulation (schedules, timers) elsewhere.

## Presentation

The surreal identity stays; the places become physical. Modelled sets are chunky, hand-made and painterly, lit like dioramas at night: warm lanterns, cold moonlight, neon reflections in wet streets. Water is never just more wet street: canals are deep blue-green, with ripples and glints moving across them. Their lighting is baked in Blender so phones draw them unlit and fast. Fish, the house residents, the Crossing neighbor, the soul and the Uhh appear as directional sprites lit by the set. The painted voices become modelled neighbours. The original screen warp (Cyberdelic and SpatialDistortion, ported to WebGL) stays, tuned so play stays readable: the middle of the screen, where Fish is, keeps its geometry exactly and only its colours cycle and bloom with the music, while ripples, an RGB split, a bowl-like stretch and a slow hue swirl grow toward the edges. Numbers, text, targeting brackets, previews and telegraphs are drawn over the warp, not through it, so they stay crisp.

**Crayon ink** (`src/set/ink.ts`) draws the 3D world the way the concept art is drawn, before the warp: wobbly outlines wherever depth or surface angle jumps, redrawn about three times a second so they boil gently, printed a little off-register in magenta and cyan, with crayon hatching in an off colour scribbled into the shadows and a little paper grain. Only the 3D sets, the modelled neighbours and 3D props get it (they sit on its render layer); the sprites, Fish, effects and water never do, and a depth test keeps lines off any sprite in front. The menu's Ink lines setting turns it off.

**The modelled neighbours act** (`src/set/puppet.ts`), on top of their rigs' Idle and Walk clips: a pose with some attitude (weight on one leg, soft joints, a head tilt, a persona each), breathing and looking round, turning to watch Fish when he's near, gesturing on their own lines and nodding while he talks, flinching when hit and bowing when accounted for. It also keeps their legs planted when they lean at the waist: the rig hangs the legs off the spine bone, which used to tip whole figures over.

## What is built

| Piece | State |
| --- | --- |
| The commute in 3D (`#set`) | Playable from the opening to the lobby doors: home, Fishland 1 to 4, the eight houses, the elevator room. |
| The remodel | Every room of the commute modelled and baked from the concept paintings, laid out as places that join up and go on past their edges, with lanterns that glow and streak across the wet ground and a dithered silhouette of whatever part of Fish is hidden behind something. Each house is its own interior. |
| The Uhh's house | Hand-built, with the shelf puzzle and the Uhh's fight. |
| Skills and Forms | The quick strip with Audit, Write-Off and Transfer, Mass Audit and Be Fish as Fish levels, and every Form (docs/combat.md). |
| The Tower | The atrium and the hospitality and service rooms, with Crimson Moon Tower's residents and their lines (`docs/tower-brief.md`); the business floors through its west door, with fbq-1's office workers and the records clerk (`docs/business-brief.md`). |
| The cases | The pool plant with Room 702's Inventory, Guy's lunch, and Stir's account in the Spirits Garden, to the ending (`docs/cases.md`, `docs/bosses.md`). Forms machines sell Forms for pay. |

## Open decisions

1. How Fish learns more skills, what they cost, how MP comes back, and whether Be Fish (the old guard command) returns in some form.
2. Which battle sprite is which enemy. The project on Drive has placeholder enemy data, so the custom sprites wait in `references/art/battlers/`.
3. What hostile residents look like: they have no battle sprites in the original.
4. ~~How rooms connect in the Tower.~~ Decided November 2026: fbq-1's links with a round atrium. The lobby is the floor of the atrium; rooms are their own sets behind doors off its galleries.
5. How far the simulation runs off-screen.
6. The final RPG defeat penalty and which encounter changes survive defeat.
7. What varies across the three assignments, and how Stir's final fight fits the existing ending.
8. Rapier's compatibility build embeds its WebAssembly, which makes it a 1.7 MB download. The standard build would be smaller once loading it is set up.
