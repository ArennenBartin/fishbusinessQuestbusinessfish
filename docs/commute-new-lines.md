# Commute: new lines

Everything a player can read in the commute that was **not** in the original RPG Maker events. Original dialogue is copied verbatim from the old project into `src/commute/commute-data.json` and is not listed here. All of these live in `src/commute/content.ts` (and a few system lines in `src/commute/rules.ts`), so rewrite freely.

## Accounting objects (R)

- **Picture**  
**Fish** Picture of a place. The place is not on file.
- **Stool**  
**Fish** Stool status: stool. Three legs. Accounted.
- **Pouf**  
**Fish** Pouf. Soft. On record now.
- **Bed**  
**Fish** Bed status: slept in. Someone is tired here.
- **Potted tree**  
**Fish** Tree status: indoors. It does not mind.
- **Lamp**  
**Fish** Lamp status: bolted. It lights the walk to work.
- **Printer**  
**Fish** Printer status: working. It knows me.
- **Plant**  
**Fish** Plant status: plant.  
**Fish** ...Probably.

- **Not on record (touch)**  
— *Fish's hand goes through it.*  
**Fish** It isn't on record.
- **Not on record (account)**  
**Fish** Status is unaccounted for. I will account.

## Fixtures

- **Fridge** (home:fridge)  
Account: **Fish** Fridge status: "empty".  
**Fish** That classification is accurate.  
Hit: — *thunk*  
— Nothing falls out.
- **Window** (home:window)  
Account: **Fish** Window status: same window.  
**Fish** I have looked out of it at every age.  
Hit: — *tink*  
**Fish** I won't break my window. It's the only one.
- **Flowers** (home:flowers)  
Account: **Fish** Flower status: red.  
**Fish** Did not choose home either.  
Hit: — *a petal comes off*  
**Fish** Sorry, man.
- **Pink door** (elevator:door)  
Account: **Fish** Door status: open. Goes back out to Fishland.  
Hit: — *knock knock*  
— Nobody is on the other side yet.

## Voices painted into the scenery

### The face that hums (fishland:24)

Account:  
**Fish** Neighbor status: humming.  
**Fish** Accounted.

Once on record:  
— *gentle humming, on record*

Hit, in order:  
— *the humming stops*  
— *very quiet humming, further away*

### Hummers (fishland:17)

Account:  
**Fish** Neighbor status: humming.  
**Fish** Accounted.

Once on record:  
— *gentle humming, on record*

Hit, in order:  
— *the humming stops*  
— *very quiet humming, further away*

### Watchers (fishland:6)

Account:  
**Fish** Neighbor status: watching.  
**Fish** Accounted for.

Once on record:  
— Oh. We get accounted for too?  
— Neat.

Hit, in order:  
— Fishbusinessman "Fish" accounted for. Hitting.  
— Noted.

### Morning voice (fishland:4)

Account:  
**Fish** Neighbor status: hopeful. Accounted.

Once on record:  
— Work works out for ya. I can tell. hehe.

Hit, in order:  
— Ow... hehe?  
— ...

### Door voice (fishland:12)

Account:  
**Fish** Neighbor status: knows about doors.

Once on record:  
— The doors lead anywhere. Even the ones that hum.

Hit, in order:  
— Doors do that too.  
— Okay.

### Walk voice (fishland:11)

Account:  
**Fish** Neighbor status: watching me walk.  
**Fish** Accounted.

Once on record:  
— So lively. And on record.

Hit, in order:  
— Less lively.  
— ...I still like to see you.

### Hummers (fishland2:19)

Account:  
**Fish** Neighbor status: humming.  
**Fish** Accounted.

Once on record:  
— *gentle humming, on record*

Hit, in order:  
— *the humming stops*  
— *very quiet humming, further away*

### Waiting figure (fishland2:18)

Account:  
**Fish** Resident status: waiting.  
**Fish** Duration: unaccounted for.

Once on record:  
— Being on record makes the waiting shorter. I think.

Hit, in order:  
— That was something to wait through.  
— ...

### For now (fishland2:17)

Account:  
**Fish** Resident status: for now.

Once on record:  
— For now still.

Hit, in order:  
— For now.  
— For now.

### Garden figure (fishland2:16)

Account:  
**Fish** Resident status: pending garden clearance.

Once on record:  
— They say you come back as a plant. I'd like a big pot.

Hit, in order:  
— Hey. I'm not cleared yet.  
— ...

### The big face (fishland3:4)

Account:  
**Fish** Face status: unaccounted for. I will account.  
**Fish** ...  
**Fish** Status: door.

Once on record:  
— *gentle humming, like a door*

Hit, in order:  
— *the humming stops*  
— *very quiet humming, further away*

Accounting it files it as a door. In the 2D commute it leads to Fishland 4; in the 3D commute it opens onto the chamber inside the face, an optional room with a Form. New line there: the ledge, "Ledge status: high. Higher than a jump." / *tok*

### Lone hummer (fishland4:3)

Account:  
**Fish** Neighbor status: humming.  
**Fish** Accounted.

Once on record:  
— *gentle humming*  
— Nobody accounts out here. Thank you.

Hit, in order:  
— *the humming stops*  
— *very quiet humming, further away*

### The one receiving a present (fishland4:gift)

New to the 3D commute: the lone hummer of Fishland 4 now holds out a present, and this neighbour stands across from them to take it.

Talk:  
— A present.  
— Not for you. For me.

Account:  
**Fish** Neighbor status: receiving a present.  
**Fish** Accounted.

Hit, in turn:  
— Careful! It might be fragile.  
— ...It was fragile.

