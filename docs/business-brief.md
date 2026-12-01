# The business floors: production brief

The Moon Tower's offices, through the atrium's west door. This pass builds fbq-1's work floors
with the people who work there and what they say, and none of the story. Written before
modelling, per the `blender-director` skill.

## Decided

| Question | Decision |
| --- | --- |
| Rooms | fbq-1's work floors and how they link: the hallway, the office lobby, the offices off it and the supply rooms. |
| How they look | Dressed after the three business concept paintings in `references/art/rooms`: the hallway as the collections hall, the office lobby as the waiting room, the offices as the records desk. |
| Who works there | fbq-1's office workers, the bunny-eared figures at the desks in the playthrough, and the green-suited records clerk at the printer from the concept. Their lines are new: fbq-1's own are lost. |
| Left out | The manager and his assignments (story), the green figures in the hall and the eye creatures (fights). |
| How people are drawn | 2D sprites, like Fish and the tower's residents. |

## Sources

- **fbq-1** (the RPG Maker project on Drive, an earlier copy than the playthrough's 25 maps).
  Hallway (40 × 8), OfficeLobby (30 × 30: brick floor, potted trees, pink paintings; its door to
  the central office in the middle of the north wall, the way back to the hallway on the east)
  and Office1 (17 × 13). The playthrough's screenshots 16-23 show the rest: the side offices,
  the supply rooms in yellow carpet, the workers at their desks.
- **The concept paintings.** `fbq-collections-hall.png`: the hall's orange and blue checkerboard
  between black walls with red strokes, pink framed paintings, a bay with a clock and three red
  waiting chairs, a chair knocked over, a bin, a cyan mat. `fbq-waiting-planter.png`: a red
  carpet bordered in checkerboard, two rows of pink plastic chairs, potted plants, the planter
  with an eye, the exit door under its green sign. `fbq-records-desk.png`: a row of desks with
  CRTs and bins along a dark wall, a painting and a notice, a file box on the brick floor, and at
  the end the records clerk (round pale head, black glasses, green suit, pink tie) typing beside
  a printer whose paper runs down to the floor.
- **MoonTower's kit** for what the offices share with the hotel: writing desks, CRTs, shelving,
  cubbies, ceiling tubes, clocks, picture frames.

## The floors

| Room | Key | What it is | Ways out |
| --- | --- | --- | --- |
| The hallway | `hallway` | The collections hall: a long checkerboard hall between black swirl walls hung with pink paintings; a bay in the north wall with a wall clock and three red waiting chairs; a chair on its side, a bin, a cyan mat. | East: the atrium (its west door). West: the office lobby. |
| The office lobby | `officelobby` | The waiting room: a red carpet bordered in checkerboard, two rows of pink plastic chairs, potted trees, the planter with an eye, fbq-1's pink and spiral paintings. | East, under the green exit sign: the hallway. North: the records office, the central office, the accounts office. West: the supply rooms. |
| The central office | `office` | fbq-1's Office1: two rows of three desks with CRTs and swivel chairs, a bookcase, a whiteboard, a printer, plants. One of the desks is Fish's. | South: the office lobby. |
| The records office | `records` | The records desk: seven desks in a row along the back wall, the clerk's at the end with his printer and its paper trail, a file box. | South: the office lobby. |
| The accounts office | `accounts` | The other side office, in the central office's pattern, with filing cubbies along a wall. | South: the office lobby. |
| The supply rooms | `supply` | Two rooms in yellow carpet off a brick vestibule: shelving, purple cushions, a cot, a television, a lamp, and a printer in each that prints a Form once. | East: the office lobby. |

Each is its own baked set with the usual fixed camera looking north, like the tower's rooms. The
offices are entered from the south, as fbq-1 enters them from the bottom of the screen.

## The people

| Who | Where | Sprite |
| --- | --- | --- |
| Office workers, about nine | At desks in the three offices; one waiting in the hall's bay; two in the waiting room; one in the supply rooms | The commute's purple resident drawn as fbq-1 draws its workers: an outline round a dark body, eyes left in, in four line colours |
| The records clerk | At the end desk in the records office, typing | Painted from the concept: upper body behind his desk, typing |

Like the tower's residents they talk, can be put on record, and flinch and say so when hit; they
never fight. Every line is new, in `docs/business-new-lines.md` for review.

## Built

| Room | Script | Who's there |
| --- | --- | --- |
| The hallway | `business.py hallway` | A worker waiting in the bay under the clock |
| The office lobby | `business.py officelobby` | Two workers among the chairs; the planter with the eye |
| The central office | `business.py office` | Three workers at their desks; Fish's desk, with his laptop |
| The records office | `business.py records` | The records clerk (he answers across his desk, as the bartender does across his counter) and two workers |
| The accounts office | `business.py accounts` | Two workers |
| The supply rooms | `business.py supply` | A worker sent for toner; a printer in each room |

## Left for later

- **The story:** the manager at his chair in the central office, his briefing and the first assignment, and payday, are built: see [cases.md](cases.md). The other assignments are not.
- **The fights:** the green figures in the hallway and the eye creatures in the waiting room.
- **The lobby shop** and its clerk, in the atrium.
- **The next zone:** fbq-1's maps past the tower lobby's east side.
