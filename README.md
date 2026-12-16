# Blockcraft

A block-building survival game that runs in the browser, on laptop or iPad. Features:

- Procedural worlds
- Crafting
- Armor
- Villages with traders who level up, take jobs and go to bed at night
- Enchanting, experience levels and achievements
- Structures
- Night mobs
- The Nether and the End, with their mobs, fortresses, bastions, strongholds, end cities and the Void Dragon
- Online multiplayer worlds

The game is plain HTML and JavaScript; Three.js loads from a CDN. A small Node server (`server.js`) serves the files, keeps the online worlds, and relays multiplayer messages.

## Play locally

```bash
npm install
npm start
```

Then open http://localhost:8080. Online worlds are saved in the `data/` folder.

## The Nether and the End

- **The Nether:** build an obsidian frame (at least 4 wide and 5 tall) and light it with flint and steel. Stand in the portal for 4 seconds. Obsidian comes from water meeting a lava source (use buckets) and needs a diamond pickaxe to mine.
- **Inside:** there are five biomes. Fortresses hold cinders, whose rods make cinder powder. Snoutlings leave you alone if you wear gold, and trade if you toss them a gold ingot.
- **Finding the End:** craft an Eye of the Shade from a shade pearl and cinder powder. Thrown eyes fly toward the nearest stronghold, 640 to 960 blocks from the centre of the world. Dig down, and fill the 12 frames in its portal room.
- **The End:** break the crystals on the pillars (they heal the Void Dragon), then beat the dragon. Its exit portal plays the ending and sends you home. A gateway also opens to the outer islands and their end cities.
- **Shades** only attack if you look them in the eyes, or hit them.

## Online worlds

Online worlds are separate from your singleplayer worlds. They live on the server, and each has a six-letter join code like `K7PQ2X` (and a permanent link, `https://your-site.onrender.com/?world=K7PQ2X`). Neither ever changes.

1. On the title screen choose **Multiplayer** and sign in, or create an account with a username and password. Then click **Create Online World**.
2. Tell your friends the join code. It is shown under the world in the Multiplayer list, and in the game menu while you play. (Or click **Copy Link** and send the link.)
3. A friend types the code into **Join With Code** on their Multiplayer screen (or opens the link). From then on the world is in their own list so they can come back any time. Nobody else sees your world in their list until you give them the code or the link.

How it works:

- The first player in runs the world in their browser: mobs, water, fire, furnaces and the time of day. Everyone else joins them.
- The world is sent to the server every 10 seconds and when that player leaves. If they leave while others are playing, the next player takes over automatically after a short "Taking over the world…" screen.
- Everyone has their own inventory, health, hunger and position, saved under their account, so nobody else can ever be you. Sign in with the same account on any device. Passwords are stored as salted scrypt hashes, never as text.
- Only the player who created a world can delete it for everyone. Anyone, the creator included, can take a world off their own list instead; typing its join code (or opening its link) puts it back.
- You can see what other players are wearing and holding.
- The time of day is the same for everyone. The night is skipped only when everyone is in bed.
- You can always hit other players, with fists, weapons or arrows.
- Dropped items are the same for everyone, and only one player can pick each one up.
- Chests, furnaces and villager trades are shared.
- Each dimension runs on its own, so friends can be in the Overworld, the Nether and the End at the same time. You come back wherever you left.
- Animals, villagers and dropped items are kept when you walk away.
- Press **T** (or the **T** button on iPad) to chat.

## Eggs & Beacons (1.10.5)

- **Spawn eggs** (`SPAWN_EGGS` in `js/blocks.js`, items 389 to 426, `js/eggs.js`): one per creature, creative only. `useEgg` hatches on the host (`hatch`; guests send `egg`), sets `persistent` and `fromEgg` (saved as `E`, sent to guests as `e`), and kills of hatched creatures skip `G.adv.kill`. On a spawner it sets the meta to the creature's place in `SPAWNER_TYPES` (the first six are the generated kinds; the list is only ever added to). A dragon outside the End circles `m.home` and opens no portal when it dies.
- **Beacons** (`js/beacons.js`): `pyramidLevel` counts layers of `MINERAL` blocks (up to 4), `RANGE` is 32/48/64/96, and the powers are kept in the beacon's block meta (`encode`/`decode`: primary in bits 0-2, secondary in bits 3-4; 0 is a beacon from before, which gives Haste and Regeneration). The `beacon` screen in `js/ui.js` sets them with `placeBlock`, so they are saved and sent like any block change. Player effects have levels (`fxLv`, `addEffect(name, secs, lv)`, `lv(name)`), with Speed, Jump Boost (`jumpV`), Resistance and Strength new; good effects work in Creative.
- `World.setBlock` now counts the same block with new meta as a change in a chunk that has kept no meta yet (it used to be ignored).

## Leads & Looks (1.10.4)

