// The game's updates, newest first. The title screen shows off the newest one, the way Minecraft does:
// its version and name in the corner, its splash lines, and a slowly turning view of a place that fits it
// behind the menus. What's New lists them all.
//
// For a new update: add it at the top with its own splashes, notes and scene (a seed and a spot in that
// world, plus any blocks to put there, e.g. torches to light a cave; or a build(put, sign) function that
// builds the scene around the world's spawn). Small updates keep the picture of the last big one.
// a torch-lit cavern in seed 7, with copper, iron, gold and redstone in its walls
const CAVERN = {
  seed: 7, x: -4.5, y: 28.4, z: -10.5, pitch: -0.08, time: 0.3, fog: [0.03, 0.03, 0.04],
  place: [[-1, 26, -11, 'torch'], [-6, 27, -7, 'torch'], [-8, 26, -13, 'torch'], [-3, 26, -17, 'torch'], [1, 27, -5, 'torch'], [-12, 28, -7, 'torch'],
    [-14, 28, -13, 'torch'], [-10, 26, -19, 'torch'], [3, 26, -16, 'torch'], [-5, 28, -1, 'torch'], [7, 27, -11, 'torch'], [-5, 25, -23, 'torch']],
};

// The middle of a village at sunset, seen from the roof of its well: houses with their job blocks, and on
// the green an enchanting table ringed with bookshelves, an anvil and a grindstone.
// put(dx, dy, dz, block, meta) and sign(dx, dy, dz, lines) work from the ground at the well; ground(dx, dz)
// says how much higher the land is elsewhere.
const MARKET = {
  seed: 1755, at: [-104, 168], view: [0, 0, 9.2], pitch: -0.2, time: 0.468,
  build(put, sign, ground) {
    // a paved corner between two houses, just big enough for the ring of shelves
    const ex = 7, ez = -13, g = ground(ex, ez);
    for (let x = -3; x <= 3; x++) for (let z = -2; z <= 2; z++) {
      for (let y = Math.min(g, ground(ex + x, ez + z)); y < g; y++) put(ex + x, y, ez + z, 'dirt');
      put(ex + x, g, ez + z, 'stone_bricks');
      for (let y = 1; y <= 3; y++) put(ex + x, g + y, ez + z, null);
    }
    put(ex, g + 1, ez, 'enchanting_table');
    // fifteen bookshelves around it (the side towards the well is left open)
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 1; z++) {
      if (Math.abs(x) !== 2 && z !== -2) continue;
      put(ex + x, g + 1, ez + z, 'bookshelf');
      if (z === -2 || (Math.abs(x) === 2 && z === -1)) put(ex + x, g + 2, ez + z, 'bookshelf');
    }
    put(ex - 3, g + 1, ez + 2, 'anvil', 1); put(ex + 3, g + 1, ez + 2, 'grindstone', 1);
    put(ex - 2, g + 2, ez + 1, 'torch'); put(ex + 2, g + 2, ez + 1, 'torch');
    put(ex - 3, g + 1, ez - 2, 'oak_fence'); put(ex - 3, g + 2, ez - 2, 'torch'); put(ex + 3, g + 1, ez - 2, 'oak_fence'); put(ex + 3, g + 2, ez - 2, 'torch');
    put(ex, g + 1, ez + 3, 'sign', 0); sign(ex, g + 1, ez + 3, ['Blockcraft 1.7', 'Trades &', 'Enchantments']);
  },
};

// Where three of the new lands meet: the striped tablelands of the badlands underfoot, a cherry grove on
// one side and a badlands village under the mountain on the other, in the late afternoon. Close by, on a
// little stone floor: two Charred Skulls on a T of soul sand, one short of waking the Wither.
// (rad: how many chunks round the spot are made; the usual three would hide all this in the mist)
const TABLELANDS = {
  seed: 2024, at: [102, 102], view: [0, 0, 9], pitch: -0.14, time: 0.4, rad: 4,
  build(put, sign, ground) {
    const ex = 7, ez = -5, g = ground(ex, ez);
    for (let x = -2; x <= 2; x++) for (let z = -1; z <= 1; z++) {
      for (let y = Math.min(g, ground(ex + x, ez + z)); y < g; y++) put(ex + x, y, ez + z, 'terracotta');
      put(ex + x, g, ez + z, 'stone_bricks');
      for (let y = 1; y <= 4; y++) put(ex + x, g + y, ez + z, null);
    }
    put(ex, g + 1, ez, 'soul_sand');
    for (const d of [-1, 0, 1]) put(ex + d, g + 2, ez, 'soul_sand');
    put(ex - 1, g + 3, ez, 'charred_skull_block', 0); put(ex, g + 3, ez, 'charred_skull_block', 0);
    put(ex + 2, g + 1, ez + 1, 'sign', 0); sign(ex + 2, g + 1, ez + 1, ['Blockcraft 1.8', 'Lands &', 'Legends']);
  },
};

// Out on a lake in the late afternoon: the new water all round, a cherry tree and a birch grove on the
// shore, and sugar cane on the beach. (The view stands above the water: the lake bed is 8 blocks down.)
const LAKESIDE = { seed: 2024, at: [2, -22], view: [0, 0, 12.5], pitch: -0.03, time: 0.42, rad: 4, build() {} };

// On a bastion's great bridge in the Nether: the hoard of gold at the middle of the span, a gate tower at
// each end, lamps along the parapets, and the lava sea a long way down. (The Nether has no ground level:
// heights are counted from 64, and the deck is at 47.)
const BASTION_BRIDGE = {
  seed: 2024, dim: 'nether', at: [552, -328], view: [5, 0, -13.1], pitch: -0.1, time: 0.3, rad: 5, fog: [0.16, 0.03, 0.02],
  build(put) {
    // glowstone on the posts of the parapet, and braziers of it in the towers' windows
    for (let a = -20; a <= 20; a += 4) for (const c of [-4, 4]) put(a, -14, c, 'glowstone');
    for (const s of [-1, 1]) for (const c of [-3, 3]) { put(s * 23, -13, c, 'shroomlight'); put(s * 23, -8, c, 'glowstone'); }
    // a few more blocks of the hoard, and a strider's saddle left on a chest
    for (const [dx, dz] of [[2, 1], [-2, -1], [1, -2]]) put(dx, -16, dz, 'gold_block');
  },
};

// A road cut through a bamboo jungle at the end of the afternoon: a car, a sports car and a supercar parked on it,
// lamps along the verges and pandas in the bamboo on either side. (Seed 2024, where the jungle is flat.)
const BAMBOO_ROAD = {
  seed: 2024, at: [-118, -1194], view: [0, 9, 3.4], pitch: -0.12, time: 0.44, rad: 4,
  build(put, sign, ground, model) {
    for (let z = -30; z <= 30; z++) for (let x = -5; x <= 5; x++) {
      const gz = ground(x, z), verge = Math.abs(x) === 5;
      for (let y = Math.min(gz, 0); y < 0; y++) put(x, y, z, 'dirt');
      put(x, 0, z, verge ? 'grass' : Math.abs(x) === 4 ? 'stone_bricks' : x === 0 && ((z % 4) + 4) % 4 < 2 ? 'yellow_wool' : 'blackstone');
      for (let y = 1; y <= 16; y++) put(x, y, z, null);
    }
    // lamps on the verges
    for (let z = -26; z <= 26; z += 13) for (const x of [-5, 5]) { for (let y = 1; y <= 3; y++) put(x, y, z, 'oak_fence'); put(x, 4, z, 'glowstone'); }
    put(5, 1, 14, 'sign', 3); sign(5, 1, 14, ['Blockcraft 1.11', 'Fast & Wild', 'Cars, pandas,', 'polar bears']);
    model('supercar', -2, 1, 3, 0.25, '5.0.0');
    model('sports_car', 2, 1, 15, Math.PI - 0.15, '4.0.0');
    model('car', -2, 1, 20, 0.1, '1.0.0');
    model('sports_car', 2, 1, -6, Math.PI + 0.2, '0.0.0');
    for (const [x, z, yaw] of [[8, 6, -1.2], [-8, 12, 1.8], [7, -2, -2.4], [-7, 2, 0.6]]) model('panda', x, ground(x, z) + 1, z, yaw);
  },
};

