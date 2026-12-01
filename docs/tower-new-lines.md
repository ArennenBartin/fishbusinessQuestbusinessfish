# The Moon Tower: new lines

Everything a player can read in the tower that is **not** copied from Crimson Moon Tower. The first thing each resident says is CMT's own line, verbatim (listed in [the tower brief](tower-brief.md#the-residents)); what follows is new. Residents' names, Fish's accounting, what they say once on record and their reactions to being hit live in `src/set/tower.ts`. Fixtures' lines are in `tools/blender/tower.py`. Rewrite freely.

## Residents

Each entry: the nameplate, then **Account** (what Fish says when he puts them on record), **On record** (what they say after that) and **Hit** (their reaction to the first and second blow).

### The atrium

- **Chandelier watcher**  
Account: **Fish** Resident status: looking up. / Accounted.  
On record: They weep less with you watching.  
Hit: Now I'm weeping. / ...drip.
- **Stair sitter**  
Account: **Fish** Resident status: between floors. / Floor: unaccounted for.  
On record: Put me down as down. Or up. Either.  
Hit: Down, then. / ...still the same.
- **Lamp watcher**  
Account: **Fish** Resident status: suspicious of lamps.  
On record: See? It flickered. You understood something.  
Hit: The lights saw that. / ...

### The bar

- **Bartender**  
After his CMT line, Fish answers with Steve's line from CMT: **Fish** This guy gets it.  
Account: **Fish** Bartender status: working. / Drinks: not on record.  
On record: Your drink's on record. Now get the hell away from me.  
Hit: Do that again and you're barred. / Barred.
- **Regular**  
Account: **Fish** Resident status: drinking. / Spiders: unaccounted for.  
On record: If you account the spiders, tell me how many.  
Hit: Was that a spider? / It was a spider.

### The diner

- **Overwhelmed diner**  
Account: **Fish** Resident status: overwhelmed. / Sense: made. Filed.  
On record: You filed it? All of it? ...Okay. Okay.  
Hit: See! Maddness! / ...
- **Soul at the counter**  
Account: **Fish** Resident status: no peace. / Peace: pending.  
On record: Pending is closer than I was.  
Hit: Further now. / ...

### The television lounge

- **Television watcher**  
Account: **Fish** Viewer status: wondering.  
On record: You put it on record. Now it has to show something.  
Hit: Shh. It was nearly on. / ...
- **Static watcher**  
Account: **Fish** Viewer status: watching static. / Faces: unaccounted for.  
On record: One of the faces looked like you. Accounting.  
Hit: Now I see stars. / ...static.
- **Sitter**  
Account: **Fish** Resident status: furniture. / ...Resident. Correction filed.  
On record: Thanks. The chair was starting to think so too.  
Hit: Furniture doesn't flinch. I flinched. / ...
- **Bean bag sitter**  
Account: **Fish** Resident status: sinking. / Rate: slow.  
On record: Pull me out when you file the next one.  
Hit: Oof. Sinking faster. / ...
- **Upward resident**  
Account: **Fish** Resident status: looking up. / I look at the floor. It's where the accounts are.  
On record: There are accounts up there too.  
Hit: Ow. That was down. / ...
- **Singer**  
Account: **Fish** Resident status: singing. / Tune: happy. Accounted.  
On record: la la la la on the record la la  
Hit: la... la? / ...

### The pool

- **Swimmer**  
Account: **Fish** Resident status: dry. / Sun: not on file.  
On record: It's on file? Where? ...Never mind. I remember it.  
Hit: That's not the sun. / ...

### Lost property

- **Claimant**  
Account: **Fish** Resident status: missing something. / Item: unaccounted for.  
On record: If you find it, it's mine. Probably.  
Hit: Was it that? It wasn't that. / ...

### The laundry

- **Sheet**  
Account: **Fish** Resident status: linen. / ...Resident. Spinning.  
On record: Forever, filed. Thank you.  
Hit: Spin. / ...spin.

### The guest corridor

- **Night guest**  
Account: **Fish** Resident status: listening to walls. / Walls: accounted. Ears pending.  
On record: The walls heard you do that.  
Hit: The walls saw that. / ...

## Fixtures

### The atrium

- **The front desk's bell** (lobby:bell)  
Account: **Fish** Bell status: for ringing. / Nobody at the desk.  
Hit: — *ding* / — *ding.* It goes up the shaft and doesn't come back.  
(The second is adapted from MoonTower's placeholder for its front desk.)

### The bar

- **Back bar** (bar:back-bar)  
Account: **Fish** Bottle status: full. Drinks: not on record.  
Hit: — the bottles chime and settle.
- **Bar** (bar:counter-piece), the carved counter  
Account: **Fish** Bar status: carved. Somebody is in the wood.  
Hit: — *thunk* / — The face in the wood frowns. Did it always?
- **Bartender** (bar:counter), his voice from across the counter: his own lines above.

### The diner

- **Counter** (diner:counter)  
Account: **Fish** Counter status: wiped. Recently.

### The television lounge

These use Steve's lines for them from CMT's lounge, as Fish's: verbatim, not new.
- **Television** (lounge:tv:0-3): **Fish** The tv is playing some psychadelic nonsense  
Hit (new): — *zzt*. The picture rolls over and settles.
- **Tub chair** (lounge:chair:0-5): **Fish** I like this chair.
- **Table** (lounge:table:0-1): **Fish** A retrofuturistic table?

### Lost property

- **Shelf** (lostproperty:shelf-0-8)  
Account: **Fish** Shelf status: full of somebody's things. / Owners: unaccounted for.  
Hit: — A hat box falls, and lands the right way up.
- **Claims counter** (lostproperty:counter)  
Account: **Fish** Counter status: claims. / Nobody behind it.

### The laundry

- **Washer** (laundry:washer:0-5)  
Account: **Fish** Washer status: spinning. / It always is.  
Hit: — *clang*. The drum keeps going.
- **Counter** (laundry:counter)  
Account: **Fish** Counter status: a bell, a ticket. / The ticket says COLLECT AFTER. (After MoonTower's placeholder for its laundry.)
- **Sheet** (laundry:face), over the giant face  
Account: **Fish** Sheet status: over something. / Something: a face. Accounted.  
Hit: — Under the sheet, something breathes in.

### The guest corridor

- **Room 701, 704, 707, ...** (corridor:door:*), the doors that stay shut  
Account: **Fish** Door status: locked. / Somebody is breathing against it. (After MoonTower's placeholder for a locked guest door.)  
Hit: — *knock knock* / — Nobody answers. The breathing stops.

### The guest rooms

What each guest left behind says what MoonTower has it say: those lines are MoonTower's placeholders, written for its guest rooms (`Godot/assets/tower/rooms/rooms_manifest.json` there), and carried over as they are. Lines MoonTower gave to Steve or Stir are left out.
