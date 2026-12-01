# The Moon Tower: production brief

The tower Fish reaches at the end of the commute. This pass builds its round atrium and the hotel's hospitality and service rooms, with the people who live in them and what they say. Written before modelling, per the `blender-director` skill.

## Decided

| Question | Decision |
| --- | --- |
| Where the people come from | Crimson Moon Tower's residents and their lines, copied verbatim from the CMT build on itch. fbq-1's office staff come with the work floors. |
| Rooms in this pass | Hospitality (bar, diner, television lounge, pool) and service (lost property, laundry, the guest corridor and some guest rooms). |
| How rooms connect | fbq-1's links mixed with an atrium. The tower lobby is the floor of a round atrium; galleries ring it on every storey and the rooms open off them. |
| The atrium camera | It sits in the middle of the atrium and turns as Fish goes round. Everywhere else the camera stays fixed. |
| Steve and Stir | Left out. They come with the story. |
| No main story | No assignments, payouts, manager, angel or Stir. Only the residents and their lines. |
| How people are drawn | 2D sprites standing in the 3D sets, like Fish. No 3D residents. |
| MoonTower | Its kit, guest rooms, paintings and room plans may be reused; its 3D residents are not. |

## Sources

- **fbq-1** (the RPG Maker project on Drive). TowerLobby (30 × 30, checkerboard), ElevatorRoom, Hallway (40 × 8), OfficeLobby (30 × 30) and Office1 (17 × 13). The Drive copy holds their layouts and doors, no people. The links are kept: the elevator room opens into the lobby, and the lobby's west side leads to the hallway and the offices.
- **Crimson Moon Tower** (`brem444.itch.io/crimson-moon-tower`, the same data as the CMT folder on Drive). Its Lobby (50 × 50) and lounge hold the tower's residents; their lines are below. Its Stage, gardens and moon come with the strange parts.
- **MoonTower** (`ArennenBartin/MoonTower`, the Godot rebuild). The creator's paintings of the bar, lost property, laundry, pool, diner and television lounge; seven guest-room paintings; the Blender kit (bar counter, back bar, booth, washer, umbrella full of keys, pipe shelving, tub chair, CRT, pool ladder and so on); seventeen modelled guest rooms; its room plans.

## The atrium

The tower lobby, reinterpreted as the floor of a round shaft. It is the hub for every room in this pass.

- **Shape.** About 24 m across inside. A gallery 4 m deep rings it on each storey, railed on the inside. In the middle, a railed well drops out of sight below the lobby, and the galleries keep rising above the last one Fish can reach, out of the light. The place goes on: the galleries Fish can't reach still have doors, lamps and hanging bell cages.
- **Storeys.** 3.6 m apart. Flights of stairs climb along the outer wall from one gallery to the next, so going up means walking round. A few hanging bell cages and stacks of luggage give quicker, riskier ways up.
- **Lobby floor (level 0).** fbq-1's lobby: an orange and blue checkerboard, the yellow carpet with its purple poufs, potted plants. The pink door from the elevator room is on the north side. The hallway to the offices is on the west: through it are the business floors (`docs/business-brief.md`). A front desk and the bell nobody answers.
- **Level 1, hospitality.** The bar, the diner, the television lounge and the pool.
- **Level 2, service.** Lost property and the laundry.
- **Level 3, guests.** The guest corridor.

### The camera

The camera hangs on the atrium's axis and always looks out at Fish, turning as he walks round. It keeps the same distance, about 11 m, and looks down about 28°. Far from the wall, it drifts back across the axis to keep that distance. It rises and falls with Fish's storey.

- Up on the stick walks toward the wall and its doors; down walks toward the railing; left and right walk round the gallery. The camera turns with him, so holding right walks all the way round.
- Doors face the middle, so a door Fish is walking to always faces the camera.
- Sprites keep facing the camera, and their facing is read relative to it.
- The railings are low and open, and whatever part of Fish they hide shows as the usual dithered silhouette.

## The rooms

Each room is its own modelled, baked set with a fixed camera and a door back to its gallery. Contents follow the creator's paintings and MoonTower's plans, reworked into places Fish can climb, stack and knock things over in.

| Room | Gallery | What it is |
| --- | --- | --- |
| The bar | 1 | A long bar with a carved wooden front showing a woman's face and a jade enamel top, brass stools, a back bar of bottles under green lamps, small tables, and a balcony over the shaft. |
| The diner | 1 | Booths at shuttered windows that look out on hanging brass bell cages, an enamel counter with stools, coat hooks, a flip clock. |
| The television lounge | 1 | Two storeys of crimson patterned carpet, rust-coloured tub chairs facing CRTs on different channels, green lamp shades, bean bags, a gallery above. |
| The pool | 1 | A tiled pool hanging in the air on chains, with ladders and a diving tower, dark teal tile and amber railings. |
| Lost property | 2 | Pipe shelving stacked with luggage, hats and hat boxes, coats on racks, upturned umbrellas full of keys hanging from the ceiling, and the claims counter. |
| The laundry | 2 | A tall room with iron walkways, cobalt washers, linen strung across, a green-lit counter, and a giant pink draped face under a spotlight. |
| The guest corridor | 3 | Numbered doors, alcoves, an ice machine and lamps, running on past the light. Some doors open onto guest rooms from the paintings: the songwriter's studio, the night clerk's room, the porch in the dark, the double booking and the pit room. |

## The residents

