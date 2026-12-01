# Story audit of the playable 3D game

**Follow-up.** The build now continues from the pool plant payout into Guy’s attendance audit, *Out to Lunch*. The audit below records the earlier one-case build. [Field assignments](cases.md)

At the time of this audit, the story ended at Fish’s desk with one finding and a $100 deposit. The opening gives Fish a personal reason to go to work. The field assignment pays off his desire to be useful, but his fear of the top accountant is still hanging when the in-tray empties.

## What the player encounters

| Beat | What carries the story | What advances it |
| --- | --- | --- |
| Fish’s house | Three views of the same window carry Fish from childhood to the adult lighting a cigarette. In the monologue he calls himself an asset, then insists he is a man. The empty briefcase gives that tension a physical punchline. | Leave home. Taking the MED-5 or accounting the briefcase is optional. |
| Fishland commute | Neighbours recognize Fish’s routine. At the Crossing someone asks if he’s okay. The waiting figure and the neighbours waiting for garden clearance echo Fish’s sense of being stuck. | Walk through the four outdoor areas to the elevator. The eight houses, the Uhh, the parcel exchange and the humming rock are discoveries along the way. Accounting the rock opens a chamber inside the hill. |
| Moon Tower | The atrium residents talk about weeping chandeliers and stairs that lead to the same place. The guest rooms tell smaller stories through what people left behind. The Porch’s listing can become a clue later. | Take the atrium’s west door to the hallway, then the office lobby and central office. The Manager can direct Fish, but the brief starts at **Fish’s own in-tray**. |
| Field accounting | Room 702 lists a plant. At the pool its pot identifies it, but its presence alone cannot establish that it lives there. The swimmer can testify. The watering schedule on the bucket gives the same answer without a witness. | Examine or account the plant and establish residence by either route. Fish can discover evidence before the brief. Visiting the Porch is optional. |
| Payday | The filing dialogue names the actual evidence Fish collected. His employer pays him, coughs, and tells him to go away. Fish checks the empty tray. | File once. Rooms remain open for exploration. There is no next assignment in the casebook. |

## Findings

1. **The first important interaction was easy to miss.** Asking the Manager and using the in-tray are distinct actions. The new directions lead to Fish’s desk before the brief, then switch to investigation and filing. Ambient conversations retain their own pace.
2. **The plant could contradict the player’s evidence.** If Fish read the schedule or asked the swimmer first, examining the plant still said residence was unestablished. That branch now acknowledges the proof and tells Fish he can file. The witness and schedule remain independent ways to finish.
3. **The strongest unresolved thread is personal.** Fish says the other accountant might get him fired. The waiting worker, clerk and Manager all reinforce his anxiety about work, but the filed case produces no response from that rival. A natural place for a callback is the next document to land in the tray, where it could change what Fish thinks his first finding meant.
4. **Three different endpoints appear in the project history.** The original RPG Maker playthrough records a lobby plant and doll audit, $200, a shop, and a next-zone instruction. The 3D casebook implements the pool plant and $100. The design draft describes three assignments followed by Stir’s account of dying and arriving at the Tower. Only the 3D casebook drives the current markers. The draft finale and the old doll job have no active quest triggers.
5. **The filing skit is the current stopping point.** “I will do more field accounting” followed by “In-tray: empty. For now.” works as an unfinished workday. For a standalone jam build, the place to signal that the authored story is complete is immediately after the deposit, while leaving the Tower open. The story currently leaves that distinction to the player.

## Scope and evidence

I traced the room graph from home, including the accounted face door, and inspected the resolved room data. It contains 34 reachable rooms, 49 non-foe NPC placements and 53 interaction spots. Every one of those NPCs and spots resolves to at least one talk line. This checks dialogue wiring. It does not measure whether a player will notice a line or how it plays with its portrait and timing.

The current build starts in [the 3D game](../src/main.ts). Its main evidence is the [room assembly](../src/set/maps.ts), [field case rules](../src/set/cases.ts) and [case playthrough tests](../tests/cases.test.ts). Historical comparisons use the [original playthrough notes](../references/playthrough/Playthrough%20Notes.txt) and [design draft](../references/design/game-design-v0.1.md).
