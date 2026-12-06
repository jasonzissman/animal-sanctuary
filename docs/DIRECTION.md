# Direction: where Santuario de Animales is heading

Jason's standing decisions, newest first. **Where this differs from `docs/SPEC.md`, this file wins.** Agents: keep it
current; when your change sets or changes something future tickets must follow, add or adjust a line here.

## Standing preferences (repeated or explicit)

- **A too-far tap shows where to walk (AS-0685).** Besides the "¡Acércate!" bubble, a tap on an animal out of reach (`SA.reach.notifyFar` now carries
  `instanceId`) makes that animal glow (soft pulsing halo) and lays the first-play ground chevrons from the kid to a standable spot for ~4 s, then they fade
  (`SA.farPath`, `game/far-path.js`, pure; view `game/render/far-cue.js`). A ground animal: a free spot 2.2 m from it on the kid's side. A treetop / peak /
  roof animal: the foot of the nearest climb target (1.5 m beyond its base edge, where Space can start the climb), never inside an obstacle or water. No text.
  A tap on empty ground with a far animal on screen (AS-0689, `SA.clickOutcome.nearestFar`) does the same toward the nearest such animal; none on screen: no arrows.
- **First play points at the scientist (AS-0684, reworded AS-0719; the station board is gone).** The start card is icon-led: a big 📋 and ONE short phrase ("Habla con la científica", spoken once;
  `SA.greeting.cardLines()`; a running mission still shows its lines). On a fresh save (nothing finished yet) `SA.guide` (`input.fresh`) keeps guiding past the first
  minute until a mission starts: bigger compass arrow with a 📋 badge, plus pulsing ground arrows from the kid toward the scientist (`SA.guide.path`,
  `game/render/guide-path.js`). The guide does not repeat the phrase the start card already spoke (`input.said`).

- **Art pillar: living things are friendly, smooth, rounded cartoon shapes (AS-0523 / AS-0533 / AS-0593).** Still procedural from `THREE` in `game/vendor`: no downloaded models or textures. The player, the scientist and every animal
  are built from spheres, capsules, lathe/revolved profiles, tapered and curved tubes and soft leaf shapes, with smooth shading: never visible
  box assemblies or stacked cubes. Inanimate things (trees, bridges, rocks, mountains, buildings) keep the current low-poly look. Animal parts
  pick their shape through `SA.parts.BUILDERS`; the rounded ones are `capsule`, `ellipsoid` (smooth sphere scaled by the part), `tube` (tapered,
  curves toward +z at the tip; tails, trunks, necks; lies back like a cone on a back anchor), `curl` (spiral tube for a pig tail) and `leaf`
  (a soft almond for ears, wings, fins, feathers). They are unit geometries in `unitGeometry` (`game/render/animals.js`), cached and shared in `geos`,
  so draw calls and geometry counts do not grow. No default part builder is `box`: alas, aletas and plumas default to `leaf`, pelo to `ellipsoid`.
  New living-thing art picks a rounded builder; an animal's `builder: 'box'` override is the remaining block look, to be replaced in the later slices of AS-0523.

- **A tap resolves to the part the task asks for (AS-0491).** Enlarged pick volumes overlap, so `SA.animalPlan.choosePick(hits, near, want)`
  takes `want = SA.picking.wantedPart()` (`{ animalId, part }` of the active care/help task, null with none or a feed task). If the ray passes
  through that part's volume (up to `WANTED_DEPTH` behind the first hit, deeper than the normal `PICK_DEPTH`), it wins; otherwise the old rule
  (nearest the pointer, then the smallest volume) applies, so a wrong part is still picked and gets its funny reaction. Generic and data-driven:
  no animal-id special cases. `test/pick-sim.test.js` sweeps cola/garras/joroba/pelo/manchas (about 43-89% -> ~100% with the task).

- **A wrong part tap shows the right part (AS-0492).** After the funny wrong-part reaction in a care task, the asked-for part pulses a warm
  yellow glow for ~1.5 s (no text). `SA.partHint` (`game/part-hint.js`, pure) decides: `decide(task, res)` hints only on a wrong tap on a
  different part of an active, non-feed task (never on correct taps or with no task; a right part with the wrong tool keeps its tool hint);
  `SA.render.createPartHintFx` (`game/render/part-hint-fx.js`) draws it. Emits `care.part_hint { part, tapped }`. No animal-id special cases.

- **Third-person exploration game.** You play a kid character in a free-roam world, seen from behind and a little above by
  one fixed chase camera (see "Camera" below). You walk up to animals to do things.
- **Something is always in hand: ✋ la mano (AS-0549).** `SA.hotbar.slots()[0]` is always the `mano` item (`kind: 'hand'`, slot 0, key 0, not
  counted in `MAX_SLOTS`) and is selected whenever nothing else is held. Internally the hand is still `SA.inventory.equipped() === null`, so
  petting, hands care tasks and missions that mean "empty hands" are unchanged. Tapping the held tool again, pressing 0 or tapping ✋ returns to
  the hand; tapping ✋ while selected keeps it. The hands-task hint (AS-0541) lights the ✋ slot (slot 0) while a tool is held. Keys 1-9 are unchanged.
