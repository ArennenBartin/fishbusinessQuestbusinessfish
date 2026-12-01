# Fishland 2: reference analysis and production brief

The first area remodelled in Blender. It sets the look and the pipeline the rest of the commute will follow. Written before modelling, per the `blender-director` skill.

## Reference analysis

**References:** two concept paintings supplied November 2026. The first shows a canal neighbourhood of fish-dome houses at night. The second shows a swirl-painted wall, curled lamp posts and an open-fronted elevator lobby; it belongs to Fishland 4 and the elevator room, and is used here for shared materials and props.
**Existing file:** none. The old Fishland 2 is converted from the RPG Maker map.
**Target:** a real-time WebGL game on phones first, then desktop. Fixed camera, about 34° down, never turning.
**Match goal:** mood, shape language and palette. The concepts are paintings; the game bakes their lighting rather than rendering it live.

### Subject

- **Type:** an environment, about 34 × 28 tiles (1 tile = 1 m; Fish is 1.1 m tall).
- **Style:** stylized, painterly and surreal. Chunky hand-made forms, soft wear, glowing warm points in a near-black night.
- **Shape language:** rounded fish-body houses with tail and dorsal fins and a round eye window. Rough cut-stone slabs and walls. Crooked timber for posts, fences, clothesline poles and the awning.

### Camera

The game camera matches the concept's high three-quarter view: pitch 34°, about 30° vertical field of view, 19 m away, following Fish. Doors face south so they face the camera.

### Lighting (baked)

- **Key:** warm hanging lanterns at each door, 2700 K (`#ffd98a`), with soft falloff.
- **Fill:** a faint cold moonlight from the north-west (`#5a6aa8`), just enough to edge the domes in cyan.
- **Glow:** windows and lanterns are emissive.
- **Wet ground:** the pink and cyan reflections are painted into the ground's colour where puddles are, not rendered as live reflections.
- **Sky:** black, with a few painted streaks of blue and white cloud.

### Palette