The residents are CMT's, with their lines copied verbatim. Some CMT residents share a sprite with FBQ's house residents (the purple bunny, `Monster` #3) and its soul (`$soul1`); those use FBQ's painted sheets. The rest are repainted from CMT's sprites into the same crayon style, and the repeats (CMT used `Monster` #2 seven times) get their own colours.

| Where | Sprite | Line (CMT) | CMT origin |
| --- | --- | --- | --- |
| Atrium, lobby, under the chandelier | `$npc1` | The chandeliers... they weep sometimes. | Lobby |
| Atrium, level 1, by a lamp | `Monster` #0 | Don't trust the lights. They flicker when you're close to understanding something you shouldn't. | Lobby |
| Atrium, on the stairs | `Monster` #2 | Up or down? It's all the same, eventually. | Lobby |
| Bar, behind the counter | `$fnpc2` | Get your drink and then get the hell away from me. | lounge (the bar) |
| Bar | purple bunny | I heard that the Crimson Moon Tower's walls have \*SPIDERS\* within! | lounge |
| Diner | `Monster` #2 | How do you make sense of all of this! It's maddness! | lounge |
| Diner | purple bunny | They say some souls find peace here. I haven't | Lobby |
| Television lounge | `Monster` #2 | Do you ever wonder what it's supposed to be showing? | Lobby |
| Television lounge | `Monster` #2 | It's always static. But sometimes... I see faces in it. | Lobby |
| Television lounge | `Monster` #2 | Do you ever feel like you're part of the furniture? | Lobby |
| Television lounge, on a bean bag | `Monster` #2 | The bean bags are softer than they look. Too soft, perhaps. | Lobby |
| Television lounge | `$npc2` | You don't look up very much... | lounge |
| Television lounge | `$soul2` | la la lalala la la singing a happy tune | lounge (`$soul1` there) |
| Pool | `Monster` #2 | Do you remember the sun? | Lobby |
| Lost property | `Monster` #2 | I lost something here. Can't remember what. | Lobby |
| Laundry | `Monster` #4 (the white sheet) | The wheel spins. And spins. And spins. Forever. | Lobby |
| Guest corridor | `$npc2` | They say the walls have ears. And mouths. And eyes. | Lobby |

CMT's singer uses `$soul1`, which in FBQ is the soul at the canal who is not on this plane yet. The tower's singer uses `$soul2` so the two aren't confused.

Like the commute's neighbours, the tower's residents talk, can be accounted for, and flinch and say so when hit. They don't fight back. Fish's accounting lines, what each says once on record, and their reactions to being hit are new writing, listed in `docs/tower-new-lines.md` for review.

Some of CMT's own lines for things fit Fish too: "I like this chair." for the lounge's tub chairs, "A retrofuturistic table?" for its tables, "The tv is playing some psychadelic nonsense" for its sets.

## Built

| Room | Script | Who's there |
| --- | --- | --- |
| The atrium (`lobby`) | `tower.py lobby` | The chandelier watcher on the lobby floor; the stair sitter and the lamp watcher on the first gallery |
| The bar | `tower.py bar` | The bartender behind his counter (he answers across it), the regular |
| The diner | `tower.py diner` | The overwhelmed diner, the soul at the counter |
| The television lounge | `tower.py lounge` | Six: the television watcher, the static watcher, the sitter, the bean bag sitter, the upward resident, the singer |
| The pool | `tower.py pool` | The swimmer |
| Lost property | `tower.py lostproperty` | The claimant |
| The laundry | `tower.py laundry` | The sheet |
| The guest corridor | `tower.py corridor` | The night guest; five of its doors open |
| Guest rooms | `tower.py songwriter nightclerk porch doublebooking insomniac` | Nobody: what the guests left behind, each thing with MoonTower's line for it |

The guest rooms are MoonTower's, built by its `build_guest_rooms.py` from the creator's guest-room paintings, and brought in whole: their own painted surfaces and the drawn plates, their colliders and lamps, cut open like dollhouses (no ceiling, and no wall face that looks out into nothing) so the fixed camera sees in.

### What Fish can stand on

What is solid matches what is drawn, checked with `tools/audit/solid.ts` and `drawn.py` (no patch left but things out of reach: hanging umbrellas and lanterns, wall lamps, the tops of door frames, the rails over the pool's rim). Furniture from MoonTower's kit is solid in its own shape: a tub chair is a seat with arms and a back, a booth a bench with a tall back, a floor lamp a pole under its shade. MoonTower walked its guest rooms rather than jumping about in them, and left some walls to the rest of its tower, so here they get the wall with the door in it, glass in their windows and an invisible ceiling where theirs is cut away. `tools/audit/escape.ts` and the last tower test run and jump at every wall: the only ways out are three drops kept on purpose, where Fish falls, says *whoops* and is put back where he last stood: the atrium's well, the bar's balcony over the bell shaft, and the pit in the insomniac's room, over its fence.

## Left for later

- **Work floors:** built in the next pass (`docs/business-brief.md`), all but the lobby shop and its clerk.
- **The strange parts:** the theatre and its pretender ("Hello"), the spirits garden, the undercroft canal.
- **The painted staff:** the moth-winged laundry clerk, the beak-masked claims clerk, the fish-headed bellhop, the woman in the hat and the maintenance worker. Their counters and posts are built, empty, until they have sprites.
- **Main story:** the manager's recruitment, the angel, Stir.