## Furniture in the remodelled sets

- Window seat (houses): "Window seat status: under the window. For watching the canal." / *thump*
- Cupboard (houses): "Cupboard status: shut. Something glows in the jar on top." / *clonk*
- Bed (houses): "Bed status: made. The springs are very good." Fish's own: "Bed status: mine. Made, mostly." / *boing*
- Crates: "Crate status: wooden. Nobody has filed what is in it." / "Light enough to carry. Sturdy enough to stand on." Stacked crates: "Crate status: stacked. Nobody has filed what is in them." / *thok*
- Bucket: "Bucket status: wet. Canal water, mostly."
- Lamp posts: "Lamp status: lit. It lights the walk to work." / *bong*
- Shut doors: "Door status: shut. Somebody is home. Not answering." / "Not my house." / "A long way up to knock." / *knock knock*
- Benches: "Bench status: empty. For waiting." / "For waiting for the elevator." / *clack*
- Awning, counter, tub: "Awning status: sagging. Something is filed on top." / "Counter status: closed. Prices: unaccounted for." / "Tub status: full of washing. None of it mine."

## People

### Neighbor (fishland2:12)

Account:  
**Fish** Neighbor status: worried about me.  
**Fish** Accounted.

Once on record:  
— You are extra on record today. Everything okay?

Hit, in order (the last one starts a fight):  
— Hey! Fish!  
— Is this about work?  
— Okay. Okay!

After a MED-5 Form turns them back from a plant:  
— I was a plant for a minute.  
— Don't tell anyone.

### Soul (fishland2:15)

Account:  
**Fish** Soul status: pending.  
**Fish** Not my department yet.

Once on record:  
— Accountants sure are something. You are something.

Hit, in order:  
— *Fish's hand goes through it*  
— Accountants sure are something.

### Resident (house1:2)

Account:  
**Fish** Resident status: normal.

Once on record:  
— That's normal. You doing that? Also normal.

Hit, in order (the last one starts a fight):  
— That's... normal.  
— That's not normal.  
— NOT NORMAL.

After a MED-5 Form turns them back from a plant:  
— I was a plant for a minute.  
— Don't tell anyone.

### Resident (house2:2)

Account:  
**Fish** Resident status: feeling good?  
**Fish** Question mark accounted.

Once on record:  
— I can't sense it anymore. You can, though. I can tell.

Hit, in order (the last one starts a fight):  
— Oh. I sensed that.  
— I can sense it again!  
— Too much!

After a MED-5 Form turns them back from a plant:  
— I was a plant for a minute.  
— Don't tell anyone.

### Resident (house4:2)

Account:  
**Fish** Resident status: in house.  
**Fish** Fish status: also in house.

Once on record:  
— Why are you in my house. Officially.

Hit, in order (the last one starts a fight):  
— Why are you hitting me in my house.  
— Get out of my house.  
— OUT.

After a MED-5 Form turns them back from a plant:  
— I was a plant for a minute.  
— Don't tell anyone.

### Resident (house5:2)

Account:  
**Fish** Resident status: looking up.

Once on record:  
— The tower keeps going. So do you, I guess.

Hit, in order (the last one starts a fight):  
— The tower would never.  
— Going and going.  
— Gone.

After a MED-5 Form turns them back from a plant:  
— I was a plant for a minute.  
— Don't tell anyone.

### Uhh (house6:2)

Account:  
**Fish** Uhh status: unaccounted for. I will account.

## System and Fish lines in rules.ts

- Uhh notices Fish: "Uhh."
- Defeat: "Uhh accounted for." / "Neighbor is classified as \"plant\"." / "N EXP received."
- Fish falls: "Fishbusinessman has fallen!" then at home: "..." / "Gotta walk to work again."
- Accounting nothing: "Fish status: man." / "Accounted." / repeat: "Still man."
- Already filed: "Already on record."
- Picture off the wall: "*the picture comes off the wall*" / "Caught it."
- No Forms: "No Forms. I should find a printer."
- MED-p: "Fish status: not poisoned. Accounted." / "It was not poisoned either."
- Printer: "*the printer is out of paper*", "*clunk* *whirr*"
- Burning out: "*the stool burns away*" (any flammable object)

## Skills (3D commute)

Stamps, punched onto the screen when a skill goes through: **AUDITED** (Audit), **WRITTEN OFF** (Write-Off), **TRANSFERRED** (Transfer), **MASS AUDITED** (Mass Audit), **BEING FISH** (Be Fish), and **LEVEL n** at a level-up.

Pop-ups: "AUDIT", "AUDIT · on record", "written off" on the thing, "WRITTEN OFF" / "WRITTEN OFF ×2" / "×3" on each foe it hits, "transferred" on whatever Fish swapped with, "Fish status: fish" (Be Fish), "held his ground".

Why a skill can't be used, shown above the strip: "needs 10 TP", "needs 5 MP", "learned at Lv 3", "no one in line", "face a loose thing", "already in flight", "no one to write it off at", "nothing in line to swap with", "no one fighting near", "already fish", "none left".

Descriptions on the strip:  
— Audit: Hits along Fish's line, up to four tiles. Half again as hard on someone on record.  
— Write-Off: The loose thing in front of Fish, or in his hands, goes for the nearest foe, then the next: up to three.  
— Transfer: Fish swaps places with the first thing along his line, up to six tiles: a foe, a thing, a resident.  
— Mass Audit: Audits everyone fighting Fish within four tiles. Half again as hard on those on record.  
— Be Fish: For 4 s Fish holds his ground: blows do half, can't move him, and pay him TP.