- **Habitat building is hotbar items (AS-0448, slice 1 of AS-0382).** `game/data/items.js` has four `kind: 'habitat'` items whose ids are
  prop ids: 🌳 `arbol`, 🌼 `flores`, 💧 `charca`, 🌉 `puente` (AS-0486 bar order: 📷 cámara, pinzas, botella (drawn `icon:botella`, AS-0525), 🪮 cepillo, 🍓 fresa, these four, then one mission 'find' slot; MAX_SLOTS = 10, keys 1-9 reach
  the first nine; la fresa carries `always: true` in items.js so it stays on the bar dimmed with "0" when empty, and equipping it at 0 does nothing). They are always held (`SA.inventory` never saves them; one in hand is in memory only, so a reload starts empty-handed) and each
  slot shows its star cost as a small number. `SA.hotbar.armedProp()` names the armed prop. `SA.sandbox` has no mode or tray: with one armed,
  a ground tap places it through `SA.habitat` (cost/biome/terrain/spacing, toasts "⭐ Necesitas más" / "🙈 Aquí no", speaks `prop:<id>`), a tap
  on a placed prop of the same kind removes it and refunds the stars. Picking and the hotbar stay on. New buildable props: add the prop row plus a habitat item.
  **Ghost ahead + E / Enter (AS-0449, slice 2 of AS-0382):** `SA.habitatFront` (pure) anchors the ghost `DIST` (2.6 m) ahead of the avatar's
  heading and says whether a same-kind prop already stands there; `SA.sandbox.useAhead(player)` places (same rules and toasts as a tap) or
  removes + refunds it. `SA.spaceUse.setHabitat({ active, useAhead })` makes E / Enter build while a habitat item is armed (station boards
  and npcs still win; up a tree it does nothing). `props.frontGhost(player)` shows the green/red ghost each frame; a recent mouse hover keeps it
  under the pointer for 1.5 s so mouse-tap building still previews; unarmed hides it.
  **Cleanup (AS-0450, slice 3 of AS-0382):** no sandbox toggle, tray or 🏡 entry remains (`game/ui/sandbox-view.js` is only the toast line; saved
  props still restore at boot). **No 🪨:** the `roca` prop row, `roca` item, hand model and `roca-suelo` pickup are gone, so rocks are neither
  placeable nor collectable (old saves ignore a held `roca`). **⛱️ `sombrilla`** is an item (`kind: 'find'`, non-stackable) only so Mission 5's
  carry step can hold it: `SA.carry.pickUp` adds it to the bag and hand (so it shows on the hotbar) and `SA.carry.deliver` drops it at the
  camel; it is never a habitat item (`armedProp()` is null) and never on the bar otherwise. Its prop row stays for `game/render/mission-doctor.js`.
  **Mission items ride in the one extra slot only while needed (AS-0487, slice 2 of AS-0397):** every `kind: 'find'` item (pluma, bellota, palo,
  hoja, hierba, sombrilla, carta) shows in the 10th slot only while the active mission still needs it (`SA.missionItems.needed()`, `game/mission-items.js`:
  the `item` of the current and later steps plus the row's optional `keeps: [itemId]`, current step first; only one shows). `SA.missions` calls
  `SA.missionItems.release()` on complete / abandon / fresh start, so nothing is left in the bag. Loading a stored save drops every item outside
  the set (cámara, pinzas, botella, cepillo, fresa) that the active mission does not need (`save.js` `normalizeInventory`; it keeps everything if
  that mission's data is not registered yet, and `SA.save.update` never drops). A new mission item = an items.js row + its steps' `item`; no per-mission code.
- **The camera is a shutter, not a pick (AS-0416).** While la cámara is the equipped hotbar item, Enter and E, a tap/click
  anywhere in the 3D view, and a big 📷 button (bottom centre above the hotbar AND the feed tray's reserved slot, nudged clear of the
  touch buttons by `SA.hud.nudge` (AS-0419); only while the camera is in hand) all take a photo
  at once: no aiming at a mesh, and E / Enter never open the use chooser then (Space is not a shutter key: it still jumps with the camera in hand, AS-0526). `SA.photoShutter`
  (`game/photo-shutter.js`, thin glue; the key handler runs in the window capture phase) gathers the camera, the animals (the world's
  AND the story mission's spawned ones) and the walk list, calls the pure `SA.photo.subjects` / `SA.photo.shoot`, plays the shutter
  sound + flash, saves the album photo, and emits a camera pick for a subject in range so the mission hears it as before. A `photo`
  step completes only when its subject is in the shot (Mission 1: mamá cerda or the cerdito); in view but too far shows "¡Acércate!"
  and the step stays; nothing in view is a plain saved photo, never a scolding.
  **"Pretty close" (AS-0707):** a photo counts only when the animal is within its size tier's range of the PLAYER (3D distance from the
  avatar, not the trailing chase camera: about 6 m by default, 4 m `diminuto` (frogs, lizards, mice), 5 m `pequeño`, 9 m `grande`; the table
  is `SA.photo.SIZE_TIERS`, the tier is the animal's optional `photoSize` else `traits.size`) AND it is at least 12% of the frame height on
  screen (`SA.photo.MIN_SCREEN_HEIGHT`). Mission subjects carry a size too, so they follow the same rule.
  **"Clearly visible" (AS-0708):** the animal's centre must be visible from the camera AND from the player. What hides it is built as real 3D
  volumes by the pure `SA.photoOccluders.build` (`game/photo-occluders.js`): tree trunk box + canopy ball at the `SA.perch.KINDS` height,
  rocks/logs/boulders as boxes at their data height, giant selva trunks and canopy slabs, tower platform and legs, station wall boxes and
  roof; the terrain (hills, peaks) is sampled along both rays with `SA.map.groundHeight` (`SA.photo.terrainBlocks`). A hidden subject is
  simply not in view (no photo announcement, no cue). New solid scenery should add its volumes there, not the walk list.
  **Placed props (AS-0709):** every solid prop in `game/data/props.js` must declare `occluder: { kind: 'tree'|'rock'|'canopy'|'none', height }`
  (validated); `SA.photoOccluders.build({ props: SA.habitat.list() })` turns it into the same volumes (tree = trunk + crown, rock = box,
  canopy = thin slab, none = flat pond). The scene rebuilds them in `refreshAvoid`; placed props no longer appear in the photo walk list.
  **Every photo mission follows that rule (AS-0417):** each story module with a `photo` step (`SA.missionHatch`, `Party`, `Doctor`,
  `Log` (puppy), `Nest`, `Pantry`, `Home`, `Race`, `Letter`) exposes `photoSubjects()` (`[{ id, x, z, y? }]`, empty unless that step is
  current): animal ids, or `'place:<place>'` for the big tree / the lookout mailbox. `SA.photoMissions` (`game/photo-missions.js`) joins
  them: they are the shutter's targets and replace same-id world animals in the frame check; a hit calls the module's own `snap()`
  (sticker, rescue log, speech) at the subject's spot, so there is no reach test besides the 14 m photo range and the frame. New
  photo missions need only `photoSubjects()` + registering the module name in `SA.photoMissions`. The census step photographs EVERY
  listed animal in range in the frame (`SA.photo.shoot` `many`; one pick each). The telescope's sky photo is `SA.missionSky.snap()`:
  the 📷 button or Enter / E / Space inside the sky view (`game/ui/sky-view-ui.js`; the world's shutter is paused there).
  **Viewfinder (AS-0418):** while la cámara is equipped, corner brackets frame the middle of the view, sized from
  `SA.photo.FRAME_FRACTION` (the area the photo counts). A `far` shutter verdict shows a brief icon cue (🚶➡️) and speaks
  `phrase:mascerca` "¡Más cerca!" instead of the old "¡Acércate!" bubble; it fades by itself, never a miss. `game/ui/viewfinder.js`
  (`SA.viewfinder`: pure `frameRect` / `cueFor` / `fade`, thin DOM `create`).
  **Photo step hint (AS-0423):** while a photo/census step is current and la cámara is NOT equipped, the step pill adds a small
  "⏎ / tap" chip and the camera hotbar slot glows green (pulsing; static under reduced motion). Both vanish once it is in hand.
  The decision is the pure `SA.photoHint.state({ step, equipped, slots })` (`game/photo-hint.js`); the pill and `hotbar-view.js` only apply it.
- **The wardrobe (AS-0431, slice 2 of AS-0144).** A cabinet with a tall mirror stands in the station's back-west `armario` corner
  (`game/render/station-wardrobe.js`; its footprint is in `SA.station.collisionBoxes()`). It is a `board`-kind Use target with `source: 'armario'`
  (`SA.station.armarioTarget()`, in `boardTargets()`; a tap on it works too): `scene.js openBoard` calls `SA.wardrobe.open()` instead of the station card.
  `SA.wardrobe` (`game/wardrobe.js`, pure) holds a DRAFT avatar: `rows()` (gender, skin, hairStyle, hairColor, topStyle, topColor, bottomStyle, bottomColor, shoes, accessory), `choose(cat, id)` (returns the
  `{ es, keys }` to speak), `save()` (writes `SA.save` `avatar`, closes) and `cancel()`; events `wardrobe.open` / `wardrobe.pick` / `wardrobe.save` / `wardrobe.cancel`.
  Row labels are drawn SVG icons (`ui/wardrobe-icons.js`, AS-0599: hair, T-shirt, trousers, sneaker, hat + glasses, a paint palette for the colour rows; no emoji).
  `ui/wardrobe-view.js` is the full-screen, icon-only overlay (swatches and 👦 / 👧, a big ✓ to save, ✕ / Escape to leave; no visible text) with a live
  turntable (`render/wardrobe-preview.js`, its own small WebGL renderer). ✓ calls `stage.avatar.setLook`, so the in-game kid repaints. Model styles
  (AS-0432, slice 3): style buttons say their phrase (`pelo largo`, `falda`). **Picture buttons (AS-0598):** hair, top, bottom, shoe and accessory buttons show a small
  render of that option on the avatar in the draft's current colours, not an emoji. `SA.avatarThumbs` (`game/avatar-thumbs.js`, pure) maps (row, option, draft) to the look, the
  framing (head / torso / legs / feet) and a cache key made of the colours that show in that row; `SA.render.createAvatarThumbs` (`game/render/avatar-thumbs.js`) renders them with one
  shared offscreen renderer and caches the data URL by key (a colour change redraws only the rows whose key changed). The data `icon` is now only the no-WebGL fallback; don't use an emoji that misleads (no 🐴 / 🪢).
  The model shapes live in `game/render/avatar-styles.js` (`SA.render.createAvatarStyles`): hair short/long/curly/ponytail/braids/buzz, tops
  camisa/camiseta/sudadera, bottoms shorts/trousers/skirt, shoes sneaker/boot (`shape` in the data), accessory sombrero/gafas, and the boy (broader) / girl
  (slimmer, lashes) build. `SA.avatar.style(avatar)` is the pure option→part mapping; variants are built lazily and then only shown/hidden by `setLook`.
  **Adding an avatar option = a data entry (with `icon`, and `shape` for shoes) plus its builder in `avatar-styles.js`** (a test fails if one is missing).
- **The station inside is one open double-height room (AS-0543).** The 8.7 m walls' band, cornice and window frames are strips on the
  OUTSIDE faces only (`upperWalls`, `game/render/station.js`); nothing spans the room or juts from the inner faces below the roof underside.
- **Camera: ONE constant chase view (Jason, 2026-11-30, standing rule).** "Just give me one constant camera view that always works and
  doesn't change really ever." After many tickets of layered camera behaviours (automatic framing, treetop and room views, tight views,
  trunk pull-ins, NPC fades, orbit/tilt/zoom) the camera kept jumping around and the avatar got lost, so it was replaced by one fixed view:
  `SA.chaseCam` (`game/chase-cam.js`, pure) puts the camera 8 m behind and 3.2 m above the avatar's feet, swings it round behind the
  avatar as it turns, and tilts it so the WHOLE avatar sits in the lower part of the screen (middle at 71% of the height, feet at most
  83%, above the hotbar) at every viewport. `SA.render.createCameraRig` only applies it. No mouse or touch orbit, no tilt, no zoom (wheel
  or pinch), no orbit keys or buttons, no automatic framing, and trees, rocks, props and animals never move the camera. The only
  corrections are safety ones: never under the terrain or inside a peak, never through the station's walls or ceiling (`clearPath` with
  the wall boxes, `roomClear`, `roomHeight`). Pinned close by a station wall the camera rises instead (`SA.chaseCam.heightFor`: same distance
  to the avatar, looking down more steeply, capped under the ceiling); the tilt is recomputed from the corrected position, so the whole avatar stays on screen.
  AS-0670: just inside the door that rise gave a top-down shot of hair with the board off screen. Now, while the avatar is inside, a wanted camera spot clear
  outside the front wall is allowed (`SA.camera.frontOpen`, `withoutFront`; `roomClear` skips the front face; `room().t` = wall thickness) and the FRONT wall
  (its own material `m.wallFront`) fades see-through (`SA.wallFade.frontTarget`), so the view stays level and the missions board and bed show. Pinned by `test/camera-room.test.js`.
  AS-0688: the rise above is for INSIDE the room only. An avatar OUTSIDE hugging a wall and facing away had the camera pinned to ~0 m and raised to a
  near top-down shot (87 deg). Outside, a wall behind the avatar pulls the camera in along the SAME slope (rig `outK`, folded into `pullK`, so MAX_ELEV / HARD_DIP
  hold), never below `MIN_PULL` (~2.4 m): a closer wall then lies between eye and avatar, so it fades (`wallFade.target`) and the room's boards and posters hide
  (`SA.wallFade.hideInside`, applied in `render/station.js`). Pinned by `test/camera-wall-outside.test.js` (real rig + real station).
  AS-0672: where the wanted spot crosses the front wall line (~8.5 m away) the front "closes" and the keep drops ~1.5 m; the rig eases that one pull-in
  (`SA.camera.easeFrontClose`, capped by the open-front keep) instead of snapping. Every other wall pull-in stays instant. Pinned by `test/camera-front-snap.test.js`.
  AS-0666: the one thing that is NOT camera-moved is the station scientist (`game/npc-cull.js`, pure; `scene.js cullScientist`): `SA.npcCull.hidden` un-draws her only while she is
  under 3.5 m from the camera (her head would fill a corner over the hotbar; her tap volume is then ignored too), and `outlineHidden` drops only her yellow Use rim while she stands just
  behind the avatar's head on the sight line (it read as a second head with a ring). Walking straight up to her she stays drawn and talkable.
  AS-0662 (changed by AS-0677): the eye is kept out of bushes / low foliage (plants whose data has a `volume` [radius, height]; `SA.groundCoverPlan.foliageNear`
  -> `SA.camera.foliageLift`) by LIFTING it just over the bush top (at most 1.2 m above the normal eye), never by pulling the camera in. The first version pulled in like a
  wall, which raised the eye toward the 8.6 m slant height almost over the avatar (a ~60 degree dip, no horizon: the AS-0677 playtest shot). On open ground the eye is ~3 m up and the view is unchanged.
  Trees, rocks, props and animals still never move the camera.
  AS-0677 (**standing preference, repeated: AS-0393, AS-0402, AS-0531, AS-0659): the camera stays level and the horizon stays visible while walking.** Outside the station
  wall pull-in, `SA.chaseCam.axisDip` caps the view axis at `MAX_DIP` (18 deg; the vertical half-fov is 22.5) when the eye is lifted by terrain, a drop, water edge or peak,
  relaxing only as far as needed to keep the feet on screen (a very high mountain lift). Only a station wall pull-in (k < 1, inside the room) is exempt, because the avatar must
  stay framed there. Never pull the camera in (raise it) for anything soft (foliage, trees, props, animals). Pinned by `test/camera-pitch-clamp.test.js` and `test/camera-rig-foliage.test.js`.
  AS-0682 (**standing preference, repeated: AS-0659, AS-0531, AS-0393, AS-0399: the chase camera stays behind and slightly above the avatar, NEVER top-down.**
  Playtest 95f615f: a terrain / peak lift held the eye so high that the view was almost straight down, a huge treetop animal filled the upper right and the avatar was a small
  figure at the bottom centre.) Two documented limits outside the station's wall pull-in: the eye never looks down on the avatar's feet steeper than `SA.chaseCam.MAX_ELEV`
  (35 deg) and the view axis never dips past `HARD_DIP` (30 deg; the AS-0677 `axisDip` relaxation can no longer exceed it). When terrain, a peak or a bush lifts the eye past
  `MAX_ELEV`, the rig pulls the camera IN toward the avatar (`SA.chaseCam.pullFor`, eased back out; min 30% of the usual distance, height scaled with it) rather than tilting over,
  so the avatar stays large; the last resort caps the height. Animals still never move the camera: a big animal beside the avatar is handled by this cap, not by animal-aware framing.
  Pinned by `test/camera-pull.test.js` (treetop / large-animal / peak / cliff scenarios, plus the real rig).
  AS-0663 (headless 1280x800 walks west into the bosque and east into the selva): the eye (3.2 m up) was inside oak, birch and jungle-tree crowns
  (undersides 2.1-3.1 m). Fixed in the SCENE: those crowns (and the palm fronds) are now flat slabs whose underside is >= 4.2 m at size 1
  (>= 3.3 m at the smallest planned size 0.8, above the eye), perch heights follow (oak 5.5, birch 5.6). `test/camera-canopy.test.js` pins it;
  keep any new broad tree's underside above `SA.chaseCam.DEFAULTS.height` at size 0.8. Pines, firs and desert trees are narrow cones/low and are not covered.
  AS-0664: beside the raised station pad (floorY 0.6 over ground ~ -0.7) the eye is at 3.8 m world height, inside an oak crown's range. `SA.decorPlan`
  rules with `crown` (roble, abedul) skip any spot within `CAM_CLEAR` (9 m) of the station where a crown of any planned size would cover the eye
  (`SA.decorPlan.crownCoversEye`); `test/decor-plan-crown-clearance.test.js` pins it. **Standing preference: the avatar is fully visible in the chase
  view, everywhere.** Any new broad tree or prop near the walkable pad must keep clear of the eye height, in the scene.
  AS-0665 (headless playtest: at spawn the station facade filled ~60% of the view): **standing preference: the chase camera must show the world
  ahead, not walls or foliage.** `SA.station.spawn()` now looks ALONG the facade (heading 1.3, east over the open pad), not at it, so the
  wall covers < 40% of the view at every viewport; the scientist is beside the view (the arrow / prompt point to the door). The wall clamp
  (`SA.camera.clearPath` walls) now grows each wall box by `wallMargin` (0.6, past the 0.5 near plane) so the eye never ends flush against a
  wall or its corner. Anything new the kid starts or walks toward must not put a big solid in front of the chase view: move the spawn /
  heading / scene, not the camera. `test/station-spawn-view.test.js` pins spawn coverage (< 40%), clearance and framing while walking.
  AS-0669 (headless playtest AS-0667: walking along the facade the wall covered ~43% of the view, turned 40 degrees into it ~65%, facing it from
  the door ~90%): **standing preference (repeated request): the station wall never fills the chase view, whatever the heading.** Fixed in the
  scene, not with a new camera mode: `SA.wallFade` (`game/wall-fade.js`, pure) measures how much of the view the wall boxes cover; within 7 m of the
  station (and outside the room) the wall material goes see-through (opacity 0.25, no depth write) when that exceeds ~20-25%, and is eased back to
  opaque beyond 7 m (`render/station.js` `userData.wallFade.update`, called from `scene.js` after the rig). Pinned across headings 0..2pi by
  `test/station-wall-fade.test.js` (shared ray oracle `test/helpers/wall-cover.js`). Any new wall / big solid near the walkable area must do the same.
  AS-0678 (the yellow wall outline): the station is also a climbable `building` target, so walking near it made it the Space target and the one
  yellow rim (`render/target-outline.js`) wrapped every wall box (shells are opaque and ignore the wall fade). `SA.render.targetOutline.outlinable`
  now refuses `building` targets: the station never gets the rim (Space still climbs it). Pinned in `test/target-outline.test.js`.
  Tests: `test/chase-cam.test.js` (framing at 6 viewports, wall pull-in, ceiling/hill heights) and `test/camera-rig.test.js` (no input
  moves the camera).
  AS-0667 (headless playtest after AS-0665, 1280x800 + 800x450 Chrome, real game, `browser-shot.js` with arrow-key holds). **Spawn:** the greeting card
  ("¡Ayuda a los animales! / Elige una misión en la estación", 🔊 and ✕) shows centred, the 🐾 arrow is at the top pointing right at the door and the
  scientist stands beside the door: the first-minute guidance still reads. The card covers the avatar's torso while it is open (it closes on the first
  step); the wall covers the right ~40%. **Turned views (wall coverage is NOT within a quarter):** walking east along the facade ~43%; turning ~40° into
  the wall ~65%; facing the facade squarely from the door ~90% (only the avatar, scientist, door and bench show, the arrow and hint bubble land on wall);
  the avatar is always framed above the hotbar. Walking away from the wall (west / south) is fine (open view of the river, trees, animals). **Going through
  the door**, the chase view turns into a steep top-down shot of the avatar's hair over an empty floor (board and bed not visible). Spawn heading alone
  cannot fix these (the kid can turn anywhere); the fix needs a scene change (e.g. the facade fading out when it would fill the view), not camera modes.
  **Do not add camera behaviours, modes or framing effects.** If something is hard to see, fix the scene (move or
  shrink the thing), not the camera. Changing the numbers in `SA.chaseCam.DEFAULTS` is fine with those tests passing.
- **The game starts at a research station (AS-0141, slice 1 = AS-0145).** A small low-poly building (door, window, roof, dish, antenna,
  "Estación" sign with an atom icon, bench, crates) stands on the flattest dry ground by the bosque/selva border; the kid spawns just outside
  the door. **Size (AS-0425, slice 1 of AS-0378):** the building is at least 2x as long and 2x as wide as the original (HALF_W 7.0 x HALF_D 5.6, outer
  ~14.5 x 11.7; `SA.station.OLD_HALF_W/OLD_HALF_D` keep the old half sizes for tests). It is bigger than any naturally flat patch, so it stands on a
  levelled pad: `SA.station.pad(x, z, h)` flattens the ground to `layout().floorY` under the building and spawn strip and blends back over 5 m (AS-0427: the ramp into the low basin in front stays under 0.5 rise per metre; wider
  would lift the river bank). The plinth is `layout().plinth` (a 5 cm lip on the flat pad, foot buried; `test/station-playtest.test.js` pins plinth/pad, spawn view and camera clearance);
  `SA.map.groundHeight` applies it last (after the peaks). Interior items hang off the walls (missions board back wall, Insignias on the front wall's
  left strip, photo board west wall, bed in the back-east corner); long wall runs are left free for posters (next slice). **Spawn pose (AS-0212):** on every load the kid stands ~2.6 in front of the front wall, straight in front of the scientist's post
  (`layout().scientist`, 1.7 right of the door's centre line, 0.9 in front of the wall) and (since AS-0665, overriding the old "faces her") looks along
  the facade, heading 1.3 rad (east), so the wall never fills the view; she is beside the view. `SA.station.spawn()` / `SA.player.spawn()` stay the single source;
  `SA.npc.scientist()` reads her post from the layout. `SA.station` (game/station.js, pure) is the one source: `layout()`, `collisionBoxes()` (doorway left open),
  `obstacles()` (those boxes as circle chains, appended to the player's obstacle list in scene.js), `spawn()` (what `SA.player.spawn()`
  returns when the module is loaded) and `inFootprint()` (decor and animal placement keep out). `game/render/station.js` builds the model
  from flat primitives (the sign letters are boxes, no textures; the block font is shared in `render/block-text.js`). Later slices put the scientist and briefing in/at the station.
  **The "Lista de misiones" board is GONE (AS-0716, slice 4/4 of AS-0699):** there is no `layout().board`, no `boardTarget()`, no board mesh, no board tap and no
  `game/board-cue.js`; the back wall holds only posters and the wardrobe. The scientist opens the mission list (AS-0713). The old text below about the board
  (AS-0210/AS-0211) is history; what survives is the board *pattern* used by the other boards. `SA.missionCue` (`game/mission-cue.js`, replaces `SA.boardCue`) keeps
  only the "a mission waits" rule (`active()`), the "!" mark (`scientistMark()`) and `target()` = the scientist's post (the compass arrow and the first-play ground path point at her).
  **Board pattern (AS-0211, slice 2 of AS-0205; it replaced the AS-0146 door target).** The door frame is no
  Use target, glows nothing and has no tap volume: walking through the doorway just enters. `game/station-board.js` has
  `SA.station.boardTargets()` (the other boards, stable list, reach `BOARD_REACH` 3.0) and `canTapBoard(player, target)` (false without a target), plus the menu hook: `SA.station.open(source)` / `close()` / `toggle()` / `isOpen()` /
  `onOpen(fn)` / `onClose(fn)` (`SAT.track('station.open', { source: 'board' | 'tap' })` once per opening). `SA.spaceTarget` takes `boards`
  (kind `'board'`, scored like trees and pickups, so it hands off by proximity and facing) and `npcs` (kind `'npc'`, the scientist);
  `SA.spaceUse` calls `openBoard(board)` (scene.js: `SA.station.toggle('board')`) or `talk(npc)` on E / Enter (Space jumps, it never
  opens it); the board group (`station.userData.<board>.group`) is what the one outline glows; `render/station-board-tap.js` raycasts the
  board's invisible pick volume (`userData.stationBoardPick`) so a tap/click on it calls `SA.station.open('tap')` too. `ui/station-menu-view.js` is only a
  card shell (✕ plus an optional small title on the ✕ row via `setTitle`: "Misiones" / "Insignias"; no ⚛️ or "La estación", AS-0444); the customizer (AS-0144) attaches via `SA.station.onOpen` and renders into the view's `body`.
  **Insignias board (AS-0239, slice 1 of AS-0219):** a second board on the FRONT wall's inner face, left of the doorway, opposite the
  missions board (`layout().badgesBoard`, faces +z, solid like the other). `SA.station.badgesTarget()` (`{ id: 'station-badges', kind:
  'board', source: 'badges' }`) joins `boardTargets()`; the chooser, the outline (scene.js `nodeFor`) and `render/station-board-tap.js` (a second
  instance with `target` + `source: 'badges'`) treat it like the missions board, but it opens the card with source `'badges'`
  (`SAT.track('station.open', { source: 'badges' })`; `SA.station.openSource()` says which board opened the card). The model is
  `SA.render.createStationBoard(THREE, { id })` (now Insignias only): "Insignias" ("Badges" with English on) and medal doodles.
  The pure `SA.badgesBoard.rows()` (`badges-board.js`) maps `SA.badges.progress()` to `{ id, icon, name, have, need, earned, text }` (`text` =
  `n/m` or ✅); `ui/badges-board-view.js` draws icon + name + text rows into the same station `body` and shows only for source `'badges'`
  (the missions view hides itself for that source). **Card polish (AS-0240, slice 2):** rows also carry `es`, `goal`, `say`, `fraction`
  (0..1), `state` (`earned` | `progress` | `locked`) and `locked`; `SA.badgesBoard.goal(rule)` builds the short Spanish goal ('Rescata 5
  conejos', 'Quita 1 espina', digits + an agreeing noun, never over ~6 words). The view adds a progress bar per row, ✅ when earned,
  grey for not-started rows, a scrolling list (title + rows only), and a tap says `row.say` = name + goal via `SA.audio.say`.
  **Misiones board (AS-0197):** `ui/missions-board-view.js` renders into that `body` (re-rendered on every open) from the pure
  `SA.missionsBoard` (`missions-board.js`: `cards()` maps `SA.missions.list()` to rows). **One clean list (AS-0445, replaces the tile
  grid):** one row per mission in order with number, icon and title: done = green ✓ + "Otra vez ↻" (restart; `restartPlan()` says
  'confirm' when ANOTHER mission runs, then the board asks "¿Cambiar de misión?" with ✕ / ✔️ Sí before switching), running =
  highlighted row with "En curso" + Continuar / Abandonar inline, next = "Empezar" (scientist intro, then ¡Vamos!; 🌙 while it waits
  for night), locked = dimmed 🔒 with no title. `layout()` returns the one-column width and a ≥64px row height; the list scrolls inside
  the station card (never outside the board). Every row speaks via `SA.audio.say`.
  **Every prompt needs at most one press; one short line per prompt (AS-0220).** No "Siguiente" steps anywhere. The mission start is
  ONE card (replaced by the board's own ¡Vamos! card, AS-0714; the per-mission `intro` data, `begin/view` and their keys/clips were deleted in AS-0718). The finish cheer is one strip with no button. Step lines stay one short object `{ es, key, icon, en? }` (≤ 4 words). New prompts must follow this rule.
  **Scientist on the board (AS-0198, simplified by AS-0220):** tapping the glowing next card no longer starts it: the scientist
  shows the start card above (a done card still replays at once). The talk replaces the grid inside the same station
  card (never a second overlay). `SA.missionsDialogue` (`missions-dialogue.js`, pure): `begin/view` are gone (AS-0718);
  `celebration()` / `markSeen()` give the one-time cheer (fanfare + "¡Lo lograste! ¡Nueva misión!") the first station visit after a
  mission is finished, pointing 👇 at the unlocked card; "seen" is `missions.celebrated: [id]` in the save, so replays never re-cheer.
  **No startup greeting (AS-0715, slice 3/4 of AS-0699; replaces the AS-0213 greeting card and the AS-0202 first-run intro):** nothing is shown or
  spoken by a dialog when the game starts, on a new game or on load: the kid starts in front of the station beside the scientist (her post is
  `SA.station.layout().scientist`, 1.7 m from the spawn, outside the front wall). `SA.greeting`, `ui/greeting-view.js` and their tests are gone.
  A small bobbing yellow "!" over her head (`render/scientist-cue.js`, rule `SA.missionCue.scientistMark()`) shows only while a mission waits (no mission
  running, one left to start, list closed); no text. First-play guidance (`SA.guide`) speaks `phrase:hablacientifica` ("Habla con la científica", AS-0719, clipless until the next hand Piper render) once and points at the scientist (`SA.missionCue.target()`).
  `SA.scientistTalk` was retired in AS-0717 (its vocab keys and clips stay; the step-kind line table lives in `test/helpers/step-lines.js`). Old text: the long intro that started Mission 1 by itself is retired (`SA.introDialogue`, `intro-view.js`, `data/intro.js` are gone).
  No mission starts by itself: missions are chosen at the board. A fresh save still has la cámara (the starting kit). `introSeen` in
  the save is retired: new saves do not get it, existing saves keep it untouched (nothing reads it; no version bump).
  **Hook for the board (AS-0142):** `SA.missionsBoard.pointAndStartFirst()` opens the station, points at the next card
  (mission 1 on a fresh save) and runs its intro; returns `{ ok, id }` or `{ ok:false, reason:'busy'|'none'|'no-board' }`.
  **Using the scientist (AS-0204, slice 3/3 of AS-0142):** E / Enter (she is a target in `SA.spaceUse`'s `npcs` list, kind `'npc'`,
  `SA.npc.useTarget()`) or a tap on her invisible pick volume (`userData.scientist`, `render/scientist-tap.js`) calls `SA.npc.talk(source)`.
  **The scientist IS the mission board (AS-0699 slice 1, AS-0713):** `ui/scientist-view.js` no longer has a talk/reminder card. Talking to her calls
  `SA.station.open('scientist')`, which opens the existing mission list (`ui/missions-board-view.js`, rows from `SA.missionsBoard.cards`), plays a pop and
  says `phrase:eligeunamision` ("Elige una misión", AS-0719, clipless), and tracks `mission.list.open { from: 'scientist' }`. She never starts a mission herself (the list does). The station board
  still works for now; a later slice removes it. The startup greeting is already gone (AS-0715).
  **The mission modal is one simple list (AS-0714, slice 2/4):** one card per mission (number, state glyph, icon, short title). The ONLY close control
  is the station card's corner ✕ (plus Escape and a tap outside); no scientist emoji, no 🔊 button, no intro/talk card. Tapping or focusing a card speaks
  its title (vocab key); the next card's button is `¡Vamos!` (`SA.missionsBoard.VAMOS`) and starts the mission in one tap; done = `Otra vez ↻` (a
  "✋ No / ✔️ Sí" question if another mission runs), active = `Continuar` / `↩️ Abandonar`, locked = 🔒. `SA.missionsDialogue` now only feeds the celebration.
- **Climb anything too steep to walk (AS-0163 to AS-0165).** Trees, mountain peaks and the station all climb the same way:
  face it -> outline -> E/Enter, or push forward 0.6 s. Tops are flat enough to stand and turn (peaks: a 2-3 unit summit);
  walk or jump off the edge to drop down safely. Climb targets are data; anything new that is too steep joins them.
  Built (AS-0192): `SA.climb` takes plain target data `{ kind: 'tree'|'peak'|'building', x, z, radius | footprint {w,d}, topY,
  top: { shape: 'circle'|'rect', size } }` (range is to the base edge; `SA.climb.fromTree` adapts trees, so tree callers are
  unchanged). On top the climb mode is `'canopy'` for trees and `'top'` for the rest (`SA.climb.onTop(state)` covers both); you
  walk the flat top at `topY`. Walking off the edge is a short no-damage fall arc (`climb.mode 'down'`, `fall: true`) to dry
  in-bounds ground (else the spot you climbed from); the landing frame carries `state.land` (`SA.climb.landed(state)`) to track.
  Built (AS-0193): the six grey peaks are data in `game/peaks.js` (`SA.peaks.LIST` rows `{ id, x, z, height }`). `SA.map.groundHeight`
  raises each into a cone mound with an exactly flat summit of radius 1.4 at `topY` (`SA.map.baseHeight` is the terrain without them);
  `SA.peaks.targets()` gives the `kind: 'peak'` climb targets and decor draws a flat-topped grey cone over each mound (solid 'pico').
  scene.js builds ONE `climbables` list (trees + peaks) for the camera rig (E/C/auto-climb), the Space chooser/outline and the ring;
  the rig tracks the walk-off landing as `SAT.track('climb.land', { kind, y })`. New steep things: add a data row, no engine branch.
  **Stay on the surface (AS-0214):** the terrain mound IS the drawn 8-sided cone (`SA.peaks.moundY` / `surfaceY`, PAD wider than the old
  straight mound; the renderer draws it 0.02 wider again so nothing z-fights). Every climb animation frame (up, down button, walk-off fall,
  landing-assist hop) and every walking frame is lifted to `moundY` (`aboveRock` in `game/climb.js`), a peak's climb slides along its side
  over the whole climb, and the chase camera's height is lifted by `SA.peaks.cameraY` so it and its sight line never pass through a peak.
  Built (AS-0194): `SA.station.climbTarget()` is the `kind: 'building'` target (wall footprint, flat rect roof at topY) and joins
  `climbables` (trees + peaks + station). The Space chooser measures reach with `SA.climb.edgeDistance` for every kind, and the
  outline finds a target's node by `userData.climbId === target.id` (peaks, station), so no kind-specific branches remain.
  Built (AS-0165): the station doorway never climbs. Target data may carry `noClimb: [{x0,x1,z0,z1}]` ground zones (the station: the doorway
  strip and the room inside); `SA.climb.edgeDistance` is Infinity there, so nearest/start/auto-climb/the Space chooser skip it. The chooser
  scores a rect-footprint target by its nearest wall point (`SA.climb.focusPoint`), so a wall beside the door is a climb and the door is
  still the Use target when you face it. `top.solids [[x, z, r]]` keeps the dish and antenna solid on the roof (walked with SA.player.step).
  Jumping on any top works as on the ground (lift on top of topY); jumping past the edge is the normal walk-off fall.
  Treetop hopping (AS-0166): treetops are flat standable tops (decor draws a flat leafy pad at canopy height), and a landing
  assist lands you on the tree you jump roughly toward (~7 units, ~40 degrees). Be generous: kids should chain tree to tree easily.
  Built: `SA.climb.landAssist(state, targets, lift)` (`game/climb-assist.js`, pure; `ASSIST_RANGE` 7, 40 degrees, top at most
  0.6 above y + lift, so a hop (1.2) or double jump (2.4) never pulls you up a much taller tree). `SA.climb.step(state, input, dt,
  obstacles, targets)` calls it when you leave a top (jump or plain walk-off; `input.lift` is the hop lift): a 0.5-0.9 s hop (climb mode
  `'down'` with `assist: true`) that ends standing ON the new top with the usual `land` frame. No target = the safe fall. The rig passes
  the climbables list; targets are generic, so peaks and the station roof can be hop targets too.
- **The world reacts to bumping (AS-0156, AS-0157).** A cactus pricks: bounce back with "¡Ay! ¡Pica!" (never a penalty).
  Built (`SA.prick`, pure): decor data `prick: true` marks a prickly solid; touching it knocks the player ~1.5 units straight
  away over ~0.25 s (eased, little hop, red flash), shortened so it never ends in or crosses another solid or leaves the map; the
  `ouch` SFX + `phrase:ay` play at most once per 2 s. The camera rig runs it after the walking step.
  Keep pushing forward into a tree for 0.6 s and you climb it (a filling ring shows it coming); C/E still climb instantly.
  Built (AS-0157): `SA.climb.autoStep(timer, before, after, input, trees, dtMs)` (pure; `AUTO_CLIMB_MS` = 600) runs after the walking
  step in `camera-rig.js`; it needs forward held (keys or joystick), a climbable tree within ~2.2 units, facing within 45 degrees,
  and no real progress (blocked). Only the climb-target list is passed in, so cacti and rocks never trigger it. The ring is
  `render/auto-climb-ring.js` (fed by `rig.autoClimb()`). New climb targets (peaks, station) join by being in that list.
- **Movement has sound (AS-0118 to AS-0120).** Soft footsteps (quicker when running, splashy in water, leafy in a
  canopy), a hop and a landing thump, a splash entering water, a rustle while climbing. Short, quiet, never spammy; mute silences all.
  Footsteps are done (AS-0118): pure `SA.footsteps.step(state, {moving, running, air, climbing, surface}, dt)` -> `{state, event}`
  (0.45 s walking, 0.28 s running, none still / airborne / climbing); the camera rig only wires it to `SA.audio.sfx(name, volume, rate)`
  (`rate` = tiny pitch shift). Recipes `step`, `stepWet`, `stepLeaf` (gain <= 0.15). Landing/climb sounds reuse `sfx` the same way.
  Water and climbing are done (AS-0120): pure `SA.movesound.step(state, {water, air, climbing, canopy}, dt)` -> `{state, events}`
  (`game/movement-sounds.js`): one `splash` (volume 0.5) on the dry-to-water edge, at most once per 1 s (a hop landing in water is
  `SA.footsteps.landSound`'s, so no double); `rustle` every 0.35 s while the climb up/down animation runs; one `leafPop` on arriving in the canopy.
  Wading (AS-0303): the surface comes from the pure `SA.footsteps.surfaceAt(player)` (river, pond AND `SA.forestStreams.inWater`, which are
  not `SA.map.isWater`) and feeds steps, the landing and the entry splash alike. Every wet footstep calls `hooks.wade(x, y, z)`, which
  `render/scene.js` wires to `SA.render.createWadeRipple` (`game/render/wade-ripple.js`: one fading ring plus a few droplets at the feet).
  Fall and hop sounds (AS-0257): `SA.movesound.climbEvents(before, after)` -> a `leap` (whoosh + boing) on the first frame of the
  assist hop between tops, and a `land` thump on the `SA.climb.landed` frame (fall to the ground or hop onto a top); the rig plays them and tracks `climb.land`.
- **Uncluttered screen, nothing overlaps (AS-0147 to AS-0149).** All HUD positions come from one pure layout (SA.hud),
  tested for overlaps at phone to desktop sizes. The mission is a small pill (tap = replay), not a banner: audio carries
  instructions. Few icons: pill, stars and hotbar; touch controls only on touch. When in doubt, remove an icon.
  `game/hud.js` (AS-0150) is that layout: `SA.hud.layout({width,height}, visibleIds)` returns a rect for every HUD id from named zones
  (topLeft, topRight, transient strip, bottomCenter/Left/Right, floating); sizes live in its data table (regular and compact for
  phones and for screens under 560 px high, AS-0252; the hotbar slot edge comes from `SA.hud.slotSize`, 56 px at 600 wide; AS-0475: under ~484 px wide 9 slots cannot be 44 px in one row, so the hotbar rect is two rows tall (`SA.hud.hotbarRows`, 5 + 4 slots of 48 px) and the transient strip/step card stop short of the lifted touch buttons). New HUD elements add an id and size there, never a fixed CSS offset. AS-0148: the `prompt` rect is a small pill at top-left
  (height <= 6% of the viewport, width <= 45%, capped at 480 px; sized in `hud.js`, not the SIZES table). Tapping the pill replays the
  audio; it holds only the clue icon + short phrase (plus a plain 📷 badge when a photo is due): no replay, hint or camera buttons
  (the hint still reveals itself after 20 s; la cámara is in the hotbar). `game/ui/prompt.js` is migrated (pill, stars
  under it, toast, snapshot card, feed tray; re-laid out on resize). AS-0151 migrated the rest of `game/ui/` through
  `game/ui/hud-place.js` (`SA.hudPlace.register(id, el, {reserve, onPlace})`, `refresh()` after a show/hide, re-run on resize):
  there is NO 🎒 menu, ⚙️ settings drawer or 🔊 mute button (AS-0438, slice 1/3 of AS-0379): the top-right column holds only the snapshot card;
  the `menu`, `audioUi`, `settings`, `sandbox` and `album` HUD ids are gone. The M key still toggles mute silently (`SA.audioUI`, no icon).
  **Text never overflows its white box (AS-0401).** The transient boxes (`reachCue`, `pickingChip`, `pickupsToast`, `hotbarChip`, `toast`) keep
  their `SA.hud` rect; the TEXT adapts: `SA.textFit.place(el, rect, spec)` (pure maths in `game/text-fit.js`, generous width estimate) picks the
  largest font at which the icon + phrase (+ English line) fit on one line, else wraps to two. A new short-text box must call it from its
  `onPlace`, and `test/text-fit.test.js` must list it with its longest vocab phrase at phone, tablet and 1920x1080 sizes.
  The mission/clue pill (`prompt`) and the step pills (`stepTop`, `stepCentre`) are one DOM bar sized the same way (AS-0474, `fitBar` in
  `game/ui/prompt.js`; icon and camera badge are em of the bar's font so the centre-to-top glide still scales them; `spec.extraEm` counts them).
  Settings state (`SA.settings`: english, difficulty, quality, muted) stays as pure logic with safe defaults; the album opens from code
  (`SA.albumView.open()` opens the one the game created); habitat building is hotbar items. Useful bits return as station posters.
  **"Mis fotos 📷" poster (AS-0439, slice 2 of AS-0379):** hangs on `SA.station.fotosSpot()` (the first free poster spot); `SA.station.fotosTarget()`
  (`source: 'fotos'`, in `boardTargets()`) is a Use target like the other boards (E / Enter / tap when close) and `scene.js openAlbum()` opens the album (no station card).
  `render/station-poster.js` builds the paper, "MIS FOTOS" block letters, a box-built camera and three picture frames; the pure `SA.photoPoster`
  (`photo-poster.js`: `latest`, `model`, `load`, `inside`, `watcher`) picks the newest 3 pictures (empty state = grey frames) and the poster reloads them
  from IndexedDB each time the kid walks back into the room (not in real time). Other posters follow the same pattern: a spot, a `board` target with a `source`, a pure model.
  **Poster layout (AS-0520, slice 3 of AS-0517):** `game/poster-layout.js` (`SA.posterLayout`, pure, loaded before `render/block-text.js`) sizes a poster sheet to
  its content: `compute(spec)` / `forPoster('fotos' | 'vistos', english)` return the sheet W/H and a separate box per part (title, icon, preview cells, count) in
  stacked bands with a margin, sized for the wider of the Spanish and English titles so toggling English never resizes the sheet. New posters should describe
  their content there and place meshes from the returned boxes (no fixed W/H constants). Mis fotos and Animales vistos are ~1.6-2x the old 1.5 x 1.1 m; the
  first two `posterSpots()` are therefore "big" (2.6 x 2.3 m, pitch 2.9) and the rest stay 1.5 x 1.1. Every spot keeps its bottom edge 0.85 m above the floor and
  the poster hangs with its bottom on it. Animales vistos now has an English title too ("Seen animals") and its "N / total" count is its own small canvas.
  **Every other station wall item uses it too (AS-0521, slice 4 of AS-0517):** `SA.posterLayout.specs` also holds `misiones` (two title lines via `lines`, then a doodle band),
  `insignias`, `fotosBoard` (title between two page arrows = `side` boxes, then the 4 x 2 card grid; `SA.photoBoard.slots()/arrows()` read it), `amigos` and `grownup`;
  `linesFor(name, english)` gives the title lines and `parts.anchors` where each goes. Each board/poster is ~1.5x its old size with its BOTTOM edge unchanged (Use from the floor):
  missions 4.8 x 2.9, Insignias 2.4 x 2.2, photo board 5.4 x 3.4, Mis amigos and Para grandes 2.4 x 1.8 (pitch 2.5; the two big spots keep 2.6 x 2.3, pitch 2.7), wardrobe 2.4 x 0.9 x 3.0.
  Each spec's `host` is the panel or spot it must fit (test/poster-layout.test.js checks every poster in both languages). The photo board now fills most of the west wall, so
  `amigos` takes the last poster slot of any wall when the west wall has none. There is no separate bed sign on the station (nothing to lay out).
  **"Animales vistos 🐾" poster (AS-0440, slice 3 of AS-0379):** hangs on `SA.station.vistosSpot()` (the second free poster spot); `SA.station.vistosTarget()`
  (`source: 'vistos'`) is a Use target and `scene.js openSeen()` opens `SA.seenView` (`ui/seen-view.js`, a full-screen list like the album, no station card).
  The pure `SA.seenAnimals` (`seen-animals.js`) derives the seen set from existing save data only (album, photos, proofs, rescues incl. the census mission's
  animals; no new tracking) and gives `model()`: seen animals first (icon + Spanish name with article), then unseen as silhouettes (no name), and `count` 'N / total'
  (easter eggs show once seen but are not counted). `render/station-vistos.js` draws up to 8 of them on a canvas texture beside a box-built paw and block letters, redrawn on coming back into the station.
  **"Para grandes 🔒" poster (AS-0441):** the grown-up controls that the removed 🎒/⚙️ menus used to hold. It hangs on `SA.station.grownupSpot()` (the third poster spot);
  `SA.station.grownupTarget()` (`source: 'grownup'`) is a Use target and `scene.js openGrownup()` opens `SA.grownupView` (`ui/grownup-view.js`). The page first shows only a big
  hold button: the panel (feedback → `SA.settings.sendFeedback`, difficulty pin → `setDifficulty`, graphics → `setQuality`, "Borrar progreso" with a confirm → `resetProgress`
  then a page reload) appears after a ~2 s press-and-hold (pointer, touch or held Enter/Space); letting go early starts over, and closing locks it again. The pure timing is
  `SA.grownupGate` (`grownup-gate.js`: time passed in, `press/release/progress/update`, plus the icon+Spanish choice lists). Kids never see this panel by accident; keep new grown-up settings here.
  Touch controls only on touch (AS-0196, `game/touch.js`, pure): `SA.touch.get(win)` is true on `(pointer: coarse)` or after the
  first touch/pen pointerdown (a mouse never counts). The joystick and jump button show only then; the climb and use
  buttons also need to be able to act (`SA.touch.visible(touch, canAct)`: something climbable in reach / a usable target). E, C and
  Space never depend on the buttons. With mouse and keyboard only pill, stars and hotbar are visible. Hotbar and name chip, joystick, orbit pad, use/jump/climb sit in their zones, the sandbox
  prop tray uses the `feedTray` slot and its messages the `toast` slot, and the roaming hint arrow is nudged clear of every rect
  (`SA.hud.nudge`). A test greps `game/ui/*.js` for numeric top/left/right/bottom on `position:fixed` elements: add a new HUD
  element as an id + size in `hud.js` and register it, never a CSS offset.
- **Care text never covers the animal (AS-0703).** While a care task is on, `game/render/care-avoid.js` projects the helped animal's drawn body to
  the screen every frame and gives the box to `SA.hudAvoid` (`game/hud-avoid.js`, pure). `SA.hud.layout` then moves the task card (`prompt`),
  `stepTop`, `toast` and the part pill (`pickingChip`, "🐾 las patas") the shortest way clear of that box, of each other and of the hotbar, stars and
  snapshot (touch controls too when there is room; on a cramped phone the animal and the essentials win). No box (no task) = the layout is unchanged;
  moves under 24 px are ignored so the HUD does not jitter. AS-0706: on a small portrait phone (< 420 px wide) a box that must move is first narrowed to 168 px (`compactVariant`; `SA.textFit` shrinks or wraps the text) so it fits beside the joystick; desktop/tablet/landscape keep their widths. `prompt.js` and `hud-place.js` re-place on `SA.hudAvoid.onChange`. Test: `test/hud-avoid.test.js`.
- **One care message at a time (AS-0710, slice 1 of AS-0696).** `SA.careHudSlot` (`game/care-hud-slot.js`, pure) owns ONE slot while a care task is on (`care-flow` calls
  `begin()`/`end()`); the priority rule lives only there: instruction (tool hint, part word, nudge) > title (the task card, incl. the need-help bubble) > toast.
  A newer message of the same priority replaces the older; a lower one waits and is dropped when its ttl passes. Renderers show only while `slot.shows(channel)`:
  the card (`ui/prompt.js` pill + `render/need-help-bubble.js`), the part pill (`render/picking.js`) and the toast (`view.toast` = lowest, `view.instruct` = instruction).
  Outside a care task the slot is off and nothing changes. Test: `test/care-hud-slot.test.js`.
  AS-0712: every other HUD piece asks the slot too: `slot.offer(channel, text, ttl)` (channels `pickups`, `reach`, `hotbar`) is true outside a task and, during one, only when
  nothing else is up (so never beside the card): the pickups toast (`render/pickups.js`), the "¡Acércate!" / sleeping cue (`render/reach-cue.js`) and the hotbar item chip
  (`ui/hotbar-view.js`, e.g. the auto-equip of las pinzas) stay hidden (a pickup is still collected and spoken); one already up when a task begins steps aside. The encounter's
  how-to-help line is a care-flow instruction. The progress cheer ("¡Bien! ¡Otra vez!") is an `instruction` in the slot shown as the card's line (`care-flow.instruct`);
  `view.cheer` (the old pill text swap) is no longer called. New HUD pieces that can appear mid-task must call `offer`. Test: `test/care-hud-extras.test.js`.
- **One merged care card (AS-0711, slice 2 of AS-0696).** During a care task everything readable is ONE fully opaque card (`SA.careCard` model `game/care-card.js`,
  drawn by `game/ui/care-card-view.js`): tool icon + short line + 🔊 on row 1; the part word ("🐾 las patas") and, for multi-tap tasks, ONE wide horizontal progress bar
  (AS-0694: a rounded track >= 60% of the card, the task's `goalIcon` (game/data/care.js; a feed task's food) at its full end; each right tap fills 1/rubs with a ~260 ms eased fill,
  a sparkle at the fill edge and a pop one step higher in pitch; the last step fills, turns green and flashes ~650 ms before the card goes; wrong taps never move it;
  one-tap tasks show no bar; prefers-reduced-motion = instant fills, no flash; the help bubble no longer draws dots) on row 2. Hints (`Usa las pinzas`, the thorn nudge, cheers) and a tapped part's word replace the line/part inside the card for ~1.8 s (`care-flow.instruct`, `picking.showChip`);
  there is no floating part pill, tool toast or need-help bubble over the animal any more (only the in-world part marker stays). The card has a fixed HUD rect `careCard`
  (`SA.hud`, step zone: top centre, the stepTop row on a phone, 1.5 pills tall); `SA.hudAvoid` moves it to the bottom centre above the hotbar only when the animal is up
  there. Tap = Replay. Test: `test/care-card.test.js`.
- **Messages always win (AS-0121).** No HUD element may cover a message, animal name or part label. The equipped-item
  name chip only flashes for ~1.5 s on equip and hides while a message shows; the highlighted hotbar slot is the lasting cue.
- **No modes: keys always move the player.** Arrow keys/WASD only ever walk the player; nothing (finding an animal,
  care, menus) switches the keyboard to controlling something else, and there is never an "Escape to unlock". The
  mouse or a tap clicks on things (body parts, items); E/Enter uses the equipped item, Space jumps.
- **Hold Shift to run (AS-0094).** Shift (either side) is a held modifier, never a mode: while it is down, moving forward
  uses `SA.player.RUN_SPEED` (10, 2.5x `SPEED`; AS-0110) via `input.run`; backing up stays at `BACK_SPEED`. `SA.player.step`
  sub-steps each move to at most `RADIUS` long so running (or a slow frame) never tunnels through thin obstacles. The touch joystick
  runs when pushed forward to its outer edge (`SA.joystick.RUN_AT`). Bounds, soft collisions, water and reach apply
  unchanged; the avatar's stride plays faster (`rig.getPlayer().running`). Shift triggers nothing else.
- **Keys for a 7-year-old (AS-0111, AS-0112). Space twice = double jump (AS-0126).** Arrows/WASD walk, Shift runs (about 2.5x, AS-0110), **Space jumps**,
  **E or Enter uses** the equipped item on the outlined target (climb, pick up, care, photo), 1-9 picks a hotbar item,
  click/tap on the outline also uses it. Wherever the notes below say "Space" for using/acting, read E/Enter.
  Implemented (AS-0111): `SA.spaceUse.isUseKey(e)` (game/space-use.js) is the one key map (E/e/Enter/KeyE; modified keys,
  Space and focused buttons/inputs never). Space does nothing there, so jump (AS-0112) can own it. The camera takes no
  input (one constant view). There is no keyboard hint on screen; touch keeps the big use button.
- **Space hops (AS-0113, slice 1 of AS-0112).** `SA.jump` (game/jump.js, pure) is a vertical `lift` on top of walking: about 1.2 units
  high, 0.6 s in the air, simple gravity. It never touches x/z, so a jump while walking or running keeps its momentum and trees and
  rocks still block in the air. It is **not a climb**: `lift` is kept apart from the player's standing `y` (which `SA.reach` and the
  chase camera use), so a hop never reaches canopy animals; the avatar is drawn at `y + lift` and lands exactly back on the terrain.
  One hop per press: a held Space does not chain (the rig re-arms only on a fresh, non-repeat keydown or after release); no hopping up
  a tree *during the climb up/down animation*; standing in the canopy (`climb.mode === 'canopy'`, AS-0115) you can hop on top of the tree
  too: the lift sits on the canopy standing `y`, lands back on it, never drops you off, and starting a climb down ends the hop. The rig reads Space (also Shift+Space; not on a focused button/input) and exposes `getPlayer().lift`; takeoff plays
  `SA.audio.sfx('hop')`; the avatar squashes/stretches.
  **Double jump (AS-0126):** `SA.jump` state has `jumps` (0..`MAX_JUMPS` = 2). A fresh press (released since the last takeoff, the same armed
  rule) while airborne with `jumps < 2` resets `vy` to a full takeoff speed from the current height and emits `event: 'double'` (rig plays
  `SA.audio.sfx('hop2')`, the same boing an octave higher). A third press does nothing until landing; landing and `cancel` reset `jumps`;
  `allowed=false` blocks both; holding Space never chains. Still only a `lift`, never a climb for reach.
  **Touch jump button (AS-0114):** `game/ui/jump-button.js` is a round icon-only ⬆️ button (84 px, above the use button; appears at the first
  touch like the joystick) that calls `rig.jump()`, a fresh Space press with the same rule (one tap hops, a second tap in the air double
  jumps, no buffering once both are used, none during the climb animation).
  **Low solids (AS-0176):** an obstacle tuple may carry a 4th number `[x, z, r, h]` (data `height` on decor/props x the placed scale:
  rocks only). `SA.player.step` ignores it while `input.lift + CLEAR_MARGIN (0.1) >= h`, so one hop clears a normal rock and the
  biggest (about scale > 1.6) need the double jump. `SA.player.floorAt` gives the top under the avatar and `SA.jump.step(..., floor)`
  lands/stands on it (and falls when you walk off), so a jump never ends inside a rock. No height (trees, cacti, peaks, ponds, animals) = always blocks.
- **Walk on any hard ground (AS-0109).** Only solid obstacles and the map edge block the player. Water and dips never
  do: the player wades in and may go under the surface for a moment, the camera stays above it. This overrides the
  water soft-wall / nearestDry notes below; animals still avoid water.
- **Soft things don't block.** The player walks through flowers, grass and small animals; only trees, rocks, ponds and
  big animals block. You never start stuck or have to wait for an animal to move. Built (AS-0105): the spawn is fixed
  (`SA.player` SPAWN) with a clear radius `SA.player.SPAWN_CLEAR` (5): seeded decor skips it, `animal-plan` placements
  stay SPAWN_CLEAR + 1 away, wanderers get `SA.player.spawnZone()` as an avoid point, and `SA.player.step` lets a player
  who overlaps obstacles (wedged between trees and an animal) walk or slide out instead of being pinned.
  Built (AS-0106): the player walks through flowers and small animals, never through trees, rocks or big animals.
  Blocking is data: decor in `game/data/decor.js` (`solid`, `radius`; builders tag meshes `userData.decor`), placed props
  carry `solid` (flores false), animals use `SA.animals.BLOCK_RADIUS` by size trait (pequeño 0). `SA.blocking`
  (game/blocking.js, pure) builds the obstacle list; wanderers still keep clear of every decor item and prop.
  New decor or props must declare `solid`; untagged decor blocks by default.
- **Everything sits on the terrain (AS-0091).** `SA.map.groundHeight(x, z)` is the one height source. The player's `y` follows
  it every frame through `SA.map.followHeight` (eased, bounded lag; used by `SA.climb.step`), animals (`render/ambient.js`),
  pickups, decor and props all read it, and the chase camera is lifted by `SA.map.cameraHeight` so it never dips into hills.
  New things placed in the world must take their `y` from `groundHeight`, never a constant.
- **The sun casts soft shadows (AS-0292).** `render/sun-shadow.js` makes scene.js's one DirectionalLight a shadow caster: a single
  2048 PCFSoft map whose ±32 window follows the player (texel-snapped, no per-frame allocation). Animals (re-marked when the herd
  group changes), the avatar, trees, rocks and peaks cast; the vertex-coloured ground receives. New world solids that should
  shadow must be under `decor`/`animals`, or be passed to `sunShadow.mark(node)`; flowers and invisible pick volumes never cast.
- **2-3 tree kinds per biome (AS-0296).** bosque pine/oak/birch, selva jungle/palm/kapok, desierto acacia/yucca (+ the prickly cactus, not a tree),
  montaña snowpine/fir. A tree is a decor data row with `kind` (game/data/decor.js: `roble`→`oak`, `ceiba`→`kapok`…); `kind` is its `SA.perch.KINDS`
  key (canopy height) and its builder in `game/render/trees.js`. **A new tree = a perch KINDS entry + a builder + a decor row (with `kind`) + a
  `SA.decorPlan.RULES` row**; the builder gives the group `userData.tree`/`userData.kind` and a flat canopy pad at the perch height, so climbing, perch,
  tree-tap, treetop tells and pickups work unchanged, and the solid decor radius keeps the trunk blocking. Plan entries carry `tint` (0..1, hashed from x,z so
  placement is unchanged) → one of 5 shared leaf materials per kind; the foliage group sways about the trunk top via `decor.userData.update(dt)`
  (preallocated list, no per-frame allocation).
- **Ground cover is soft, instanced and recycled around the player (AS-0294).** `SA.groundCoverPlan` (pure, seeded jittered grid per
  biome strip; tints from the biome data; keeps off water, spawn, station and peaks) plans grass tufts and tiny plants;
  `render/ground-cover.js` draws one `InstancedMesh` per biome/kind from a fixed pool refilled every metre walked (`select()`: full
  density near, thinning to a 30 m radius). Sway is a vertex-shader bend on one `uTime` uniform, no per-frame allocation. It is
  never added to obstacle/decor lists, so the player walks through it. More vegetation (bushes, ferns, tree kinds) should reuse this pattern.
- **Forest dirt paths (AS-0300).** `SA.forestPaths` (pure, seeded; `layout/paths/distance/onPath/strength`) routes 3 winding polylines through
  the dry parts of the bosque (A* over a 2 m grid, then corner-cut). `terrain-color.js` tints the ground a light tan by `strength()` (no extra
  mesh); `decor-plan.js` and `ground-cover-plan.js` skip anything on or beside a path. Paths are walkable ground, never obstacles. New scenery
  planners should call `SA.forestPaths.onPath(x, z, pad)` in their `usable()` check.
- **Forest streams (AS-0301).** `SA.forestStreams` (pure, seeded, `game/forest-streams.js`, loads after `forest-paths.js`) lays out 1-2 narrow
  streams: each starts at a dry source in the bosque, wiggles through a forest path at a `ford` (a row of stepping stones across the water, a few
  more stones along the stream) and ends in the middle of the river. The ground is NOT carved: `render/forest-streams.js` lays one merged water
  ribbon on the terrain (same `applyWaterWave` shader as the river) plus ONE `InstancedMesh` of stones, so `SA.map.isWater` stays river/pond only
  and the player wades freely (AS-0109). Stones are low solids `[x, z, r, h]` (`stoneSolids()`, added to `scene.js` obstacles): hop on and stand on top.
  Animals keep out: `wander.js`, `animal-plan.js`, `decor-plan.js` and `ground-cover-plan.js` call `SA.forestStreams.inWater(x, z, pad)`.
  New scenery planners should check it next to `SA.forestPaths.onPath`.
  **Wet banks and foam (AS-0304):** `terrain-color.js` darkens the ground by `SA.terrain.wetBank(SA.forestStreams.distance(x, z))` (full within 1 m of
  the centre line, smooth falloff to 0 at 3.2 m), and `render/forest-streams.js` adds one merged white foam strip mesh (`forest-stream-foam`) on both banks.
- **Fallen logs (AS-0302).** `SA.fallenLogs` (pure, seeded, `game/fallen-logs.js`, loads after `forest-streams.js`) lies 2 logs across each forest
  path (long enough to span the dirt strip) plus 2 off-path, on gentle dry ground clear of the spawn, station and streams. A log is a capsule
  (`ax,az -> bx,bz`, radius `r` 0.3-0.4) with a standing height `h` = 1.8 r (the top above the ground; a normal hop clears it). `solids()` turns
  each into overlapping `[x, z, r, h]` circles, the same low-solid shape as rocks and stream stones, so `scene.js`'s obstacles block walking, a jump
  (lift + margin >= h) passes over, and `SA.player.floorAt` lets you stand on top and walk along it at `h`. Pushing sideways into a log can slide
  you around its end, like a rock. Animals keep out: `wander.js` (`near(x, z, 0.6)`), `animal-plan.js`, `decor-plan.js`, `ground-cover-plan.js`.
  `render/fallen-logs.js` draws all trunks as ONE merged vertex-coloured mesh (tapered 7-sided cylinders tilted with the slope, light end caps).
- **Water moves and has edges (AS-0298).** The river and pond (`render/world.js`, geometry baked in world coordinates) move with a
  two-sine vertex-shader wave on one `uTime` uniform (`SA.render.applyWaterWave`; `world.userData.update(dt)` advances the clock, no
  allocation; constants in `SA.waterBanks.WAVE`, kept to a few cm so wading is unchanged). `SA.waterBanks` (pure, `game/water-banks-plan.js`)
  finds the real shore lines only on the water meshes (low ground elsewhere has no water) and seeds pebbles and reeds along them;
  `render/water-banks.js` draws a foam ribbon on the same wave plus one `InstancedMesh` each for pebbles and reeds. All soft, static.
  **Anything `SA.map.isWater` calls water is drawn (AS-0512):** other low natural spots (e.g. the basin north of the spawn) get a flat
  surface at `WATER_LEVEL` from `SA.waterPatches` (pure, `game/water-patches.js`: unit cells with a wet corner, not already under the
  river/pond), built as one extra mesh in `buildWorld`. New terrain that dips below `WATER_LEVEL` is covered automatically.
- **Water never blocks the player (AS-0109, replaces the AS-0077 soft wall).** `SA.player.step` has no shore/nearestDry
  rule any more: only obstacle circles and the map edge stop the player. `SA.player.heightAt(x, z)` is the feet-height
  helper; the avatar follows the floor (so it can sink under the surface) and `SA.map.cameraHeight` keeps the chase camera
  above `WATER_LEVEL`. A test sweeps the map and asserts open terrain never blocks forward movement. `SA.map.FORD` stays
  as a shallow crossing but is no longer required for reachability.
- **Being close matters.** Inspecting, caring and photographing need the player within reach. Too far gives a
  friendly "¡Acércate!", never a wrong answer. Rule: `SA.reach.canReach(player, animal, part?)` (game/reach.js, player
  `y` is its standing height so climbing raises reach); `render/picking.js` gates every pick and rub through it and
  fires `SA.reach.notifyFar` (bubble + hint-arrow nudge) instead of `SA.picking.emit`.
  Every click or tap gets gentle feedback (AS-0096): `SA.clickOutcome.decide` (game/click-outcome.js, pure) says pick / far /
  ripple / none. A click that picks nothing (ground, sky, the player's own avatar, which is never a pick volume) shows a
  small ripple (`render/click-fx.js`) and, if an animal is on screen but out of reach, the "¡Acércate!" cue.
- **Go vertical.** Birds, monkeys and toucans live in tree canopies, so you climb trees to reach them (and the fruit
  up there). Climbing down is always safe. Data: animal `perch: "tree"` (mono, tucán); `SA.perch` (game/perch.js, pure,
  seeded) picks canopy branch spots on the biome's trees and hops between them; they are out of reach from the ground
  (`SA.reach` compares heights) until the player climbs. Climbing: `SA.climb` (game/climb.js, pure, also
  `SA.player.climb`) steps a player state `{ x, z, heading, y, climb }`; icon-only 🧗/⬇️ button
  (`game/ui/climb-button.js`) plus Space/C when next to a tree (Space does nothing elsewhere, so it stays free for
  "use item"). On the canopy you walk freely; walking off the edge or the down button climbs down to dry ground, no fall.
  **Treetop tell (AS-0117):** so kids know to look up, a tree with a perched animal now and then rustles (small lean),
  the animal gives a soft `chirp` (`SA.audio.sfx('chirp', volume)`, quieter with distance) while the player is within
  `SA.treetopTell.NEAR` (16 m), and a round shadow sits on the ground under it. Pure seeded timing in
  `game/treetop-tell.js`; thin THREE layer in `game/render/treetop-tell.js`. No text, no per-frame allocation.
- **A rich, varied world (AS-0129 to AS-0140).** Map ~2x area. Detailed but light: varied ground colours, grass, bushes,
  several tree kinds, moving water, faceted rocks, soft shadows. Each biome has character (forest paths, streams and fallen
  logs to jump; desert dunes, arch, oasis; mountain trail, waterfall; jungle giant trees, vines, waterfall). Keep adding
  variety with discretion: fun, never cluttered, ~60 fps (instancing, auto quality).
  **Density on the 2x map (AS-0283):** strawberry pickups are 16 ground + 12 canopy per biome, dealt round-robin into the four
  quadrants of each strip and kept `SA.pickups.MIN_SPACING` (6 m) apart; encounters allow up to `MAX` 8 needy animals, refill after a
  15 s cooldown, and `SA.encounters.sync` gives the biome with the fewest needs the next one, so every biome gets some.
  Things to climb and cross (AS-0158 to AS-0160): river bridges, a rope bridge between mountain peaks, ladders up the
  station and lookout towers. Walkable surfaces and climb targets are generic data, so more can be added freely.
  Walkable decks (AS-0158): `SA.surfaces` (pure, `game/surfaces.js`) holds decks `{ x, z, dx, dz, halfLen, halfWid, y, ramp, railR }`:
  `SA.player.heightAt` returns the deck top over water, ramps ease the ends into the ground, rail circles (`surfaces.solids()`, no
  height, so a hop never clears them) are added to the player's obstacles in `scene.js`. Two seeded river bridges
  (`render/bridges.js`) plus every placed `puente` prop (`setPlaced`; the prop is no longer a solid blocker). A new walkable thing
  (rope bridge, tower deck) = one more deck record; use `SA.player.inWater` (not `SA.map.isWater`) for wading sounds.
  Rope bridge (AS-0159): `SA.ropeBridge` (pure, `game/rope-bridge.js`, mesh `render/rope-bridge.js`) joins the summits of `pico-n1` and `pico-n2`
  on the montaña as a fixed deck (`SA.surfaces.addFixed`, `rope: true`, a height `profile` from one summit height to the other). You climb a peak
  (the trail's lower legs pass close by), walk off the summit toward the other peak (`SA.climb` top mode hands over via `SA.surfaces.exitTo`) and
  cross. While you stand on a rope deck only its rails block (`SA.surfaces.ropeSolidsAt` replaces every ground obstacle in `scene.js`; they are NOT in
  `solids()`, so there is no wall on the ground below). A rope deck only counts for feet within `SA.surfaces.ROPE_REACH` (1.2 m) of its planks:
  `heightAt/onDeck/ropeSolidsAt(x, z, y)`, `player.heightAt(x, z, y)` and `confine` (uses `prev.y`) take the player's height, so walking on the ground
  UNDER the bridge neither lifts you onto it nor swaps in the rails (a call without y means the ground: animals walk beneath it too). `SA.surfaces.confine` (camera-rig, after each step) clamps you inside the rails of every railed deck: the rope bridge, the river bridges and placed puentes (AS-0312; rails run along the flat part only, the ramp ends stay open). The mesh sways
  and bobs a hair (more with you on it) and a soft `creak` SFX plays while you walk on it: visual/audio only, the surface never moves.
  Lookout towers (AS-0160): `SA.lookouts` (pure, `game/lookouts.js`, mesh `render/lookouts.js`): one seeded wooden tower in the forest and one in
  the desert, each with a ladder on one side. `SA.lookouts.targets()` are plain climb targets of kind `'ladder'` in the same `climbables` list as
  trees, peaks and the station; climb kinds are data in `SA.climb.KINDS` (`tree|peak|building|ladder`: mode on top, climb path, arrival spot), so the
  C / E / Space and 0.6 s push-to-climb flow is unchanged. Only the ladder side starts a climb (`noClimb` zones); `top.solids` is a gapless railing, so you
  cannot fall off; `solids()` are the legs on the ground. The station's own ladder was dropped: its walls are climbable (AS-0165).
  Rocks (AS-0299): `SA.rocks` (pure, `game/rocks.js`) gives a seeded spec per rock (boulder / flat / stack / jagged, trim, yaw, tilt, a
  per-biome colour: red-orange desert, grey mountain, mossy bosque/selva); `game/render/rocks.js` builds shared flat-shaded geometry.
  Every kind is normalised to about the data `height` of `roca`/`rocaarena`, and each rock is a Group at the placed scale, so collision and shadows work as before.
- **Animals keep an arm's length apart (AS-0153).** Never bunched: at least ~1.5 units of gap between any two animals'
  bodies at all times (hard rule, not a soft preference), so tapping one never hits another. Implemented for wandering
  ground animals by `SA.spacing` (GAP, `bodyRadius` from the size trait) and checked on every step in `SA.wander`
  (`others` = `[[x, z, r], ...]`, `bodyRadius`); overlapping spawns are pushed apart in ~1 s. Placement (AS-0162): `SA.animalPlan.placements` spawns every animal
  (herds included) over its whole biome strip with the gap AND non-overlapping pick volumes (`pickRadius`); tree
  perchers (`SA.perch.create` `others`/`bodyRadius`, `claims()`) only sit on or hop to spots that are free by the same gap.
  Herds are spawned (AS-0255, slice 2 of AS-0130): `buildAnimals` builds one group per `herdPlacements` row through the same
  builder (shared geometry/materials); the group `name` is the `instanceId` ('conejo#2') and group + part + pick meshes carry
  `userData { animalId, instanceId }`. `SA.render.instances` (`of`, `byId`, `get`, `tapped`, `setNear`) finds a group: an
  instanceId is exact, a species id means the instance tapped last (8 s), else the one nearest the player, else the first. Never
  call `getObjectByName(animalId)` on the animals group. Hits carry `instanceId`, so reactions play on the tapped instance, while
  picks/`part.tap` still report `animalId`. `SA.render.createAmbient` keys its wander rigs by instanceId (each from its own home
  and radius); its controls (hold/pin/setCue...) accept either key. AS-0256 (slice 3): photos, album, clue answers and missions
  count by `animalId` (any instance is the species); hints use `instances.nearest(animals, answerIds)` (nearest instance of any
  fitting species); the easter-egg reveal shows every instance. Herd placement (AS-0254): the animal data field `herd` (1-5, default 1; regular
  species declare 3-5) and `SA.animalPlan.herdPlacements(animals, opts)` give `{ instanceId: '<id>#<n>', animalId, x, z, y, rotY,
  radius }` per instance, each with its own home in a different sub-area (`subAreas`, 2 x 3) of the biome strip, same clearances.
  AS-0288: each instance draws from its own rng seeded by a hash of `<id>#<n>`, its first sub-area comes from a hash of the id,
  and species are placed in id order, so list order never moves a species (adding one only nudges a spot it would collide with).
- **Name the animals you rescue: 'Luna la rápida' (AS-0169).** After a rescue photo (`SA.missionFlow` calls `SA.names.rescued(animalId)`, main.js opens the
  card ~1.5 s later) a skippable '¿Cómo se llama?' card offers 3 spoken names, then 3 adjective cards (words that fit its traits first, plus fun extras).
  `SA.names` (game/names.js, pure; data in game/data/names.js: kinds `names`, `nameAdjectives`) `compose(name, adj, gender)` agrees article and ending with the
  ANIMAL's gender ('Coco el rápido'; invariant adjectives valiente/grande keep one form). The individual is its herd instance id ('conejo#2', stable across
  reloads; a story animal keeps its species id); `save.names = { id: { animalId, name, adj? } }` (optional, no version bump). `render/name-labels.js` floats the
  name over a named animal within ~9 units; a plain Use (no part, no camera) says '¡Hola, Luna la rápida!'; the album shows '💛 Mis amigos' chips. New name/adjective
  words are data rows, never code. Story missions' own photos do not offer the card yet (only the rescue loop does); they can call `SA.names.rescued(animalId)`.
- **Name labels stay small (AS-0569).** `SA.nameLabelFit(camDist, fovDeg, viewH, viewW) -> { scale, visible }` (`game/name-label-fit.js`, pure) sizes every
  pill each frame: at most 4% of the viewport height / 30% of its width, never bigger however close; hidden within 2.5 units of the camera.
  `render/name-labels.js` (given `camera` + `canvas`) also hides a label whose screen rect overlaps the avatar's screen box.
- **The following friend's pill shows only briefly (AS-0570).** `SA.friendLabelTimer.create({ now })` (`game/friend-label-timer.js`, pure, injectable
  clock): `sync(id, text)` (appear / rename) and `trigger()` (a pet or use: `SA.picking.onPick` on the friend's id or species) show it for 3 s, fading over
  the last 0.5 s; `watch(player, friendView)` keeps it shown while the player stands still (0.4 s) within 3 units facing it. Otherwise it is hidden while
  the friend heels. Only the friend's pill uses it; herd animals' proximity labels are unchanged.
- **Friend name + one-time pointer (AS-0386).** The friend's name ('Luna la rápida') floats over the friend itself (`render/name-labels.js` reads
  `SA.friend.current().text` / `view()` and `render/friend.js` `group.userData.top`; the herd twin gets no second label; an unnamed friend has none).
  Right after the 3rd rescue `SA.rescueLog.record` calls `SA.friend.offerOnce()`: the scientist SAYS `phrase:eligeamigo` once (~1.2 s later), only
  pointing at the Mis amigos board (no choice, no button). The save flag `friendOffered: true` (optional, no version bump) makes it once ever.
- **Animal friend (AS-0175).** After 3 rescues (`SA.rescueLog` rows, or 3 named animals) the scientist's talk/greeting adds one short line
  '¡Elige un amigo en el tablero!' (`SA.friend.POINT`, key `phrase:eligeamigo`, only while `SA.friend.pending()`; AS-0469: she has no
  choice role and her card never shows option buttons). `ui/friend-card.js` is now only the rename glue (`SA.friendCard.rename()` calls
  `SA.nameCard.offer(id, { exact, force, done })`); the old picture-card picker and the station's 'Mi amigo' row are gone. Only one friend: `save.friend = { id, animalId }` (optional; id = the named herd instance
  or the species id; the name stays in `save.names`). `SA.friend` (`game/friend.js`, pure) steps the friend with `SA.follow` and reports
  `view.mode` (`follow | sit | chase | sleep | celebrate | run | call`); `render/friend.js` draws it OUTSIDE the herd group (never picked or
  counted). It sits then chases a butterfly when you stop, sleeps with Zzz when idle and `SA.sleep.isAsleep`, hops when `SA.rescueLog.record`
  (default log) fires, and a hint (`SA.mission.hint`, wrapped in main.js) calls `SA.friend.hint({x, z})`: it runs up to 6 units toward the nearest
  answer animal, calls (species sound + '¡Por aquí!') and returns. Choosing and renaming live on the Mis amigos board.
  **Friend leads to compass targets (AS-0385):** `SA.friendLead` (`game/friend-lead.js`, pure; main.js calls `update(dt)` each frame) picks
  `SA.missionRuntime.target()` (the compass target), else `hintTarget()` while `SA.missionDirections.hint()` shows the faint pointer, and calls
  `SA.friend.hint(target)`: at once on a new target, then every 8 s while it stays; no target = normal following. Skipped when the friend is
  already leading or you are within 4 of the target. No animal or mission ids.
  **"Mis amigos" model (AS-0467, slice 1 of AS-0398):** `SA.friendsBoard` (`game/friends-board.js`, pure) gives `cards()` (one per rescued animal
  + a final 'Ninguno' card `{ id: 'none', none: true }`; `current: true` marks the choice) and `choose(cardId)`. 'Nobody' is saved as
  `save.friend = { none: true }` (no version bump; `SA.friend.chooseNone()` / `isNone()`; `current()` is null, `pending()` false, so the
  scientist stops offering). `SA.save.update` deep-merges, so choose/clear/chooseNone blank the other fields explicitly.
  **"Mis amigos 🐾" board (AS-0468, slice 2 of AS-0398):** hangs on the `'amigos'` anchor of `SA.station.spots()` (`render/station-amigos.js`, paper + paw +
  hearts + invisible pick volume). `SA.station.amigosTarget()` (`source: 'amigos'`) is a Use target like the posters: E / Enter / tap (`scene.js openAmigos()`)
  opens `SA.friendsBoardView` (`ui/friends-board-view.js`, a full-screen page, no station card): a big card per `SA.friendsBoard.cards()`, the current one ringed
  green with ✓; a tap calls `SA.friendsBoard.choose`; the current friend's card has ✏️, which closes the board and calls `SA.friendCard.rename()`.
  AS-0469 (slice 3) removed the scientist's offer button and the station row.
  Story-mission hints (`SA.missionRuntime.target()`) do not lead yet.
- **Small inventory (AS-0154, AS-0155).** Tools (cámara, cepillo, botella, pinzas; AS-0459: las pinzas (f, plural; AS-0461: no tweezers emoji exists and 🪡 is a needle, so the icon is the drawn token `icon:pinzas` from `game/icons.js`: `SA.icons.set(el, str)` renders it as inline SVG in the hotbar, chip, prompt, toasts and badge views, `SA.icons.draw(ctx, …)` paints it on the need-icon sprite; data keeps `icon` a string, and 🌵 stays only for real cacti and the desert badge) replaced la venda, `SA.save` carries an old `venda` over to `pinzas`, and the scraped-part `curar` task, action and bandage drawing are gone; AS-0455: la botella de agua (AS-0525: drawn `icon:botella`, no emoji) replaced la esponja, it gives water only, and there is no washing), la fresa as the only food, and rocks.
  No flor or hoja collectibles. Add items only when a mission needs them; fewer is better.
- **Lots of animals.** Several of each species (3-5) spread around each biome, and >= 5 species per biome. Any instance
  counts for its species.
- **Animals look like the real animal (AS-0127).** Low-poly but recognisable: real proportions and silhouette (neck, legs,
  head shape), parts attached with no floating gaps, no pale blobs. A kid should name it without the label.
- **Parts light up only while helping (AS-0128).** Outside a care/help task an animal is one whole target: no part glow,
  chip or speech. During a task on it, its parts glow, show their chip and say their names.
- **Every animal that fits counts (AS-0122).** A clue accepts ANY animal matching it (a duck and a turtle both swim; every
  grey animal is grey). Never a single hidden right answer. Built: `SA.clues.matches(clue, animal)` tests the clue's
  `match` facts (trait / length / count / biome / part); `round.answerIds` lists every animal in play that fits and
  `round.pick` is correct for any of them (the result names the picked one; `answerId` is just the one the hint shows).
  An animal may list `traits.alsoMoves` (turtle: `['nada']`) so it also fits other movement clues.
  **Census list (AS-0340, slice 1 of Mission 7 AS-0186):** `SA.census` (`game/census.js`, pure) builds the scientist's checklist
  ("tres animales grises, dos que nadan y uno que salta"): 2-3 entries `{ trait, value, n, es, icon }` over colour / movement / size
  / diet, only where at least n distinct non-story, non-egg species fit, from a seed or rng (`opts.avoid` rerolls a replay).
  `matches(animal, entry)`, `tick(state, animal)` (an animal ticks every unfinished entry it fits, once each) and `isDone(state)`.
  **Mission 7 census step (AS-0341, slice 2):** `censo` (n 7, unlocked by `aguila`) has one step `{ kind: 'census' }` (event `censused`).
  `SA.missionCensus` (`game/mission-census.js`) generates a list when the step starts (`sync()`, via the runtime's per-frame `update`;
  a replay's list differs from the last one), `photo(animalId)` (main.js wires la cámara picks) records the album photo and ticks:
  chime + the trait word spoken (`color:gris`, `movement:nada`), a gentle boing (no fit) or pop (already counted); the full list
  reports `censused`, which completes the mission, and logs `{ kind: 'census' }` for the sticker `censo-completo`. `view()` feeds the
  pill.
  **Census checklist in the pill (AS-0342, slice 3):** while the step runs, `SA.missionPill` (`game/mission-pill.js`) polls
  `SA.missionCensus.view()` and the pill shows one chip per entry in place of the step text: `🩶 0/3`, and `🩶 3/3 ✓` (green) when complete
  (`SA.missionPill.checklistRows` is the pure formatter; `view.showChecklist(rows, bounced)` in `game/ui/prompt.js` draws it, bouncing
  the chips whose count just went up). Icons and numbers only, no extra words.
  **Step prompt stage (AS-0422, slice 1 of AS-0375):** EVERY mission step first shows its line centred at medium size (`stepCentre`
  rect of `SA.hud.layout`, `pointer-events: none`) for 2.5 s, then glides (CSS transition) into the small top-centre pill (`stepTop`) for
  the rest of the step; the census chips ride the same pill. The timing is the pure `SA.missionStepStage` (`game/mission-step-stage.js`:
  `view({ startMs, nowMs, reducedMotion })` -> `{ state: 'centre'|'top', animate, remainingMs }`); `game/ui/step-pill-view.js` applies it to
  the one pill element, so only one prompt exists. `prefers-reduced-motion` gives no glide (appear, then swap). The free-roam prompt stays top-left.
  **Mission 8 core (AS-0346, slice 1 of AS-0187):** `ladrones` (n 8, unlocked by `censo`) declares `pantry: { tree, place, family, say? }`
  and has two generic steps: `goTo` the hidden hollow tree (`place: 'despensa'`) then `photo` of the mouse family (`target: 'despensa'`, a
  place, so a wild mouse photo never completes it). `SA.missionPantry` (`game/mission-pantry.js`, pure) places the tree in the bosque
  (dry, flat, 22+ from the station, clear of solids, opening faces the start) with mamá, papá and 3 babies inside (story animals
  `ratoncampo` / `ratoncito`, the baby is `babyParts` of the adult), speaks `thing:ratones` on arrival and `thing:familia` on the photo, and
  `snap()` (a tap on a mouse with la cámara, `game/render/mission-pantry.js`) completes the mission and logs `{ kind: 'pantry' }` for the
  sticker `despensa-secreta`. The tree is the prop row `arbolhueco` (`mission: true` = never in the sandbox tray; builder `hollowtree`
  in `game/render/hollow-tree.js`).
  **Mission 8 trail (AS-0347, slice 2):** a first step `{ kind: 'trail', trail: 'huellas' }` ("Sigue las huellas" 🐾; new step kind, event
  `trailed`) precedes the `goTo`. `pantry.trail: { id, say: { start } }` declares it; `SA.missionTrail` (`game/mission-trail.js`, pure) lays paw
  prints (`las huellas`, spoken with `seguir` after the step line) and strawberry crumbs from an empty basket beside the station door to the tree's
  doorstep, along a dry route from `SA.trailRoute` (`game/trail-route.js`: A* over dry cells, through the river's ford, round the station), with a
  raised log across the way to walk under. `game/render/mission-trail.js` shows the prints ONLY while the step is active (the next 3 glow and
  pulse); the basket and log stay for the whole mission. The compass points 5 prints ahead of your progress. The step finishes within 6.6 of
  the tree (so a straight dash works too: no fail state), then `goTo` / `photo` go on as before.
  **Mission 8 share (AS-0348, slice 3):** steps are now trail → goTo → `collect` fresa ×3 → `give` fresa ×3 to the mice → photo. The collect reuses
  `SA.missionBananas` via the row's `bananas: { item: 'fresa', n: 3, biome: 'bosque', bag: true }` (`bag` also puts each pickup in the inventory; the
  pickups only stand while their collect step is current, drawn from the item's hand model). The `give` kind has an optional `n`. Tapping the mice
  (`SA.missionPantry.give`) takes the strawberries from the bag (a short bag still counts: never stuck), the family squeaks and hops, `compartir`
  is spoken, and `pantry.gift` (`bellota`, a new `find` item with a hand model) goes into the inventory (once; a replay does not stack it).
  **Mission 9 core (AS-0350, slice 1 of AS-0188):** `hogar` (n 9, "Construye una casa" 🏡, unlocked by `ladrones`) declares
  `home: { place, family: { adult, baby, babies }, biome?, say? }` (validated in `game/data/missions.js`, documented in its header) and has two
  generic steps: `goTo` the build spot (`place: 'hogar'`) then `photo` of the family (`target: 'hogar'`, a place, so a wild rabbit photo never
  completes it). `SA.missionHome` (`game/mission-home.js`, pure, same shape as `SA.missionPantry`) picks a dry, flat, clear spot in the bosque
  16+ from the station and puts the rabbit family (`conejo` + 3 story kits `conejito`, `babyParts` of the adult) beside it, facing it; both exist
  ONLY while this mission is active. `game/render/mission-home.js` draws a low-poly ground marker (earth patch, 4 pennant stakes, pulsing glow
  ring) and the family; a tap on a rabbit with la cámara calls `snap()`, which completes the mission and logs `{ kind: 'home' }` for the sticker
  `hogar-nuevo`. New vocab for the building slices: `thing:palo/hoja/hierba/casa`, `phrase:abajo/encima/construir`. Later slices add the nest/burrow building.
  **Mission 9 materials (AS-0351, slice 2):** three `collect` steps come first (`palo` x3, `hoja` x3, `hierba` x1; new stackable `find` items with
  hand models) and `home.gather` lists them. `SA.missionGather` (`game/mission-gather.js`) runs one `SA.missionBananas` instance per entry (that module
  gained optional `specOf`/`anchor`/`spec.say`/`spec.reach`): the pickups lie 8-16 m around the build spot, different kinds 3.2 m apart, exist only
  while Mission 9 runs and only while their own collect step is current, go into the bag and speak `item:<id>` (el palo / la hoja / la hierba).
  `hoja` is no longer a retired item id in `save.js`. `game/render/mission-bananas.js` has `createMissionGather` (one view per instance).
  **Mission 9 building (AS-0352, slice 3):** new generic step kind `place` `{ item, n?, layer: 'abajo'|'encima'|'dentro', place, line }` (event
  `placed`, `place` must be the mission's `home.place`). The Mission 9 row has three after the goTo: sticks `abajo`, leaves `encima`, grass `dentro`
  (`phrase:dentro` is new). When one becomes current `SA.missionHome.update` puts its item in hand and speaks `construir` (first layer only) then the layer
  word. `SA.missionHome.put(player?)` is a tap on the spot (`render/mission-home.js` raycasts the invisible pick volume of `render/home-build.js`): the
  item in hand is taken from the bag (`n` of it; a bag that came up short still counts, never stuck) and the next layer pops in; any other item or empty
  hands only wobbles the home with a `boing` (`view().wobbles`), nothing lost. Layers on = place steps already passed (`view().layers`, reload-safe).
  The last layer sparkles and speaks `home.say.built` (`thing:casa`); `view().built` makes the family walk to its `inside` slots; then the photo step.
  **Celebration (AS-0353):** `view().finished` is true only in the session where the last layer went on (never after a reload of a finished home);
  `render/mission-home.js` reads that edge once and plays ~2.8 s of confetti over the home (Mission 4's `SA.render.createMissionParty` in its new
  `burst: { confetti, top, radius, speed }` mode: no balloons, cleared when the view ends) while the rabbits hop twice.
  **Mission 10 core (AS-0354, slice 1 of AS-0189):** `carrera` (n 10, "¡Una carrera!" 🏁, unlocked by `hogar`) declares
  `race: { place, rabbit, biome?, flags?, say? }` (validated in `game/data/missions.js`). Steps: `talk` `{ who: <rabbit id> }` (a tap on the rabbit),
  `goTo` the big tree (`place: 'arbol-grande'`), `photo` of it (`target: 'arbol-grande'`, a place, so a wild rabbit photo never completes it).
  `SA.missionRace` (`game/mission-race.js`, pure, same shape as `SA.missionHome`) picks a dry flat start in the bosque, a big-tree goal 42-56 m away over
  dry, walkable ground and `flags` (3..10, default 6) small flags evenly along the line; the rabbit waits beside the start facing the tree. They exist ONLY
  while this mission runs (`game/render/mission-race.js` draws start line, flags, tree + glow ring, rabbit). The goal check is the pure
  `SA.missionRace.reached(goal, player)`; the flags are a guide, not a rail (shortcuts, rock jumps, any route count) and passed flags turn gold
  (`view().passed`). The photo (`SA.missionRace.snap`) goes into the album, completes the mission and logs `{ kind: 'race' }` -> sticker `buen-corredor`.
  AS-0355: the goTo step is a real race against the rabbit (`game/mission-race-pace.js`, pure `SA.racePace`): "¡Tres, dos, uno, ya!" is spoken (the countdown
  waits until the player is at the start line), nobody can win before "ya" (`SA.missionRace.locate` returns the tree only once the race is won), the rabbit
  runs the flag path at 8 m/s but stops 12 s for a carrot halfway (`race.pace { speed, stopAt, stopFor, beat, wait }` in the mission row), so a walking
  player (4 m/s) always wins with some slack (swept in `test/mission-race-pace.test.js`). If the rabbit wins it says "¡Otra vez!" and the race is back at
  the countdown at once (no lives, no failure screen, flags reset); a win says "¡Ganaste!". `rápido` / `lento` are spoken when the rabbit bolts / stops.
  **AS-0362 (polish):** a rabbit win no longer resets at once: the race holds in state `lost`, the rabbit CELEBRATES beside the tree (hops and twirls) and a small
  "¡Otra vez!" bubble (arrow-loop icon + the two words, spoken) hangs by the tree; a tap on it (`SA.missionRace.retry()`) or walking back to the start line restarts
  the countdown. If you win, the rabbit is funny-sad (wobble that settles into a droop, `boing`). Which reaction plays and its animation curves are pure
  (`game/mission-race-react.js`, `SA.raceReact`); the renderer only applies them. `view()` gains `reaction` and `retry`.
- **Mission 11 core (AS-0364, slice 1 of AS-0190):** `mensaje` (n 11, "¡Lleva la carta!" ✉️, unlocked by `carrera`) declares
  `letter: { item, place, box, legs: [{ place, bridge?: 'near'|'far', at?, turn?: 'left'|'right' }], biome?, say? }`. The scientist hands over la carta (`talk` step with `gives`);
  `SA.missionLetter` (`game/mission-letter.js`, pure) keeps it in the hand (inventory + `SA.carry`, put back after a reload) until the mailbox. Each leg is a
  plain `goTo` step. **The spoken line must be true in the world, because nothing is drawn:** the tower is on the far side of the river from the start;
  `bridge: 'near'|'far'` legs are the two ends of the real `SA.surfaces.bridges()` deck on the shortest walk (r 4 m); an `at`/`turn` leg is a point `at` of the
  way from the last leg to the tower, and `turn` is checked (`turnsOk`, tested) against the way you were walking. AS-0366: the route is puente, río, izquierda,
  **derecha** (`turn: 'right', swing: 7`: the point is really shifted to the right of the way walked) and **cerca de la torre** (`closeTo: 6`: that close to
  the tower), each line a registered `phrase:paso-…` clip. The pill speaks each leg's line when it starts and
  🔊 repeats it (no new audio path).
  **`noArrow: true` on a step (a data flag, not a mission id) makes `SA.missionRuntime.target()` return null, so the compass hides;** the legs and the tower
  climb use it. The tower step only counts when you stand on the platform (`SA.missionLetter.onTop`); then the `give` step hands the letter over
  automatically near the mailbox (`game/render/mission-letter.js` draws it with a glow ring) and a tap on the mailbox with la cámara is the photo that completes
  the mission and logs `{ kind: 'letter' }` -> sticker `cartero-valiente`. Later slices add the other direction words and the harder legs.
  **Faint hint pointer (AS-0365, slice 2 of AS-0190):** `SA.missionDirections` (`game/mission-directions.js`, pure, node:vm-tested) counts the kid's 🔊 taps on the
  current `noArrow` step (`SA.missionPill.replay()` calls `repeat()`); `hint()` is true from the 2nd repeat (`hintAfter` on the step, default 2) and falls back to
  false, with the count back to 0, the moment the next step starts. Then a second `SA.compassView` (`faint: true`, opacity 0.35, same placement/maths) points at
  `SA.missionRuntime.hintTarget()` (a world piece's `hintTarget(step)`, here `SA.missionLetter`: the leg waypoint or the tower). No timers, never a failure; the
  normal compass stays hidden on those steps. Telemetry: `directions.hint { repeats }` once per step.
- **Mission 12 core (AS-0371, slice 1 of AS-0191): Noche de estrellas.** `estrellas` (n 12, "¡Mira las estrellas!" 🌟, unlocked by `mensaje`) is the first
  **night-only mission: a mission row may carry `night: true`**, and `SA.missions.start` then answers `{ ok: false, reason: 'night' }` by day (clock =
  `SA.daynight.instance().isNight()`, or `opts.isNight()` in tests; a mission already running is never cut off by the dawn, other missions are never gated).
  The board maps that to `card.waiting` (`SA.missionsBoard.cards(list, { isNight })`): a dark-blue 🌙 card that only says "Espera a la noche" when tapped,
  never a punishment, and no start card. `sky: { place, say?: { night, sky, moon, stars } }` plus two generic steps: a new step kind **`look`** (event `looked`,
  `{ target }`) = tap the **roof telescope** (`SA.station.layout().telescope`, solid on the roof; `render/telescope.js` builds it with a generous invisible pick
  volume) and `photo { target: place }` = the 📷 button inside the view. `SA.missionSky` (`game/mission-sky.js`, pure, node:vm-tested) holds the state: `open(player)`
  (needs the roof, 4.5 m), `aim(dyaw, dpitch)` (pitch clamped, yaw wraps), `snap()`, `target()` (the compass points at the telescope on the look step),
  `view()` and `onView(fn)`. **The sky view** is a second little THREE scene (`render/sky-view.js`: dome, ~260 stars, the moon at `SA.missionSky.MOON`, a dark
  horizon ring) drawn on the same canvas in place of the world while open (`scene.js` swaps the final `renderer.render`); its controls are DOM
  (`ui/sky-view-ui.js`: drag, arrows / WASD captured so the player never walks, big ✕ exit top right + Escape, big 📷 on the photo step, a flash). The sky photo is one
  extra album page `cielo` (`SA.album.addSky()`, `entries()` ends with `{ id: 'cielo', icon: '🌙', es: 'el cielo' }`; the picture comes from `render/photo-capture.js`'s
  `special.cielo` hook), completes the mission and logs `{ kind: 'sky' }` -> sticker `noche-de-estrellas`. 
  **Constellations (AS-0372):** between `look` and `photo` the mission has a counted step `stargaze { target: place, n: 3 }` (new step kind, event `stargazed`). Rows in
  `game/data/constellations.js` (kind `constellations`: `id`, `say` vocab key such as `animal:tortuga` so the spoken name has its article, `icon`, `center {yaw,pitch}`,
  `stars` as tangent-plane offsets, `lines` as index pairs, optional `reach`) are three original star pictures: la tortuga, el conejo, el águila. `game/constellations.js` (pure)
  holds the maths (`nearest(yaw, pitch, found)`: default reach 0.4 rad ≈ 23°, generous). `SA.missionSky.aim()` / `aimTowards(nx, ny, aspect)` (a tap centres the view on the tapped
  spot) / `open()` run `check()`: with the view open on the `stargaze` step, aiming near an unfound picture finds it (chime, its name spoken, `onFound`, one `stargazed` report);
  after 3 the `photo` step unlocks (before that the camera button is hidden and `snap()` does nothing). `view()` gains `constellations[{id, icon, lit, center}]`, `found`, `total`,
  `gaze`; every picture counts as lit once the photo step is reached (reload / re-open); a replay starts dark again. The sky view draws each picture's brighter stars always, and
  its lines plus a soft halo when lit; the UI shows the animal icons dim until found with `n/3` (top centre) and pops the found animal big with a glow. No timers, no fail state.
- **The story starts at the research station (AS-0141 to AS-0144).** You spawn by a small station; a scientist coworker
  (always there, on the station porch) opens a new game with a quick ~15-20 s talk: animals in the sanctuary need
  help, find them, help them, photo proof (spoken, picture cards), hands you la cámara and gives missions; proof photos go on the station's
  photo board. Inside the station you can change your character any time (body style, hair, skin tone, clothes), saved.
- **One focus rule: story missions pause the small tasks (AS-0222, slice 1 of AS-0221).** `SA.focus` (`game/focus.js`, pure):
  `active()` is `'mission'` while `SA.missions.active()` is set (a story mission from the station board) and `'free'` otherwise;
  `allowsSmall()` is the check every starter of a small task makes first (clue rounds in `prompt.js` / `mission-flow.js` `begin()`,
  random `careFlow.offer` when not forced; the AS-0179 encounter starter must ask it too). A forced offer (a mission's own help
  step) still works. `main.js` calls `SA.focus.update()` each frame; on 'mission' it calls `ctl.pause()` (clears the card, drops the
  round and any care task quietly via `mission/round.cancel()` and `careFlow.cancel()`: no miss, star or round event, glow removed);
  on 'free' it calls `ctl.begin()` so small tasks resume. **On a mission, only the mission shows (AS-0223, slice 2):** small tasks pause
  AND the top-left pill shows only the current step's line + icon. Every step in `game/data/missions.js` carries a required
  `line: { es, icon, en? }` (es <= 4 words, correct gender/number; validated; e.g. 'Busca al cerdito' 🐷, 'Llévalo con mamá' 🐖,
  'Toma una foto' 📷). `SA.missionPill` (`game/mission-pill.js`, pure) is polled by `main.js` after `SA.focus.update()`: it calls
  `view.showStep` and speaks the line via `SA.audio.say` on every step change; Replay 🔊 repeats it. When the mission ends the focus
  rule calls `ctl.begin()` and the pill shows its free-roam text again. A new mission's steps must each have a `line`.
  **Step engine (AS-0229, slice 1 of AS-0178):** `SA.missionRun` (`game/mission-run.js`, pure) runs steps `{ kind, ...params, line }` against
  rows in `game/data/step-kinds.js` (`SA.data` kind `stepKinds`: event type, required/optional params, match rule, optional counted
  progress). `start(steps)` validates (clear errors for an unknown kind or missing params), `step(state, event)` -> `{ state, advanced,
  progressed, done }` is pure and reports `done` once. Events are `{ type, ...fields }`: found, helped, followed, carried, delivered,
  collected, arrived, talked, photo. A new kind is a new row, never engine code.
  **Live events (AS-0230, slice 2 of AS-0178):** `SA.missionRuntime` (`game/mission-runtime.js`, pure, injectable) is the one entry
  point: `report({ type, ... })` runs the event through `SA.missionRun` against the active mission (rebuilt from `SA.missions.active()`, so a
  reload resumes on the saved step), then `SA.missions.advance()` (tracks `mission.step {id, step}`; counted steps track
  `mission.progress`) or, on the last step, `SA.missions.complete()`: done once, the one-time reward is added to `save.stars` only on the
  first play (`reward` is null on a replay), the fanfare + toast cheer plays every time, and a repeated event never completes it twice.
  The pill (`SA.missionPill`) already follows `SA.missions.active()`, so each new step's icon + line is shown and spoken without more
  wiring; `SA.focus` keeps small tasks paused. Sources: `onPick` (a pick = found; a la cámara shot = found, else photo), `SA.npc.onTalk`
  (talked scientist), `render/pickups.js` (collected), `ui/prompt.js` care `onDone` (helped), and `update(player)` each frame
  for `goTo` / reaching a `find` target through `SA.missionRuntime.locate(id) -> { x, z, r? }` (mission content sets it; `followed` is
  reported by the follower owner, AS-0173/0175). New event sources call `SA.missionRuntime.report`; never add engine code per mission.
  **Carry and deliver (AS-0231, slice 3 of AS-0178):** `SA.carry` (`game/carry.js`, pure) is what the kid holds: `pickUp(id, {fragile?})`
  (a known item is added + equipped so the hotbar and hand model show it; an animal id fills a carry slot), `holds(id)`, `drop()`,
  `deliver(player, step, locate)`. `SA.missionRuntime.update` reports `carried` while a `carry` step's item is held (flagging it fragile
  when the step says so) and `delivered` once a `deliver` step's held item is within `locate(to).r` (default 2.5) of its target, dropping it
  there. A fragile thing wobbles after a jump (`SA.carry.update(dt, player)` in main.js reads the SA.jump `takeoff`/`double` event;
  `wobble()` -> `{ active, angle, tilt }` is drawn by `render/hand-item.js`): a gentle shake, never a drop, fail or reset. Mission content
  that needs a thing in hand calls `SA.carry.pickUp`; `locate(id)` resolves the deliver target like a goTo place.
  **Mission 2, El huevo perdido (AS-0313, slice 1 of AS-0181):** a mission row may declare `carry: { item, to, near? }` (`near` = 'pond').
  `SA.missionCarry` (`game/mission-carry.js`, pure) places the thing and its drop-off on dry ground by the pond (nest a few units off the
  bank, egg 5-7 units from it, seeded like `SA.missionSpawn`), walks the kid up to the egg to pick it up automatically on the `carry` step
  (`SA.carry.pickUp`; says "el huevo"), and says "el nido" when the `deliver` step drops it there (vocab keys `thing:huevo`, `thing:nido`).
  `SA.missionRuntime` asks it (`opts.thing`) for `update`, `locate` and `target` (the compass) after the spawned animals. The egg stays
  in the nest after the mission (in memory only: after a reload the egg and nest are gone until the mission is replayed). The hand is not
  saved, so a reload on the `deliver` step puts the egg straight back in hand (never stuck, AS-0238). `render/mission-carry.js` draws the egg and nest from primitives; the steps are the generic carry / deliver
  kinds, so new carry missions are data rows.
  **Hatch and family photo (AS-0315, slice 3):** `carry.hatch: { baby, mama, seconds? }` adds the generic step kind `hatch` (event `hatched`) and a
  `photo` step with `target: <baby>`. `SA.missionHatch` (`game/mission-hatch.js`, pure) runs the timer once the egg rests in the nest (phases none →
  waiting → cracking (last 1.6 s) → hatched → done), reports `hatched`, speaks `animal:<baby>` then the baby's `phrase:pio`, and `snap()` takes the
  family photo (tap on mamá or the baby with la cámara in hand, within 9 of the nest; a missing camera is put in hand with "la cámara"). Finishing
  logs one rescue row `{ kind: 'hatch', key: <mission id> }` (the badge/sticker `patito-nuevo`, once, never again on a replay) and the mission
  is replayable from the board. `SA.missionHatch.trail()` (pure) is the line of tracks and feathers from the nest to the egg
  (`render/mission-hatch.js` draws it, mamá pato, the cracking egg, the two shells and the duckling; `el patito` is a `story` baby of `pato`).
  Reload on the photo step brings the family back with no show. Story animals are excluded from clue/round pools (`!a.story`).
  **Fragile carry (AS-0314, slice 2):** a `carry` step with `fragile: true` (data, never an id check) makes running or jumping wobble the
  held thing (`SA.carry`) and `SA.missionFragile` (`game/mission-fragile.js`, pure) fires "¡Despacio!" (toast, voice `phrase:despacio`, a
  worried `quack` SFX), at most once per 4 s. It is only a reaction: nothing breaks, drops or resets.
  **Mission 3, El rescate en el río (AS-0319, slice 2 of AS-0182):** the row `rio` (n 3) declares `river: { animal, rock, log }`. `SA.missionLog`
  (`game/mission-log.js`, pure) places a flat-topped rock in the river (on `SA.map.riverX(z)`, away from the ford, bridges, station) with the
  puppy (`perrito`) on it, and the fallen log (`tronco`, 5.4 long, across the river) on the dry west bank. The log slides east along a straight
  path (`PUSH_SPEED` 2.2) while the kid touches its west end facing east, is a solid circle chain (`solids()`, added to the scene obstacles)
  while sliding, then at the bridged spot (overlapping the rock) it locks: `SA.surfaces.addFixed` registers walkable decks for the log and the
  rock (`removeFixed` drops them on a replay), `thing:tronco` is said and `{type:'pushed'}` advances the new generic `push` step kind. The
  `goTo` step with `place: <rock id>` only counts once the log is locked (`locate()` is null before: wading to the rock never completes it);
  reaching the rock says `animal:perrito` then `phrase:guau`. `SA.missionRuntime` asks
  both `SA.missionCarry` and `SA.missionLog` for `locate` / `target` (the compass). A reload past the push step locks the log at once. The
  bridge stays after the mission, in memory only. `render/mission-log.js` draws the rock, log and the shivering, crying puppy (tear, whimper
  by distance), which hops when the bridge locks.
  **Carry back and dry (AS-0320, slice 3 of AS-0182):** the row's `river` also names `bank` (`orilla`), `rubs` (3) and `action` (`cepillar`,
  el cepillo; AS-0455 replaced the sponge: the step reads "Cepilla al perrito" 🪮). Steps continue with the generic `carry` (reaching the rock picks the puppy up via `SA.carry`; says `adj:mojado`), `deliver`
  (`to: orilla`: set down on a towel on the dry west bank, `thing:orilla`) and the new `dry` step kind (event `dried`): tapping the puppy with
  el cepillo in hand (it is equipped on the first tap, like la cámara) `SA.missionLog.rub()`s it; the last rub says `adj:seco` and moves on to
  the photo (AS-0321, below). State is `cur.pupState` `{ phase: rock|held|bank, wet, rubs, need }`. The render tints the puppy dark and drips drops while wet
  (own cloned materials), carries it in front of the chest, and fades the wet look with each rub. A reload on `deliver` re-holds it, on
  `dry` puts it on the towel. Nothing is keyed to `perrito`: the row's ids drive it.
  **Finale: wag and photo (AS-0321, slice 4 of AS-0182):** once dry the puppy plays its `animal.wag` (`SA.wag`, drawn by `render/mission-log.js`
  while it stands dry on the bank; wet = tail at rest). The row ends with `{ kind: 'photo', target: 'perrito', line 'Foto del perrito' 📷 }`.
  `SA.missionLog.snap(player?)` (a tap on the puppy with la cámara in hand, equipped on the first tap; within 9 of the bank) reports `photo`,
  so the runtime completes the mission (stars, replayable on the board, mission 4 unlocks), keeps the picture in the album (`SA.photo.record`)
  and logs one rescue row `{ kind: 'river', key: <mission id> }`: the sticker `perrito-feliz` (once, never again on a replay). `onSticker`
  (main.js) shows the sticker line. A reload on the photo step puts the dry puppy on the towel. Same pattern as mission 2's family photo.
  **Mission 4, La fiesta del mono (AS-0326, slice 1 of AS-0183):** the row `fiesta` (n 4, intro '¡Feliz cumpleaños, mono!') declares
  `bananas: { item: 'platano', n: 3, biome: 'selva' }` and steps `collect` (3 bananas, 'Recoge 3 plátanos') then `talk` the scientist
  ('Pide la corona', `gives: 'corona'`). `SA.missionBananas` (`mission-bananas.js`, pure) places the `n` pickups on dry selva ground from the
  mission seed ONLY while that mission runs (gone when it ends or is abandoned), takes one when the kid walks within 1.6, reports `collected`
  and says `number:N` (uno / dos / tres); `render/mission-bananas.js` draws bobbing bunches. The generic counted `collect` kind already
  lived in `data/step-kinds.js`. A step with `gives` (a vocab `thing:` id) is spoken and passed to `SA.missionRuntime.onGive(id)` when met
  (main.js toasts the crown); the runtime's `target()` points the compass at the scientist's post for a `talk` step.
  **Invite two friends (AS-0327, slice 2):** after the crown come `invite` steps (`{ kind: 'invite', animal }`, event `invited`) for 'conejo'
  and 'ciervo', then `goTo` 'arbol-mono' ('Al árbol del mono', 4 words: the step validator caps lines at 4). The row's
  `friends: { animals, tree, monkey?, biome?, friendBiome?, say? }` is placed by `SA.missionFriends` (`mission-friends.js`, pure; friends in the
  bosque, the monkey's tree in the selva, only while the mission runs). Walking within 2.8 of the named friend invites it (no button), speaks
  one `say` word ('thing:fiesta', then 'thing:regalo') and from then on it follows: `SA.follow.stepGroup` makes EVERY follower trail the player
  on its own breadcrumbs (they keep apart; each swims after you across water, AS-0551). "Invited" is derived from the saved
  step index, so a reload keeps them at your side. `locate('arbol-mono')` answers only while every friend is invited and within 6.5 of the tree,
  so arriving alone does nothing. The compass shows the next friend, then the tree (`SA.missionFriends` joins the runtime's `thing()` list).
  `render/mission-friends.js` draws the tree, the monkey and the friends.
  **The party and its photo (AS-0328, slice 3):** the row now ends `goTo` → `{ kind: 'party', place: 'arbol-mono' }` ('¡A bailar!', new step
  kind, event `partied`) → `{ kind: 'photo', target: 'mono' }` ('Foto de la fiesta'), plus `party: { say: 'phrase:felizcumple', seconds? }`.
  `SA.missionParty` (`mission-party.js`, pure; `tick(dt)` is called by the renderer) starts the party when the party step begins: the tune
  `SA.partyMelody` (`party-melody.js`: an original 3/4 arrangement of the traditional Cumpleaños feliz, ~10 s, as note data) goes through the new
  `SA.audio.melody(notes)` (silent when locked or muted), `¡Feliz cumpleaños!` is spoken, and when the tune has played out it reports `partied` and
  the photo step begins (never timed against the player; the party goes on quietly until the picture). `SA.missionFriends.step` makes the invited
  friends stop following, gather in a ring round the tree facing it and report `dancing` (the renderer bobs and swings them and the monkey).
  `render/mission-party.js` draws balloons (primitives) and falling confetti only while `SA.missionParty.view()` exists, and a tap on the monkey or a
  friend with la cámara (equipped on the first tap, within 14 of the tree) calls `SA.missionParty.snap()`: the photo completes the mission (stars,
  replayable on the board), goes into the album (`SA.photo.record`) and logs one rescue row `{ kind: 'party', key: <mission id> }` → the sticker
  `fiesta-feliz` (once; `onSticker` in main.js shows it). A reload on the photo step resumes the party quietly. The tree, monkey and friends
  disappear when the mission ends (as for every mission piece), except the finale (AS-0330): once the photo completes the mission the party
  scene (tree, monkey, friends dancing, confetti, balloons) lingers for `SA.missionGrace.SECONDS` (4 s, `mission-grace.js`, a pure window helper
  that `SA.missionFriends` owns: `linger()` starts it, `lingering()` reads it) and then clears; beginning any mission cuts it short and play is never blocked.
  **Mission 5, Doctor del santuario (AS-0331, slice 1 of AS-0184):** row `doctor` (n 5, unlocks after Mission 4; intro '¡El camello está
  enfermo!'). Steps: `touch` {animal 'camello', part 'frente'} → `carry` 'cubo' → `fill` 'cubo' → `deliver` 'cubo' to 'camello'. New step
  kinds `touch` (event `touched`) and `fill` (event `filled`) are plain `step-kinds.js` rows. `doctor: { animal, part, item, say? }`
  (validated in `data/missions.js`) is placed by `SA.missionDoctor` (`mission-doctor.js`, pure; joins the runtime's world-thing list): a
  dedicated sick camel stands 11-17 from the oasis (not a herd camel) and the bucket on the pool rim, only while the mission runs. A tap on
  the camel's invisible, enlarged forehead sphere (`userData { animalId, part: 'frente' }`, `render/mission-doctor.js`, its own raycast like
  the baby's tap) calls `SA.missionDoctor.touch`, which needs the kid within 4.2 (else "¡Acércate!") and speaks `say.touch`
  ('tiene fiebre'). Walking up picks the bucket up (SA.carry slot), walking to the pool holding it fills it (`say.fill` 'el agua'), and
  `SA.carry.deliver` drops it at the camel. A reload on fill / deliver puts the bucket back in hand. The renderer shows the droopy
  nose-down pose, a bobbing thermometer and blue water in the held bucket.
  **Slice 2 (AS-0332):** after the water, strictly in order (`SA.missionRun` is sequential; `SA.missionDoctor` also only picks an item up
  on its own carry step): `carry` 'medicina' (on the station bench, spoken 'la medicina') → `deliver` to the camel → `carry` 'sombrilla'
  (also on the bench) → `deliver` it. `doctor.medicine` / `doctor.shade` name the two items, `say.med` / `say.shade` / `say.rest` their
  vocab. Delivering the umbrella stands it beside the camel (the sandbox prop row `sombrilla`, builder `umbrella`, shown by the doctor
  renderer), the camel lies down, 'la sombra' then '¡Mañana estaré mejor!' are spoken in sequence (`SA.wordSeq`), and the resting scene
  lingers ~9 s after the mission ends.
  **Slice 3 (AS-0333): the camel rests, then gets well.** The game has no day/night, so "tomorrow" = the next session (page load) or the
  next finished mission, whichever is first. After the umbrella comes a `recover` step (step-kinds row; ' Mañana estará mejor 🌙') then a
  `photo` step (target the camel). `SA.missions` stamps the active mission on reaching a `recover` step with `wait: { session, mark }`
  (`session` = a per-page-load id, `mark` = `missions.completions` at that moment; both in `santuario_save_v1` under `missions`, normalized
  by `save.js`, no version bump: absent = none) and `SA.missions.settle()` (polled by `SA.missionDoctor.update`) advances it once the session
  differs or `completions` passed `mark` (a missing stamp counts as due: never stuck). While it waits the board is not blocked: `start(other)`
  parks the waiting mission in `missions.waiting`; finishing the other mission (`complete()` → `settle()`) brings it back on the photo step,
  and starting it from the board picks it up where it waits. The camel droops with its thermometer (and lies under the umbrella) until
  then; healthy it stands, hops, loses the thermometer and the umbrella (`say.healthy` '¡Estoy sano!'). `SA.missionDoctor.snap(player?)` (a tap
  on it with la cámara, render/mission-doctor.js) records the photo, completes the mission (stars) and logs a `{ kind: 'doctor' }` rescue row
  → sticker `camello-sano`; `onSticker` is hooked in main.js. Later missions needing "wait until tomorrow" reuse the `recover` step kind.
- **Mission 6, El nido del águila (AS-0336, slice 1 of AS-0185):** row `aguila` (n 6, unlocks after Mission 5; intro '¡Busca la pluma!' + one
  '¡Vamos!'). Steps are generic kinds: `collect` { item: 'pluma', n: 1 }, `goTo` 'cima' (the flat top of peak `nest.summit`), `goTo`
  'nido-aguila' (the nest peak `nest.peak`). `nest: { item, summit, peak, summitPlace, nestPlace, chick, mama, say? }` (validated in
  `data/missions.js`) is owned by `SA.missionNest` (`mission-nest.js`, pure; joins the runtime's world-thing list; `render/mission-nest.js`
  draws it): la pluma (item row `pluma`, a hand model too) lies a step off the trail's lower leg, walking up to it puts it in the inventory
  (`SA.inventory`) and reports `collected`; the nest peak's `locate` answers only once you were out over the rope bridge (near its middle
  and well above the ground under it), so climbing straight up the far peak does not skip the bridge. The compass points at the feather,
  the summit, the bridge (until crossed) and then the nest. `say` keys speak at each moment (la pluma; arriba + la montaña; el puente; el nido).
  The nest (twig ring) with a small chick and mamá (built from the animal ids in the data through `SA.render.animalBuilder`) exists only
  while the mission runs. **Give + first flight (AS-0337, slice 2):** new generic step kind `give` { item, to } (event `gave`, in
  `data/step-kinds.js`). Tapping the chick (an invisible enlarged pick volume, own raycast like the sick camel's forehead) calls
  `SA.missionNest.give(player)`: on the give step, within ~4.5 of the chick and with la pluma in the bag it removes it, says `say.give`, reports
  `gave` (the step moves on to a plain `photo` step) and starts the flight. `SA.flight` (`flight.js`, pure) is the path / timing math:
  `sample(spec, t)` -> flap on the spot (1.4 s), one ~1.7-radius loop round mamá (3.8 s), land (0.9 s); it starts and ends exactly at the
  nest. The renderer only places the chick at `sample` and beats its alas (`SA.gait.flap`); `say.fly` ('volar') is spoken as the loop begins.
  Early / far / empty-handed taps never fail: the chick wobbles (`view().nudge`) and '¡Acércate!' or la pluma is spoken. The summit photo
  tap on the nest and the sticker are the next slice.
  **Summit photo + sticker (AS-0338, slice 3):** the photo step is `{ kind: 'photo', target: 'nido-aguila' }` (a place id, so a photo of some wild
  eagle through the generic pick path never completes it). On that step a tap on the chick or mamá (render/mission-nest.js, only those two) calls
  `SA.missionNest.snap(player)`: la cámara in hand (a first tap equips it), the kid standing on the summit peak or the nest peak (not on the ground
  below). It records the album photo (`SA.photo.record('aguila')`), completes the mission (stars, replayable on the board, Mission 7 would unlock)
  and logs one `{ kind: 'nest', key: <mission id> }` rescue row -> sticker `aguilucho-volador` (`onSticker` in main.js). A replay gets a fresh
  seed, so the feather lies on the trail again, the bridge is uncrossed and the chick is unfed; a stale feather in the bag is put away at the start.
- **Free roam (AS-0246, slice 3 of AS-0179): no clue round starts by itself.** `SA.taskGate` never calls `missionFlow.begin(animalId)` any more;
  with no story mission the world is free roam plus encounters. A story mission starts only from the station board / the scientist
  (`SA.missions.start` in `missions-board-view.js`; a test scans `game/` so nothing else calls it). `SA.mission.start({ animalId })` /
  `pickClueFor` remain for data-driven mission clue steps and the ungated fallback controller.
- **Proximity only (AS-0225, slice 2 of AS-0217): encounters never start or show unless their animal is near.**
  `SA.taskGate` (`game/task-gate.js`, pure wiring) is polled each frame by `main.js` (`ctl.updateTasks()`, after `SA.focus.update()`).
  It asks `SA.nearbyTask` about the encounter tasks only; the pill is shown only while `nearbyTask` returns one (`view.setPill(on)`):
  walking away hides it quietly (no miss, no failure) and coming back shows it and says the call again.
  Telemetry, once per transition (never per frame): `task.shown` / `task.hidden` `{ kind, animalId, dist }`. A story mission still
  shows only its step (`stepOn` in the pill view); the gate shows nothing then. New small tasks (encounters, AS-0179) must be a
  `{ kind, id, animalId }` entry in the gate's `tasksFor` (kind-generic) and never start without proximity. Gating is on only when
  `SA.prompt.start` gets `nearby` (as `main.js` does); the plain round controller is the ungated fallback.
- **Small tasks show only near their animal (AS-0217; slice 1 = AS-0224, the pure rule).** `SA.nearbyTask`
  (`game/nearby-task.js`, after `focus.js`): `create().update({ player, animals, tasks })` returns the one task to show
  `{ kind, taskId, animalId, dist }` or null. A clue (`fits(animal)`) starts when a fitting animal is within `NEAR` (8 m) and roughly
  in view (75° half-angle; < 2.5 m always counts); an encounter (`animalId`) shows while its animal is within `NEAR`. Once shown it
  stays until `NEAR + HIDE_SLACK` (2 m): hiding never fails the task and it can return. Nothing shows while `SA.focus` says a story
  mission runs. `pickClueFor(animal, state, rng)` picks a clue that animal fits; `answerIds` lists every fitting animal (AS-0122).
- **Task ring (AS-0226, slice 3 of AS-0217): the current small-task animal glows in a rising ring cylinder.**
  `SA.render.createTaskRing` (`game/render/task-ring.js`, THREE) is updated by `stage.render` with `stage.getTask()` =
  `ctl.taskShown()` -> `{ animalId, kind, done } | null` (set in `main.js`; from `SA.taskGate.shown()`). Task shown: a transparent
  cylinder sized from the animal's parts follows its group, with 3 soft rings rising and thinning near the top (1.5 s loop), colour
  by task kind (clue gold, encounter sky blue; a new small task kind just passes its `kind`). Task hidden: vanishes quietly. Task `done`:
  vanishes with a small sparkle. One shared unlit material, meshes made once, nothing allocated per frame, no lights, not in the
  animals group or `pickVolumes` (raycast is a no-op), so it never blocks picking.
- **Photobook pictures (AS-0236, slice 1 of AS-0218).** Every photo (`SA.photo.record`) also captures a ~240 px JPEG of the animal
  (`render/photo-capture.js`: renders a frame, crops round the animal) and keeps it in IndexedDB (`SA.photoStore`, db `santuario_photos`).
  The save holds ids/dates only: `save.album[animalId] = { date, pics: [{ id, date }] }` (save v5; v4 date-only albums migrate without
  loss). `SA.albumPics.keep` keeps the first picture ever plus the newest 3 per species and reports the rest for deletion. No IndexedDB or
  a failing capture never affects the photo: it still counts for the album and badges.
  **Photobook view (AS-0237, slice 2):** a photographed album card shows its saved pictures (first + newest 3, read with
  `SA.albumPics.load`, which skips missing ones) instead of the big icon; tap one for a larger overlay with a big ✕ and a 🔊, and a
  🔊 next to the name says it via `SA.audio` (`animal:<id>`). No pictures or no storage = the plain icon card, and "found / total" is unchanged.
- **Rescue missions are the core loop (AS-0123, AS-0124, AS-0125).** Find an animal that fits the clue -> it needs help
  (hurt, stuck, hungry, tangled, scared: 1 task at beginner, 2 later) -> take its photo as proof it is OK ("¡Está bien!",
  saved to the album) -> next mission. Finding alone never ends a round. This supersedes "the photo answers the round" below.
  **Wired (AS-0199, slice 1 of AS-0124):** `game/main.js` runs `SA.mission` through `SA.prompt.start({ mission })`, which builds
  `SA.missionFlow` (`ui/mission-flow.js`; same controller API as the plain round controller, so the prompt photoMode is gone).
  Find = Use/touch with any item on an animal that fits (celebration, name spoken); then `care.offer(id, true, kind)` starts the help
  task at once (no random chance), `careFlow`'s `onDone(task)` calls `mission.taskDone`, and the photo step ("Tómale una foto",
  📷 badge) accepts only a la cámara shot (`SA.photo.take` -> `mission.photo`). Biome reroll works only in the find step.
  **Step card + pin (AS-0200, slice 2):** `SA.missionCard` (`game/mission-card.js`, pure) is the one step -> card mapping
  (`find(m)` clue + animal icon, `help(task)` care text + tool/food icon, `photo(m)` "Tómale una foto" + 📷; card =
  `{ step, text, key, icon, silhouette, camera }`); mission-flow and care-flow render from it and Replay says the current step's key.
  The found animal does not wander during its mission: `ambient.pin(id)` / `unpin(id)` (render/ambient.js; `release` is ignored
  while pinned, so care tasks ending cannot free it). mission-flow takes `pin: { pin, unpin }` (main passes `stage.ambient`),
  pins at the find and unpins at the correct photo or when the mission is replaced (begin/reroll).
  **Proof card (AS-0201, slice 3):** the correct final photo is the proof: the snapshot card (`view.snapshot({ icon, text, stamp, hold })`,
  the `snapshot` HUD zone) slides in with a red "¡Está bien!" stamp (`phrase:estabien`, spoken) and is held; after `NEXT_MS` the flow
  calls `view.snapshotHide()` and then starts the next mission. The photo is saved by `SA.photo.take` (`save.photos`, dated album page).
  **Proof sent to the station (AS-0206, slice 1 of AS-0143):** the final photo of a rescue (`SA.missionFlow`, kind `'rescue'`) and the photo
  step that finishes a story mission (`SA.missionRuntime`, kind `'mission'`) are recorded by the pure `SA.proofs` (`game/proofs.js`) in
  `save.proofs` (v6; absent = empty): `[{ id, kind, animalId?, missionId?, date, celebrated }]`. Returning is never required: the next mission
  starts right after the photo as before. `ui/scientist-cheer.js` (polled in main.js's loop) gives each proof exactly ONE cheer when the kid
  comes within `SA.npc.NEAR` of the scientist (waits while a card is open): a bubble "🙌 ¡Gracias! Está bien." (`phrase:graciasbien`, spoken),
  and for a mission proof a second line pointing at the mission it opened ("👉 icon ¡Nueva misión!"); `SA.proofs.cheer()` marks the proof
  celebrated first, so it never repeats. Telemetry `station.proof_sent` / `station.proof_cheer`.
  **Envelope flight (AS-0208, slice 3 of AS-0143):** every newly recorded proof (`SA.proofs.onSent(fn)`) starts `ui/envelope-fly.js`: a ✉️
  flies ~0.9 s from the screen centre to a 🏠 chip at the station's spot on screen (`SA.hintPointer.locate` of the station, pushed to the
  edge like the hint arrow when off-screen; re-projected each frame), with the soft `SA.audio.sfx('whoosh')` (silent when muted). Click-through,
  never pauses input, never delays the next mission. There is no minimap, so the "station icon" is this 🏠 chip.
  **Photo board (AS-0207, slice 2 of AS-0143):** the station's WEST wall (inside, `SA.station.layout().photoBoard`, facing +x, solid) carries a
  "Fotos" board with one framed card per proof in `SA.proofs` (little low-poly animal in its body colour + its Spanish name, or a gold star +
  "Misión N"). `game/photo-board.js` (`SA.photoBoard`, pure: 4x2 slots, pages of 8, `card()`, `signature()`) decides what and where;
  `game/render/photo-board.js` rebuilds the cards when the signature changes (polled by the scene), so it loads from the save and updates live.
  It shows the newest page of 8. **Paging (AS-0278):** with more than 8 proofs two big icon-only chevron arrows (no text) appear in the title
  strip; a tap (`SA.render.createPhotoBoardTap`, near the board) calls `SA.photoBoard.turn(-1|+1)`, and a new proof snaps back to the newest page.
  `render/block-text.js` now spells A-Z, 0-9 and accents (Á É Í Ó Ú Ñ).
  **Tap a card to see its photo (AS-0564, slice 3 of AS-0554):** a card whose real picture has loaded (its plane carries `userData.photoCard`
  `{ picId, src, label, key }`) opens in the same big viewer as Mis fotos: `SA.albumView.showPicture(src, label, key)` (the viewer's overlay lives on
  `document.body`, so it works with the album page closed; it pauses picking itself). ✕ closes, 🔊 says the vocab key (`animal:<id>`) or the "Misión N" label.
  Use: the board is a `SA.station.photoBoardTarget()` (source `fotosboard`, outlined whole); Use opens the picture of the **selected card** (AS-0565).
  A card without a picture does nothing; page-arrow taps are unchanged. **Selection (AS-0565):** `SA.photoBoard.selected()/select()/moveSelection()`
  (pure; default the first card, wraps at both ends, resets on a page turn or a new proof). While the board is the Use target, Tab / Shift+Tab and the
  arrow keys move it (`createPhotoBoardTap(...).key`; Tab is consumed, the arrows also keep walking) and the selected card shows a bright yellow border
  (`createPhotoBoard().update(active)`).
- **Tasks while roaming.** Missions ("Busca un animal con orejas largas") sit on a card while you explore freely. You
  complete a find by taking a photo with *la cámara*, and the photo album rewards exploring.
  Built (AS-0084): the round IS the photo mission. The top card keeps the clue, Replay and a 📷 badge (tap = equip la cámara);
  only a pick made with `item: 'camara'` answers it (`SA.prompt` `photoMode`, set by main.js; other tools or empty hands on an
  animal leave the mission alone so you can roam and care meanwhile). `SA.photo` (game/photo.js, pure): `isShot`, `judge`
  (match|other|none), `record` (save `photos: { animalId: count }` for EVERY photo, right or not, for the album AS-0085) and
  `take(game, pick)`. A shot plays SFX `shutter`, a white flash and a framed snapshot (icon + Spanish name) that slides in; a
  match is the normal celebration + star; a different animal gets "¡Qué foto! Pero busca…" (`phrase:quefoto`) and the clue
  is replayed, the round continues (counts a miss for adaptive difficulty, never a penalty).
- **Photo album (AS-0085).** The album page (no HUD button since AS-0438: it opens from code, the Mis fotos poster will call it) is a page of cards, one per species: photographed = icon, Spanish
  name and its body parts as icon chips (tap the card or a chip to hear it); not yet photographed = a dark "?" silhouette that stays
  silent. Easter-egg creatures only appear once photographed. `SA.album` (game/album.js, pure) reads/writes save `album: { animalId:
  'YYYY-MM-DD' }` (first-photo date, no images; `SA.photo.record` calls `SA.album.add`) and builds the cards from animal/part data
  (parts carry an optional `icon`); `game/ui/album-view.js` is the DOM page and pauses picking while open.
- **Inventory and tools.** You start with *cámara, cepillo, botella, pinzas* (AS-0459: an old `venda` becomes `pinzas`; AS-0455: `SA.save` carries an old `esponja` over to `botella`) and find more (*fresas*; rocas dropped in AS-0450;
  no flor/hoja items: flowers are walk-through decor only; `SA.save` drops retired `flor`/`hoja`/`platano`/`zanahoria`/`pez` from old saves).
  Food (AS-0155): `fresa` is the only active food in `foods.js` (kind kept for later); strawberries grow on trees and ground bushes
  in every biome; feed tasks ask only for fresas (counts stay) and the tray is just fresas; carnívoro/insectívoro animals get no feed task. Equip an item from the hotbar (tap or 1-9) and use it with **Space, a mouse click or a tap** on
  the highlighted part. Clicking and touching animals directly stays first-class.
  Model (AS-0078): items are data in `game/data/items.js` (kind tool|food|find, food ids reuse `foods.js`);
  `SA.inventory` (game/inventory.js, pure) does add/remove/count/list/equip/equipped over `SA.save` (save v3,
  `inventory: { items: [{id, count}], equipped }`; new and old saves get the starting kit, nothing equipped).
  Hotbar (AS-0102): `SA.hotbar` (game/hotbar.js, pure) maps inventory items to slots 1-9 (`pressKey('1'-'9')` equips,
  `'0'` empties hands, `tapSlot(n)` toggles); `game/ui/hotbar-view.js` is the icon-only bar at the bottom centre
  (72px slots, count badge, ringed equipped slot). Digits 0-9 belong to the hotbar; don't bind them elsewhere.
  Name chip (AS-0103): equipping shows a chip above the bar (icon + "el cepillo") and speaks `item:<id>` via
  `SA.audio.say`; unequipping hides it. `SA.hotbar.nameChip(id)` is the pure lookup (item data/vocab, no special cases).
  Item in hand (AS-0104): every item needs a spec in `game/data/hand-models.js` (kind `handmodels`: rounded capsules (a lathe; squash one
  with `scale` for a flat slab), cylinders, spheres, cones, flat colours, validated; **no boxes** (AS-0597, same art pillar as the avatar); a test fails if an item has none). `SA.render.createHandItem` builds it on the
  avatar's right arm and swaps/removes it as `SA.inventory.equipped()` changes. It is never part of any pick volume.
- **Collectible finds (AS-0080).** Pickups are data in `game/data/pickups.js` (rule: item, where `tree|ground|water`, biomes,
  count, respawn seconds; vocab `found:<item>` = "¡Una fresa!"). `SA.pickups` (game/pickups.js, pure, seeded) lays them out
  (fruit on canopy branches via `SA.perch.spots`, so you climb for it) and handles collect + respawn; `game/render/pickups.js`
  draws them (item model, bob, sparkle). Walking into one or pressing Space next to one adds it to `SA.inventory`, with pop
  SFX and the spoken name. Keep new finds as data rules, not special cases.
- **Parts only matter while helping (AS-0128).** Body parts (patas, nariz, cola…) glow, show their chip and speak their name ONLY while a
  care/help task (clean, heal, feed, a rescue mission's help step) is active on THAT animal. Otherwise every animal is ONE target: the Space
  outline wraps the whole animal, Use/tap emits `{ animalId, item? }` with no `part`, nothing glows. Pure rule `SA.aim.partsActive(animalId,
  careTask)`; `SA.careFlow` calls `SA.picking.setActiveTask(task)` on offer and `(null)` on finish; `render/picking.js` gives whole-animal
  hits `{ part: null, mesh: body, node: group }`. Code reading a pick must treat a missing `part` as "the animal" (default `'cuerpo'`).
- **Small parts have a minimum tap zone (AS-0400).** Every invisible pick volume is grown each pick/hover (never the drawn mesh) so
  no side is under `SA.pickZone.MIN_PX` (44 px; `TOUCH_PX` 64 for a finger) on screen, capped at 1 m (`game/pick-zone.js`, pure;
  `render/picking.js` `fitVolumes` keeps the planned size in `userData.basePick`). Zones then overlap, so `SA.animalPlan.choosePick(hits,
  near)` picks, among hits just behind the nearest surface, the part with the lowest `near` score. AS-0490 (checked headlessly with the
  real animals + THREE in `test/pick-sim.test.js`; no browser was available): the score is `SA.pickZone.nearScore` = px from the
  pointer to the part's projected centre divided by the part's own tap radius (max of its drawn radius and half MIN_PX/TOUCH_PX), so
  big parts (cuerpo, barriga, cabeza) keep their own flanks and a small part still wins taps near its centre. MIN_PX/TOUCH_PX were
  left as they were. Reach and `partsActive` rules are unchanged.
- **Forgiving aim.** The nearest in-reach part within a generous radius highlights and stays highlighted, so being a
  few pixels off the feet still counts. A 7-year-old should never fight the aim. Built (AS-0081): `SA.aim` (game/aim.js,
  pure) = `nearest(pointer, candidates, {touch})` + `create()` sticky target with hysteresis (acquire 48px, ×1.5 for touch,
  kept to 1.3× that, a challenger must be 30% closer to steal it; an exact pick-volume hit wins). `render/picking.js`
  projects the in-reach parts every frame, aims from the mouse (or the screen centre for keyboard/touch play), keeps that part
  highlighted, and exposes `picking.target()` / `picking.useTarget()`. **Space** (via the one `SA.spaceUse` dispatcher), a click, a tap (falls back to the nearest in-reach part when it misses every volume) or the touch
  🤚/item **use button** (`game/ui/use-button.js`) all go through one `select()`, which emits
  `SA.picking.emit({ animalId, part, item? })`; `item` is the equipped item id, absent for empty hands (= pet/inspect).
  Tool/food behaviours (AS-0082) read `item` from `SA.picking.onPick`; don't add a second Space path.
- **One Space target (AS-0107).** `SA.spaceTarget` (game/space-target.js, pure, allocation-free) picks the single thing Space acts
  on: the AS-0081 aim part first, else the nearest and most in-front climbable tree (`SA.climb.RANGE`) or pickup in reach
  (`SA.pickups` SPACE_RADIUS), with hysteresis so it never flickers. `SA.spaceUse` (game/space-use.js) is the ONLY Space key
  handler: it uses the part, climbs that tree (`rig.climbTree`) or collects that pickup (`pickups.collectSpot`), never two at
  once; with no target Space does nothing (up a tree it still climbs down). `render/picking.js`, `camera-rig.js` (C still
  climbs) and `render/pickups.js` have no Space key. `spaceUse.target()` is what the outline (AS-0101 slice 2) should glow.
- **You always see what Space will hit.** Whatever Space would act on right now (an animal part, a climbable tree, a
  pickup) is the one object with a bright outline; nothing else has it. No outline means Space does nothing.
  Built (AS-0108): `render/target-outline.js` draws a warm yellow, gently pulsing back-face shell (one shared material, no
  per-frame allocation) on `spaceUse.target()` only; it is also the climbable-tree cue, so never add a second highlight.
  Mouse hover glow is separate.
- **Care is physical and silly.** Brush fur (brushing is how an animal gets clean; AS-0455 removed washing; AS-0459 removed the bandage and the scraped-part task, and AS-0460: thorns come out only with *las pinzas*, two tugs; empty hands on the thorny paw get a gentle "Usa las pinzas" hint, `SA.toolHint` lights the pinzas hotbar slot; the pulled thorn is not kept: the `espina` item is gone and `SA.save` drops it from old inventories), rub *la barriga*, feed by hand, tug a leaf
  off a tangled wing so the bird can fly. The wrong tool or part gets a funny reaction plus the Spanish words, never
  a penalty.
  Built (AS-0082): tool actions are data in `game/data/actions.js` (`{ id, item: itemId | "hands" | "food", parts, verb {es,
  imperative}, reaction, sfx }`: cepillar=cepillo on *el pelo*, (curar=venda, removed in AS-0459), acariciar=empty hands on *la barriga*,
  alimentar=any food item); each `careTasks` entry names its `action` and its prompt starts with that verb ("Cura las patas",
  "Cepilla el pelo", prompt shows the tool icon). `SA.care.tap({ animalId, part, item })` only progresses on the right tool AND part;
  anything else is `wrong` with `reason` `tool|part` and `careFlow` toasts and speaks `item:<id>` then `part:<key>` (never a
  penalty). Hand feeding: Space with a food equipped calls `care.feed(food, true)` and removes it from `SA.inventory` only when
  accepted; the tray still feeds for free. New actions are table rows, not special cases. Only mammals have *pelo*/*barriga* so far.
  Built (AS-0083): tangled wing. Action `desenredar` (empty hands on *las alas*, `tangled: true`, no `gives` (the leaf just falls, AS-0154), `say:
  'phrase:yapuedevolar'`) + care task "Quita la hoja de las alas" (3 tugs, only animals with alas). While it runs
  `ambient.setTangled` makes the bird hop on the ground with drooping wings (no flying) and `care-fx` puts green leaf bits on
  one wing; the last tug calls `fx.fly` (`ambient.flyLoop`: a spinning circle in the air), adds the leaf to `SA.inventory`
  and speaks "¡Ya puede volar!". Optional action fields `cue`/`gives`/`say` are the pattern for other "stuck" care needs.
  Built (AS-0241): the visible cue is data. Action field `cue` (one of `SA.actions.CUES`: `'tangled'`, `'limp'`; `tangled: true` stays an
  alias of `cue: 'tangled'`) rides on the care task and the done result (`cue`, `tangled`); `ambient.setCue` and `care-fx` pick the
  animation by the cue value, never by animal id. Action `quitarespina` (item `pinzas` on *las patas*, cue `limp`, gives nothing, says
  "¡Ya camina bien!") + care task kind `espina` "Quita la espina de las patas" (2 tugs, only animals with patas): the animal steps in
  place with an uneven limp (`SA.gait.limp`, the first paw hardly swings) and a thorn bit shows on one paw; done: `fx.free(id, cue)`.
  A new need is a data row plus a cue (add a cue = add it to `CUES` and give ambient/care-fx a look for it).
  AS-0702 (rule for every part task): the target part is marked ON the animal, not only named in the card. `SA.partTarget.pick(task, metas)`
  (pure, data-driven: the one thorny paw / tangled wing, else every mesh of `task.part`) feeds `care-fx`, which shows
  `render/part-target-fx.js` (a bobbing yellow arrow above the part and a pulsing glow on it) and a big bright orange-red thorn sticking out of
  the paw. If the part is not comfortably in view (`SA.partTarget.needsFrame`) the player turns toward the animal (`rig.glideTo`); the chase
  camera itself still never moves.
  **Brushing makes it shine (AS-0463, slice 1 of AS-0396):** finishing a `cepillar` task calls `SA.shine.start(animalId)` (`game/shine.js`, pure,
  not saved, 180 s of PLAY time ticked by the render loop, easing out over the last 20 s) and the done result says `phrase:quebonito` /
  `phrase:quebonita` by the animal's gender. `SA.render.createShineFx` (`game/render/shine-fx.js`) swaps that animal's part meshes to cloned,
  lighter, more saturated materials with a soft emissive + specular sheen and restores the shared originals exactly at the end (it keeps
  `userData.baseMaterial` in step so the pick glow stays correct). Tune the look in `SA.shine.LOOK`. Mission 3's brushed puppy gets it too (AS-0457): `render/mission-log.js` calls the shared `SA.render.applyShineLook(material, baseColor, k)` (exported by `shine-fx.js`, same `SA.shine.LOOK`) at full strength on the puppy's own materials while `pupState.wet` is false (permanent story state, not the timed shine), and restores the plain emissive/specular if it is wet again.
  **Shiny sparkles (AS-0464, slice 2 of AS-0396):** `SA.shine.start` emits a `'start'` event and `SA.shine.sparkle(key)` a `'sparkle'` one
  (`SA.shine.on(fn)`); `SA.render.createShineSparkles` (`game/render/shine-sparkles.js`) draws a 12-star burst for `'start'` and a 4-star one for
  `'sparkle'`, plus 3 twinkling glints circling each shiny animal that fade with `SA.shine.intensity` and vanish when the shine ends. One shared
  star texture and one pool of 64 sprites (24 kept back for glints), nothing allocated per animal or frame. Brushing an already-shiny animal
  (item `cepillo`, no part, no task on it: pure `SA.shine.isRebrush`) goes through `SA.careFlow.rebrush` (called first by the prompt and
  mission controllers): sparkle, chime, a happy hop and "¡Qué bonito/a!" (at most every 3 s), and NO care task, star or round. It does not
  extend the shine.
  Removed (AS-0454, Jason: "stuck in mud makes no sense"): the `sunk` cue, the `sacardelbarro` action, the `barro` care kind and need,
  the sunk puddle render and the barro/atascado vocab are gone.
  Built (AS-0456): thirst. Need `sed` 💧 (care task `darbeber`, kind `beber`; word `drink`; hint "tiene sed"; 💧 only ever means thirst) goes
  only to animals of the biomes in the need's `biomes` field (desierto, selva) that have a `cabeza`; the scheduler is unchanged. Action `darbeber`
  (item `botella`, drawn `icon:botella`, a single tap on *la cabeza*, reaction `nod`, sfx `splash`, says "¡Qué rica el agua!") clears it; stats and telemetry
  count it like any care task. The "Héroe del barro" badge is now "Héroe del agua" 💧 (rule: need `drink`, 5). Save migration: the
  badge id `heroe-del-barro` and rescue rows with `need: 'mud'` are renamed on every load (`RENAMED_BADGES`, `RENAMED_NEEDS` in `game/save.js`).
  Built (AS-0243): cue `tremble`. The existing `acariciar` action/care task (empty hands on *la barriga*, 3 rubs, only animals with a
  barriga) now carries `cue: 'tremble'` and `say: 'phrase:yasecalmo'` ("¡Ya se calmó!", gender-neutral). `ambient` shakes the held
  animal with a small fast jitter (position + roll, nothing accumulates) until `fx.free` clears the cue; care-fx adds no bits.
- **Low things are jumpable.** Anything short (rocks, logs, low props) can be jumped over and briefly stood on; only
  tall things (trees, cacti, peaks, big animals) always block. Obstacles carry a height (AS-0176).
- **Progress you can see and keep.** Badges and stickers for rescues by species, predicament, biome and night (AS-0167,
  AS-0168); rescued animals get names in the "Luna la rápida" pattern, with articles and endings that agree (AS-0169); one
  rescued animal can be your named friend that follows you and helps with hints (AS-0175).
  **Sticker book (AS-0168):** a sticker is a badge row. `SA.rescueLog.record` (default instance) hands newly earned rows to
  `SA.stickers.notify` (`game/stickers.js`, pure; also `rows()` = earned first, then in progress, then grey, each with `label`
  '3/5 tortugas' and `dots` '●●●○○'). `ui/sticker-pop.js` shows them one at a time (~2.4 s: flies to the centre with sparkles and a
  jingle, speaks '¡Amigo de las tortugas!', shrinks to the top-right corner; pointer-events none, never blocks play). The album
  (`ui/album-view.js`) has two tabs, 🐾 Animales and 🏅 Pegatinas (`ui/stickers-page.js`: gold earned stickers, grey dashed locked
  ones with progress; a tap speaks the name and goal). main.js no longer toasts mission stickers (AS-0368): the sticker pop-up is the only earn celebration; the modules' `onSticker` hooks stay for other listeners.
- **The world has a rhythm.** Day/night cycle (AS-0170): day animals sleep at night with floating Zzz, nocturnal animals
  (búho, murciélago) wake up (AS-0171). Night stays readable for kids.
  **Sleep schedule (AS-0171):** animal data `active: 'day' | 'night'` (default day) and optional `sleepPose: 'curl' | 'hang'`. The pure
  `SA.sleep` (`game/sleep.js`) decides by phase: day animals are awake in day and dawn and doze at dusk and night; night animals are awake
  from dusk through night and sleep by day (`isAsleep`, `awake(list)` strict, `awakeOr(list)` never empty). Story animals, easter eggs and
  animals a mission has pinned never sleep. Clues (`round.js`), rescue missions (`mission.js`), the census and encounters only take awake
  animals; new picks of animals must go through `SA.sleep.awake/awakeOr`. `render/ambient.js` (`bedtime`) holds sleepers still, lies them
  down (squash, eyes shut, slow breath; a bat hangs upside down) and reports `SA.sleep.set(instanceId, true)`; `render/sleep-fx.js`
  floats three block-letter Zs over the nearest sleepers and plays a soft `snore`. Using a sleeper (`render/picking.js`) does nothing but
  `SA.sleep.disturb`: `yawn` + "¡Shh! Está durmiendo" in the reach-cue bubble, and it stays asleep. búho (bosque) and murciélago (selva)
  are tree perchers listed last in `data/animals.js` (so older animals keep their seeded herd spots); `animal-plan` tries a biome's other
  sub-areas when an animal's own is too crowded. Night-mission use of the owl/bat and the "tapa al conejo" rescue are still to do.
- **Mission variety.** Lost-baby missions: the cría follows you to its mamá, and you take a family photo (AS-0172, AS-0173). Secret
  treasure chests behind waterfalls are original easter eggs (AS-0174, done: see the 2026-11-28 entry below).

- **Encounters vs missions.** Routine help happens as you roam: about 1 in 4 animals has a small need (floating icon,
  species call, spoken hint), and fixing it takes 1-2 steps and counts for badges (AS-0179). No clue rounds start by
  themselves. **Core (AS-0244, slice 1/3):** `SA.encounters.create({ rng, now })` in `game/encounters.js` is the pure scheduler:
  `sync({ animals, excludeIds, near })` keeps ~1 in 4 animals needy (cap `MAX` 8, never on the mission's animals, `COOLDOWN_MS` after a fix,
  new need on a different animal). **AS-0697:** a floor of `MIN` = 3 open needs whenever small tasks are allowed (if that many animals are
  eligible); below the floor the refill waits only `SHORT_COOLDOWN_MS` (5 s); and the replacement need goes to the farthest third of the free
  animals from the player (`near`), in another biome than the one just fixed when possible, so each fix sends the player across the map, `tasks()` feeds `SA.nearbyTask`, `hint(id)` gives icon + vocab keys, `shouldCall(id, ms)` is true once
  per `CALL_GAP_MS` (20 s) per animal, `resolve(id)` clears it; paused while `SA.focus.allowsSmall()` is false. Needs are data in
  `game/data/needs.js` (care task, icon, gendered hint key, `word` = the `need` the rescue log records: hungry/thorn/tangled/scared).
  **Wired (AS-0245, slice 2/3):** `SA.encounterFlow` (`game/ui/encounter-flow.js`, pure glue built in `SA.prompt.start`) feeds the scheduler's
  tasks to `SA.taskGate` (option `encounters`), so an encounter shows its prompt only within `NEAR` and is highlighted by the one shared
  task ring (sky blue). Coming near calls `start(id)`: the existing care task is offered forced and quiet (`careFlow.offer(id, true, kind, true)`),
  then the species call (the animal's `voice` word, else a procedural chirp/squeak/whimper) and the spoken hint play (at most once per 20 s per
  animal), then the prompt. Finishing logs `save.rescues { kind: 'encounter', animalId, need, biome, night }` (badges count it) and resolves the
  need. Walking away mid-help puts the task away quietly (the need waits); a story mission cancels it and pauses everything. A clue round in its
  help/photo step is never interrupted; one in `find` is put away when you walk up to a needy animal. The floating emoji is
  `SA.render.createNeedIcons` (`game/render/need-icons.js`, canvas-text sprites; `stage.getNeeds`). Missions are deliberate stories that are only started from the scientist's Misiones board in the station
  (AS-0180). They unlock strictly in order, one after the previous is done, and finished missions can be replayed (AS-0177).
  Missions are data rows on a step runner (AS-0178). Order: 1 ¿Dónde está mamá? (piglet), 2 El huevo perdido, 3 Rescate en
  el río, 4 Cumpleaños del mono, 5 Doctor del santuario, 6 El nido del águila, 7 Censo de animales, 8 Los ladrones de fresas,
  9 Construir un hogar, 10 La carrera, 11 Mensaje perdido, 12 Noche de estrellas (AS-0173, AS-0181 to AS-0191).
  Built (AS-0177): rows are data in `game/data/missions.js` (kind `missions`: `{ id, n, es, en, icon, steps, reward }`; n contiguous
  from 1; a new mission = a new row). `SA.missions` (`game/missions.js`, pure) keeps progress in the save as optional
  `missions: { done: [id], active: { id, step, seed, replay } | null }` (no version bump). `list()` gives each row a status
  `done | active | available | locked`; `start(id)` (called only by the station board, gated by `create({ canStart })`) refuses
  `locked`, `unknown` and `busy` (one active at a time); replays get a fresh `seed` (runner picks other spots) and `complete()`
  returns the one-time `reward` only on the first completion. `advance()` steps, `abandon()` drops the active one (back to available/done).
  The board UI (AS-0180) and step runner (AS-0178) build on this; the world never starts a mission.

- **Story animals and baby variants (AS-0232, slice 1 of Mission 1):** `cerda` (la cerda) and `cerdito` (el cerdito) are rows in
  `game/data/animals.js` with `story: true`: not built into the world, not in clue rounds, random mission picks or the album;
  the mission places them (render code builds a story animal on demand from `SA.animalPlan.plan(animal)`). The piglet is a data row
  made with `SA.animals.babyParts(adultParts, { scale: 0.55, headScale, eyeScale })` and marked `baby: { of: 'cerda', ... }`, so a
  bigger head and eyes on a ~55% body need no engine code. `animal.voice` is a vocab key (`phrase:oinc`, baby `phrase:oincbebe`); a
  vocab entry's optional `pitch` (1 = normal) is applied by `SA.audio.say` when it falls back to speechSynthesis. `rosa` is a colour.

- **Mission spawns and step targets (AS-0233, slice 2 of Mission 1):** a mission row may declare `spawn: { baby, mama, minApart? }` (animal ids,
  so a replay can use another species) and each step may carry `at: 'baby' | 'mama'`. `SA.missionSpawn` (`game/mission-spawn.js`, pure)
  places both animals deterministically from the run's seed in the mamá's biome: inside the map, dry flat ground off the river/pond banks,
  outside the station, the spawn circle and every solid (the player's obstacle list), at least `minApart` (14) apart. `sync()` follows
  `SA.missions.active()` (places on a new run, clears when none; a reload re-places identically). `SA.missionRuntime.target()` returns the
  current step's `{ x, z, role, id }` (piglet for find, mamá for follow and the photo): **the compass (AS-0228) reads that**. A `find`
  step is met by walking up to the piglet (`SA.missionSpawn.locate`). `render/mission-spawn.js` draws them through
  `SA.render.animalBuilder(THREE)` (the same builder as the world animals) in their own `missionAnimals` group; while the baby waits
  it shows a blue tear, shivers and whimpers (`SA.audio.sfx('whimper')`, quieter with distance); mamá turns her head, worried.
- **The baby follows (AS-0234, slice 3 of Mission 1):** `SA.missionBaby` (`game/mission-baby.js`, pure) makes *using* the waiting baby
  (tap/click on it, or E / Enter: it is an `npc` use target `{ id: 'baby' }` in scene.js's `npcs()` list) report `found`; walking up to it
  still works through the runtime. While the `follow` step is current it walks behind the player through `SA.follow.stepAll` (its `solids`
  arg may be the walk-list **function**, resolved there). It hops and squeaks once when found, and within `EXCITE_DIST` (12) of mamá it
  bounces and squeaks, more and faster the closer it gets (`excitement(d)`), a warmer/colder hint. Telemetry: `mission.babyFound`,
  `mission.babyExcited`.
- **The reunion (AS-0235, slice 4 of Mission 1):** `SA.missionReunion` (`game/mission-reunion.js`, pure) is who reports `followed`: when the
  following baby is within `REUNION_DIST` (2.6) of mamá, `SA.missionBaby.update` calls `check`, the follow step ends (the baby is released
  and stays beside mamá) and the next step asks for the family photo; the photo completes the mission with its reward once (AS-0230).
  The view says `reunion: true` for one frame, and `SA.render.createMissionSpawn` bursts hearts and nuzzles. The line `💕 ¡La familia está junta!`
  is the toast (`onReunion` hook in main.js); `SA.audio.say` speaks `phrase:mama, cria, bebe, familia, familiajunta` (la mamá, la cría, el bebé,
  la familia, ¡La familia está junta!) about 1.7 s later so the new step line is heard first.
- **Rescue log and badges (AS-0235, AS-0167):** the save has an optional `rescues: [{ kind, mission, animal?, key?, animalId?, need?, biome?,
  night?, date? }]` (capped 200, `SA.rescueLog.record` in `game/rescue-log.js`): one row per finished rescue. A care/encounter rescue
  records `{ animalId, need ('thorn'|'hungry'|'tangled'|'scared'; old rows may hold 'mud'), biome, night }`; a story rescue records a `kind` (the reunion logs `reunion`,
  idempotent per mission + seed). `save.badges` holds earned badge ids. Badges are data rows in `game/data/badges.js`
  (`rule: { count, kind?, animalId?, need?, biome?, night? }` counts rows matching every field; `{ album: 'all' }` reads
  `SA.album.progress()`); species get bronce/plata/oro at 1/5/15. `SA.badges` (`game/badges.js`) gives `check(rescues?)` (ids earned for the
  first time, saved, returned once) and `progress()` (`[{ id, have, need, earned }]` for the station's board). **Wired:** encounters call `SA.rescueLog.record` (AS-0245); plain care
  rescues do not yet, and the photo flow `SA.badges.check()` after `SA.album.add` (sticker/board tickets).
- **Mission compass (AS-0228):** while a story step has a world target (`SA.missionRuntime.target()`, i.e. the step's `at`), one big
  yellow arrow (no text, no numbers) sits near the top centre and points toward it relative to the camera yaw, so it turns every frame.
  `SA.compass` (`game/compass.js`, pure): `angle(player, target, yawDeg)` (0 = right, PI/2 = straight ahead), `evaluate(...)` (hidden when
  there is no target, when reached (< 2.5), or when near (< 8, +2 hysteresis) AND on screen; inside 22 it pulses and shrinks to 70%),
  `place(vp)` (top-centre, slid by `SA.hintPointer.avoid` clear of the prompt pill, star badge, menu column, hotbar, joystick, touch
  buttons and `controlRects`) and `create({ track })` (telemetry `compass.shown { role }` / `compass.hidden { reason }`, at most one per 3 s).
  `game/ui/compass-view.js` is the DOM arrow (`pointer-events: none`). **Any new step kind or mission gets the compass by giving the
  step an `at` (or by extending `SA.missionSpawn.target`); never special-case a mission here.** It is separate from the Scout & Spot hint
  arrow (`SA.hintFlow`), which is idle while a mission runs.

## Debug teleport (AS-0590)

`index.html#at=x,z` starts the player on the ground at that point (`SA.debug.teleport(x, z)` does the same at runtime;
`game/debug.js`, registered by `camera-rig.js`'s `teleport`). No hash or a malformed one changes nothing. For browser
checks of the giant canopies at (10.4, 9.2), (30.6, -5.6), (45.4, -22.9), (46.6, 25.8); it adds no UI or network calls.

## Debug open-a-board (AS-0600)

`index.html#open=<board>` opens a station board or page at boot: `grownup` (Para grandes), `missions`, `badges`, `friends`
(Mis amigos), `photos` (Mis fotos), `seen` (Animales vistos) or `wardrobe`. `SA.debug.parseOpen(hash)` is the pure parser
(unknown or missing -> null); `main.js` wires each id to its view. It combines with `#at=` (`#at=1,2&open=grownup`), adds no
UI or network calls, and with no or an unknown hash normal play is unchanged.

## Debug follower (AS-0617)

`index.html#follow=<animalId>` starts with that animal as your follower, standing between a tree and a rock, so browser
shots can capture follower states (ghost squash, pop-behind). `SA.debug.parseFollow(hash)` is the pure parser (missing,
malformed or unknown animal id -> null); `SA.debug.followSpot` picks the tree + rock pair (from `SA.decorPlan`) nearest the
`#at=` point, or the spawn without one, and without `#at` the player is stood 3 m from that pair. `SA.friend.debugFollow(id, spot)`
keeps the friend in memory only (never saved); picking a friend on the Mis amigos board replaces it. Combines with `#at=`
and `#open=`; adds no UI or network calls; with no hash nothing changes.

## Debug treetop (AS-0628)

`index.html#canopy=<animalId>` starts the avatar up the nearest palm canopy with that animal perched in the same palm, so browser
shots can capture the treetop camera. `SA.debug.parseCanopy(hash)` is the pure parser (missing, malformed or unknown animal id ->
null; the game has no `crow`, use a tree dweller such as `tucan`, `mono` or `buho`); `SA.debug.canopySpot` picks the palm nearest
the `#at=` point (else the player) and a `SA.perch` branch spot. `main.js` wires `stage.ambient.debugPerch(id, tree)` (swaps that
species' first instance onto `SA.perch` hopping in that palm, any species) and `rig.teleport` + `rig.climbTree`. Never saved; no
UI or network calls; with no hash nothing changes.

## Debug mission start (AS-0629)

`index.html#mission=<missionId>&step=<n>` (step defaults to 0) starts that mission at that step, so browser shots can reach a late
step from disk. `SA.debug.parseMission(hash)` is the pure parser (missing or malformed hash, unknown mission or a step outside the
mission's steps -> null). `SA.missions.debugStart(id, step)` writes the active mission straight to the save, ignoring the lock,
night and station gates (a first, real debug write: no hash, no change). Like `#follow=`, the player stands by the nearest tree +
rock pair (unless `#at=` is given) and `SA.missionFriends.debugGather` puts the friends the chosen step already invited beside
that wall. No UI or network calls.

`index.html#stats` (AS-0735, `game/render/render-stats.js`, combinable: `#at=1,2&stats`) shows a small bottom-left overlay with the last
frame's draw calls and triangles (`renderer.info.render`) and sets `window.SA_STATS = { calls, triangles,
points, lines, geometries, textures, frame, updatedAt }`, refreshed every 500 ms. Browser tools read it for true perf numbers (AS-0734).
In three.js r128 `render()` draws the shadow map before it auto-resets `info`, so the stats module sets `renderer.info.autoReset = false`
and calls `info.reset()` once per frame just before `stage.render` (`stats.begin()`): the counts then include the shadow pass (and any other
`renderer.render` in that frame, e.g. a photo capture). Without the hash `main.js` never creates it: no overlay, no per-frame work. `#stats=0|off|false` is off.

## Chunked instancing (AS-0730, slice 1/5 of AS-0698)

World-spanning InstancedMeshes must not set `frustumCulled = false`: r128 culls by the GEOMETRY's bounding sphere, which for an instanced unit
shape is wrong. Build them with `SA.render.chunkedInstances.build(THREE, { group, items, layers })` (game/render/chunked-instances.js): the pure
`SA.chunks` (game/chunks.js) splits the items into square ground cells (`SA.chunks.CELL`, 64 m: measured on today's 224 x 72 map, 32 m added
draw calls) and one InstancedMesh per cell per layer is made, each with its own geometry (shared attribute buffers) carrying the bounding sphere
of its instances. Pools that follow the player (ground cover) re-fit one sphere per refill with `chunkedInstances.setSphere`. Retune `CELL`
when the world doubles (`test/chunks-draw-budget.test.js` prints draw calls and triangles at fixed viewpoints).
**AS-0743 re-measure on the shipped 320 x 100 map** (no `#stats` hash exists; seeded node run with real three.js frustum tests, chase camera, low-quality far 170):
the whole chunked scenery is 24 looks / ~126k triangles unchunked; walking the map end to end (3 rows, both headings) at `CELL` 64 draws p90 22 calls,
max 36, triangles p90 106k, max 124k; other cell sizes: 32 m p90 28 / max 38 calls, 96 m p90 22 / max 23 calls but no triangle culling (p90 124k). Costs
differ by < 15% either way, so 64 stays; `test/chunks-draw-budget.test.js` pins the walk (<= 40 calls, p90 <= 26). Real-GPU fps could not be measured
here (no GPU / eval in the sandbox); health.json's `fps_p10_7d` is the live check. Walking times from the station at 4 m/s
(`test/world-walk-times.test.js`): bosque centre 8 s, selva 12 s, montaña 28 s, desierto 32 s, trail start 18 s, summit 52 s (running is 2.5x faster), farthest corner ~43 s.

**Slice 2/5 (AS-0731)**: nothing but the sky and stars (`daynight.js`) may set `frustumCulled = false` (`test/chunks-world-meshes.test.js` greps all of
`game/`). Stream stones, water pebbles and reeds are chunked per cell. Plain merged meshes (water and foam ribbons, bridges, rope bridge, lookouts, logs,
desert arch) stay ONE draw call each and simply keep three.js's default bounding sphere computed from their vertices (splitting them per cell would add draw
calls to every view). Small local InstancedMeshes (oasis palms, animal markings) use `chunkedInstances.fitInstances(THREE, mesh, pad)`, which fits a sphere to
the mesh's own instance matrices; the waterfall spray gets a fixed local `setSphere`. A mesh with its own geometry (these helpers) shares the source's vertex
buffers, so `mesh.geometry` is no longer identical between animals of one species (the attributes are). Measured at 8 chase views (4 biomes x east/north):
draw calls of these meshes 33 -> 0..8, triangles 12110 -> 0..8952 (printed by the test).

**Slice 3/5 (AS-0732)**: per-frame logic only near the player. `SA.simLod` (`game/sim-lod.js`, pure, after `quality-detail.js`) picks an update period from the
distance to the player: within `near()` (= the fog start, 70 m x `SA.qualityDetail.fogScale`) every frame, out to 2x that every 3rd frame, beyond every 6th
(each entity has its own phase so they spread over frames). A skipped frame adds its dt to the entity's `acc`; the next run gets it all (capped at 0.3 s), so far
animals still move at the right speed (`render/ambient.js` feeds it to `SA.wander` in <= 0.1 s steps). Nothing sleeps for good. Always full rate: pinned mission
targets, animals with a care cue or loop, the following friend and animals with a need (`SA.simLod.isPriority`, wired in `scene.js`). `SA.simLod.stats`
({ran, skipped}) is the debug counter. A new per-frame loop over all animals or props should use `SA.simLod.step` the same way.

## Unchanged from the spec

Visual-first and low-reading, correct Spanish grammar agreement, never punish, original Easter-egg creatures (no
franchise copies), file:// with vendored three.js, data-driven content, privacy-safe local telemetry.

## Log

- 2026-11-29: avatar base body and face are rounded, no clown look (AS-0593, slice 1 of AS-0522). `game/render/avatar.js` builds no boxes: it shares one unit
  sphere (`ball`) and one tapered `CylinderGeometry` per size (`tube`), plus a thin partial `TorusGeometry` arc for the smile. Face: skin-colour nose bump,
  soft oval brows, no cheeks or lips. Arms are a tapered skin tube with a small hand and thumb (`parts.hands` = `armL/armR.children[2]`); the **sleeves belong to the
  top style** in `avatar-styles.js` (`camisa` = plain shirt with buttons, no ruff or badge). Backpack is rounded with straps over the shoulders. Hair, glasses, lashes and
  trims in `avatar-styles.js` still use a few boxes (later slices of AS-0522, as does the scientist's lab coat). Default kid meshes (draw calls): 46 before, 51 after (smile,
  thumbs, buttons and sleeves are new); distinct geometries 46 before, 10 after (one shared sphere, cached cylinders).
- 2026-11-29: avatar hair and the girl's lashes are rounded, no boxes (AS-0594, slice 2 of AS-0522). Every hair style in `avatar-styles.js` starts from `cap()`: a
  crown (`SphereGeometry` segment, theta 0..1.1, ends above the brows) plus a back shell to the nape that skips the ears, at r 0.27-0.285 over the r 0.26 head (the thin
  buzz shell stays centred, r 0.27, so it never z-fights). Locks, ponytail and plaits are `strand([[x,y,z,r]...])`: round joints joined by tapered tubes (rotation.x/z from
  the segment direction); curls are clusters of small balls; lashes are thin tapered tubes lying on the face. Only the glasses frames still use boxes (a test asserts no
  `BoxGeometry` for any hair option, boy or girl, with or without the sombrero). Keep hair out of the eyes/brows box and the ears, and under the sombrero (curl tops <= 1.65).

- 2026-11-29: avatar glasses and the scientist are rounded; no `BoxGeometry` is left in the avatar or scientist (AS-0595, slice 3/3 of AS-0522). Tops, bottoms, shoes and the
  sombrero were already round after AS-0593/0594; this slice rebuilt the **gafas** (a `TorusGeometry` rim per eye turned to follow the head, `rotation.y = ±asin(0.09/R)`, wire at
  R 0.256 from the head centre so it neither floats nor sinks; a thin bridge and three tube segments a side to the ear; bright blue so it shows on every skin tone), the
  **skirt** (round waist, one tapered flare, a torus hem at y 0.39 so the thighs show) and the **scientist** (`game/render/scientist.js`: round coat chest + tapered skirt,
  collar ring, shoulder yoke that hides the backpack straps, long sleeves with cuffs, grey streak of thin ellipsoids on the crown, torus-rim glasses with round lenses, clipboard
  and pen as ellipse-section slabs and tubes; own shared sphere/cylinder/torus caches). The sudadera now ends at the waistband and a small crotch ball in `avatar.js` closes the
  gap between the legs. `test/rounded-clothes.test.js` builds every gender x hair x top x bottom x shoes x accessory combo and the scientist against a stub THREE and asserts no
  box (the only allowed exception, listed in the test, is the scientist's invisible 1.5 x 2.6 x 1.5 pick volume), nothing floating, hands present and glasses on the head's surface.
  Draw calls (visible meshes): default kid 52 -> 53 (crotch ball); gafas add 19 box meshes -> 9 (2 rims, 6 arm tubes, bridge); skirt 3 -> 4 parts (hem torus); scientist ~70 -> 82
  (the coat is rounder, with a yoke, cuffs and four streak locks); geometries are shared (one sphere, cached cylinders and tori).
- 2026-11-22: mission compass (AS-0228): a HUD arrow points at the current mission step's target (the piglet, then mamá).

- 2026-11-22: pivot to third-person free roam, reach, climbing, inventory, tools, photo missions and album
  (tickets AS-0069 to AS-0085). Mouse/tap on a part works as well as Space.
- 2026-11-22: chase camera only. The care close-up ("on top of the player" view) is removed (AS ticket from Jason's playtest).
- 2026-11-22: no keyboard lock-in. Part-cycling with arrows/Escape is removed (AS-0093); keys always move the player, mouse/tap picks parts.
- 2026-11-22: one visible Space target. Whatever Space would act on gets a distinct outline (AS-0101; folds in AS-0100).
- 2026-11-22: clear spawn, never stuck (AS-0105); walk through flowers and small animals (AS-0106).
- 2026-11-22: Space jumps, E/Enter uses (AS-0111, AS-0112); run about 2.5x (AS-0110); walk on any ground, water never blocks (AS-0109).
- 2026-11-22: camera frames treetop animals automatically (AS-0116), jump in canopies (AS-0115), treetop tells (AS-0117).
- 2026-11-22: movement sounds: footsteps, landing, water and climbing (AS-0118, AS-0119, AS-0120).
- 2026-11-22: messages always win; the item-name chip only flashes on equip (AS-0121).
- 2026-11-22: any matching animal counts (AS-0122); rescue missions: find, help 1-2 times, photo proof (AS-0123 to AS-0125).
- 2026-11-22: double jump: Space again in mid-air (AS-0126).
- 2026-11-22: realistic animals, starting with the camel (AS-0127); parts light up only while helping (AS-0128).
- 2026-11-22: higher-fidelity world, 2x map, biome landmarks, detailed avatar/animals, more animals and species (AS-0129 to AS-0140).
- 2026-11-22: research station start, scientist briefing, photo board, character customizer (AS-0141 to AS-0144).
- 2026-11-22: declutter: one HUD layout with no overlaps, small mission pill, one menu (AS-0147 to AS-0149).
- 2026-11-22: animals keep an arm's length apart (AS-0153).
- 2026-11-22: small inventory: no flor/hoja, strawberries are the only food (AS-0154, AS-0155).
- 2026-11-22: cactus prick bounce-back (AS-0156); auto-climb by pushing into a tree (AS-0157).
- 2026-11-22: bridges, rope bridge between peaks, ladders and lookout towers (AS-0158 to AS-0160).
- 2026-11-22: climb anything too steep: generic climb targets, climbable peaks with summits, climbable station (AS-0163 to AS-0165).
- 2026-11-22: treetop to treetop jumping with landing assist (AS-0166).
- 2026-11-22: intro talk gives the story (animals need help); the scientist always stays at the station (AS-0142).
- 2026-11-22: badges/stickers, naming, day/night with sleeping animals, mamá missions, waterfall treasure, animal friend (AS-0167 to AS-0175); jump over rocks (AS-0176).
- 2026-11-22: encounters vs missions: roaming encounters, ordered missions started only at the station board, replayable (AS-0177 to AS-0191).
- 2026-11-22: the scientist NPC stands on the station porch beside the door (AS-0203): `game/npc.js` (pure post, idle/wave by distance with hysteresis, `SA.npc.create()` tracker) and `game/render/scientist.js` (the kid avatar plus lab coat, glasses, clipboard; reads the clipboard, waves when near). She never wanders and is a solid circle in the player's obstacles. Since AS-0212 the player spawns straight in front of her, facing her (her post lives in `SA.station.layout().scientist`).
- 2026-11-22: map is about 2x (AS-0247, slice 1/3 of AS-0129): `SA.map.BOUNDS` x -112..112, z -36..36; four 56-wide strips in `SA.map.STRIPS`; river (x -28), pond (31, 14), ford (z 27) and the mountain/dune ramps (`MOUNTAIN_EDGE`/`DUNE_EDGE`, derived from STRIPS) sit inside their biomes; peaks live in the montana strip. Never hardcode a map size or border: read `SA.map.BOUNDS` / `STRIPS`.
- 2026-11-22: decor and pickups cover the 2x map (AS-0248, slice 2/3 of AS-0129): placement is the pure `SA.decorPlan.plan()` (game/decor-plan.js; render/decor.js only builds meshes from it), dealing each rule round-robin into the four quadrants of every strip. `SA.pickups.layout` does the same and also refuses the spawn clearing and station footprint. Counts are data (`SA.decorPlan.RULES`, game/data/pickups.js); add new scenery as a RULES row so it is spread, bounded and dry by construction.
- 2026-11-23: animals and mission anchors cover the 2x map (AS-0249, slice 3/3 of AS-0129): `SA.animalPlan.placements` deals each biome's animals into its four quadrants (`SA.animalPlan.quadrants(biome)`: sw, ne, se, nw order, split at the strip centre and z = 0), on flat dry ground off the spawn and station. A biome with fewer animals than quadrants gives each empty quadrant to a ground animal as wander area (`radius`, passed to `SA.wander` via `group.userData.wanderRadius`); there is still one instance per species (everything is keyed by animal id). Mission 1's pigs are at least 24 apart (`spawn.minApart`) inside the mamá's whole strip.
- 2026-11-23: mountain species (AS-0269, slice 2/3 of AS-0131): `oso`, `llama`, `condor` are appended last in `game/data/animals.js` (montana now has 5; appending keeps earlier species' herd homes in place). New part `cuello` (el cuello: the llama's long neck, its own part so "cuello largo" and "Toca el cuello" work; the head-fit test treats cabeza + cuello as one chain). Two new clue templates, `part-size-alas` ("alas grandes", the condor) and `part-length-pelo` ("pelo largo", the oso), make each newcomer the unique answer of a level-1 clue. The condor's white collar is the existing `plumas` part. Voice clips come from `scripts/voices.js` (never hand-edited), so the new names speak via speechSynthesis until it is re-run.
- 2026-11-23: forest and jungle species (AS-0270, slice 3/3 of AS-0131): `ciervo`, `ardilla` (bosque) and `jaguar`, `perezoso` (selva, perch 'tree') are appended last in `game/data/animals.js`; every biome now has 5 regular species (a test in `test/animals.test.js` keeps it so). New parts `manchas` (the jaguar's spots) and `garras` (the sloth's claws) plus two templates, `part-size-manchas` ("manchas grandes") and `part-length-garras` ("garras largas"), give each a unique level-1 clue; the ciervo is the one "cuernos largos" and the ardilla the one `rojo` animal. With 5 species for 4 quadrants no biome has a spare quadrant, so no roaming wander area is handed out any more. Voice clips are still generated by `scripts/voices.js`; new names use speechSynthesis until it is re-run.
- 2026-11-23: biome ground plants (AS-0295, slice 2/3 of AS-0133): plants are data in `game/data/plants.js` (kind `plant`: biome, family, shape, count, scale range, three tints, sway; always soft, validated at load). bosque bushes + ferns, selva big-leaf plants + vines, desierto dry shrubs + three small cactus shapes (the big blocking saguaro stays decor), montana alpine flowers + low pines. `SA.groundCoverPlan.plan()` places them after the grass; `game/render/plant-shapes.js` builds each `shape` as one merged geometry and `render/ground-cover.js` draws every plant as one InstancedMesh pool with the grass's shared sway. A new plant = a data row plus (if new) a shape builder; engine code never names a biome. Anything that must block the player belongs in `game/data/decor.js` instead.
- 2026-11-29: ground plants stay out of solid scenery (AS-0297): `SA.groundCoverPlan.plan` nudges any plant (not grass) that lands inside a tree, rock or cactus footprint (`SA.decorPlan` seed 42; data radius from `game/data/decor.js` x placed size + 0.15) out to the footprint's edge, or drops it if that spot is illegal. No extra random rolls, so it is deterministic and plant counts barely change; `game/ground-cover-plan.js` must load after `game/decor-plan.js`.
- 2026-11-22: followers (AS-0172): `SA.follow` (game/follow.js, pure) walks the player's breadcrumb trail at 1.5-2 units, hops the player's jumped gaps, steers around solids and water, and pops (`f.pop = {fromX, fromZ, x, z}` for sparkles) just behind the player when more than 15 away or stuck over 3 s. `SA.follow.stepAll(followers, player, solids, dt)` lines up several (baby, then friend). The mamá mission, animal friend and renderer tickets should use it, not re-implement it. AS-0551 (replaces AS-0238's wait-at-the-edge/`f.hold`): water is walkable for followers; they swim after the leader at 0.8x speed, `f.swim` is true in water (views expose `swim`; renderers sit the body at `SA.follow.swimY(t, phase)`, just under the surface with a small bob), crumbs are recorded while the leader wades, and a far/stuck pop may land in water. "Stuck" means no net progress toward its target, and the trail is cleared whenever the leader comes back within `GAP_START`, so it follows fresh footprints. AS-0552 (helpers in game/follow-unstick.js, `SA.followUnstick`; load it before follow.js): when steering makes no progress for 0.5 s the follower hops the blocking solid (h <= 2.5, or no h and r <= 1.5; `f.hop.peak` sizes the lift), else ghosts straight through solids toward the next crumb for up to 1.5 s (`f.ghost` set, ends outside every solid, never through another follower); stuck/escaping over 2 s (`f.lost`) or more than 12 behind pops it behind the leader (dry preferred). A follower is only ever inside a solid while `f.hop` or `f.ghost` is set. No per-animal special cases.
- 2026-11-23: terrain detail (AS-0291, slice 1/2 of AS-0132): ground colour is the pure, seeded `SA.terrain.groundColor(x, z, height, seed[, out])` (game/terrain-color.js, after map.js). `render/world.js` paints every vertex (1 m segments) with it; each `SA.map.STRIPS` id has a style (bosque greens with dry and flower patches, selva dark soil and moss, desierto ripple stripes, montana scree and snow by height) and borders blend over `2 * SA.terrain.BLEND_HALF` = 6 m. Add a new biome look as a style there; pass `out` to avoid allocation.
- 2026-11-23: desierto dunes (AS-0307, slice 1/4 of AS-0136): `SA.map.duneHeight` is big seeded rolling dunes (crests ~1.5 to 4.4) with fine wind ripples, fading in over 14 m from `DUNE_EDGE`. `SA.map.MAX_WALK_SLOPE` (0.7 rise/run) is the walkable limit; `test/dunes.test.js` samples the desierto and its border and keeps every slope under 75% of it, so any new terrain feature there must too. Terrain stays in `groundHeight` only; the ripples are real geometry (the 1 m mesh), the existing `SA.terrain` desierto stripes shade them.
- 2026-11-23: desierto landmarks (AS-0308, slice 2/4 of AS-0136): `SA.desertPlan` (game/desert-plan.js) seeds one rock arch and one oasis (pool + 5 palms) on the flattest dunes, inside the desierto and clear of borders, spawn and station. `solids()` (pillars, pool, palm trunks; the gap under the arch stays open) goes into the scene.js obstacles; `near(x, z, pad)` is how decor, ground cover, pickups, animal-plan and wander keep out. Rendered by game/render/desert-landmarks.js (arch merged, palms InstancedMesh). Any new desierto landmark follows the same plan/solids/near contract.
- 2026-11-23: montaña trail, boulder field and snow (AS-0309, slice 3/4 of AS-0136): `SA.mountainTrail` (game/mountain-trail.js, loads BEFORE map.js, pure) is a ~95 m switchback polyline (three legs 10 m apart joined by rounded hairpins) from the bosque border up a summit ridge (`DOME`, a bell across x that SA.map reads). `SA.map.mountainHeight` carves it: along the line the ground follows a monotone, smoothed profile of the surrounding terrain (steady grade, tested far below `MAX_WALK_SLOPE`), blending back over a 2.2 m shoulder that never reaches the next leg; mountain lumps are flattened near the trail. The ground colour (`game/terrain-color.js`) draws it as lighter gravel, like the forest paths; snow is white above ~3.8 m, so the summit is white. `SA.mountainPlan` (game/mountain-plan.js) seeds 4 boulder clusters (SA.rocks 'montana' specs) off the trail, borders, spawn, station and peaks; same `solids()` / `near()` (trail + field, for decor and plants) / `inField()` (field only, for pickups and animals, which may use the trail) contract. Rendered by game/render/mountain-boulders.js (InstancedMesh per kind+variant, per-instance colour). New mountain features must keep clear of the trail (`SA.mountainTrail.distance`).
- 2026-11-24: montaña waterfall (AS-0310, slice 4/4 of AS-0136): `SA.mountainPlan.get().waterfall` (same seeded plan, drawn after the boulders so their layout is unchanged) is a 3-block stone cliff backed into an uphill (-x) slope with a round pool at its foot; the sheet falls down the +x face into it. It is the flattest of a long seeded search, 4.8 m footprint, off trail, borders (3.5 m), spawn, station, peaks and boulders. The pool is water, not terrain (like the desierto oasis): `solids()` includes the pool and cliff (tall, never jumpable), `inField()` (animals, pickups) and `near()` (decor, plants) include the footprint, `inPool()` is the pool alone. Rendered by game/render/waterfall.js: the sheet's stripes scroll in a shader (`uScroll`), 14 spray blobs are one InstancedMesh rewritten from typed arrays in `update(dt)` (scene.js calls it each frame); nothing is allocated per frame.
- 2026-11-24: day/night cycle (AS-0170): `SA.daynight` (game/daynight.js, pure) is one clock, `create({t})` / shared `instance()`: day 7 min, dusk 45 s, night 2.5 min, dawn 45 s (data constants), `phase()`, `light()` (never below `MIN_LIGHT` 0.3), `dark()` 0..1 (what every visual follows), `isNight()`, `sun()` / `moon()` arcs, `onPhase(fn)`, `sleep()` (dusk/night -> start of dawn). Saved as optional `save.daynight = { t }` every ~5 s (no version bump); a new game starts 30 s into the day. `main.js` ticks it before `stage.render`; at night start / dawn start a soft voice says '¡Buenas noches!' + la luna + las estrellas / '¡Buenos días!' + el sol (vocab `phrase:buenasnoches|buenosdias`, `thing:noche|luna|estrellas|sol`). `render/daynight.js` only reads the clock: sky + fog colours, sun disc and shadow-light direction (it writes `SA.render.SUN_SHADOW.offset`; sun-shadow re-aims when it changes), moon, two twinkling star sets, bosque fireflies, a blue `rim` DirectionalLight from behind (animals stay readable) and the station's glowing window, porch lamp bulb and one always-present PointLight (`render/station-night.js`). New lights must stay constant in number (intensity 0 by day) so shaders never recompile. The station bed (`layout().bed`, `SA.station.bedTarget()`, source 'bed', E / Enter or a tap) calls `SA.sleepView.use()`: fade, `clock.sleep()`, '¡Buenos días!'; by day it answers "Es de día. Duerme por la noche 🌙" (AS-0381, `SA.bed` in `game/bed.js`: hint `🛏️ Dormir` / dimmed `🛏️ Dormir 🌙`, `notNow()`; `ui/bed-hint-view.js` is the chip above the hotbar while the bed is the Use target). **The bed stays: it is the station's hook for future rest features (do not remove it).** `SA.rescueLog.record` now defaults `night` to `SA.daynight.isNight()` (the badge rule for "at night").
- 2026-11-24: selva giant trees (AS-0388, slice 1/4 of AS-0137): `SA.junglePlan` (game/jungle-plan.js, pure, seed 388) places 3-4 giant trees (trunk 1.9 m, 15 m tall, canopy radius ~8) on dry gentle selva ground, 9 m inside the borders, 14 m beyond the pond's edge (its shore stays free for the waterfall slice), clear of spawn, station, lookouts and bridges, and 22 m apart (room for clearings and undergrowth paths). Same contract as `mountainPlan`: `get()`, `solids()` (tall, never jumped; scene.js adds them to the obstacles), `near()` (decor-plan and ground-cover-plan keep off), `avoidPoints()`, plus `targets()`: generic `kind: 'tree'` SA.climb targets appended to scene.js `climbables`, so the giants climb exactly like any tree (push into the trunk, Space, the top is a flat walkable disc at `topY`). Their canopy height is data: `SA.perch.KINDS.giant`. Each giant has seeded `vines` (start angle/radius/height, length, sway). game/render/jungle-giants.js draws them with shared geometry in ~6 InstancedMeshes (trunks, root flares, three canopy tiers, one mesh for every vine segment), static, no per-frame work. Later slices (clearing, undergrowth) must keep clear of `junglePlan.near()`.
- 2026-11-24: selva waterfall (AS-0389, slice 2/4 of AS-0137): `junglePlan.layout().waterfall` (seeded after the giants, so the trees don't move) is a small mossy cliff on the pond's shore whose sheet falls into the existing pond (no pool of its own; the pond already blocks walking). Its footprint circle (`cx, cz, r`) is in `junglePlan.near()` and `avoidPoints()`; its three cliff blocks are rock `solids()` (99 m tall, never jumped); it is clear of giant canopies, spawn, station, lookouts and bridges. game/render/waterfall.js is now parameterised by a site (`createWaterfall(THREE, { site })`; `local: true` sites are offsets turned by `yaw`; `moss` adds mossy caps; no `poolR` = no pool); `createJungleWaterfall` feeds it the selva site; scene.js updates both falls each frame (no per-frame allocation).
- 2026-11-24: selva undergrowth (AS-0390, slice 3/4 of AS-0137): `SA.junglePlan.undergrowth()` (game/jungle-undergrowth-plan.js, seeded) scatters ~50 patches of ferns and elephant-ear leaves over the selva. Clear walkways (a minimum spanning tree, half-width `JP.CORRIDOR_HALF`) join the entrance edge, every giant tree, the pond shore and the waterfall; no plant stands in one, in water, on a trunk, the spawn, the station, a bridge, a stream or a forest path. It is SOFT: no solids, so `junglePlan.solids()` and the obstacle list never see it and the player, animals and followers walk straight through. game/render/jungle-undergrowth.js draws it as two shared-geometry InstancedMeshes (plantShapes fern and bigleaf) with a shared vertex-shader sway; `update(dt)` allocates nothing. Later selva scenery should stay out of `JP.corridorDistance(x, z) < JP.CORRIDOR_HALF`.
- 2026-11-24: selva sunny clearings (AS-0391, slice 4/4 of AS-0137): `junglePlan.layout().clearings` (1-2 round open areas, r ~6 m, seeded after the waterfall so trees and falls do not move) are kept free of decor trees/rocks (`decor-plan`) and undergrowth via `SA.junglePlan.inClearing(x, z, pad)`; `clearingStrength(x, z)` tints the ground lighter in `terrain-color.js`. game/jungle-flowers-plan.js (`JP.flowersGet()`, seed 391, capped at 240) scatters 7 bright colours in the clearings, round them and along the undergrowth edges (never in a corridor); game/render/jungle-flowers.js draws them as 3 InstancedMeshes (stems, colour-per-instance blooms, centres) and game/render/jungle-clearing.js adds one additive light-shaft cone per clearing that fades at night. All soft: no colliders. The old `flor` decor rule (32) is unchanged.
- 2026-11-28: waterfall grottos and treasure (AS-0174): each fall hides a walkable cave. `SA.grottoPlan` (game/grotto-plan.js, pure) derives one site per waterfall (`montana`, `selva`) in the fall's local frame: the water curtain is a door into a 1.6 m tunnel through the MIDDLE cliff block (waterfall.js turns that block into a lintel when given `grotto`), then a round rock cave on the terrain (rock-wall solids `ring`, a gap faces the tunnel). The cave is placed straight behind the fall at full size unless the montaña's trail, boulders or peaks are in the way: then it shrinks (`scale`) and bends aside (`chamber.lz`). Plans changed to make it reachable: both `cliffSolids` are now two side walls (no middle solid), and the montaña `poolSolid` covers only the deep east half of the pool so you can wade to the curtain. `grottoPlan.near()` feeds `mountainPlan.inField/near` and `junglePlan.near` (scenery, animals, pickups keep out); scene.js adds `grottoPlan.solids()` to the obstacles. `SA.treasure` (game/treasure.js) keeps the save field `treasure: { opened: [siteId], cosmetics: [rewardId] }` (optional, no version bump): `open(siteId)` grants each chest's unique reward ONCE (`montana` -> `sombrero-explorador` hat for the customizer, `selva` -> `collar-dorado` for the animal friend) and earns the SECRET stickers `buscador-de-tesoros` (1 chest) and `dos-cofres` (2): badges now support `rule: { treasure: n }` and `secret: true` (hidden from the sticker book and Insignias until earned). Customizer / friend code should read `SA.treasure.has('sombrero-explorador' | 'collar-dorado')`; nothing draws the cosmetics yet. game/render/grotto.js draws the cave (rock dome, crystals, chest), hides the cliff and outer shell while you stand in the cave so the chase camera sees in, splashes + screen drips when you cross the curtain, and plays the treasure moment when you walk up to the chest (no button, no HUD hint): lid creaks open, gold light, "¡Un tesoro!" (spoken), then the reward's name, then it is saved. `SA.treasure.riddle()` gives the plain riddle line (since AS-0717 nothing shows it: `SA.scientistTalk` is gone): "Detrás del agua que cae... hay algo brillante." after 10 rescues until both chests are open.
- 2026-11-28: avatar options and save (AS-0430, slice 1/3 of AS-0144): the player's look is data. `game/data/avatar-options.js` (kind `avatar`, one item per category: gender boy/girl, skin x6 light to dark, hairStyle x6, hairColor, topStyle, topColor, bottomStyle shorts/trousers/skirt, bottomColor, shoes, accessory none/hat/glasses; every option has an `avatar:<id>` vocab key and a Spanish phrase, colour options carry the 4 agreeing adjective forms; validated at load) and `SA.avatar` (game/avatar.js, pure, both load BEFORE save.js): `defaults()`, `normalize(raw)` (anything in, valid avatar out), `apply(avatar, category, optionId)` (a new avatar; bad input changes nothing), `colors(avatar)` (hex for the renderer), `phrase(avatar, category)` -> `{ es, keys }` ("camisa roja", "pantalones cortos rojos", "trenzas negras": a colour agrees with its style's noun). `save.avatar = { v, gender, skin, ... }` (ids only) is normalized on every load/update, so an old or bad save gets the default look; it has its own format version `v`, so no save-version bump. `render/avatar.js` `createAvatar(THREE, avatar)` paints skin / hair / top / bottom / shoes colours from it (roles share one material each) and returns `setLook(avatar)` to repaint live; `main.js` passes `SA.save.get().avatar` through `createStage(..., { avatar })`. Styles (hair shape, skirt, accessory, gender) do not change the model yet: the picker UI (slice 2) and the style meshes (slice 3) come next, and save a choice with `SA.save.update({ avatar: SA.avatar.apply(...) })` then `stage.avatar.setLook(...)`.
- 2026-11-28: graphics quality controller (AS-0412, slice 1/3 of AS-0140): `SA.quality` (game/quality.js, pure, after telemetry.js) holds a level `low|medium|high` (start `high`, the old look). main.js feeds it `SA.quality.frame(dt, document.hidden)` each frame (1 s fps samples, hidden skipped); it settles 2 s, averages 4 samples, steps down under 40 fps and up only above 55 for 20 s, with cooldowns and a ban on re-raising a level that was just undone. API: `level()`, `params(level?)` (`grass`, `shadow`, `fogFar`, `pixelRatio` per level), `pin(levelOrNull)`, `onChange(fn({from,to,fps,params,pinned}))`. scene.js applies pixel ratio and the sun shadow map size (`SA.render.applyQuality`, game/render/quality-apply.js) at start and on change, and tracks `quality.change`. `grass` and `fogFar` are exposed but not yet consumed (later slices: ground-cover density, draw distance, a settings pin).
- 2026-11-29: mission step lines are voiced (AS-0271): every `line.es` in `game/data/missions.js` has a `phrase:paso-<slug>` entry in `game/data/vocab.js` with the same text. `SA.vocab.keyForText(es)` finds it and `SA.missionPill` speaks the KEY (so a recorded clip plays; Replay says the same key; unknown text still falls back to speaking the text). A new step line therefore needs a vocab entry (a test in test/mission-pill.test.js fails otherwise); run `node scripts/voices.js` on a Mac afterwards to record the new clips. Mission 1 also says `animal.voice` (`phrase:oincbebe`) when the piglet is used or tapped and on each cry within 11 m (`SA.missionBaby.voice(who)`; `'mama'` says `phrase:oinc`, not wired to a trigger yet).
- 2026-11-29: the Misiones board speaks vocab keys for its own strings too (AS-0586): each mission's `es` name is `phrase:mision-<slug>`, plus `phrase:continuar`, `phrase:cambiar-mision`, `phrase:espera-noche`. `SA.missionsBoard.keyFor(es)` finds the key (text fallback); each card row carries `key` and the view passes it to `SA.audio.say`. A new mission name needs a vocab entry (test/missions-board-keys.test.js); run `node scripts/voices.js` afterwards to record clips. A locked row's "Misión N" is still spoken as text.
- 2026-11-29: mission intro lines and the scientist's board lines are voiced (AS-0496): every `intro.es` in `game/data/missions.js` has a `phrase:intro-<slug>` vocab entry with the same text (plus `phrase:vamos` and `phrase:lograste`; `¡Nueva misión!` is `phrase:nuevamision`). `SA.missionsDialogue.keyFor(es)` finds it; the Misiones board speaks the KEY (`view().key`, `celebration().keys`). A new intro line needs a vocab entry (test/missions-dialogue.test.js fails otherwise); run `node scripts/voices.js` on a Mac afterwards to record the clips.
- 2026-11-29: no mesh taps for photo credit (AS-0420). Every mission photo comes from the shutter (`SA.photoMissions` frames the subject, then calls the mission module's `snap(player)`). The render files `game/render/mission-{hatch,party,doctor,log,nest,pantry,home,race,letter}.js` keep only their non-photo taps (brush, give, share, talk, put, retry, touch); a tap on the photo subject does nothing. `render/mission-hatch.js`, `-party.js` and `-letter.js` no longer return a `tapAt`.
- 2026-11-29: gentle stuck nudge (AS-0513, goal not-stuck). `SA.stuckNudge` (`game/stuck-nudge.js`, pure; thresholds 8 s and 15 s since AS-0680 (were 12 / 20), in `game/data/stuck-nudge.js`, kind `stuckNudge`) says when a clue round (the mission `find` step) or a care task with no correct answer is at nudge level 1 then 2. `SA.stuckFlow` (`game/ui/stuck-flow.js`, polled in the `main.js` loop) at level 1 (~8 s) publishes the glow target silently; at level 2 (~15 s) it widens it and replays the prompt once through the controller (AS-0680 moved the replay from level 1 to level 2). Each level counts one hint (`mission.hint()` / `care.nudge()` / `round.nudge()`), so `round.complete.hints` includes the nudges; telemetry `round.nudge {kind, level}`. `SA.render.createStuckNudgeFx` (`game/render/stuck-nudge-fx.js`) pulses the target animal (clue) or the asked-for part (care); level 2 adds the whole animal, a soft ground ring and, in a clue round, dims the nearest wrong animal. No text, never ends a round, no penalty. Verified in a browser (AS-0514, day and night, conejo / oso / tortuga): the glow and ring read clearly; the ring now has `depthTest: false` so sloped ground never clips it. Voices cut each other (`SA.audio.say` stops the previous one), so the (level 2) replay checks `SA.audio.speaking()` (via `stuckFlow`'s `busy`): while an animal's own call is playing it waits, then replays once, and skips the replay after `replayMaxWaitSeconds` (data, 4 s); the glow and the hint still happen.
- 2026-11-29: rounded animals, slice 1/3 of AS-0523 (AS-0533): new `SA.parts.BUILDERS` `capsule`, `ellipsoid`, `tube`, `curl`, `leaf` (unit geometries in `game/render/animals.js`, shared via the `geos` cache; `game/animal-plan.js` turns a back/front `tube`/`curl`/`capsule` like a cone/cylinder); default builders for alas / aletas / plumas are `leaf` and pelo is `ellipsoid`. Art pillar added to the standing preferences: living things are smooth and rounded, inanimate scenery stays low-poly. Slices 2/3 move the animals' own `box` overrides (ears, snouts, feet, tails) and the player / scientist to the new builders.
- 2026-11-29: need help bubble (AS-0540, slice 1/3 of AS-0529): every need in `game/data/needs.js` carries `help: { icon, why, key }` (vocab keys `phrase:ayuda-*`, English in the vocab `en`; each line <= ~4 words; validation rejects a need without one, so new needs explain themselves). `SA.needHelp` (`game/need-help.js`, pure) picks the ONE needy animal the player faces within `REACH` 5 m (40° half-angle, hysteresis) and returns two rows (need icon + what is wrong, help icon + how to help); a met need leaves `encounterFlow.needs()`, so its bubble fades. `game/render/need-help-bubble.js` draws it as one pooled sprite above the need icon. A wrong item on an encounter's care task toasts the how-to-help line (`careFlow` option `helpLine`), never a 'wrong' message.
- 2026-11-29: help bubble for hands tasks (AS-0541, slice 2/3 of AS-0529): `SA.needHelp.isHands(need)` is decided by rule (need.care -> careTasks.action -> actions.item === 'hands': today the scared belly rub and the leaf on a wing), never by animal/need id. With a tool equipped near such an animal, `handsHint` says pulse the bubble's help icon (the render swaps a normal and a 25% bigger icon texture) and light the HELD tool's hotbar slot (tapping it again empties hands; there is no separate empty-hand slot). A tool tried on it also pulses that slot ~2 s (`pulseHands`). Only the short help line is shown, never 'wrong'.
- 2026-11-29: progress dots for multi-tap care tasks (AS-0542, slice 3/3 of AS-0529): any non-feed care task with `rubs` > 1 (leaf tugs, thorn tugs, pets, brushing; by task data, never by animal id) gets `SA.needHelp.progress` (pure: `start/tap/state/end/dots`). The help bubble adds a third row of big dots (no numbers) under the help line; each right tap fills the next dot (the newest pops), `SA.careFlow` sparkles on the part, calls `view.cheer(text)` and speaks `phrase:bienotra` ("¡Bien! ¡Otra vez!") or `phrase:casi` ("¡Casi!") before the last tap; the cheer REPLACES the instruction (never repeated after a success). A miss changes nothing and says nothing. `fx.scrub` loosens what stays (leaf bits tilt, the thorn slides out) and returns the number removed; the last tap is the usual celebration.
- 2026-11-29: rounded tails, slice 2/3 of AS-0523 (AS-0534): every `cola` is ONE mesh with no `also` pieces and a rounded builder (`ellipsoid` fluffy, `tube` thin tapered, `leaf` flat feather fan, `curl` pig, `zigzag` for the spark mouse, now round bars with ball corners in `game/render/zigzag.js`); `tail()` in `game/data/animals.js` builds the entry; `test/rounded-tails.test.js` enforces it. Keep each tail's longest scale value where it was: the `cola larga` (>= 0.8) / `cola corta` (<= 0.4) clues read it (`SA.clues.lengthOf`).
- 2026-11-29: grotto rock sealed visually (AS-0573, part 2 of AS-0558): `SA.grottoShell` (game/grotto-shell.js, pure) describes the occluding rock in the site's local frame: tunnel `pillars` (one fat column per `grottoPlan` wall rock), roof `slabs` (cliff back face to inside the dome, taller than the dome so its doorway slot is covered), the three `cliff` blocks, and the `dome` (its doorway slot is now only as wide as the tunnel, `gapHalf`). `SA.grottoShell.blocked(site, a, b)` is a segment test used by `test/grotto.test.js` (rays from eye height all round must hit rock unless they pass through the curtain). render/grotto.js builds its tunnel meshes from the same data and hides them with the outer shell and cliff while you stand in the cave. If you change the cave or tunnel geometry in grotto-plan.js, the shell follows automatically; keep the ray test green.
- 2026-11-29: avatar stays readable (AS-0575): ground cover near the player or camera is hidden / shrunk by the pure `SA.groundCoverPlan.fadeAt` / `nearScale` (bands in `NEAR`, metres; applied in `render/ground-cover.js` at each refill, which now also triggers when the camera moves 1 m: `opts.getCamera`). When a trunk pulls the chase camera in (`clearK` below 0.9), `SA.camera.tightView(back, { fov, hudTop, camY })` (`game/camera-tight.js`, pure) solves a camera height, view-axis angle and fov bump that keep the avatar's head and hips on screen above the hotbar; the rig blends it in by `SA.camera.tightWeight(clearK)` (not up a tree, not inside the station). Tests: `test/avatar-readable.test.js`.
- 2026-11-29: jungle clearing sunrays checked in a browser (AS-0545, follow-up of AS-0530). The real `game/render/jungle-clearing.js` was rendered in headless Chrome against trunks and grass, from about 25 m away and from inside a clearing. From a distance the 3 ribbons are faint, thin, slanted streaks, not a single column. From inside, each is a soft ray with feathered side edges that fades out toward the top: no hard cap, no UFO-beam look. Constants kept (OPACITY 0.2, HEIGHT 9, RAYS 3, HALF_W 0.55); if they need tuning later, change only those constants at the top of the file.
- 2026-11-30: board cue for new players (AS-0636): while NO mission runs and one is left to start, `SA.boardCue` (`game/board-cue.js`, pure) is active. `ui/compass-view.js` then points the compass arrow at `SA.boardCue.target()` (the floor spot in front of the Misiones board; the arrow hides once the kid is there), and `render/station-board.js` makes the board's panel/frame glow (pulsing `boardCue.glow()`) with a floating bobbing 📋 sprite. All of it vanishes the moment a mission starts or the missions card opens. Using the scientist with no mission running opens the board at once when the kid is within `AUTO_REACH` (6 m) of it (`station.open('scientist')` plus the spoken `phrase:eligemision`); farther away the usual card shows and `boardCue.ping()` makes the glow beat strongly for 6 s. `scientistView.create` now takes `getPlayer`. No new text anywhere.
- 2026-11-30: tapping a free-roam animal answers (AS-0637): a whole-animal pick (no part) that the round / care / mission handler left `ignored` goes to `SA.animalTap` (`game/animal-tap.js`, pure; wired in `ui/prompt.js start`). It speaks `animal:<id>` via `SA.audio.say` (clip or speechSynthesis), toasts "🦊 el zorro" (the vocab Spanish carries the article) and hops the tapped instance with `fx.play(id, 'boing')`; the same animal within 1.2 s repeats nothing. Emits `animal.tap { animalId }`. Never a miss.
- 2026-11-30: first-seconds help (AS-0639): the scientist intro is now "¡Ayuda a los animales!" (4 words, 🐾, new key `phrase:ayudaanimales`; `phrase:recuerdo` stays in vocab, unused; run `node scripts/voices.js --only phrase:ayudaanimales` on the Mac for a clip). `SA.moveHint` (`game/move-hint.js`, pure) + `ui/move-hint-view.js` draw animated arrow keys + a WASD tag (a 👆 finger on touch) left of the avatar from the start until the first walking key / joystick / position change (never returns this session; gives up after 60 s). The hotbar slot minimum is 48 px (`HOTBAR_MIN`; ten slots wrap to two rows below ~576 px wide), icons are 55% and cost/count digits 30% of the slot.
- 2026-11-30: no raw Spanish text reaches `SA.audio.say()` (AS-0649, slice 3/3 of AS-0645; `test/say-keys.test.js` PENDING is now empty and must stay so). Mission `intro` and every step `line` carry a `key` (a `phrase:` vocab key; `game/data/missions.js` fails at load without one), `SA.missionPill.lineKey` returns it (a keyless line is silent). Care tasks carry `voice` (`phrase:cuida-*`, the verb part of the prompt) and `SA.care` builds `task.words = [voice, 'part:<key>']`; `SA.careFlow` speaks every task (offer and replay) as that key sequence via `SA.wordSeq`. A clue is spoken as `clue.vocabKeys` (`ui/prompt.js sayClue`). Stickers: `SA.stickers.speakKey(row)` (`badge:<slug>`, registered by `data/badge-vocab.js`) replaces `lines()`; the Pegatinas page speaks the row `keys` (name, goal) through `SA.nameVoice`. The pet greeting on a tap is `SA.nameVoice.forId(id, true)`. A typed (✏️) pet name stays the one documented raw-text exception (KEY_CARRIERS in the audit test). Run `node scripts/voices.js` on the Mac to record the new `phrase:cuida-*` clips.
- 2026-11-30: `scripts/voices.js --engine piper --piper <exe> --model <.onnx> [--length-scale 1.1] [--sentence-silence 0.15]` (AS-0644, `scripts/voice-piper.js`) renders clips with Piper (local neural TTS) + `afconvert` instead of macOS `say` (still the default). Same file names and `voice-clips.js` format, so the runtime and bundler are unchanged. The one-time Mac re-render steps are in `docs/VOICES.md`.
- 2026-11-30: (SUPERSEDED by AS-0666: `npcFade` / `game/camera-npc.js` / `fadeAvatarNearNpc` do not exist; see the chase-camera entry above, `SA.npcCull`) the avatar never hides the scientist (AS-0658): `SA.camera.npcFade(cam, player, npcs)` (`game/camera-npc.js`, pure, `test/camera-npc.test.js`) returns 0..1 when the avatar is on the camera -> NPC sight line (within 0.9 m of it, 6 m of her); `render/scene.js fadeAvatarNearNpc` eases it (`easeNpcFade`, ~0.3 s in, ~0.4 s out) into `avatar.setOpacity(npcOpacity(k))` (28% opacity at most). The camera itself is untouched, so AS-0531 / AS-0655 framing stays. Future NPCs: add them to the `npcs` list in that function.
- 2026-12-01: first-task guide + round.complete for story missions (AS-0661): `SA.missions.complete()` now emits `round.complete { roundId: 'mission:<id>', seconds?, misses: 0, hints: 0, level }` (one per finish, replays count; `seconds` is left out when this page did not see the start), because rounds_per_session only counted care/clue rounds and missed the story missions. `SA.guide` (`game/guide.js`, pure; `test/guide.test.js`, `test/round-complete-once.test.js`) is the first-minute guide: for 90 s of a session and 40 s after every finished round it targets the NEAREST open encounter need (`ctl.encounterNeeds()` + instance positions, within 80 m, sticky unless another is 6 m nearer). `compass-view` tries it after the mission step target and before the board cue (`guide: () => target`, 🐾 badge on the arrow); `main.js updateGuide` speaks `phrase:ayudaanimales` (existing clip, at most 6 words) once per re-point (waits for other speech) and toasts it. It yields to a running mission, an open card and an active care task; with no open need the board cue is the fallback. Telemetry `guide.point { kind: 'first' | 'next', animalId, dist }`.
- 2026-12-02: next round offered with no menu (AS-0675). When no animal needs help but a mission is left to start (`SA.boardCue.active()`, passed to `guide.update` as `board`), the guide returns `{ active, board: true }` and `main.js` speaks + toasts `phrase:eligemision` "Elige una misión en la estación" (existing clip) once per window (first 90 s, 40 s after each finished round) while the compass arrow, already on the Misiones board, is the marker. Telemetry `guide.point` has `animalId: 'board'`. `round.complete` coverage is unchanged (Scout & Spot, rescue missions, every care kind, every story/photo mission; `test/round-complete-once.test.js`).
- 2026-12-03: Scout & Spot hint delay has one source of truth (AS-0681): `SA.hintStage.DELAY_SECONDS` = 9 (was 20). `SA.prompt` and `SA.missionFlow` derive `AUTO_HINT_MS` from it (no own constant). Ladder with the stuck nudges (8 s / 15 s): 8 s glow pulse, 9 s silhouette (beginner: biome), 15 s stronger glow + replay, 18 s biome; everything before the 20 s median. Keep `DELAY_SECONDS * MAX_STAGE < 20` (tested).
- 2026-12-05: shared solid-scenery list (AS-0720, slice 1/4 of AS-0704): `SA.solids` (game/solids.js, pure, loads before `wander.js`; listed in game/manifest.js) builds ONE lazy list of every scenery footprint (circle `{kind, shape:'circle', x, z, r}` or box `{shape:'box', x0, x1, z0, z1}`): decor trees (trunk = 0.4 x data radius x size), rocks and cacti, selva giants (buttress flare, not just `solidR`), montaña boulders and cliffs, grotto rocks, fallen logs, stream stones, desert arch pillars and palms, station boxes (`collisionBoxes()`), lookout tower bases and bridge rail posts, read from the plan modules (never an animal id; a module that is not loaded is skipped). A spatial grid (4 m cells) gives `query(x, z, r)` (shared result buffer, no per-frame allocation), `blocked`, `depth`. `wander.js` keeps each animal's centre + `bodyRadius` clear of it (an animal already inside may walk out; bridge posts are ignored while on a deck). New scenery with a footprint must be added to `gatherWorld()` in solids.js. Later slices: head/neck/tail extents, followers, placed props.
- 2026-12-05: animal body footprints (AS-0721, slice 2/4 of AS-0704): `SA.footprint` (game/footprint.js, pure) derives each species' capsule along its heading from the planned model pieces (`SA.animalPlan.plan`): z from the tail tip to the head or neck tip, radius = widest half-width of body/head/neck/tail, padded 15% for breathing and the sleeping squash (never an animal id). `SA.footprint.of(animal)` once per animal, `depth(fp, x, z, heading, skip?)` per check (one `SA.solids.query`, no allocation). `SA.wander.create({ footprint })` (passed by `render/ambient.js`) checks it at every step, slide, push, wander target (at its arrival heading) and every turn increment (a turn that would swing the head into a trunk is held, then a new target is picked); the random start heading is moved to a clear one. Remaining slices: placed props. (Followers: AS-0725.)
- 2026-12-05: follower footprints (AS-0725, follow-up to AS-0721): a `SA.follow` follower with `f.fp = SA.footprint.of(animal)` (set by `SA.friend.startFollower`) keeps its whole body capsule out of `SA.solids` on every step (checked at the heading after the turn), idle turn (`turnSafe` holds a turn that swings head/tail into a trunk), hop landing, hop spot, ghost end and pop spot (fallback to the old centre-only rule when no spot fits). A pose already inside may walk/turn out (depth only shrinks). Stuck still hops/ghosts and pops to the player as before; no `fp` = unchanged. `SA.follow.poseOk(f, x, z, h)` is exported (the friend's hint run uses it). `mission-baby` / `mission-friends` followers don't set `fp` yet. Tests: `test/follow-footprint.test.js`.
- 2026-12-05: placed props in SA.solids (AS-0726, follow-up to AS-0721): `SA.solids.setPlaced(records)` puts the player's SOLID habitat props (data `solid: true`; circle of data `radius`, `h` = data `height`, kind `'prop'`) into the solids grid so wanderers' and followers' body footprints keep clear; `solid: false` props (flores, puente, árbol hueco) are skipped. They are not in `SA.solids.list()` (the walking player already gets them via `SA.blocking.solidProps`) and survive `SA.solids.build`. `SA.habitat.place/remove/cleanup` and `SA.sandbox.restore` call `SA.habitat.syncSolids()`, so placing, picking up and loading a save stay in step. Tests: `test/habitat-solids.test.js`.
- 2026-12-05: rebased props are re-validated (AS-0741, follow-up to AS-0738): `SA.save` sets a one-shot flag when a load moved positions onto a different map box (`wasRebased()` / `ackRebased()`). `SA.sandbox.restore()` then calls `SA.habitat.revalidate()` (before `cleanup()`): each saved prop is re-checked with the `check()` rules minus stars/cap (bounds, biome, terrain, building, one prop per cell); a failing one moves to the nearest free valid grid cell within `NUDGE_CELLS` (5 cells), else it comes off the map and its stars are refunded (habitat items are always in hand, so the stars are the inventory). Junk records are left alone. Tests: `test/habitat-revalidate.test.js` (uses `loadShipped`: `loadGame` pins the old 224 x 72 map).
- 2026-12-05: animals START clear of scenery (AS-0722, slice 3/4 of AS-0704): `SA.clearSpot.fit(animal, x, z, rotY, { ok? })` (game/clear-spot.js, pure) is the ONE shared helper: if the whole `SA.footprint` overlaps `SA.solids` it turns the animal on the spot, else takes the nearest clear spot on growing rings (default rule: own biome, dry, off the station, streams and logs; herds also pass their spacing rule). Used by `SA.animalPlan.placements` / `herdPlacements`, `SA.missionSpawn.place`, `SA.missionDoctor.place`, `SA.missionFriends.place` and the following friend's start (`SA.friend`). A new code path that places an animal calls it too. `test/clear-spot.test.js` holds the start checks and a seeded 300 s soak of every species (the footprint never overlaps a solid).
- 2026-12-05: player and pickups use the shared solid list (AS-0723, slice 4/4 of AS-0704): the walking player's static scenery comes from `SA.solids` through `SA.blocking.scenery()` (cached `[x, z, r(, h)]` circles; `h` = a low solid's top, set on circle entries for rocks, logs, stream stones and flat boulders; no `h` = always blocks). `scene.js` `obstacles()` = scenery + station walls/scientist + tower legs + live bridge rails + mission logs + placed props + animal nodes, written into ONE reused list (`SA.blocking.obstacles(src, out)`: no per-frame allocation). `SA.solids` gained kinds `peak` (SA.peaks foot) and `pool` (oasis / waterfall pool) for the player. Trees block by their trunk footprint (not the old data radius). Boxes (station walls, tower bases) stay with their circle providers. `SA.pickups` ground/water finds stay `SOLID_CLEAR` (0.6) from every footprint. New static scenery goes into `SA.solids` only.
- 2026-12-05: area-driven placement (AS-0736, slice 1/4 of AS-0733 / AS-0698): placement counts are densities x area. `SA.map.area(biome?)`, `areaScale(biome?)` and `scaleCount(base, biome?)` (round(base x area / baseline area); baseline = the 224 x 72 map of four 56 x 72 strips, `SA.map.BASE`) are the ONE helper. Trees/rocks/flowers (`decor-plan`), grass and plants (`ground-cover-plan`), jungle giants/clearings/undergrowth patches, fallen logs off the paths, forest streams, pickups, animal herds (`animal.herd`; species without one stay single) and the small-needs cap/floor (`encounters` MAX/MIN) all call `scaleCount`, so counts in the data and rule tables mean "per baseline strip" and are unchanged today. New placement code must do the same, never a fixed count. `test/world-density.test.js` records today's baseline densities (`BASELINE`) so the map-growing slice can assert 1.8-2.2x area at density within +-10%.
- 2026-12-05: the world is now 320 x 100 (AS-0739, slice 4/4 of AS-0733 / AS-0698): `SA.map.BOUNDS` = -160..160 x -50..50, about 2x the 224 x 72 area, four 80 m strips; everything derived from BOUNDS/`scaleCount` followed (trees 400, rocks 140, streams 2, herd animals 156: densities within +-10% of the old map, pinned by `test/world-density.test.js`). Leftovers fixed: forest paths have an `alt` end pair tried only when water splits the main pair, the stream search tries more crossings in proportion to the bosque's area, and the dune ramp-in widens with the strip. TESTS: `test/helpers/vm.js` `loadGame` still loads `game/map.js` with the OLD 224 x 72 BOUNDS (many older tests pin coordinates measured on that map; `gameSource(file)` does the same for tests with their own vm loader); use `loadShipped` for the real map. New tests should be BOUNDS-relative and use `loadShipped`; migrate the old ones over time (AS-0755: the plan/density tests are done; AS-0756: herd-plan, spacing, pickups, habitat and hint-stage are done, with per-strip counts asserted through `SA.map.scaleCount`; a test that needs the old map as a reference, e.g. density vs baseline, uses `loadBaseline` from `test/helpers/baseline-world.js`, which goes through `loadShipped`).
- 2026-12-05: landmarks grow with the map (AS-0734, slice 5/5 of AS-0698): river bridges (`SA.surfaces.layout`, `scaleCount(2, 'bosque')` = 4 on the 320 x 100 map; the ford clearance drops 8 -> 5 m there because the river has few dry banks), lookout towers (`SA.lookouts.layout`, `scaleCount(1, biome)` per strip: 2 bosque + 2 desierto) and waterfalls (`mountainPlan.get().waterfalls` / `junglePlan.get().waterfalls`, 2 each) keep their per-area density within +-10% of the 224 x 72 world, pinned by `test/landmark-density.test.js` (which also checks the compass, hint pointer and mission spawns reach every corner). `.waterfall` is still the FIRST fall: the only one with a grotto and chest. Extras have `extra: true`, a solid middle block and no grotto, and `scene.js` draws them as `scenicFalls`. They use their own seed (`seed + 1`), so the first fall and everything already placed never move. A new landmark kind should scale its count with `scaleCount` and join that test.
- 2026-12-06: automated runs are not play sessions (AS-0760). `game/telemetry.js` treats a page as automated when `navigator.webdriver` is true, the user agent contains `HeadlessChrome`, or `location.pathname` contains `/.agentic-sdlc/`. Then `SAT` keeps events in memory only (`SAT.queued()` works for checks): the stored queue is never read or written and nothing is POSTed. To test the receiver end to end, use an ordinary browser on a page outside those worktrees.