// 1.12: an airbase. A runway with a fighter jet and a plane on it, a gun turret and a missile turret guarding it,
// a loaded missile silo beside it, and lamps along the edges
const AIRBASE = {
  seed: 2024, view: [0, 0, 4.2], pitch: -0.16, time: 0.43, rad: 4,
  build(put, sign, ground, model) {
    for (let z = -36; z <= 36; z++) for (let x = -22; x <= 22; x++) {
      const gz = ground(x, z), run = Math.abs(x) <= 4;
      for (let y = Math.min(gz, 0) - 1; y < 0; y++) put(x, y, z, 'dirt');
      put(x, 0, z, run ? (Math.abs(x) === 4 ? 'stone_bricks' : x === 0 && ((z % 6) + 6) % 6 < 3 ? 'white_wool' : 'blackstone') : 'grass');
      for (let y = 1; y <= 24; y++) put(x, y, z, null);
    }
    // threshold stripes at both ends, and lamps along the runway (none right by the view)
    for (const z of [-34, 34]) for (let x = -3; x <= 3; x += 2) put(x, 0, z, 'white_wool');
    for (let z = -30; z <= 30; z += 12) if (Math.abs(z) > 6) for (const x of [-5, 5]) { put(x, 1, z, 'oak_fence'); put(x, 2, z, 'glowstone'); }
    put(-5, 1, 6, 'sign', 1); sign(-5, 1, 6, ['Blockcraft 1.12', 'Arsenal', 'Guns, jets,', 'silos, nukes']);
    model('fighter_jet', 0, 1, 9, Math.PI - 0.25, '0.0.0');
    model('fighter_jet', -10, 1, -8, 0.7, '0.0.0');
    model('plane', 1, 1, -12, 0.2, '0.0.0');
    model('turret', 9, 1, 2, -1.2, '0.0.0');
    model('missile_turret', -10, 1, 4, 1.9, '0.0.0');
    model('missile_silo', 10, 1, -8, 0, '3.0.0');
  },
};

// 1.13: high on the Lullaby Hills in the Sift, under the teal of the Flow Tide: pale trees with glowing crowns
// below, a pool of ichor in the valley, blubs about the hilltop, and a doorway home framed in reinforced deepslate.
const SIFT_HILLS = {
  seed: 2024, dim: 'sift', at: [-72, 30], view: [0, 2, 3.4], pitch: -0.2, time: 0.1, rad: 4,
  build(put, sign, ground, model) {
    // a little level ground on the top, of the hill's own sculk
    for (let dz = -8; dz <= 5; dz++) for (let dx = -5; dx <= 9; dx++) {
      if (dx * dx * 0.6 + dz * dz > 52) continue;
      const g = ground(dx, dz);
      for (let y = Math.min(g, 0); y < 0; y++) put(dx, y, dz, 'sift_sculk');
      put(dx, 0, dz, 'sift_sculk');
      for (let y = 1; y <= 8; y++) put(dx, y, dz, null);
      if ((dx * 7 + dz * 3) % 4 === 0 && dx * dx + dz * dz > 5) put(dx, 1, dz, 'sift_sprouts');
    }
    // the doorway back to the overworld
    for (let a = 4; a <= 7; a++) for (let h = 0; h <= 4; h++) put(a, h + 1, -6, a === 4 || a === 7 || h === 0 || h === 4 ? 'reinforced_deepslate' : 'sift_portal');
    put(-3, 1, -3, 'sign', 1); sign(-3, 1, -3, ['Blockcraft 1.13', 'The Deep Dark', '& the Sift', 'Shh...']);
    for (const [x, z, yaw, look] of [[1, -4, 0.4, 1], [-2, -5, -0.5, 0], [3, -3, 0.9, 1], [-1, 3, 3.6, 0], [-4, 0, 2, 1]]) model('blub', x, 1, z, yaw, look);
  },
};