| Role | Hex |
| --- | --- |
| Wet ground | `#0b0810` |
| Cobble highlight | `#3a2a38` |
| Puddle pink | `#c02a8a` |
| Puddle cyan | `#2aa0c0` |
| Blue dome | `#22396e` |
| Dome rim | `#3fa0c0` |
| Pink dome (the Uhh's) | `#8a2a6a` |
| Door wood | `#8a4a1a` |
| Lantern | `#ffd98a` |
| Bridge stone | `#6a4a5a` |
| Canal water | `#061018` |
| Cloth pink / white | `#b03a70` / `#d8ccc4` |
| Teal blob | `#3a8a8f` |
| White figures | `#d8ccc4`, goggles `#e05a9a` |
| Blue creature | `#2a2a7a`, spiral eyes `#9aa0ff` |

### Hero features (must have)

- [x] Fish-dome houses with tail fin, dorsal fin, round eye window and arched wooden door. Seven blue houses and the Uhh's pink one.
- [x] Canals below street level, with stone edges and dark water, crossed by stone bridges.
- [x] Hanging lanterns at every door.
- [x] Clotheslines with pink and white cloths, buckets and crates.
- [x] The four painted voices as physical neighbours: the teal blob washing clothes, the blue spiral-eyed sitter, and two white goggle-eyed figures.
- [x] A market awning with a Form on top, reached by standing on a crate.

## Production brief

**Type:** environment, characters, props.
**Target:** Three.js through GLB.
**Style:** stylized and painterly (`stylized-style`, `hand-painted-style`, `dream-surreal-mood`), HD-2D staging (`hd-2d-style`).
**Polygon budget:** the area under 60,000 triangles. Each house under 3,000. Each character under 3,000.
**Textures:** lighting baked into colour atlases: ground 2048², buildings 2048², details 1024², characters 1024². JPEG inside the GLB.
**Export:** GLB, +Y up, applied transforms. The game swaps baked materials for unlit ones.
**Collision:** boxes, turned boxes and convex hulls authored next to the visuals (`collision-proxy`), exported to JSON with every door, spawn point, character, prop and pickup position.
**Animation:** none in Blender. The game bobs and sways the characters.

### Active skills

1. `blender-director`: this brief, then validation.
2. `environment-artist` and `set-dressing`: layout, houses and clutter.
3. `creature-artist`: the four neighbours.
4. `materials`, `texture-workflow` and `uv-workflow`: procedural painterly materials, lightmap UVs and baking.
5. `lighting`: lanterns and moon.
6. `collision-proxy` and `export-pipeline`: colliders, markers and GLB.
7. `genre-puzzle-platformer` and `genre-metroidvania-roguelike`: honest jump heights and a reward up high.

### How it is built

There is no live Blender session, so Blender runs headlessly as the `bpy` Python module (5.3.0, Python 3.13). Each area is a script in `tools/blender/` that builds the scene from scratch, bakes it and exports it. Run it again to rebuild. The `.blend` files are saved to `tools/blender/out/` for anyone who wants to open them; that folder is not committed, since the scripts reproduce it.

### Layout

- A canal runs east–west through the middle, with a branch coming down from under the hill Fishland stands on. The water sits half a metre below the quays, which have a lip of capstones along the edge; the canals go on past both edges behind iron grates. Fish can drop in and climb back out.
- Quays run along both sides of the canal; three stone slab bridges with low parapets cross. The quays are paved roads with mossy kerbs on the land side.
- North of the canal, a little square holds the market stall, between houses 1, 2 and 3, whose doorsteps run down to the quay. The Uhh's pink house stands across the branch, its door onto the north-east quay; the spiral-eyed figure waits on crates beside it.
- South of the canal, a row of houses (4, 5, 7, 8) faces a curving back street, with lanes up between them to the south quay. Garden walls close the south and east sides; past them, more houses.
- You come down a lane of steps from Fishland at the north edge and leave west along the south quay toward Fishland 3. A test walks Fish down the lane, along the branch, over the east bridge, along the quay, over the middle bridge and west along the south quay, and another checks every area can be walked door to door without jumping or swimming.
- The market awning is 2.3 m up, out of reach from the street. Standing on a crate reaches it, and there is a Form on top.
- The resident and the soul keep their sprites. The four voices stand where their lines fit: the teal blob washing at a tub, the spiral-eyed figure waiting by the pink house, and the two white figures on the west bridge. Boats are moored along the quay.

### The houses

Each of the seven ordinary houses is its own interior (`houses.py`), inside the fish: a rounded room open to the camera, the shell leaning in as it rises, with pale ribs, a big round eye window full of moonlight and wall sconces. What the original house held stays: its picture, its stool and poufs (still unfiled), its printer and the Form it prints, its resident. Around those each neighbour has made the dome their own:

| House | Inside |
| --- | --- |
| 1 | A blue parlour: a stove with glowing coals, an armchair and reading lamp, a bookcase to climb from the stool, a writing desk |
| 2 | A teal bath house: a copper tub Fish can climb into, towels, a folding screen, jars of bath salts, ferns |
| 3 | Moving out: furniture under dust sheets, packed boxes, a rolled rug, a ladder, pale squares where pictures hung |
| 4 | A tailor's: a cutting table with bolts of cloth, rails of clothes, a dress form, a sewing machine, a tall mirror |
| 5 | The tower watcher's: a telescope at the eye window, drawings of the tower pinned everywhere, and a model of the tower stacked in five tiers that Fish can climb |
| 7 | An archive: shelves of files to the curve of the roof, a rolling ladder, a desk under a green lamp, stacks of file boxes |
| 8 | A greenhouse: a potting bench, pots and hanging baskets, a crate of glowing mushrooms, a hammock for a bed |

The Uhh's house keeps its hand-built colliders from `src/set/room.ts`, so the shelf puzzle and the fight play exactly as before. `interiors.py house6` models pink walls, a printer, the desk and computer, the twin filing cabinets, the high shelf of files and the bed around those boxes, with forms scattered round the edges of the floor and a notice board.

**Lighting:** warm sconces and a lamp above the cut-away, moonlight through the eye window, a pink fill from the camera's side, and each house's own lights (the stove, the bath, the model tower's windows, the mushrooms).
**Textures:** shell 1024², furniture and floor 2048².

## Rolling out to the whole commute

After the Fishland 2 slice was critiqued ("the vibe is a start but not fully there yet"), five more concept paintings arrived (`references/art/commute/`) and the remodel covered every room.

### What closed the gap to the concepts

| Concept | How the game gets there |
| --- | --- |
| Thick, patchy brushwork on every surface | `L.brush`: wobbly cells of a few close hues with bristle streaks, baked into colour (`mat_patch`, `mat_wet`, `mat_swirl`) |
| Wet black streets holding pink and cyan neon | `mat_wet`: near-black stone with horizontal smears, broken by a dragged-brush mask |
| Canal water that reads as water, not street | `mat_water`: a deep blue-green body with thin ripple lines and specks of light, baked as its own mesh; the game drifts ripples and glints across it |
| Warm lantern bloom | Glow markers from Blender; the game draws an additive halo and a wide faint bloom per light |
| Light streaking down the wet ground | A reflection strip per glow, placed h ÷ tan(34°) toward the camera, where a reflection of something h up lands for this fixed camera, shimmering |
| Cyan rims on the domes | A cold side light in the bake from the west |
| Black void with painted cloud streaks | Near-black fog and background; a plane of dry-brush streaks beyond the far edge |
| Gallows lamps, curled iron lamps | `Kit.lamp`, `Kit.curled_lamp` |

Fish is never lost behind a house: whatever part of him is hidden shows through as a flat, dithered cyan silhouette, so he reads as behind it rather than in front.

### Each area

| Room | Concept | Layout |
| --- | --- | --- |
| Fishland | `pink-houses-street.png` | A hillside street that loops: the wet main street past Fish's door up a ramp to the blue house, back along the upper lane on a painted stone terrace past the stitched pink house, and down a flight of steps; six painted voices as neighbours; the lower town's roofs below the south parapet |
| Fishland 3 | `swirl-wall-canal-path.png` | The path on top of a swirl-painted canal wall, with green dashes and stairs down the wall's face; the hill above in three rock ledges (0.8 m each) to a house and a Form; a bluff and a footbridge at the west end; the big face carved into the hillside, which opens once accounted |
| Fishland 4 | `swirl-wall-lobby-entrance.png` | A wet plaza along the swirl wall under curled lamps; the gift exchange; a green path to the lobby's open front with a checkerboard foyer and the elevator, the Moon Tower going up behind; a canal behind a parapet |
| The elevator room | `elevator-lobby.png` | Checkerboard, riveted walls, pipes, topiary, paintings, caged lamps; the pink door back out at top left, the way to the lobby at the bottom |
| Home | none | Inside Fish's pink house: bed, fridge, flowers, window sill |

Every room keeps its original route, lines, doors and printers. Canals are deep enough to read, and each has stairs up the wall so Fish can always climb out.

### Making them places

A later pass went over every area so it reads as a real place. Roads are laid as areas with mossy kerbs that open where steps, ramps, bridges and doorsteps join them; terraces are retaining walls of cut stone with some blocks painted pink, of any outline, with stairs cut into them; every house door has a doorstep out to a way. Each area goes on past where Fish can walk, darkening into the night, and real things stop him at the edge: parapets, garden walls, locked gates, grates across canals, a rocky bluff. The kit draws each area on a plan as it builds it and refuses one where something stands on a way, the ways don't join up, or a door has no way to it (`--plan` writes the plan as an SVG). The swirl paint became broad flowing bands in cast panels, as in the concepts.