- **Leads** (`js/leads.js`, item 388): where a horse's or donkey's lead goes is kept in its gear as `gear.lead`: `'p'` the host's own player, a guest's number, `[x, y, z]` a fence post, or `'d'` (a guest's lead when the world was saved: it falls off when the animal is next seen). The host decides (`decideLead` from `decideUse`, `decideTie` for posts; guests send `tie`), and `leadPull` steers the animal from `Mob.update` while the lead is taut. It snaps past 12 blocks, and drops when the post goes, the holder leaves or the animal dies. Every browser draws the ropes and knots itself (`drawLeads`).
- **Players** (`relief` and `shadeSides` in `js/entities.js`, the layer parts at the end of `lookParts` in `js/skins.js`): player models are shaded by the world direction of each side, have depth painted into their picture, and carry a layer standing off the body (a see-through `clear` hair shell with `texSize`, hem, cuffs, shoes). Parts marked `layer` are left out of the flat `skinDoll`.
- **Inventory doll** (`js/doll.js`): the player model drawn into a render target by the game's renderer, read back into a canvas in the panel, only while the inventory is open.
- **Depth on flat tiles** (`DEPTH` / `addDepth` in `js/textures.js`): after a tile is painted, some are made lighter or darker in places from a random stream of their own, never recoloured. Only obsidian keeps the `GLOSS` glints. The dragon egg is a model (`boxes`) with a `pick` box, and the block outline uses `pickBox`.

## 1.13.1: the great caverns and Great Cities (generator 7)

- **Caverns** (`carveDeepDark` in `js/caves.js`, chunks with `GEN` 7): where `deepDark` is strong, a cavern from y 9-13 up to 25-40 blocks higher (always 9 under the ground), with noise pillars and lumps, then `sculkPass(…, true)` (thicker, up to `DARK_TOP2` 52). 1.13's own Deep Dark (generator 6 chunks) is made as it was.
- **Great Cities** (`planGreatCity`/`buildGreatCity`, type `great_city`, `since: 7`; the 1.13 `ancient_city` now has `until: 7`, and `regionPlan` checks `until` and `since` together): radius `GREAT_R` 96, floor y 12, roof 26 to 38 up; about 45 towers and houses placed by `free`, wall at the rim, basalt pillars, the monument with a frame 19 by 16 inside at the centre facing -z, chests `ancient_city`. Build loops only over the chunk's part of the footprint (about 3 ms a chunk).
- **No spawning** in the Deep Dark (`inDeepDark` in `spawnHostiles`). **Black fog** underground (`applyDarkness`: sky light under 6 below y 50). `/tpbiome ancient city` (admins) goes to the front of the nearest city's frame. A hint when the frame is used without an echo shard.

## 1.13.2: two-byte blocks, a world 320 high, oceans and mountains (generator 8), Deep Dark lights, resonite, the Monarch

- **Blocks are two bytes** (`Uint16Array` chunks, mesher tables sized to `BLOCKS.length`). New blocks are numbered from 1024 (items stay 256 to 1023). Saved changes keep the old `id | meta << 8` for blocks under 256, so older saves read the same; a block from 256 up is saved as `0x1000000 + (meta << 16) + id` (`packV`/`vId`/`vMeta` in `js/world.js`: always use them, never `& 255`).
- **Height** `CH` 320 (y 0 to 319; sea level stays 62, so Minecraft's top of 320 is the same height above the sea). Chunk indices `(y << 8) | (z << 4) | x` do not depend on the height, so saved positions are unchanged. Everything that made land, caves, ores and the Nether still works from `OLD_CH` (128): terrain was clamped at 114 (`OLD_CH - 14`, which is why mountains were flat), and that clamp stays for older land. Clouds at 196.5. The Nether is still made 128 high.
- **Generator 8 terrain** (`columnV8`, blended into older land by `columnBlend8`; `columnPre8` is the land as it was): continents at a lower frequency with the coast at -0.12 (about 48% sea), mountains from `ridge^3 * 120 + bulk * 55`, up to about 255; the land kinds come from `lands(…, v8)`, with rock from 118, snow from 158, trees up to 150, and bare rock on cliffs. Structures: in a world with older land, `regionPlan` plans each structure on the pre-8 land (`regionPlanOn(…, true)`, `columnPre8`) and keeps that plan if any of it touches older land, otherwise plans it on the new land and keeps it only if all of it is new; older chunks keep trees off the pre-8 plans (`structurePartsNear(…, pre8)`). Checked chunk for chunk against 1.13.1 with chunks marked as generators 7, 6, 5, 3 and 2, in all four dimensions: no differences.
- **Deep Dark** (generator 8): `sculk_catalyst` in cavern floors (`sculkPass(…, catalysts)`); `G.onMobDied` (from `Mob.die`) spreads sculk around a death within 8 blocks of a catalyst. Great Cities whose `plan.gen >= 8` are built of deepslate bricks and tiles, with soul lanterns on posts and candles.
- **The Sift** (generator 8 Sift chunks): `resonite_ore` clusters below y 44; resonite gear (items 467 to 475, `RESONITE`, crafted; `silentFeet`: boots make no vibrations; the helmet blocks Darkness). `stalker` and `hurler` spawn in the Endure Tide (`spawnTide`) and leave when it ends. `monarch_hollow` (`dim: 'sift'`, `since: 8`) holds `monarch` (`monarchAI`: circle, dive, pulse, calls Stalkers, heals when left alone).

## /tpbiome (admins)

`/tpbiome name` (or `/biome`) takes an admin to the nearest land of that kind in the dimension they are in (`tpBiome` in `js/main.js`): rings 24 blocks apart out to 8000 blocks, asking `World.column` (or `deepDark` for `/tpbiome deep dark`) without making any land, a little at a time so the game keeps drawing. In the Nether and the Deep Dark a floor is found in a copy of the chunk made just for looking. It is worked out in the admin's own page, online or not (`Net.say` keeps it from the server), and the chat suggests the names. Not in What's New (an admin tool).

## 1.13: the Deep Dark and the Sift (a major update; its title scene is SIFT_HILLS)

Block ids 247 to 255 are the last a block can have (chunks keep one byte per block): `sculk`, `sculk_sensor`, `sculk_shrieker`, `reinforced_deepslate`, `sift_portal`, `sift_sculk`, `sift_leaves`, `sift_sprouts` and `ichor`. A new block from now on needs either a free id from a removed block (there are none) or chunks with two bytes per block. Item 463 is `echo_shard`; spawn eggs 464 (Warden) and 465 (Blub).

- **The Deep Dark** (`deepDark`/`sculkPass` in `js/caves.js`, generator 6): a 2D noise of its own picks wide areas; in chunks first seen with `GEN` 6, the floors, walls and roofs of caves between y 9 and 30 there grow sculk, with sensors and shriekers (meta 1 = grown there, can call the Warden). Explored land is unchanged (checked chunk for chunk against 1.12.9 with the chunks marked as generator 5).
- **Ancient Cities** (`planAncientCity`/`buildAncientCity` in `js/structures.js`, `since: 6`, at the end of `TYPES`): a domed hall 60 blocks across at y 13 to 15, only where the Deep Dark is strong and rock lies over it, with roads, basalt pillars, five to seven ruined houses with `ancient_city` loot chests (echo shards), and the frame of reinforced deepslate at its heart (11 by 7 inside).
- **Vibrations** (`js/deepdark.js`, host only): every 0.25 s each player who moved half a block or more without sneaking makes a `step` vibration; every block change below y 72 makes a `block` vibration (put down to the nearest player). Sensors within 8 click (`vfx` `sk`); the nearest shrieker within 8 shrieks (10 s cool-down), and a grown one gives Darkness within 40 blocks and raises the world's warning level (`warning(w)`, kept while the world is open, falling a step every 10 minutes). The fourth calls a Warden near the shrieker.
- **The Warden** (`wardenAI`): states `emerge` (6.5 s), `roam`, `dig` (after 60 s with nothing heard). Anger per player (`m.anger`): footsteps +12 (+18 sprinting), blocks +25, a sniff every 4 to 7 s at the nearest player within 6 blocks +35, a hit sets 150; it falls 1 a second. At 80 it hunts: a punch of 24, and a sonic boom (10, ignores armour and walls) at a target it cannot reach, every 5 s. It gives Darkness within 20 blocks every 6 s. Guests learn its state through `fuse`. `def.glow` lets a mob shine a little in the dark.
- **Darkness** (`applyDarkness`): the effect `darkness` dims the chunk shader by `uDark` (lamps included), pulls the fog in and blackens the sky, pulsing.
- **The Sift** (`js/siftland.js` for the land, `js/sift.js` for the rest; dimension `sift` in `DIMS` and on the server, `caps`/`MIN_PAGE` 19): lands 50 to 52 (Singer's Meadow with ichor pools at y 64, Lullaby Hills, Humbler Huskland with bone husks), pale bone-block trees with `sift_leaves` crowns. It sits block for block beside the overworld (travel factor 1). An echo shard used on an empty frame of reinforced deepslate (`openSiftPortal`, via `G.openSiftPortal`) fills it with `sift_portal`; arriving builds a 4 by 5 doorway framed in reinforced deepslate if none is within 32 blocks. Tides (`tideAt`: Flow, Endure, Thrive, a third of a day each) set `G.siftLook`, which `updateSky` uses. Ichor is swum in like water (`wet` in `js/player.js`) and does not flow.
- **Blubs**: passive, `damageScale` 0 (nothing hurts them), `heavy`, `glow`; `def.variants` picks their look (blue, pink, sandy), which is saved and sent like a sheep's colour. They spawn near players in the Sift (`spawnSift`, via `Entities.spawnDim`).

## 1.12.9: Bed Wars like Hypixel's

`js/bedwars.js` was redone from Hypixel's Bed Wars (the shop and upgrade prices are the ones on the Hypixel wiki: its Solo/Doubles column when the biggest team has one or two players, `s.big` false, else its 3v3v3v3/4v4v4v4 column). Generator rates and the event clock (`EVENTS`: Diamond II 6 min, Emerald II 12, Diamond III 18, Emerald III 24, every bed gone at 30, a draw at 50) are the commonly quoted Hypixel ones; there is no sudden-death dragon and no invisibility potion.

- **Map** (`mapBlocks`, `MAPV` 2): team islands at ±46 (bed at the front, spawn in the middle, forge `t.gen` at the back with the item shop `t.shop` and upgrades `t.upg` either side), diamond islands at (±27, ±27), emerald generators at (3, 3) and (−3, −3). A lobby whose `s.mapv` is older rebuilds the arena. `bwCanPlace` (from `Player.place`) keeps building inside `BUILD` and off generators and shopkeepers. `G.bwKeep` (set each frame) stops explosions breaking the map, beds, glass or end stone, and explosions drop nothing. Broken blocks drop nothing, and placed TNT primes itself.
- **Generators** (`generators`/`feed`, host): one item entity per generator and resource whose `count` grows to a cap. In 1.12.8 every drop was a new entity (hundreds per game, all drawn and synced), which was the lag. Forge levels speed the team forge (`FORGE`); level 3 adds emeralds.
- **Shop** (`openShop`/`drawShop`, screen `bwshop`, a `section.screen` made on first use): opened by `bwUseMob` from `Player.use` for villagers `shop_0`..`shop_3` (items) and `shop_4`..`shop_7` (upgrades). Item buys happen locally. Tier state `mine` ({ armor, pick, axe }) is per player and reset each round. Upgrades and traps are sent to the host as `bwx` `up`/`trap` (`buyUpgrade`; refunded with `give` if it was already bought), shown at once, and kept in `s.teams[i].up` / `.traps`. `teamPerks` (every 0.5 s) puts Sharpness, Protection and Feather Falling on your things and keeps Haste and the Heal Pool going. The host's `checkTraps` fires the first queued trap when an enemy is within `BASE_R` of an island (`bwx` `fx`/`say`).
- **Death** (`bwDeath`, from `Player.die` before any drops): nothing is dropped. Iron, gold, diamonds and emeralds go to `lastAttacker` if `lastHitAt` (set in `Net.hurtByPlayer`) was in the last 12 s (`bwx` `give`, relayed by the host). Tools drop a tier, and `giveKit` on respawn hands back the wooden sword, armour (`dress`) and tools. Potions are the `potion` item with dmg 101/102 (`bwDrink`, named by `bwItemName`).

## 1.12.8: Bed Wars, reconnecting without leaving, land ahead of jets, the two-player test

**Before every push that touches anything players share, run `node tools/mp-test.mjs`** (two headless Chromes against a local server.js with made-up accounts; it exits 1 on any failure). Add a check to it for each new shared feature.

Bed Wars (`js/bedwars.js`): an online world with `meta.kind === 'bedwars'` (POST /api/worlds `kind`; carried in `hostworld` meta and the join snapshot). `World.empty` makes every chunk air; `mapBlocks` is the fixed arena (four team islands at ±42, the middle at 0,64,0) and `buildMap` writes it for a new world or puts the arena back for a round (every player does it locally on `bwreset`, with `net.applying` so nothing is sent). The host keeps `world.flags.bw` ({ phase lobby|play|over, round, team: name→index, teams: [{ used, bed }], out, winner }) and sends it as `bw`; guests send `bwout`. Bed breaks are seen in `onBlockChange` on the host (`bwBlockChanged`). Shopkeepers are villagers with profession `shop_0`..`shop_3` (lazy, non-enumerable entries in `PROFESSIONS` built from `shopTrades`), standing still and unhurt (`Mob.shopkeeper`). `bwDied` (from `Player.die`) respawns after 5 s or marks the player out; `bwCanBreak` (from `Player.breakBlock`) protects the arena and your own bed. Start button: `#b-pause-bw`; title button `#b-bedwars` opens `openBedwarsMenu`.

Reconnecting: `Net.lost` in an online world calls `Game.softRejoin` instead of `rejoin`: the closed `Net` stays as `G.net` (so the page keeps acting as host or guest) while a new connection is made; a host adopts the new connection and uploads at once, a guest applies the new snapshot with `takeSnapshot` (chunks whose edits differ are made again, proxies are dropped and resent). Anything else falls back to `rejoin`.

Jets: `updateChunks` uses `flightOrder` (chunks round the player out to view distance + 2.5, ahead first, sorted by distance less 0.8 × how far ahead) and a bigger budget above 100 blocks a second. `CAPS`/`MIN_PAGE` 17.

## 1.12.7: helicopters, turrets on touch, crisp relief

`helicopter` (item 462, mob in js/planes.js) is a `flyer` with `heli: true`, its own `fly` (`heliFly`: the heading follows the view, W A S D set a target velocity, Space / Shift or the touch Up / Down buttons (`heliTouch`) a target climb rate; `m.rot` spins up over two seconds before it lifts) and `animate` (`whirl`: tilt and roll from its velocity, both rotors). It reuses the plane's slots, guns, missiles, flares, lock and HUD (`planeFrame`; Space does not fire in one). `Player.ride` lets Shift take it down while airborne instead of getting out. Touch: a tap on a turret or silo opens it, and `villagerInReach` offers them on the Trade button. Realistic relief (`REAL`) is per texture dot now (no parallax), `LITE` lightens it on touch devices, and particles, rain, lightning and flashes are on layer 5 so they draw after water. `CAPS`/`MIN_PAGE` 16.

## Watching singleplayer worlds (admins)

`js/watch.js`: while someone signed in plays a singleplayer world (and `settings.letWatch` is on, after a one-time notice), their page keeps a socket open to the server (`solo`: the world's name, mode and dimension only). `GET /api/solo` lists them for admins, who see them in the Online Worlds screen. `watch` from an admin makes a room `solo:ACCOUNT` (`soloHere`, `watchSolo` in server.js) with the player's socket as host and the admin as a spectator; only then does the player's page make a host `Net` (`net.solo`) and send the world. `Net.onHostMsg` takes only `hello` and `p` from a watcher, nothing is simulated or generated round them, pausing still pauses, and neither socket has `ws.account` or `ws.world`, so the server saves and commands nothing. The player is shown who is watching. When the player leaves or changes dimension the watcher waits and follows (`Game.watchEnded`). `MIN_PAGE` is unchanged (15, `CAPS` in net.js).

## 1.12.4: Realistic graphics

`G.settings.lighting === 'real'` (offered in Options only when `!isTouchDevice`) sets `R.gfx.real`: lighting as 'max', shadows at least 'high', the `REAL` define in the chunk shader, pixel ratio capped at 1.5, and the finishing pass in `js/post.js`.

In `CHUNK_FS` under `REAL`: relief from `uAtlasSoft`, a linear-filtered copy of the atlas whose alpha is a height made by `reliefData` (luminance stretched per tile; flipped where whole rows or columns are pale, i.e. mortar). A per-pixel tangent frame comes from screen derivatives; within 18 blocks opaque faces are parallax-occlusion mapped (14 steps, `DEPTH` 0.07) with a 5-step self-shadow towards the sun, further out it is a bumped normal only. Also: soft shadows (9 rotated taps, no snapping to texture dots), per-block shade and close-up grain, a specular term (stronger for gloss blocks and wet ground, `uWet` from rain, drying over 90 s), and water with five summed waves, Fresnel sky reflection (`uSkyTop`, `uSkyHor`) and sun glitter.

`post.js`: the world and hand are drawn into a colour + depth target; a half-size pass makes bloom (rgb) and depth-only ambient occlusion (a), blurred at half and quarter size; the final pass does FXAA, AO, bloom, sun shafts (the far bloom gathered towards the sun's screen position; `R.shafts`), a contrast/saturation grade and a vignette. If the target cannot be made `R.realBroken` falls back to Max; the frame-rate watch in main.js sets Lighting back to Max when it stays under 18 fps. Not measured on a real GPU (headless Chrome is software-rendered).

### Realistic water (1.12.5)

Translucent chunk meshes are on layer 5 (the main camera has it enabled). In Realistic, `render()` draws everything else into `P.main`, `postWater` copies colour and depth into `P.back` (a full-screen pass writing `gl_FragDepth`), and layer 5 is then drawn into `P.back` with `uScene` / `uSceneDepth` pointing at `P.main`. Only `transMat` has the `REALWATER` define (the opaque program must not name a texture it is being drawn into). The water branch refracts the scene by the wave normal (`waveSlope`: eight waves over a warped domain), absorbs by path length (Beer-Lambert, red first), adds caustics at the reconstructed bottom, mirrors the sky plus a 20-step screen-space reflection, sun glitter, foam from vertical depth and from thin water, and returns an opaque colour. AO reads `P.main`'s depth (the hand clears `P.back`'s). `reliefData` scales relief down for speckle textures (neighbour difference over standard deviation). Known: rain and particles in front of water are seen through it, since they are drawn before it.

## 1.12.3: gun controls, deferred craters, save cache

Guns: `input.fire` (left mouse button, or the touch `#t-fire` button) fires the held gun in `Player.interact`, which then drops the click's punch and mining; with the sniper rifle the right button (`useHeld`), sneaking or the touch `#t-scope` latch (`input.scope`) scope it (`updateCamera` reads `lastInput`). `fireGun(p, gun, centre)` fires along the crosshair for the Fire button. `#ammo` (from `ammoLeft`) and `#hitmark` (`UI.hitMark`, called where a player's bullet hits a mob) are in the HUD.

Craters: `crater` carves loaded chunks at once (`carveChunk`) and keeps the rest in `world.flags.craters` as `{ x, y, z, r, s, f, left: [ckeys] }`; `World.finishChunk` calls `world.onGenerate` (`carveWaiting`) after the saved edits are applied, which carves that chunk's part, never over an existing edit (those are newer than the crater, or were set to air when it landed). Nothing is generated at impact. The join snapshot carries `craters`. Host and guest were compared block for block over a real connection. `caps` and `MIN_PAGE` are 15.

Saving: `world.packed` caches each chunk's packed edits until that chunk changes (`setBlock`, `setBlockAnywhere`, `carveChunk`), so `packEdits` costs what changed. `updateChunks` re-meshes at most `URGENT_MAX` (3) just-changed chunks a frame, nearest first.

## 1.12 Arsenal, and Keep Inventory

1.12 is the major update that gathers the guns (first shipped in 1.11) and everything from 1.11.1 to 1.11.12 (planes, turrets, silos, warheads, command blocks, rewinding); the 1.11.x entries were folded into its notes in `js/updates.js`, and its title scene is `AIRBASE`.

Turrets and silo missiles (1.12): `allowed` lets a missile from a player the turret leaves alone go only for the first half of its flight; incoming missiles are chosen first; the lead is worked out from the full distance. Rounds hit a silo missile within 1.6 blocks of it (`Arrow`), and a turret's missile leads it and goes off within 5 blocks of it (`Missile.update`); the silo missile has no moment after a hit when it can't be hurt.

Saves (1.12): `packEdits` writes each chunk's changed blocks as runs (`packChunkEdits`, a string; `unpackEdits` still reads the old [index, value] arrays), about ten times smaller. Each dimension's save has `at` (when). When `store` fails (localStorage holds a few megabytes for the whole site), `saveWorld` keeps the save in IndexedDB instead under `<world>#save` (rewind.js `savePoint`, the newest 2), and `loadWorld` / `travel` take whichever is newer (`newestGlobals`, `loadDim`). `loadWorld` is asynchronous now: the old world is torn down and `G.state` is 'switching' until the new one starts. `caps` and `MIN_PAGE` are 14.

Keep Inventory: `world.flags.keepInventory` (saved), mirrored in `G.keepInv`; `Player.die` drops nothing while it is on. It is chosen on the Create World screen (`Game.newKeepInv`, applied to a world with no data yet), switched in the Game Menu by whoever runs the world (`Game.setKeepInv`), or with `/gamerule keepInventory true|false` (admin chat, relayed by the server as `admin` `gamerule`; also a command block command). The host sends `kinv`, and `keepInv` is in the join snapshot. `caps` and `MIN_PAGE` are 13.

## Warheads, rewinding and /tick (1.11.11)

`js/warheads.js`: `WARHEADS` (Concussion, Conventional, High Explosive, Thermobaric, Tactical Nuke, Nuke) with a crater radius `r` (0 for Concussion) and a Survival cost in TNT. The silo keeps the chosen one in `gear.wh`; the missile carries it in `gear.wh` (and `gear.armor`, so its variant shows a nuclear nose). `detonate` hurts (`explosionDamage`), shows the blast (`boomFx`, or `nukeFx`: flash, whiteout, fireball, a mushroom cloud of shaded blobs ticked by `tickWarheads`, shock ring, sound delayed by distance; others get it as `vfx` `bb`) and carves `crater(x, y, z, r, seed, fire)`: written straight into the chunks and `world.edits` (no `onChange` per block, no items), shaped by `hash3(seed, ...)`, with a scorched, burning ring when `fire`. Missing chunks are generated first; a flying missile makes them one a frame with `prepareCrater`. The host sends one `crater` message and guests carve the same one. Shot-down missiles always go off as Concussion.

`js/rewind.js`: rewind points in IndexedDB (`blockcraft-rewind`, gzipped with `CompressionStream` where available, 30 per world and dimension). `Game.rewindPoint(label, force)` keeps `buildSave()` (the same data `saveWorld` writes): when a world loads, every 3 minutes if a block changed, before a block-breaking silo launch, before an `explode` (at most one a minute), and by hand. `Game.rewindTo(point)` writes it back in place of the save and loads the world again. Since 1.11.12 a point holds the player too (`g.player`, or `me` online) and a rewind restores it, never dead (`alive`); no point is kept while the player is dead. Online, each guest keeps its own record when the host sends `rwp` (`keepMyPoint`, `rwme.<world>` in localStorage), and on `rw` (with the point's `t`) sends that record to the server before reloading. The host uploads the old world, sends `rw`, and everyone reloads into it, straight back in the way they were (`rewound.how` skips an admin's play-or-spectate question). `caps` and `MIN_PAGE` are 12 (`S.noSave` stops the old world being saved over it, and `rewound` in storage unsticks the player after). Only whoever runs the world has its points; with others present only an admin can rewind.

`/tick freeze | unfreeze | step [secs]` (admin chat, relayed by the server to the host as `admin` `tick`; also a command block command): `world.flags.frozen` (saved) and `G.frozen`; the host sends `frz`, and `frozen` is in the join snapshot. While frozen (`G.frozenNow`) `Entities.update` only runs mobs being ridden, and the time, block updates, water, fire, furnaces, crops, weather and sky stop; command blocks still run. `caps` and `MIN_PAGE` are 11.

## Missile silos (1.11.10)

`js/silo.js`: the `missile_silo` mob (item 457, `def.silo`; turrets never aim at it) holds one missile in `gear.coat` (0 none, 1-3 = `SILO_MISSILES`: short 458, medium 459, long 460, with `range`, `blast` and `hp`). `openSilo` loads one from the inventory, takes a target (typed, where you stand, or `player.mark` from the Targeting System, item 461, `markTarget`), and `launchSilo` spawns a `ballistic_missile` (`def.icbm`) that follows `along(path, u)`: straight up, an arc, steeply down. It is never stashed or saved (`keepable`, `storeChunk`, `despawn` skip it), so it flies over unloaded land. On landing, or when shot down (hp per kind), it goes off with `detonate` (warheads.js, 1.11.11). Turrets see it as a flyer in the group `all:missiles`, and leave alone one launched by a player they leave alone (`gear.by`). Guests send `silo` (load, unload, launch) and `bo` with `t: 'missile_silo'`; launches are shown to others as `vfx` `sl`. `caps` and `MIN_PAGE` are 10.

## Command blocks (1.11.6)

`js/cmdblocks.js`: block 246 `command_block` (unbreakable outside Creative, not craftable, in the Creative palette). What each runs is `{ c: command, m: mode, r: reach, s: seconds, out: last result }` in `world.flags.cmds["x,y,z"]`, saved with the world and sent to guests in the join snapshot. Modes: `click` (used outside Creative; in Creative using it opens its screen, `openCmdBlock`), `plate` (`pressPlate` calls `plateCmds` for the blocks under and beside a plate), `near` and `repeat` (`tickCmds`, on the host). Everything runs on the host: guests send `cbset` (only accepted from someone in Creative) and `cbrun`; the host sends `cbset` back to everyone, and `cbx` to the guest a command acts on (`applyToMe`). `runCommand` knows only world commands (say, time, weather, give, tp, effect, heal, summon, setblock, fill, spawnpoint), never admin ones. `fill` is capped at 8000 blocks and `summon` stops at 300 creatures.

## Planes and the turret (1.11.1)

`js/planes.js`: `plane` and `fighter_jet` (items and mobs 451, 452) are mounts flown by `fly` (hooked into `rideMove` with `def.fly`): the plane's own heading (`fy`, `fp`) turns after the pilot's look at `flight.turn`, `thr` is the throttle, below `stall` it sinks, and hitting something fast is `crash`. Each plane's `gear.inv` holds nine slots of ammunition (the `plane` container in ui.js, opened with E; a guest sends `pinv`). `planeFrame` runs instead of `interact` while flying: the lock (nearest lockable thing within 0.2 rad, held for `flight.lock` seconds), the guns (Arrows), `launchMissile` and flares, and the cockpit HUD. Missiles (a plane's or a turret's) go off with `explosionDamage` and `explosionFx`: they hurt what is near but break no blocks (since 1.11.7; somebody else's copy only shows the blast). Missiles and flares are sent to everyone as `vfx` (through the host, `VFX_RANGE`); only the one who fired a missile works out its damage, and `hash(missile, flare)` decides the same decoys everywhere.

`js/turret.js`: two turret mobs that aim and fire on the host. The gun turret (`turret`, item 455) fires tracer Arrows with `owner: 'turret'` and an `allow` test, at the ground and the air. The missile turret (`missile_turret`, item 456, 1.11.8, `def.missiles`) fires homing missiles (`launchMissile` with owner 'turret') every `MIS_WAIT` seconds within `MIS_RANGE` / `MIS_AIR_RANGE`; they break no blocks. `gear.off` is the list of what it leaves alone (`player:Name`, `mob:type`, or a whole group: `all:players`, `all:monsters`, `all:animals`; its owner to start with). The world remembers every player's name in `flags.players` (`rememberPlayer`), so the list can offer them all, changed with `openTurret` (a guest sends `tlist`). Guests place one with `bo` and `t: 'turret'` or `'missile_turret'`. `caps` and `MIN_PAGE` are 9 (since 1.11.8; 10 since 1.11.10).

Cars no longer use gas (their saved `fuel` is kept, unused); boats on ice reach `ICE_SPEED` 30 and barely slow down.

1.11.6: the fighter jet is modelled on the F-22 (missiles inside, bay doors `m.bay`, nozzle paddles following `m.stick`) and flies at up to 150 blocks a second (`FLIGHT.fighter_jet`: `climb`, `slow`, `bank`). `outrun` slows any plane that gets ahead of the land being built, and `updateChunks` builds round a point up to 1.5 chunks ahead of a fast plane, with 12 ms a frame instead of 7. Missiles' top speed is at least 70 more than what fired them. Turrets fire tracer rounds (`opts.tracer`, sent as `ar` with 2) every 0.05 s for 4 damage, with a muzzle flash.

## Pandas, polar bears and bamboo (1.11)

`js/wildlife.js` adds `panda` and `polar_bear` (models, mob types, spawn eggs 449 and 450: the egg numbers after 426 were taken, so `LATE_EGGS` gives them their own). `pickWild` chooses them for a chunk's first animals in bamboo jungles, jungles and snowy biomes (`Entities.wildGround` / `wildCount` let bears stand on snow and ice and come in ones and twos), and `tickWild` lets a few wander in near players on land already seen. A polar bear is `bear`: `pickTarget` sends it after whoever hit it until they are 20 blocks away. Bamboo is `solid` (a full block to walk into). `caps` and `MIN_PAGE` are 7.

The title scene `BAMBOO_ROAD` (updates.js) uses the fourth `build` argument, `model(type, dx, dy, dz, yaw, variant)`, which stands still models of creatures or cars in a scene (panorama.js).

## Guns (1.11)

Items 428 to 444. `js/guns.js` holds `GUNS` (damage, bullet speed, wait between shots, kick, spread, pellets, pierce, blast, which ammo) and `AMMO` (each kind's damage multiplier, pierce, fire, blast); `fireGun` uses the first ammo that fits in inventory order. The wait is `Player.gunCd`, and `nextUse` tells the use loop when to try again (it otherwise waits 0.25 s, too slow for the fast guns). A shot is an `Arrow` with `bullet` set to `'bullet'`, `'shell'` or `'rocket'`: little gravity, a fixed `damage`, gone on its first hit, never picked up, not counted for the arrow advancements. `boom` shots call `Arrow.blast`, which hurts and throws things like an explosion but breaks no blocks.

## Cars (1.11)

`car` (mob and item 445) is ridden like the boat (`js/mounts.js`): `canSteer`, no sideways movement, slow to speed up. Its gear holds `coat` (paint) and `fuel` (0 to `FUEL_MAX`), saved and synced like a horse's gear; gas burns in `carry` where the car really lives, one unit per `FUEL_DIST` blocks, and `gas_can` (446) adds `FUEL_CAN`. Guests place one with `bo` and `t` set to the type (`CARS` lists them), so `caps` and `MIN_PAGE` are 6 or more (`sports_car` and `supercar`, items 447 and 448, each with its own `ride.speed`, `grip` and `fuelDist`). In a car, first person becomes a view from behind and above (`updateCamera`). Saved boats and cars come back with `stay`, so `spawnMob` doesn't lift them out of the wall a wide car can be left nosed into.

Held guns are box models from `js/gunmodels.js` (`gunModel`), in the first-person hand (`setHeldItem`, recoil and flash in `updateHand`, `kickGun`) and in other bodies' hands (`holdInHand`). Your own shots skip what you ride, and `explosionDamage` takes a `spare` mob for that. Boats on ice slide (`ICE`, `ICE_SPEED` in mounts.js). The sniper's scope: sneaking with it held blends `Player.scope` up, which narrows the view by `SCOPE_ZOOM`, slows looking by the same amount, hides the hand and shows `showScope`'s overlay (render.js); `fireGun` aims through the middle while `scoped`.

## Bundles (1.10.8)

A bundle (`bundleAdd`, `bundleTake`, `bundleItems` in `js/inventory.js`, `useBundle` in `js/ui.js`) keeps its contents as saved stacks in `e.bundle`, because `e` already goes everywhere a stack goes: saves, chests, dropped items and multiplayer. `cleanEnch` keeps that key and checks what is in it; `isEnchanted` ignores it. Pages older than `caps: 4` would strip it, so `MIN_PAGE` is 4.

## Ancient Debris (1.10.3)

- **Netherite**: `ancient_debris` (block 244) is placed by `placeDebris` in `js/dims.js`, called after structures are stamped. It has its own random numbers and only replaces netherrack that has an opaque block on all six sides, a block in from the chunk edge, so it is added to explored land too without changing anything that can be seen (the same kind of additive pass as the 1.7 diamonds). Smelting gives `netherite_scrap`; four scraps and four gold ingots make a `netherite_ingot`.
- **Smithing** (`smith` and `NETHERITE_OF` in `js/blocks.js`, the `smith` screen in `js/ui.js`): a template, a diamond tool or piece of armour and an ingot make the netherite thing, with its enchantments and the same share of wear. Netherite gear has its own item numbers (379 to 387): the tool and armour id blocks have no room for a sixth material, so it is not in `TOOL_MATERIALS` / `ARMOR_MATERIALS`.
- **Templates in chests**: a loot table's `more` list is rolled by `rollLoot` with a separate random stream and only fills slots still empty, so an unopened chest holds everything it would have held before.
- **Mob fall damage**: `Mob.fallDist` in `js/entities.js`, the player's rule (three blocks free, a point for each block after). `noFall` on a mob type switches it off (chicken, iron golem, magma slime); flyers and special AIs are not affected.

## Nether & Noise (1.10)

- **Explored land is untouched.** The generator version is 5 (`GEN` in `js/world.js`). A save from an older version has every chunk people had seen marked as generator 4, so only unseen parts of the Nether get the new lands and buildings. `netherBiome` gives the four new lands (numbered 40 to 43 in `NB`) only where `genAt` is 5 or more. The first kinds of fortress and bastion have `until: 5` in `TYPES` and stand only where part of their land had been seen; `nether_fortress` and `nether_bastion` have `since: 5` and stand only where none of it had. New kinds go on the **end** of `TYPES`: a kind's place in the list is part of how its spots are picked.
- **Fortress**: `planNetherFortress` walks a maze over a 7 by 7 grid of 13-block cells; `buildFortCell` makes each a bridge (a straight run) or a room (crossing, spawner platform, wart garden, treasury, lava well). **Bastions**: `planNetherBastion` picks one of four builders (`BASTIONS`): treasure room, bridge, stables, housing. Loot tables `nether_fortress`, `bastion_hall`, `bastion_stable`, `bastion_treasure`.
- **Riding** (`js/mounts.js`): the rider moves as a player does (`rideMove`: the mount's pace, jump and step; boats and striders rest on water and lava by `floatAt`) and the mount is carried under them (`rideTick` / `carry`). An animal that cannot be steered yet (`canSteer`: tame and saddled) carries its rider instead, and `taming` throws them or gives in. What a mount wears is `mob.gear` (`{ coat, tame, saddle, armor, spd, temper }`), saved as `g` with the mob and shown by the model variant `gearKey`. Using something on a mount is decided on the host (`decideUse`) and acted on by the player's own game (`applyUse`); guests ask with `mu` and are answered with `mur`, get off with `mo`, set boats down with `bo`. Boats are mobs of type `boat`.
- **Swimming**: sprinting with your head under water (`Player.swimming`) moves you where you look. Water drag is 0.25 of walking pace (0.36 swimming).
- **Fireballs**: `Entities.pickFireball` takes one the swing points at or any within 3.6 blocks in front; `Fireball.reflect` aims it at its shooter when sent roughly that way. A guest's are copies: the guest tells the host (`fbr`), who turns the real one (`reflectFireball`).
- **Sound** (`js/audio.js`): animal calls are built by `voice` (a pitch line through formant filters, with vibrato, tremolo and breath) in `ANIMAL`; a creature hit cries in its own voice. Block sounds are in `MAT` (`ring` for struck tones, `grains` for debris). `recordSound` renders a sound to a buffer for inspection.
- **Textures**: there are more than 256 texture layers now, so the mesher's layer number is 16 bits (`MeshBuf.tex` is a `Uint16Array`).
- **Title scenes** can be in the Nether (`dim: 'nether'` in the scene).

## Sun & Storms (1.9.1) and A New Look (1.9)

- **1.9.7** added the views from outside: `G.settings.view` is `first`, `third` (behind you) or `second` (facing you), reset to `first` at boot and on leaving a world. `Player.updateCamera` puts the camera up to four blocks along the look line, stopped short of anything solid (`viewRoom`), and `js/body.js` draws your own character like another player's. Picking still goes from your eyes; a finger's ray from the outside camera is turned into one from the eyes to whatever it lands on (`pickRay`). Lamp shadows: `findLamp` now rates lamps by where you stand (`R.lampEye`), and by what you look at only when no lamp lights where you stand, so turning your head no longer swaps the lamp. Touch: a tap hits villagers too, and `#t-trade` (shown while `Player.villagerInReach()` finds one) opens the trades. Village golems: `World.golemDue` (key -> seconds, saved as `golems`) is counted down by `Entities.tickGolems`; when it runs out and a villager lives within 64 blocks, the key leaves `deadMobs` and a golem is put near where the first one stood.
- **1.9.6** gave items real shapes (`js/itemmodels.js`): a block is built from its own boxes with one texture strip and each side shaded as in the world; anything else is cut out of its 16x16 picture one dot thick (`cutOut`), with an edge quad wherever a dot meets nothing. One geometry and texture per item is shared by every copy, and each copy has one material of its own (so one draw call, where a held cube used to take six). The first-person arm is built the same way (`armGeometry`), painted with the look's sleeve and hand. Glints: the mesher adds a kind in sixteens to the face code in `aColor.a` (`GLOSS`: 16 glassy stone, 32 polished, 48 ore) and the `GLOSS` part of `CHUNK_FS` lights a few texture dots by a per-dot hash and the direction you look from, plus a sheen for polished blocks. It is compiled out when Lighting is Simple.
- **1.9.5** added the graphics settings (`applyGraphics` in `js/render.js`): Lighting picks the shader's `WATERFX` part and whether the sun gives direct light at all; Shadows picks a row of `SHADOW_Q` (picture size, reach, filter taps, lamp view size, how far the sun moves between drawings) and `sizeShadows` rebuilds the pictures; Textures picks the atlas filter and whether leaves are meshed solid (`setSolidLeaves`). The shadow pictures are drawn only where the view falls on them (`viewRect`, `drawPart`: a view offset on the light's camera, so a point is still looked up in the same place). Frame Rate: Unlimited runs the loop from a MessageChannel instead of requestAnimationFrame.
- **1.9.3** made shadows cheap: the land's shadow picture (`drawLand`) is drawn again only when the sun has moved on a little, you have walked eight blocks from its middle, or a chunk in it was re-meshed (`landChanged`); animals, players and dropped items have a small picture of their own, drawn every frame (`drawBodies`), and the lamp's views are split the same way. The pictures are read with the graphics card's own depth comparison (`sampler2DShadow`), four readings for a soft edge. With Shadows off the blocks get the shader without any of this (`SHADOWS` define); if a card refuses the shadow shader, `render()` notices the error and falls back to it.
- **1.9.2** made shadows keep to the pixels of the blocks they fall on: the fragment shader moves each lookup to the middle of the texture pixel it is in (`snap` in `CHUNK_FS`), from where the block stands rather than where the wind has pushed it. Plants cast shadows and are looked up a little towards the light so as not to shade themselves.
- **Lamp shadows** (1.9.2): the lamp lighting the place you are in or looking at (`findLamp`) gets six small depth views side by side in one picture (`drawLamp`), and lamp light is dimmed where that lamp is the one lighting a spot but cannot see it. Lamp light itself still spreads block to block as before.
- **The character is kept with the account** (1.9.2): `POST /api/look`, returned with the account on sign-in and `/api/me`; `adoptAccountLook` in `js/skins.js` decides which copy wins.

- **Sunlight and shadows** (`js/render.js`). The mesher no longer bakes a shade into each side of a block; it marks which way the side faces (the fourth byte of `aColor`), and the chunk shader lights it from where the sun or moon is. Part of the sky's light comes straight from the sun and is cut off by a shadow map: the land around you drawn from the sun's side into a depth picture (`drawShadows`), centred on you and moved a whole texel at a time so it does not shimmer. What is drawn is the faces turned *away* from the sun, so nothing lit can shade itself and no bias is needed. Beyond the map, and with **Shadows** off in Options, the sun is counted wherever the sky is open. Lamp light is added to daylight instead of replacing it.
- **Water** mirrors the sky more the flatter you look across it and glitters under the sun, one glint to a texture pixel. **Plants and leaves** sway (the mesher marks which corners move in the fourth byte of `aTex`).
- **Weather** (`js/weather.js`): clear, cloudy, rain and thunder, each lasting a few minutes and following one another by chance. Whoever runs a world decides it; it is saved with the world and sent to guests with the time. What the sky does with it (cloud cover, grey light, no sun) is in `updateSky`; rain and snow are sheets of streaks over each column of blocks around you, as in the original.
- **Characters** (`js/skins.js`): a look is ten parts (skin, face, eyes, hair, hair colour, hat, glasses, top, trousers, back), each a key, saved in the browser and sent to other players as `L1:` and the keys. It is drawn two ways from the same parts: as a model in the world and as a flat picture (`skinDoll`) on the title screen and the Character page. Some parts are prizes, unlocked by the hardest achievements. The skins of 1.9 are the ready-made characters, and their names still work as looks.
- The blocks' textures are the ones from before 1.9 (`js/textures.js`; the 1.9 repaint was taken back out).
- The boss of 1.8 is called **the Wither** (its internal name is still `blight`, so saves are untouched).

## Lands & Legends (1.8)

- **27 lands.** Each climate now has several kinds of land: savanna, badlands, birch and flower forests, cherry groves, meadows, sunflower plains, snowy taiga, ice spikes, old growth taiga, bamboo jungle, mushroom islands, snowy peaks, beaches and four kinds of ocean (`World.columnNew` in `js/world.js`; what grows where is in the `TREES` and `COVER` tables above it).
- **Ten kinds of village** (`STYLE` and `VILLAGE_LANDS` in `js/structures.js`), with market stalls, flower gardens and lookout towers.
- **Dungeons, mineshafts and buried treasure.** Mineshaft galleries have about five times as much ore in their walls as ordinary rock. Every sunken ship's treasure chest holds a map; the map screen draws the land round the treasure with a red cross on it.
- **Outposts** are watchtowers with one winding staircase of half blocks; **desert temples** have a pressure plate over their TNT. Pressure plates set off TNT and open doors for players and mobs alike.
- **The Wither** (`js/dimmobs.js`): three Charred Skulls in a row on a T of soul sand wake it. It swells for eleven seconds, bursts, and then fights as the old three-headed terror does: the middle head hunts the nearest player while the others pick victims of their own, it mends a point of health a second, tears through blocks, and at half health grows a shell that arrows cannot pierce. It leaves a Nether Star, for a **beacon**.
- All of it appears only in land nobody has seen (generator version 4). In a world from an earlier version the new land eases into the old over two chunks, and a structure is either one of the old rules that reaches into explored land (kept, and built as it always was) or one of the new rules that keeps wholly to unseen land (`regionPlan` in `js/structures.js`).

## Trades & Enchantments (1.7)

- **Experience:** killing monsters, mining ores, smelting, fishing, trading and achievements leave green orbs that fill the bar over the hotbar. Dying leaves some of it where you fell.
- **Enchanting table** (a book, two diamonds, four obsidian): put in an item and lapis lazuli and pick one of three offers; it costs one to three levels. Bookshelves two blocks from the table, with nothing in between, raise the level it can reach: fifteen bring the best offer to level 30, the most there is. Books can be enchanted too.
- **Enchantments:** all 39 from Minecraft's table, bow, crossbow, trident and fishing rod, with its numbers: Sharpness, Smite, Bane of Arthropods, Knockback, Fire Aspect, Looting, Sweeping Edge, Efficiency, Silk Touch, Fortune, Unbreaking, Mending, the four Protections, Feather Falling, Thorns, Respiration, Aqua Affinity, Depth Strider, Frost Walker, Soul Speed, Swift Sneak, Power, Punch, Flame, Infinity, Multishot, Piercing, Quick Charge, Loyalty, Impaling, Riptide, Channeling, Luck of the Sea, Lure and the two curses. (There is no weather here, so Channeling calls its lightning under any open sky, and Riptide works in water.)
- **Anvil** (three iron blocks over four ingots): put a book on an item, join two items of a kind, or mend an item with what it is made of, for levels. **Grindstone:** takes enchantments off and gives some experience back.
- **Villagers** start as Novices and rise to Apprentice, Journeyman, Expert and Master as you trade with them; each level adds trades (the list shows what is still locked). Librarians sell enchanted books, smiths enchanted tools and armour.
- **Job blocks:** a villager with no work walks to a free composter (farmer), lectern (librarian), blast furnace (armorer), grindstone (weaponsmith), smithing table (toolsmith), smoker (butcher), fletching table (fletcher), brewing stand (cleric), loom (shepherd), cauldron (leatherworker) or stonecutter (mason) within 16 blocks and takes up its trade. Break the block before it has ever traded and it is out of work again.
- **Bedtime:** from sunset villagers walk to a bed near home, opening and shutting doors on the way, and sleep until morning. Using a bed one is asleep in sends it to find another.
- **New items:** fishing rod (cast into water, pull in when the bobber dips), crossbow (hold use to load, press again to shoot), trident (dropped by the Drowned; thrown with use), experience bottles.
- **Achievements:** 53 of them, in five groups, each worth experience. Press **L** or open them from the game menu. They follow the goals of Minecraft's advancements that can be done here, under Blockcraft's own names.
- **Diamonds:** half as many veins again, everywhere.

## Shields and the off hand (1.6.1)

- **Shield:** six planks and an iron ingot. Hold right click to raise it (on iPad, hold the shield button that appears above jump). It stops hits, arrows, fireballs and blasts that come from in front; axes knock it down for five seconds.
- **Off hand:** press **F** to swap what you are holding into it (on iPad, tap the slot left of the hotbar). Its item is used when the main hand has nothing to do, so a torch there can be placed while you hold a pickaxe.
- **Monsters by light level:** they appear anywhere with no torch or lava light and little sky light, day or night, and never within 24 blocks of a player. Light your caves and rooms.

**1.6.2:** held items sway gently instead of shaking, and fire spreads slowly, burns out by itself and can be put out by punching the flames or pouring water on them.

## Building Blocks (1.6.3)

- **Slabs:** three blocks in a row make six slabs, in 17 materials (the woods, stone, cobblestone, sandstone, brick, stone brick, nether brick, quartz, cobbled deepslate, blackstone and end stone brick). Click the top of a block or the lower half of its side for a bottom slab, the underside or the upper half for a top slab. A second slab of the same kind makes the full block. You walk up half-block steps without jumping.
- **Trapdoors:** six planks of one wood (two rows of three) make two. Click to open and shut. They sit in the bottom or top half of a block, chosen the same way as slabs.
- **Signs:** six planks over a stick make three. On top of a block a sign stands on a post, on the side of one it hangs flat. Write up to four lines of 15 letters; click a sign to change it. Everyone in an online world sees the words.
- **Torches on walls:** a torch goes on the side of any solid block (glass, leaves, slabs and chests included), on the floor, or on whichever wall is beside it. It drops if its wall or floor is taken away.
- **Cactus:** touching one pricks you for half a heart every half second, and monsters and animals too.

## Admins

The account called **Enzo** is the server admin (to change who, set `ADMINS` on Render to a comma-separated list of usernames). Admins can make other players admins too.

In any online world's chat (press **T**):

- `/kill name`: kills that player.
- `/kick name`: sends them out of the world.
- `/ban name reason`: bans them from multiplayer and signs them out everywhere. `/unban name` lets them back.
- `/op name`, `/deop name`: give or take away admin.
- `/reload`: everyone in an online world saves, loads the newest version of the game and comes straight back in.
- `/where name`: where that player is, or where they were when they were last online.
- `/tp name`: go to them (or to where they were last seen), when you are in the same world and dimension. `/bring name`: fetch them to you.
- Commands and their answers show only to whoever typed them, never in the chat.
- `/creative`, `/survival` (or `/gamemode creative`): switch your own mode, in any world. The game menu has a button for the same thing.
- `/spectator` (or `/spectate`, `/gamemode sp`): spectator mode, in any world. You fly, pass through blocks, touch nothing, and nobody sees you (other players, mobs); you stay on the list of players. `/creative` or `/survival` brings you back, out of any rock you were inside. The game menu has a button for this too. If you came into a world with **Spectate (nobody sees you)**, leaving spectator mode puts you on the list and tells the others you have joined.
- `/time day`, `noon`, `sunset`, `night`, `midnight`, `sunrise`, or an hour such as `/time 15` or `/time 7:30`: set the time of day.
- `/weather clear`, `cloudy`, `rain` or `thunder`, with a number of minutes if you like (`/weather rain 5`): change the weather.
- `/tp x y z` goes to a spot, and `/tp x z` to the ground there.
- `/time`, `/weather`, `/tp x y z`, `/creative`, `/survival` and `/spectator` also work for an admin in a world that is not online (press **T**).
- `/players`: who is online, and where. `/accounts`: every account. `/list`: who is in this world (anyone can use this).

Admins see every online world on the server in their Multiplayer list (marked *Admin · made by …*) and can open any of them.

The **Admin** link on the Multiplayer screen (next to Sign out) lists every account, with buttons for the same things.

Nobody else can sign up as an admin name. If the Enzo account doesn't exist yet on your server: in Render, open the service, go to **Environment**, add `ADMIN_PASSWORD` with the password you want, save, then click **Create Account** as Enzo with that same password. If the account already exists, just sign in. The password is never written in this repo.

## Updates on the title screen

The title screen shows the newest update as Minecraft does: its version in the corner, its own splash texts, a "New:" link to **What's New**, and a slowly turning view of a place that fits it behind the menus. Updates are listed in `js/updates.js`, newest first. Each has a version, a name, notes, splashes and a scene (a world seed, a spot in it, and any blocks to place there).

## Deploy on Render

1. On Render, choose **New → Blueprint** and connect this repo. `render.yaml` sets it up as a free Node web service.
2. To set it up by hand instead, choose **New → Web Service** with:
   - Build command: `npm install`
   - Start command: `npm start`

### Make online worlds permanent (free database)

**Add a database before you rely on online worlds.** A free Render server forgets its files every time it restarts: after about 15 minutes with nobody on, and every time the game is updated. Without a database, accounts, online worlds and everyone's items go with them. (Each player's browser keeps a copy of the world and of their own items, so they usually come back after you make your account again, but that's only a safety net.)

Add a free Postgres database from [Neon](https://neon.tech):

1. Sign up at https://console.neon.tech/signup and create a project (any name, any region).
2. On the project dashboard, click **Connect** and copy the connection string. It starts with `postgresql://`.
3. In Render, open the Blockcraft service, go to **Environment**, and add a variable:
   - key: `DATABASE_URL`
   - value: the string you copied
4. Save. Render redeploys, and from then on every online world, account and inventory is stored in the database.

To check it worked, open **Multiplayer** in the game. Under the list it says *"Online worlds, accounts and items are saved in the database, with daily backups."* If it shows a red warning instead, the database isn't set up.

## Caves & Ores (1.6)

Caves are winding tunnels that slope down gently, branch and open onto the surface, with big caverns deep down. Below y 31 is deepslate, and ores sit at the heights Minecraft uses: diamonds and redstone near the bottom, iron and copper in the middle and high in the mountains, coal higher up, and emeralds only in mountains. Places you had already been in older worlds keep their old caves and ores. The new ones appear everywhere else.

## Keeping worlds safe through updates

Updating the game never deletes worlds:

- **Old saves keep loading.** Every block and item keeps its number forever, and every enchantment, profession and achievement its name (`tools/ids.json`); worlds saved by every earlier version are checked against each new one before it ships (`tools/check-saves.html`).
- **Explored land is left alone**, the way Minecraft leaves the chunks it has saved. A world remembers which version of the generator first made every chunk anyone has been to (`World.gens`, saved as `gens`), and those chunks are always made that way again. What an update adds to the land (new caves in 1.6, job blocks and door steps in villages in 1.7, the new lands and structures of 1.8) only appears in places nobody has seen; a village someone has seen part of is finished the way it was begun. When the generator changes, raise `GEN` in `js/world.js` and make the new part depend on `world.genAt(cx, cz)` (or `plan.gen` for structures).
- **Updates don't interrupt players.** When Render restarts the server for an update, whoever is running each world sends one last save first. Everyone reconnects by themselves a few seconds later, with the same items. If the page is out of date, the game says to reload it.
- **The database is never skipped.** If the database can't be reached, the server waits for it instead of saving anywhere temporary. The game still loads, and online worlds open again as soon as the database answers.
- **Daily backups.** Before each online world's first save of the day, the server keeps a copy of it and of everyone's items, for the last 7 days. To roll a world back, run `node tools/restore.mjs` with your `DATABASE_URL` (instructions at the top of that file).
- **Singleplayer worlds** are kept in your browser, and updates don't touch them. For extra safety, use **Save Backup File** on the Select World screen to download a world as a file, and **Open Backup File** to bring it back on any device. On iPad, add Blockcraft to your Home Screen (Share → Add to Home Screen). Safari can clear a website's data after a week without a visit, but not a Home Screen app's.

Before each update:

```bash
node tools/check-ids.mjs
```

Then serve the folder (for example `python3 -m http.server`) and open `/tools/check-saves.html`, which should say *All old saves load with nothing lost.*