export const UPDATES = [
  {
    // a small update: it keeps the Sift picture
    version: '1.13.2', name: 'Higher, Deeper, Wider', date: '2026-12-15',
    splashes: ['Build to 320!', 'Real mountains!', 'Oceans!', 'Soul lanterns!', 'Resonite!', 'The Monarch!', 'Stalkers!', 'It hums!', 'Shh!', 'Sculk spreads!', 'Way bigger!'],
    scene: SIFT_HILLS,
    notes: [
      'The world is as tall as Minecraft\'s: you can build all the way up to height 320 (it stopped at 127 before).',
      'New land has real oceans between the continents, about half the world, where before it was nearly all land.',
      'Mountains in new land climb past 240 with sharp, snowy peaks, rocky cliffs and forest on their lower slopes. Before, every mountain was cut off flat at 114.',
      'Like every update, this leaves the land you have explored as it was: the oceans and mountains are in land nobody has been to yet.',
      'The Deep Dark: soul lanterns and candles light the new Ancient Cities, which are now built of deepslate bricks and tiles. Sculk catalysts lie in the Deep Dark\'s floors: when something dies near one, sculk spreads over the ground where it fell.',
      'New blocks: Soul Lantern, Candle, Sculk Catalyst, Deepslate Bricks, Cracked Deepslate Bricks, Deepslate Tiles and Chiseled Deepslate.',
      'Resonite, the treasure of the Sift: dig deep under its land to find the ore (it needs a diamond pickaxe). Resonite tools and armour are as strong as netherite and are made at a crafting table. Resonite boots make no sound the sculk can hear, and a resonite helmet keeps the Darkness out.',
      'In the Sift\'s dim Endure Tide, Stalkers and Hurlers come out: Stalkers hunt in packs and leap at you, Hurlers throw flasks of ichor. When the tide turns they slink away.',
      'The Monarch, the Sift\'s queen of the sculk, waits in hollows ringed with arches of bone. It circles, dives at you, beats down rings of sound from above and calls Stalkers to it. Beat it for a hoard of resonite.',
      'Blocks can now be numbered past 255, so there is room for many more new blocks in future updates. Saves are converted when they load, and nothing in them is lost.',
    ],
  },
  {
    // a small update: it keeps the Sift picture
    version: '1.13.1', name: 'Great Cities', date: '2026-12-13',
    splashes: ['Shh!', 'Sneak!', 'It can hear you!', 'Sculk!', 'Echo shards!', 'The Warden!', 'Blub!', 'Squishy!', 'The tide is turning!', 'Otherworldly!', 'Ichor!', 'Way bigger!', 'A city in the dark!'],
    scene: SIFT_HILLS,
    notes: [
      'The Deep Dark is now what it should be: great open caverns deep under the deepslate, up to 40 blocks high, with stone pillars from floor to roof and sculk carpeting everything.',
      'Ancient Cities are far bigger: nearly two hundred blocks across at the bottom of their own vast cavern, with dark brick streets, a ring road, dozens of ruined houses with grey carpets, tall towers, an old wall round the city, and basalt pillars holding up the roof.',
      'At the heart of each city stands a huge monument, the head and shoulders of a stone giant with ears sweeping up from its head. Its face is a giant frame of reinforced deepslate, 19 blocks wide and 16 high: use an echo shard on it to open the way to the Sift.',
      'Using the frame without an echo shard now tells you what it is and what opens it.',
      'Nothing spawns in the Deep Dark any more, as in Minecraft: the only thing that comes is the Warden.',
      'Deep underground, where no daylight reaches, the fog now fades to black instead of the colour of the sky.',
      'Like every update, this leaves the land you have explored as it was: the new caverns and cities are in land nobody has been to yet.',
    ],
  },
  {
    // a big update: a new picture, high in the Sift
    version: '1.13', name: 'The Deep Dark & the Sift', date: '2026-12-12',
    splashes: ['Shh!', 'Sneak!', 'It can hear you!', 'Sculk!', 'Echo shards!', 'The Warden!', 'Blub!', 'Squishy!', 'The tide is turning!', 'Otherworldly!', 'Ichor!', 'A fourth dimension!', 'Don\'t wake it!', 'Flow Tide!'],
    scene: SIFT_HILLS,
    notes: [
      'The Deep Dark: deep down in the deepslate, in land nobody has explored yet, whole cave systems are overgrown with sculk. Sculk sensors click when they hear you walk, break a block or put one down. Sneaking makes no sound.',
      'Sculk shriekers scream when you make a noise near them, and bring on Darkness: the world fades nearly black and back for a few seconds. Set them off four times and the Warden climbs out of the ground.',
      'The Warden is blind, but it hears every footstep and smells anyone who comes close, and the more noise you make the angrier it gets. Its punch can kill in two hits, and if it cannot reach you it fires a sonic boom straight through walls and armour. Leave it in peace for a minute and it digs back down.',
      'Ancient Cities lie in the Deep Dark: great dark halls of deepslate bricks with ruined houses, chests of loot and shriekers everywhere. At the heart of each stands a huge frame of reinforced deepslate.',
      'Echo shards are in the cities\' chests. Use one on the frame and it opens a doorway to the Sift, a new dimension.',
      'The Sift is a salmon-pink land of living sculk, with teal sprouts, tall pale trees with glowing canopies, and pools of blue ichor you can swim in. It has three lands: Singer\'s Meadow, Lullaby Hills, and Humbler Huskland, where the bones of huge husks lie half buried in the sand.',
      'Instead of day and night, the Sift has tides that change the sky: the clear teal Flow Tide, the dim violet Endure Tide and the warm rose Thrive Tide.',
      'Blubs live in the Sift: small, soft, glowing, rabbit-like creatures that hop about, squeak and bathe in ichor. Nothing can hurt them. They are blue by the ichor, pink in the meadows and hills, and sandy in the Huskland.',
      'Eight new achievements, and spawn eggs for the Warden and the Blub in Creative.',
      'The Sift is being made from what Mojang has shown so far (it comes to Minecraft in 2027), so it will grow as more is revealed.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.9', name: 'Bed Wars, Properly', date: '2026-12-09',
    splashes: ['Protect the bed!', 'Bridge it!', 'Final kill!', 'Diamonds!', 'Iron Forge!', 'Sharpened Swords!', 'It\'s a trap!', 'Emeralds in the middle!', 'Rush!', 'No guns!', 'Get to the chopper!', 'Fox two!'],
    scene: AIRBASE,
    notes: [
      'Bed Wars is remade to work like Hypixel\'s. Each team\'s island now has its bed at the front, a forge at the back that makes iron and gold, an Item Shop and a Team Upgrades shop. Four islands between the bases make diamonds, and two in the middle make emeralds.',
      'The Item Shop has Hypixel\'s items and prices, in tabs: Blocks, Melee, Armour, Tools, Ranged, Potions and Utility. That includes permanent chainmail, iron and diamond armour, pickaxes and axes that go up a tier each time, a knockback stick, bows, Speed and Jump potions, TNT that lights itself, ender pearls and water buckets. No more guns.',
      'Team Upgrades cost diamonds: Sharpened Swords, Reinforced Armour, Maniac Miner, four Forge levels (the third adds emeralds at your forge), Heal Pool, Cushioned Boots, and up to three traps that go off when an enemy walks onto your island.',
      'When you die you lose what you were carrying: no more items left lying around. Your iron, gold, diamonds and emeralds go to whoever killed you, even if they knocked you off the edge. You come back with a wooden sword, your armour, and your tools one tier lower.',
      'The diamond and emerald generators speed up as the game goes on, and after 30 minutes every bed is destroyed. The top-right corner counts down to the next one.',
      'Prices follow how big the teams are: teams of one or two pay Hypixel\'s Solo and Doubles prices, bigger teams its 4v4v4v4 ones.',
      'Blast-proof glass and end stone stand up to TNT, and nothing can be built on the generators or the shopkeepers.',
      'Fixed: Bed Wars got laggy as a game went on. Each generator now keeps one growing pile instead of hundreds of separate ingots.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.8', name: 'Bed Wars', date: '2026-12-08',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Get to the chopper!', 'Hover!', 'Protect the bed!', 'Bridge it!', 'Final kill!'],
    scene: AIRBASE,
    notes: [
      'Bed Wars! Press Bed Wars on the title screen, create a game and send your friends its join code. Whoever made it presses Start Bed Wars in the Game Menu once everyone is in.',
      'Up to four teams, each on its own floating island with a bed, an iron block that keeps dropping iron and gold, and a shopkeeper selling wool, planks, end stone, swords, pickaxes, armour, bows, pistols, golden apples, TNT and more. Emeralds appear on the island in the middle.',
      'Build bridges across and break the other teams\' beds. While your bed stands you come back five seconds after dying; once it is broken, your next death puts you out. The last team standing wins, and the islands are rebuilt for the next round.',
      'When Blockcraft updates while you are playing online, you now stay in your world and keep playing while it reconnects behind the scenes, instead of waiting on a loading screen.',
      'Jets no longer outrun the world: land is built ahead of where you are flying, in the order you will reach it.',
      'Fixed: with Render Distance set to 2, a world never finished loading.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.7', name: 'Rotor Wash', date: '2026-12-08',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Eyes front!', 'Left click!', 'Hit!', 'Golden hour!', 'Crystal clear!', 'Get to the chopper!', 'Hover!'],
    scene: AIRBASE,
    notes: [
      'Helicopters! Set one down and get in: the rotor takes a moment to spin up, then W A S D fly it about (Ctrl for faster), Space climbs and Shift comes down. With neither it hovers where it is. It turns to wherever you look, and leans into where it is going.',
      'Its guns fire where you look on click, missiles on right-click or R, and flares on X. Load it with E, like a plane. On a touch screen the stick flies it, and Up and Down buttons climb and come down.',
      'Land it gently with Shift, then press Shift again to get out. Make one with three iron ingots on top, glass, a block of redstone and glass in the middle, and an iron block in each bottom corner.',
      'Turrets and missile silos can be set up on iPad: tap one, or use the button that appears when you face it.',
      'Realistic graphics now work on iPad too, made lighter for a tablet. The relief on blocks is crisp now: every dot of a texture stays sharp, without the smearing it had.',
      'In Realistic graphics, rain, smoke and flashes no longer vanish behind water.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.5', name: 'Clear Water', date: '2026-11-09',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Eyes front!', 'Still here!', 'Left click!', 'Hit!', 'Golden hour!', 'Lens flare!', 'Crystal clear!', 'Surf\'s up!'],
    scene: AIRBASE,
    notes: [
      'Water in Realistic graphics is water now, not blue glass. It is clear: you see the sand and rock under it, bent by the waves, and it darkens from pale turquoise in the shallows to deep blue-green far from shore.',
      'It mirrors the land as well as the sky: hills and trees show in it, more the flatter you look across it. The sun glitters on the waves and throws a moving net of light on the bottom.',
      'Foam drifts over the shallowest water and edges whatever the water touches. Waves come in many sizes and never in straight rows.',
      'From underneath, the surface is a bright, rippling sheet. Waterfalls are clear with white threads running down them.',
      'Grass, sand and other speckled blocks no longer look smeared up close in Realistic graphics.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.4', name: 'Golden Hour', date: '2026-11-09',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Eyes front!', 'Still here!', 'Left click!', 'Hit!', 'Golden hour!', 'Lens flare!'],
    scene: AIRBASE,
    notes: [
      'New on laptops and desktops: Realistic graphics. In Options, press Lighting until it says Realistic.',
      'Every surface has depth: the seams between bricks and planks sink in, slide behind the raised parts as you move past, and the raised parts cast small shadows into them. No two blocks are quite the same shade.',
      'Shadows have soft edges, creases and corners are shaded, and everything gives back a little of the sun, polished blocks most of all.',
      'Water rolls in waves, mirrors the sky more the flatter you look across it, and glitters under the sun. Rain leaves the ground wet and shining for a while.',
      'Bright things glow (the sun, lava, lamps, fire, explosions), a low sun sends shafts of light across the view, and the whole picture has a film\'s contrast and colour.',
      'It asks a lot of a computer. If the game cannot keep up, it sets Lighting back to Max by itself and tells you. The textures themselves are unchanged, and with Realistic off the game looks exactly as before.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.3', name: 'Trigger Finger', date: '2026-11-09',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Eyes front!', 'Still here!', 'Left click!', 'Hit!'],
    scene: AIRBASE,
    notes: [
      'Guns fire with the left mouse button now (the right button still works too). Hold it down to keep firing. With a gun in your hand, clicking no longer punches or digs.',
      'The Sniper Rifle: hold the right mouse button to look through the scope and click to shoot. Sneaking still scopes as well.',
      'On a touch screen a FIRE button appears while you hold a gun (hold it for automatic fire), and a Scope button with the Sniper Rifle, which works while flying too. A crosshair shows where the button fires, and a tap with a gun always shoots.',
      'A counter by the hotbar shows how many shots you have left, an empty gun clicks, and a tick flashes on the crosshair when your shot hits (red when it finishes the target off).',
      'A warhead landing far away no longer freezes the game: land nobody is near gets its crater when someone first goes there.',
      'Big explosions and spreading fires no longer stall the game while the land is redrawn, and saving a large world is about twenty times quicker.',
      'Clouds glow gold and rose at sunrise and sunset, and the night sky has bright stars that twinkle.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.2', name: 'Stay Connected', date: '2026-11-07',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Eyes front!', 'Still here!'],
    scene: AIRBASE,
    notes: [
      'When Blockcraft is updated while you are playing online, the game now reloads itself and takes you straight back into your world, instead of sending you out with a message to reload.',
      'Online worlds no longer drop everyone every so often: the game keeps the server awake while anyone is playing.',
    ],
  },
  {
    // a small update: it keeps the Arsenal picture
    version: '1.12.1', name: 'Eyes Front', date: '2026-11-07',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Fox two!', 'Lock on!', 'Turret online!', 'Tracers!', 'Incoming!', 'Launch!', 'Duck and cover!', 'Keep your stuff!', 'Eyes front!'],
    scene: AIRBASE,
    notes: [
      'Turrets no longer aim at things you can\'t see: nothing further off than your view distance (it used to be up to 90 blocks, deep in the fog), and nothing under water.',
      'Creatures swimming over deep water no longer count as flying, so turrets don\'t aim at them from far away.',
      'With nothing to shoot at, a turret\'s guns come back level instead of staying pointed where its last target was.',
      'Incoming silo missiles are still spotted from far off, their smoke trail showing where they are.',
    ],
  },
  {
    // a big update, with a picture of its own: an airbase
    version: '1.12', name: 'Arsenal', date: '2026-11-07',
    splashes: ['Bang!', 'Reload!', 'Nine guns!', 'Steady aim!', 'Six kinds of bullet!', 'Sniper ready!', 'Rocket science!', 'Fox two!', 'Flares!', 'Lock on!',
      'Bandit, six o\'clock!', 'Wheels up!', 'Turret online!', 'Afterburner!', 'Thrust vectoring!', 'Supercruise!', 'Tracers!', 'Command blocks!', 'Incoming!', 'Ignition!',
      'Target locked!', 'Launch!', 'Duck and cover!', 'Undo!', 'Time stands still!', 'Second chance!', 'Keep your stuff!'],
    scene: AIRBASE,
    notes: [
      'Guns! Nine of them: the Pistol, Revolver, Submachine Gun, Assault Rifle, Rifle, Sniper Rifle, Minigun, Shotgun and Rocket Launcher. Each kicks when it fires and shows a muzzle flash. Hold the button down to keep firing; point at one in your inventory to see how hard it hits and how fast it fires.',
      'Bullets: Copper, Iron, Diamond (goes through one thing), Netherite (goes through two), Fire and Explosive, each a metal above gunpowder. A gun fires whichever bullets come first in your inventory. The Shotgun fires shells and the Rocket Launcher rockets. The Sniper Rifle has a scope: hold it and sneak to look through it.',
      'Planes! A propeller Plane and a Fighter Jet built like an F-22, with a gold canopy, twin fins and nozzles that tilt as you steer. Set one down and get in: W opens the throttle, S closes it, and the plane turns where you look. The jet tops 540 km/h, turns tight and climbs straight up. Land loads ahead of you, and the jet slows by itself rather than fly into land that isn\'t there yet.',
      'Planes fight: guns on click or Space, missiles on right-click or R, flares on X or F. Keep a target in the middle of your view to lock on, and a missile chases it. Missiles have a red nose, fins, a roaring flame and a flash and backblast as they light. When one chases you, drop flares. Load a plane with E.',
      'Two turrets guard your base. The Gun Turret fires twenty glowing tracer rounds a second at anything on the ground or in the air. The Missile Turret, olive green with a turning radar dish, fires homing missiles from further off. Use one to choose who and what it leaves alone. Missiles from planes and turrets hurt but never break blocks.',
      'Missile Silos: load a Short-Range (250 blocks), Medium-Range (600) or Long-Range (1500) missile, choose where it lands, and press LAUNCH. The doors open, it climbs out on a column of fire, arcs over and comes down on the target. Each launch uses one missile. Mark a target far away with the Targeting System.',
      'Warheads: choose how big the bang is. Concussion hurts but breaks nothing; Conventional, High Explosive and Thermobaric blow bigger and bigger craters; a Tactical Nuke and a Nuke flatten everything for a long way and leave a mushroom cloud. In Survival a warhead costs TNT, up to 64 for a Nuke. Turrets near where a missile comes down shoot at it, even one you sent (they only let yours go as it climbs away from your silo), and one shot down breaks nothing.',
      'Command Blocks, for Creative: put one down, click it, type a command or pick an example, and choose when it runs: when clicked, when a pressure plate by it is stepped on, when a player comes near, or over and over. They know say, time, weather, give, tp, effect, heal, summon, setblock, fill, spawnpoint, gamerule keepInventory and tick (tick freeze stops everything but the players).',
      'Rewind World, in the Game Menu: the game keeps a rewind point every few minutes, when you come into a world, and just before any warhead or explosion. Pick one and the world goes back to that moment, and so do you: your items, health and where you stood. You always come back alive.',
      'Keep Inventory: turn it on when you make a world, or any time in the Game Menu, and you keep everything you carry when you die.',
      'Saving is safer: worlds take up about a tenth of the room they did (a nuke crater used to add a megabyte), and if this browser\'s save space ever fills up, your world is saved in its backup storage instead, so a reload never takes you back to an old save.',
      'Also: cars need no gas, boats slide fast across ice, dropped items burn up in lava and fire, and getting hit no longer stops you eating.',
    ],
  },
  {
    // a big update, with a picture of its own: a road through a bamboo jungle
    version: '1.11', name: 'Fast & Wild', date: '2026-11-05',
    splashes: ['Vroom!', 'Fill her up!', 'Zoom zoom!', 'Slide!', 'Racing stripes!', 'Pandas!',
      'Bear hug!', 'Bamboo!', 'Beep beep!', 'Mind the bear!', 'Supercar!', 'Out of gas!', 'Cold paws!'],
    scene: BAMBOO_ROAD,
    notes: [
      'Cars! The Car, the Sports Car and the Supercar, each faster and going further on a tank than the last (800, 1400 and 2000 blocks). Set one on the ground and get in; in a car you see it from behind. They run on gas: a gas can (an iron ingot and two coal) fills a quarter of the tank.',
      'Pandas live in bamboo jungles, and now and then in jungles. Polar bears live where it snows; they leave you alone unless you hit them, and then they fight back. Both have spawn eggs.',
      'Bamboo is solid now: you can\'t walk through it.',
      'Boats slide fast across ice. Saved cars and boats come back where you left them, even underground.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.8', name: 'Bundled Up', date: '2026-11-01',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!', 'Tougher than diamond!', 'Mind the drop!', 'Hold your horses!', 'Tie it up!', 'Walkies!',
      'Hatch a dragon!', 'Build it higher!', 'Speed II!', 'Wild horses!', 'Good fences!', 'Pack it in!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Bundles save room in your inventory. Craft one from a piece of string above a piece of leather. It holds a stack\'s worth of any mix of things in one slot: 64 ordinary items, fewer of things that stack to 16, and a single thing that does not stack at all fills it.',
      'To fill a bundle, pick something up and click it onto the bundle, or pick up the bundle and click it onto what you want to put in. Right-click a bundle (press and hold on a touch screen) to take out what went in last.',
      'The blue bar on a bundle shows how full it is, and pointing at it lists what is inside. What is in a bundle stays in it when you drop it, put it in a chest or die.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.7', name: 'Good Fences', date: '2026-10-17',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!', 'Tougher than diamond!', 'Mind the drop!', 'Hold your horses!', 'Tie it up!', 'Walkies!',
      'Hatch a dragon!', 'Build it higher!', 'Speed II!', 'Wild horses!', 'Good fences!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Fences keep things in. They are a block and a half tall to walk into, as in Minecraft: too high to jump, so no animal or monster gets over one, and you need Jump Boost from a beacon to get over yourself. You can stand on top of a fence. A horse you ride can still jump a fence.',
      'A jump goes just as high however fast the game is running. When the game was slow, jumps went higher than they should, high enough to land on a fence.',
      'Villagers find their way round fences instead of trying to climb them.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.6', name: 'Steady Now', date: '2026-10-16',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!', 'Tougher than diamond!', 'Mind the drop!', 'Hold your horses!', 'Tie it up!', 'Walkies!',
      'Hatch a dragon!', 'Build it higher!', 'Speed II!', 'Wild horses!'],
    scene: BASTION_BRIDGE,
    notes: [
      'An animal tied to a fence post no longer shakes. At the end of its lead it used to be pulled in and let go again over and over; now the lead stays tight until it is well inside, it turns smoothly, and near the end of the lead it stands still instead of trying to wander off.',
      'Wild horses and donkeys are much commoner. On grassland, savanna and meadows you have not been to yet, two groups of animals in five are horses and one in ten donkeys. On land you know, up to three herds a day can wander in (it was one), with three to five horses in each.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.5', name: 'Eggs & Beacons', date: '2026-10-16',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!', 'Tougher than diamond!', 'Mind the drop!', 'Hold your horses!', 'Tie it up!', 'Walkies!',
      'Hatch a dragon!', 'Build it higher!', 'Speed II!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Spawn eggs! The creative inventory has one for every creature in the game, each named after it and coloured like it: search for "spawn egg". Use one on a block and the creature hatches there.',
      'Use a spawn egg on a monster spawner and it makes that creature from then on (anything but the Void Dragon and the Wither).',
      'Hatched creatures stay where you put them. They count for no achievement, so the prizes still have to be won the hard way. A Void Dragon hatched outside the End circles the place it hatched.',
      'Beacons are bigger and better. Build the pyramid under one in layers of iron, gold, diamond, emerald or netherite blocks: three by three, then five by five, seven by seven and nine by nine. Each layer makes it reach further: 32, 48, 64 and then 96 blocks.',
      'Use a beacon to choose its powers, paying with an iron ingot, gold ingot, emerald, diamond or netherite ingot. Level 1 gives Speed or Haste, level 2 adds Resistance and Jump Boost, level 3 Strength, and a full pyramid adds Regeneration or makes the first power twice as strong.',
      'Powers last a while after you leave a beacon\'s reach, longer from a bigger pyramid, and a beacon\'s powers work in Creative too. A lit beacon sends a beam of light up into the sky.',
      'Beacons you already have keep giving Haste and Regeneration until you change them.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.4', name: 'Leads & Looks', date: '2026-10-16',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!', 'Tougher than diamond!', 'Mind the drop!', 'Hold your horses!', 'Tie it up!', 'Walkies!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Leads! Craft two from four string and a slimeball. Use one on a horse or a donkey and it follows you wherever you go, even while you ride another horse. Get too far ahead, or leave it stuck behind something, and the lead comes off and drops.',
      'While you are leading animals, use a fence post to tie them to it: a knot of rope goes round the post. Use the post again to lead them away, or use an animal to take its lead off and get the lead back. Breaking the post lets them go.',
      'Players look better from outside. Hair stands out from the head and falls in strands, tops have a hem, sleeves have cuffs, there are shoes on your feet, and every side is shaded by the way it faces, with soft folds in clothes.',
      'The inventory shows your character next to your armour, wearing what you wear and holding what you hold. It turns to look at the pointer.',
      'The Options screen is sorted into Graphics, Controls, and Game & Sound. The hotbar has darker wells, and the outline round the block you point at fits slabs, trapdoors, the enchanting table and anything else smaller than a block.',
      'The dragon egg is shaped like an egg now, a bit smaller than a block, and it no longer sparkles.',
      'Only obsidian catches the light now. Ore, blocks of metal and gems, blackstone and ice are no longer shiny.',
      'Wool, terracotta, clay, snow, sandstone, planks and the blocks of metal and gems have more depth: stitches in wool, mottling in clay, a brushed sheen on metal, edges on each board. Their colours have not changed.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.3', name: 'Ancient Debris', date: '2026-10-09',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!', 'Tougher than diamond!', 'Mind the drop!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Netherite, the toughest stuff there is. It starts as ancient debris, buried deep in the rock of the Nether: most of it lies below the lava sea, around levels 8 to 22. It never shows on a cave wall, so you have to tunnel for it, and only a diamond pickaxe digs it out.',
      'Smelt ancient debris in a furnace to get a netherite scrap. Four scraps and four gold ingots, laid anywhere on a crafting table, make one netherite ingot.',
      'The smithing table has a job at last. Put in a Netherite Upgrade Template, a diamond tool, sword or piece of armour, and a netherite ingot: the diamond thing becomes netherite and keeps its enchantments.',
      'Templates lie in bastion chests in the Nether: always in a treasure room, now and then in the others. To copy one, put it on a crafting table with seven diamonds around it and a block of netherrack under it: two come back.',
      'Netherite armour protects more than diamond, lasts longer, and keeps you steadier when something hits you. Netherite tools dig faster, hit harder and last longer. Anything made of netherite floats on lava instead of sinking, and explosions cannot break ancient debris or a Block of Netherite (nine ingots).',
      'Mobs take fall damage now, just as you do: three blocks are free and every block past that hurts. Chickens still flutter down safely, and iron golems and magma slimes do not mind a drop.',
      'The Nether you have already explored has ancient debris too, but only inside solid rock: nothing you have seen or built has changed. Bastion chests you have not opened yet can hold a template; ones you have opened stay as they are.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.2', name: 'Seven Saplings', date: '2026-10-09',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!', 'Plant a cherry tree!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Every tree has its own sapling now: birch, spruce, jungle, dark oak, acacia and cherry, as well as oak. Leaves drop the sapling of their own tree.',
      'A sapling grows into its own kind of tree. Oak saplings you already have are still oak, and always grow oaks.',
    ],
  },
  {
    // a small update: it keeps the Nether & Noise picture
    version: '1.10.1', name: 'Rings & Swings', date: '2026-10-09',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!'],
    scene: BASTION_BRIDGE,
    notes: [
      'Your bare arm is back where it was and swings the way it used to when you mine or punch.',
      'Cherry and acacia logs show rings on their cut ends, like every other log, instead of looking like planks.',
    ],
  },
  {
    version: '1.10', name: 'Nether & Noise', date: '2026-10-09',
    splashes: ['Saddle up!', 'Neigh!', 'Hee-haw!', 'Mind the lava!', 'Knock it back!', 'Row, row, row!', 'Black brick and gold!', 'Four new lands!', 'It moos now!', 'Two eyes each!',
      'Swim for it!', 'Ride a strider!', 'What a hoard!', 'Baa!'],
    scene: BASTION_BRIDGE,
    notes: [
      'The biggest update yet. Everything you have built and everywhere you have been stays exactly as it was: the new lands, bastions and fortresses are in parts of the Nether nobody has visited yet.',
      'Horses and donkeys roam the plains, savannas and meadows. Get on one and hold on: it throws you off until it trusts you (feeding it apples, wheat or bread helps). Once it is tame, put a saddle on it and ride it where you like. Horses are quick and jump two blocks; each one has its own pace. Sneak to get off.',
      'Saddles are made from three leather and an iron ingot, and turn up in chests. Horse armour (leather, iron, golden, diamond) protects a horse: leather armour can be made, the rest is found. Sneak and use an empty hand to take a saddle or armour off again.',
      'Boats: five planks in a U. Set one down on water and get in. A boat is the fastest way over water by far, and it gives you the boat back when you break it.',
      'Swimming: sprint with your head under water and you swim where you look, faster than paddling along the top. Getting through water on foot is slower than it was, by a little over half.',
      'Striders can be saddled and ridden across lava, and they keep you out of it.',
      'Bastions are new: strongholds of black brick held by snoutlings, in four kinds. The bridge, the stables (with tuskers in the pens and tack in the loft), the housing round its yard, and the treasure room, whose hoard stands on a tower in a pool of lava and is the best loot in the game.',
      'Fortresses are rebuilt: a maze of bridges and roofed rooms that is different every time, with cinder spawners on open platforms, gardens of nether wart, treasuries and lava wells.',
      'Four new lands in the Nether: the Obsidian Spires, the Fungal Caverns with mushrooms the size of trees, the burned-out Ashen Forest, and the Quartz Gardens where crystals grow from floor and roof.',
      'New blocks: polished blackstone bricks (plain, cracked and chiseled), crying obsidian, red and cracked nether bricks, ash, charred and smouldering logs, quartz pillars.',
      'A wailer\'s fireball can be knocked back properly now: swing or tap when it is close and in front of you (you no longer have to hit it dead centre), on a laptop or an iPad, in your own world or someone else\'s. Send it near the wailer and it flies straight at it.',
      'Sounds: cows moo, sheep bleat, pigs grunt and squeal, chickens cluck, villagers hum, and each cries out in its own voice when hit. Stone, wood, earth, gravel, sand, snow, wool, glass and metal each sound like themselves when you walk on, hit or break them.',
      'Sheep, villagers, witches and pillagers have two eyes again instead of one in the middle.',
      'On iPad the button that appears beside a villager also works for animals and boats: Tame, Saddle, Feed, Ride, Get in, Get off.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.7', name: 'Points of View', date: '2026-10-08',
    splashes: ['Look at yourself!', 'Press V!', 'Nice hat!', 'The golem is back!', 'Hold it up!', 'Shiny!', 'Max it out!', 'Leaves on the wind!',
      'Mind your shadow!', 'Light a torch!', 'Looks like rain!', 'Golden hour!'],
    scene: LAKESIDE,
    notes: [
      'Two new views. Third person looks at you from behind; second person faces you. You see your own character, with its armour and whatever it is holding. Switch with V (or F5) on a keyboard, the eye button on iPad, or View in Options. Every world starts in first person.',
      'From outside, the camera stays this side of walls and ceilings, and on iPad you still tap the thing you want to hit, mine or use.',
      'On iPad a tap on a villager now hits it, as it does any other creature. To trade, stand by a villager and press the Trade button that appears.',
      'A village whose iron golem is killed gets a new one five minutes later, as long as a villager still lives there. Golems lost before this update are counted from now.',
      'Fixed: in a room with more than one lamp, shadows faded out and back in when you looked from one lamp to another. The lamp that casts the shadows is now chosen by where you stand, not where you look.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.6', name: 'In Your Hands', date: '2026-10-08',
    splashes: ['Hold it up!', 'Shiny!', 'Look at that glint!', 'Three sides to everything!', 'Max it out!', 'How many fps?', 'Leaves on the wind!', 'Mind your shadow!',
      'Light a torch!', 'Looks like rain!', 'Cherry petals!', 'Golden hour!'],
    scene: LAKESIDE,
    notes: [
      'What you hold looks solid now. Tools, food and other items have thickness and shaded edges instead of being flat like paper.',
      'Blocks in your hand are shaded on each side and turned so you see the top, the front and one side. A furnace or chest shows its front.',
      'Slabs, fences, trapdoors, pressure plates, anvils, cauldrons, lecterns, enchanting tables and the like are held in their real shape, not as a flat picture.',
      'The same goes for things lying on the ground (which now all turn slowly, as blocks did) and for what other players, skeletons and vindicators carry.',
      'Your bare arm has shaded sides, shows your sleeve with your hand at the end of it, and jabs forward when you punch.',
      'Obsidian, blackstone and coal blocks catch the light: a few dots glint, and which ones changes as you walk past. Blocks of iron, gold, diamond, emerald, lapis, redstone, copper and quartz, and ice, have a soft sheen and the odd sparkle. The flecks in ore sparkle too. It works by sunlight, moonlight and torchlight, and is off with Lighting set to Simple.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.5', name: 'Graphics Options', date: '2026-10-08',
    splashes: ['Max it out!', 'Turn it down!', 'How many fps?', 'Steady now!', 'Leaves on the wind!', 'Mind your shadow!', 'Light a torch!', 'Looks like rain!',
      'Same you, any device!', 'Cherry petals!', 'Golden hour!', 'Faster!'],
    scene: LAKESIDE,
    notes: [
      'Options has three new graphics buttons, so you can turn everything up for looks or down for speed.',
      'Lighting: Simple (the plain lighting the game used to have, and the fastest), Fancy (light from where the sun and moon stand, with shadows) or Max (water also mirrors the sky and glitters).',
      'Shadows: Off, Low, Medium, High or Max. Higher settings are sharper, softer-edged and reach further; lamps cast shadows from Medium up. If the game cannot keep up it now turns shadows down a step at a time instead of straight off.',
      'Textures: Fast (leaves are drawn solid, which helps most in forests), Fancy, or Max (far-off blocks stay sharp).',
      'Frame Rate: Matches Screen, or Unlimited, which draws frames as fast as your device can. The number is shown with Show Coordinates turned on. A screen cannot show more frames than it refreshes, so Unlimited is for seeing what your device can do, and it uses more battery.',
      'Shadows are drawn only for the part of the world you are looking at, which is less work.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.4', name: 'Steady Shadows', date: '2026-10-08',
    splashes: ['Steady now!', 'Leaves on the wind!', 'Mind your shadow!', 'Light a torch!', 'Looks like rain!', 'Same you, any device!', 'Cherry petals!', 'Surprise me!',
      'Golden hour!', 'Who are you today?', 'A gust!', 'Faster!'],
    scene: LAKESIDE,
    notes: [
      'Shadows hold still while you walk. They no longer shift or shimmer each time the game redraws them, which showed most far from where a world began.',
      'Shadows in the distance fade out smoothly around you instead of appearing and vanishing in a line as you move.',
      'Where several torches light the same room, their shadows are fainter and no longer swap from one torch to another as you look around; one lamp\'s shadows fade out before the next one\'s fade in.',
      'Long shadows creep with the sun in smaller steps.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.3', name: 'Wind & Leaves', date: '2026-10-07',
    splashes: ['Faster!', 'Leaves on the wind!', 'Mind your shadow!', 'Light a torch!', 'Looks like rain!', 'Same you, any device!', 'Cherry petals!', 'Surprise me!',
      'Golden hour!', 'Who are you today?', 'A gust!', 'The Wither!'],
    scene: LAKESIDE,
    notes: [
      'Much faster. The shadows of the land are now drawn only when they change, not every frame, which was most of what made the game slow.',
      'Shadows have soft edges and glide as the sun moves, or as an animal walks, instead of jumping from dot to dot.',
      'More wind: grass, flowers and leaves sway further, and gusts pass through them.',
      'Leaves drift down from the trees, each the colour of the tree it fell from. Cherry trees shed the most.',
      'Fixed: the on and off switches in Options (Auto-Jump, View Bobbing, Show Coordinates) did nothing and were not saved.',
      'Turning Shadows off in Options now makes the game faster still, for slower devices.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.2', name: 'Lamps & Shadows', date: '2026-10-07',
    splashes: ['Mind your shadow!', 'Light a torch!', 'Looks like rain!', 'Same you, any device!', 'Glowstone glows!', 'Thunder!', 'Nice hat!', 'Surprise me!',
      'Golden hour!', 'Who are you today?', 'Bring a coat!', 'The Wither!'],
    scene: LAKESIDE,
    notes: [
      'Your character is saved with your account. Sign in on another device and you look the same there, prizes and all.',
      'Shadows are steady and straight now: they keep to the pixels of the blocks they fall on, and no longer wobble when leaves move.',
      'More things cast shadows: grass, flowers, sugar cane and other plants, and items lying on the ground.',
      'Lamps cast shadows too. Indoors or at night, the torch or glowstone lighting the place you are in throws real shadows from blocks, furniture, animals and players.',
      'Glowstone, torches and fire shine at full brightness, and a lit furnace glows at the front. Glowstone has a brighter, warmer texture.',
      'Lava has a finer, smoother texture.',
      'Rain is much easier to see, and it falls as snow in the cold lands.',
    ],
  },
  {
    // a small update: it keeps the A New Look picture
    version: '1.9.1', name: 'Sun & Storms', date: '2026-10-07',
    splashes: ['Looks like rain!', 'Mind your shadow!', 'Thunder!', 'Golden hour!', 'Nice hat!', 'Who are you today?', 'Sunglasses!', 'Surprise me!',
      'Win the crown!', 'Bring a coat!', 'Sleep through the storm!', 'The Wither!'],
    scene: LAKESIDE,
    notes: [
      'Real sunlight. The sun and the moon light the world from where they stand in the sky: the sides of things that face them are bright, and everything casts a shadow that moves through the day. Hills, trees, houses, animals and players all do. Evenings are golden and the shade is cool.',
      'Lamps, torches and fire glow warm against the dark, and now show in daytime shade too.',
      'The blocks are back to the textures they always had; the repainted ones from 1.9 are gone. Grass, flowers and leaves still stir in the wind.',
      'Water has its old look back, with new light on it: clear when you look down into it, a mirror of the sky when you look across it, and glittering where the sun catches it.',
      'Weather. Days can be clear, cloudy or wet, and the clouds come and go. Rain falls (snow in the cold lands, and nothing in the deserts), and thunderstorms bring a dark sky, lightning and thunder. You can sleep through a storm.',
      'Make your own character. Choose a skin colour, a face and eye colour, hair and its colour, a hat, glasses, a top, trousers and something for your back, or tap Surprise Me. There are twenty ready-made characters to start from, and everyone you play with sees yours.',
      'Prizes are now things to wear: crowns, horns, capes, armour and more for defeating the Void Dragon, destroying the Wither, visiting every land, lighting a beacon, killing one of every monster and eating every food. Any you had already won are still yours.',
      'Tap your character on the title screen to change it. (The Skins button is gone.)',
      'Options has a Shadows switch. On a device that cannot keep up, the game turns shadows off by itself.',
    ],
  },
  {
    version: '1.9', name: 'A New Look', date: '2026-10-07',
    splashes: ['Fresh paint!', 'Look at that water!', 'Mind the lava!', 'Who are you today?', 'Nice cape!', 'Seventeen skins!', 'The Wither!', 'Leaves in the wind!',
      'Now in colour!', 'Dress up!', 'Win the crown!', 'Sharper pixels!'],
    scene: LAKESIDE,
    notes: [
      'Grass, flowers and leaves stir in the wind.',
      'Skins: choose how you look. Eleven characters to start with, from Wanderer and Ranger to Knight, Wizard, Astronaut and Robot. Everyone you play with sees your skin.',
      'Prizes with capes, crowns and hats for the hardest things in the game: defeating the Void Dragon, destroying the Wither, visiting every land, lighting a beacon, killing one of every monster and eating every food. Ones you have already done count.',
      'Your character stands on the title screen.',
      'The Blight is now called the Wither, and what it leaves is a Nether Star.',
    ],
  },
  {
    // a small update: it keeps the Lands & Legends picture
    version: '1.8.1', name: 'Creative & Recipes', date: '2026-10-06',
    splashes: ['Search for it!', 'Eighteen new lands!', 'Cherry blossom!', 'X marks the spot!', 'Mind the pressure plate!', 'Three heads!', 'Down the mine!', 'Mooshroom!',
      'To the badlands!', 'Ten kinds of village!', 'Light the beacon!', 'Ice spikes!'],
    scene: TABLELANDS,
    notes: [
      'Creative mode has the same inventory as survival now, with armour, the off hand and crafting. Every block and item is in the panel beside it: pick one up, or Shift-click (on iPad, tap) to put a stack straight in your inventory. A bin throws things away.',
      'Search: type a name to find an item or a recipe.',
      'Pick a recipe you cannot make yet and it shows what it takes: laid out as you would craft it, with a tick or a cross by each thing and how many you have.',
      'On iPad, hold your finger on a villager (or any creature) to hit it. A tap on a villager still opens its trades.',
    ],
  },
  {
    version: '1.8', name: 'Lands & Legends', date: '2026-10-06',
    splashes: ['Eighteen new lands!', 'Cherry blossom!', 'X marks the spot!', 'Mind the pressure plate!', 'Three heads!', 'Down the mine!', 'Mooshroom!', 'To the badlands!',
      'Ten kinds of village!', 'Light the beacon!', 'Bring a shovel!', 'Ice spikes!'],
    scene: TABLELANDS,
    notes: [
      'Eighteen new lands, 27 in all: savanna, badlands with striped tablelands, birch and flower forests, cherry groves, meadows, sunflower plains, snowy taiga, ice spikes, old growth taiga with giant spruces, bamboo jungle, mushroom islands (no monsters there, only mooshrooms), snowy peaks, beaches, and four kinds of ocean with icebergs and coral reefs.',
      'New blocks to build with: acacia and cherry wood, red sand and new terracotta, packed ice, mushroom blocks, podzol, coral, bamboo, lily pads and six new flowers.',
      'Six new kinds of village, ten in all: savanna, badlands, cherry, jungle, birch and meadow villages, each built of its own land, with market stalls, flower gardens and lookout towers you can climb. Every smithy has an anvil.',
      'Dungeons underground: mossy rooms with a monster spawner and chests.',
      'Mineshafts: timbered galleries deep down, with far more ore in their walls than anywhere else, chests left behind, and cave spiders.',
      'Buried treasure: every sunken ship carries a treasure map. Hold it and use it to read it; the red cross is where to dig. The chest has the best loot in the game.',
      'The Wither, a three-headed boss. Set three blocks of soul sand in a row on top of a fourth, put three Charred Skulls on top, and stand back. It leaves a Nether Star, for making a beacon.',
      'A beacon on nine blocks of iron, gold, diamond or emerald mends everyone near it and quickens their digging.',
      'Outposts are proper watchtowers now, with one staircase winding to the top, tents, and a captured iron golem. Desert temples have their trap set: a pressure plate over the TNT.',
      'Pressure plates (two stone, or two planks) set off TNT and open doors. Golden apples (an apple ringed with gold) mend you.',
      'The anvil (three iron blocks over an iron ingot over three more) puts the enchantments of a book onto anything they suit; it says so now when a book does not suit.',
      'All of this appears in land nobody has been to yet. Everything you have built and everywhere you have explored stays exactly as it was.',
    ],
  },
  {
    // a small update: it keeps the Trades & Enchantments picture
    version: '1.7.1', name: 'Join Codes', date: '2026-10-05',
    splashes: ['Got the code?', 'Six letters!', 'Enchanted!', 'Level 30!', 'Hire a villager!', 'From Novice to Master!', 'Gone fishing!', 'Achievement made!', 'Trade up!'],
    scene: MARKET,
    notes: [
      'Join a friend’s online world by typing its six-letter join code in the Multiplayer screen. No link needed (links still work).',
      'Your own world’s code is shown in the Multiplayer list and in the game menu while you play, so you can just read it out.',
      'Tidying the Multiplayer list: anyone can take a world off their own list (its code brings it back), and whoever made a world can choose between taking it off their list and deleting it for everyone.',
    ],
  },
  {
    version: '1.7', name: 'Trades & Enchantments', date: '2026-10-04',
    splashes: ['Enchanted!', 'Level 30!', 'Fifteen bookshelves!', 'Hire a villager!', 'From Novice to Master!', 'Good night, villagers!', 'Gone fishing!', 'More diamonds!',
      'Achievement made!', 'Mind the anvil!', 'Sharpness V!', 'Trade up!'],
    scene: MARKET,
    notes: [
      'Enchanting: an enchanting table (a book, two diamonds and four obsidian) puts enchantments on tools, weapons, armour and books for levels and lapis lazuli. Bookshelves around it bring better ones: fifteen for level 30. All 39 of Minecraft\'s classic enchantments are in, from Sharpness and Fortune to Mending.',
      'Experience: killing monsters, mining ores, smelting, fishing and trading leave orbs that fill the green bar. Dying drops some of it where you fell.',
      'An anvil combines items and enchanted books and mends things; a grindstone takes enchantments off.',
      'Villagers have levels, from Novice to Master: the more you trade with one, the more it has to offer. Librarians sell enchanted books, smiths enchanted gear.',
      'Job blocks: a villager with no work takes up the trade of a free composter, lectern, blast furnace, grindstone, smithing table, smoker, fletching table, brewing stand, loom, cauldron or stonecutter nearby.',
      'At sunset villagers walk home, open and shut their doors, and sleep in their beds until morning.',
      'New villages have job blocks in their houses and steps to every door. Villages you have already seen stay as they are.',
      'Achievements: 53 things to do, each worth experience. Press L, or find them in the game menu.',
      'A fishing rod, a crossbow and a trident, each with its own enchantments.',
      'Half as many diamonds again.',
      'From now on updates only change land nobody has been to: everywhere you have explored stays exactly as it was.',
    ],
  },
  {
    // a small update: it keeps the Caves & Ores picture
    version: '1.6.3', name: 'Building Blocks', date: '2026-10-04',
    splashes: ['Slabs!', 'Half a block!', 'Trapdoors!', 'Read the sign!', 'Torches on walls!', 'Mind the cactus!', 'Caves & Ores!', 'Bring torches!'],
    scene: CAVERN,
    notes: [
      'Slabs: half blocks in 17 materials (three blocks in a row make six). Place them in the bottom or top half; two of a kind make the full block. You walk up them without jumping.',
      'Trapdoors in five woods (six planks make two): click to open and shut, in the top or bottom half of a block.',
      'Signs (six planks and a stick make three): stand them on a block or hang them on a wall, and write four lines. Click a sign to change what it says.',
      'Torches go on walls now: on the side of any solid block, glass and leaves included. They fall off if the wall is taken away.',
      'Cactus pricks: touching one hurts you, and monsters and animals too.',
    ],
  },
  {
    // a small update: it keeps the Caves & Ores picture
    version: '1.6.2', name: 'Steady Hands & Calmer Fire', date: '2026-10-04',
    splashes: ['Steady hands!', 'Fire, but calmer!', 'Punch the flames!', 'Shields up!', 'Press F!', 'Caves & Ores!', 'Bring torches!'],
    scene: CAVERN,
    notes: [
      'What you hold no longer shakes when you walk or run: it sways gently with your steps.',
      'Fire spreads much more slowly, each flame burns out within about half a minute, and a big fire stops growing until it has died down. Punch flames or pour water on them to put them out.',
    ],
  },
  {
    // a small update: it keeps the Caves & Ores picture
    version: '1.6.1', name: 'Shields & Off Hand', date: '2026-10-04',
    splashes: ['Shields up!', 'Two hands now!', 'Press F!', 'Torch in the other hand!', 'Light it up or else!', 'Caves & Ores!', 'Now with deepslate!', 'Bring torches!'],
    scene: CAVERN,
    notes: [
      'Shields: craft one from six planks and an iron ingot. Hold right click (or the shield button on iPad) to raise it and stop hits, arrows, fireballs and blasts from the front. Axes knock it down for a few seconds.',
      'An off hand: press F to swap what you hold into it (on iPad, tap the slot left of the hotbar). Blocks and items there are used when your main hand has nothing to do, so you can place torches while holding a pickaxe.',
      'Other players see your shield and off-hand item.',
      'Monsters now appear by light level, like Minecraft: anywhere with no torchlight and little sky light, day or night. Dark caves and unlit rooms are dangerous in the daytime, and torches keep them away.',
    ],
  },
  {
    version: '1.6', name: 'Caves & Ores', date: '2026-10-02',
    splashes: ['Caves & Ores!', 'Now with deepslate!', 'Copper!', 'Mind the drop!', 'Bring torches!', 'Diamonds live deep!', 'Tunnels everywhere!'],
    scene: CAVERN,
    notes: [
      'New caves: winding tunnels that slope down gently, branch, and open onto the surface, with big caverns deep down. No more surprise pits.',
      'Deepslate below y 31, with its own ores, plus tuff, granite, diorite and andesite in the cave walls.',
      'Ores where Minecraft puts them: diamonds and redstone deep down, iron and copper in the middle and up in the mountains, coal higher up, emeralds in mountains.',
      'Copper ore, copper ingots and blocks of copper. Stone tools and furnaces can be made from cobbled deepslate too.',
      'Places you have already been in your worlds keep their old caves and ores. The new ones are everywhere else.',
      'Boomers can no longer see through glass or leaves, and calm down if you step back a little.',
      'Admins: /kill, /kick, /ban and more in multiplayer chat, and an Admin page listing every account.',
      'Updates now show up on the title screen, with a picture to match.',
    ],
  },
  {
    version: '1.5', name: 'Water, Light & Friends', date: '2026-10-01',
    notes: [
      'Water and lava flow like Minecraft: from a source, towards drops, and drain away when cut off.',
      'Brighter caves and moonlit nights. Monsters notice you later and hit softer; a calmer Nether.',
      'A tall Boomer. Being on fire shows flames.',
      'Online worlds are private until you share their link. Other players show their armour and what they hold.',
    ],
  },
  {
    version: '1.4', name: 'The Nether & The End', date: '2026-09-29',
    notes: ['Portals, the Nether and the End, with their creatures, fortresses, bastions and end cities.', 'Strongholds, Eyes of the Shade, the Void Dragon and the credits.'],
  },
  {
    version: '1.3', name: 'Accounts', date: '2026-09-29',
    notes: ['Sign in so your items stay yours in every online world. Better loot in structures.'],
  },
  {
    version: '1.2', name: 'Online Worlds', date: '2026-09-28',
    notes: ['Online worlds that are always there, each with its own link.'],
  },
  {
    version: '1.1', name: 'Multiplayer', date: '2026-09-28',
    notes: ['Play together, with PvP and shared items. Better controls on iPad.'],
  },
  {
    version: '1.0', name: 'Blockcraft', date: '2026-09-27',
    notes: ['The first version: survival and creative, villages, temples, mobs and more.'],
  },
];
export const LATEST = UPDATES[0];
