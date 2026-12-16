// Bed Wars (1.12.8, remade in 1.12.9 after Hypixel's): an online world made for it (`kind: 'bedwars'`): islands
// floating in empty sky. Each of up to four teams has an island with a bed, a forge that drops iron and gold, an item
// shop and a team-upgrades shop; between the bases are four islands that make diamonds (for team upgrades), and in
// the middle two that make emeralds (for the best gear). While your team's bed stands you come back five seconds
// after dying, with your sword, your armour and your tools a tier lower, and everything else gone (the iron, gold,
// diamonds and emeralds you carried go to whoever killed you). Once your bed is broken, the next death puts you out.
// As the game goes on the diamond and emerald generators speed up, and after 30 minutes every bed goes. The last
// team with anyone left wins, and the islands are made afresh for the next round.
//
// Whoever runs the world runs the game (`world.flags.bw`: the phase, the teams' beds and upgrades, who is on which
// team and who is out, how long the game has gone on) and sends it to everyone ('bw'); each player looks after their
// own deaths and says when they are out ('bwout'); the rest goes as 'bwx' (resources for a killer, upgrades bought,
// traps going off). The islands are always the same blocks (`mapBlocks`), so a new round puts every block in the
// arena back as it was, on every player's copy at once ('bwreset'), without sending the blocks.
//
// (Generators keep one growing pile each instead of a new item every drop: in 1.12.8 hundreds of single ingots
// piled up over a game, every one of them drawn, moved and sent to every player, which is what made it lag.)
import { G } from './game.js';
import { B, ID, BLOCKS, ITEMS } from './blocks.js';
import { sfx } from './audio.js';
import { ckey, vId, vMeta, packV } from './world.js';
import { PROFESSIONS } from './villagers.js';
import { iconURL } from './textures.js';

export const BW_Y = 64;   // the height of the islands' tops
const MAPV = 2;           // (the islands' design: a world made with an older one gets the new islands)
const D = 46;             // how far each team's island is from the middle
const DIA = 27;           // the diamond islands, on the diagonals between the bases
const ARENA = 90;         // everything within this many blocks of the middle is the arena
const BASE_R = 11;        // how near a team's island counts as in its base (traps, the heal pool)
const BUILD = { lo: BW_Y - 22, hi: BW_Y + 28, r: 78 };   // where blocks can be placed
export const TEAMS = [
  { name: 'Red', wool: 'red_wool', clay: 'red_terracotta', css: '#ff5a50', at: [0, -D] },
  { name: 'Blue', wool: 'blue_wool', clay: 'blue_terracotta', css: '#5a8cff', at: [D, 0] },
  { name: 'Green', wool: 'lime_wool', clay: 'terracotta', css: '#58e05a', at: [0, D] },
  { name: 'Yellow', wool: 'yellow_wool', clay: 'yellow_terracotta', css: '#ffd84a', at: [-D, 0] },
];
const DIAMONDS = [[DIA, -DIA], [DIA, DIA], [-DIA, DIA], [-DIA, -DIA]];
const EMERALDS = [[3, 3], [-3, -3]];   // (each base has one of them nearer than the other, the same distance off)

// The game's clock (seconds from the start), as on Hypixel's four-team maps
const EVENTS = [
  { at: 360, text: 'Diamond generators are now Tier II' },
  { at: 720, text: 'Emerald generators are now Tier II' },
  { at: 1080, text: 'Diamond generators are now Tier III' },
  { at: 1440, text: 'Emerald generators are now Tier III' },
  { at: 1800, text: 'Every bed has been destroyed! The next death is final.', beds: true },
  { at: 3000, text: 'Time is up: the game is a draw.', end: true },
];
const diaTier = (t) => (t >= 1080 ? 3 : t >= 360 ? 2 : 1);
const emTier = (t) => (t >= 1440 ? 3 : t >= 720 ? 2 : 1);
const DIA_EVERY = [0, 30, 23, 12], EM_EVERY = [0, 65, 50, 35];   // seconds between drops at each tier
const FORGE = [1, 1.5, 2, 2, 3];   // how much faster a team's forge is at each Forge upgrade (the third adds emeralds)

const isBW = () => !!(G.worldMeta && G.worldMeta.kind === 'bedwars' && G.world);
const isHost = () => !(G.net && G.net.role === 'client');
const me = () => (G.net ? G.net.name : (G.account && G.account.name) || 'me');
export const bwState = () => (G.world && G.world.flags.bw) || null;
const teamOf = (name) => { const s = bwState(); return s && s.team && Number.isInteger(s.team[name]) ? s.team[name] : -1; };
const upOf = (T) => (T ? T.up || (T.up = {}) : {});
const trapsOf = (T) => (T ? T.traps || (T.traps = []) : []);

// ---------------------------------------------------------------- the islands
// Every block of the arena as it is at the start of a round: "x,y,z" -> id | meta << 8. A team's island faces the
// middle: the bed at the front, the spawn in the middle, the forge at the back with a shopkeeper either side of it.
let MAP = null;
export function mapBlocks() {
  if (MAP) return MAP;
  MAP = new Map();
  const put = (x, y, z, id, meta = 0) => MAP.set(`${x},${y},${z}`, packV(id, meta));
  const rock = (x, z, k) => (k === 1 ? B.dirt : ((x * 7 + z * 13 + k * 5) & 7) === 0 ? B.cobblestone : B.stone);
  // a floating island: the top, and under it each layer a step smaller, down to a point
  const island = (cx, cz, r, depth, top) => {
    for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
      put(cx + x, BW_Y, cz + z, top(x, z));
      for (let k = 1; k <= depth; k++) if (Math.abs(x) <= r - k && Math.abs(z) <= r - k) put(cx + x, BW_Y - k, cz + z, rock(cx + x, cz + z, k));
    }
  };
  // the middle: stone bricks, with the two emerald generators
  island(0, 0, 7, 7, (x, z) => (Math.abs(x) === 7 || Math.abs(z) === 7 ? B.andesite : (x + z) & 1 ? B.stone_bricks : B.mossy_stone_bricks));
  for (const [x, z] of EMERALDS) put(x, BW_Y, z, B.emerald_block);
  // the diamond islands
  for (const [cx, cz] of DIAMONDS) { island(cx, cz, 2, 3, () => B.grass); put(cx, BW_Y, cz, B.diamond_block); }
  // the teams' islands
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (const t of TEAMS) {
    const [cx, cz] = t.at, ox = Math.sign(cx), oz = Math.sign(cz), sx = -oz, sz = ox;   // (out, away from the middle; and across)
    const at = (u, v) => [cx + ox * v + sx * u, cz + oz * v + sz * u];
    for (let u = -6; u <= 6; u++) for (let v = -6; v <= 7; v++) {
      const [x, z] = at(u, v);
      put(x, BW_Y, z, Math.abs(u) === 6 || v === -6 || v === 7 ? B[t.wool] : B.stone_bricks);
      for (let k = 1; k <= 5; k++) if (Math.abs(u) <= 6 - k && v >= -6 + k && v <= 7 - k) put(x, BW_Y - k, z, rock(x, z, k));
    }
    // the bed, its head towards the middle
    const m = DIRS.findIndex(([a, b]) => a === -ox && b === -oz);
    const [fx, fz] = at(0, -3), [hx, hz] = at(0, -4);
    put(fx, BW_Y + 1, fz, B.bed_foot, [2, 3, 0, 1][m]);
    put(hx, BW_Y + 1, hz, B.bed_head, [2, 3, 0, 1][m]);
    t.bedAt = [[fx, BW_Y + 1, fz], [hx, BW_Y + 1, hz]];
    // the forge at the back
    const [gx, gz] = at(0, 6);
    t.gen = [gx, BW_Y, gz];
    put(gx, BW_Y, gz, B.iron_block);
    const [px, pz] = at(0, 3), [ix, iz] = at(-4, 5), [ux, uz] = at(4, 5);
    t.spawn = [px + 0.5, BW_Y + 1, pz + 0.5];
    t.shop = [ix + 0.5, BW_Y + 1, iz + 0.5];   // the item shop
    t.upg = [ux + 0.5, BW_Y + 1, uz + 0.5];    // team upgrades
    put(ix, BW_Y, iz, B[t.clay]); put(ux, BW_Y, uz, B[t.clay]);
  }
  return MAP;
}
// (places nothing can be put on: the generators and the shopkeepers)
let KEEP_CLEAR = null;
const keepClear = () => {
  if (KEEP_CLEAR) return KEEP_CLEAR;
  mapBlocks();
  KEEP_CLEAR = [...TEAMS.flatMap((t) => [t.gen, t.shop.map(Math.floor), t.upg.map(Math.floor)]), ...DIAMONDS.map(([x, z]) => [x, BW_Y, z]), ...EMERALDS.map(([x, z]) => [x, BW_Y, z])];
  return KEEP_CLEAR;
};
const inBase = (pos, t) => { const [cx, cz] = TEAMS[t].at; return Math.hypot(pos.x - cx, pos.z - cz) < BASE_R && Math.abs(pos.y - BW_Y) < 14; };

// The islands put in place for a new world (before any land is made), or put back for a new round: every block in the
// arena that differs from the islands goes back to what it was (blocks people placed go, broken ones come back)
function setter(w) {
  return (x, y, z, v) => { if (w.chunks.get(ckey(x >> 4, z >> 4))) w.setBlock(x, y, z, vId(v), vMeta(v)); else w.setBlockAnywhere(x, y, z, vId(v), vMeta(v)); };
}
export function buildMap(w, fresh) {
  const M = mapBlocks(), set = setter(w);
  if (fresh) { for (const [k, v] of M) { const [x, y, z] = k.split(',').map(Number); set(x, y, z, v); } return; }
  const net = G.net, was = net && net.applying;
  if (net) net.applying = true;   // (every player does this for themselves: nothing is sent)
  try {
    for (const [k, m] of [...w.edits]) {
      const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
      if (Math.abs(cx * 16) > ARENA + 16 || Math.abs(cz * 16) > ARENA + 16) continue;
      for (const [i, v] of [...m]) {
        const x = cx * 16 + (i & 15), y = i >> 8, z = cz * 16 + ((i >> 4) & 15), want = M.get(`${x},${y},${z}`) || 0;
        if (v !== want) set(x, y, z, want);
      }
    }
    for (const [k, v] of M) { const [x, y, z] = k.split(',').map(Number); if (w.getBlock(x, y, z) !== vId(v) && w.chunks.get(ckey(x >> 4, z >> 4))) set(x, y, z, v); }
  } finally { if (net) net.applying = was; }
}
// Every bed goes at once (30 minutes in): each player takes them out of their own copy
function removeBeds(w) {
  mapBlocks();
  const set = setter(w), net = G.net, was = net && net.applying;
  if (net) net.applying = true;
  try { for (const t of TEAMS) for (const [x, y, z] of t.bedAt) if (BLOCKS[w.getBlock(x, y, z)].bed) set(x, y, z, 0); } finally { if (net) net.applying = was; }
}

// ---------------------------------------------------------------- what can be bought (Hypixel's prices)
// Prices for teams of one or two are Hypixel's Solo/Doubles ones; for bigger teams, its 3v3v3v3/4v4v4v4 ones.
const RES = {
  iron: { id: 'iron_ingot', name: 'Iron', css: '#e6e6e6' },
  gold: { id: 'gold_ingot', name: 'Gold', css: '#ffd24a' },
  diamond: { id: 'diamond', name: 'Diamonds', css: '#6ef0ff' },
  emerald: { id: 'emerald', name: 'Emeralds', css: '#4dff6a' },
};
const LOOT = ['iron_ingot', 'gold_ingot', 'diamond', 'emerald'];
// tools come in tiers: each buy is the next one up, and each death takes you one back down (never below the first)
const PICKS = [null, ['wooden_pickaxe', { efficiency: 1 }, 'iron', 10], ['iron_pickaxe', { efficiency: 2 }, 'iron', 10], ['golden_pickaxe', { efficiency: 3, sharpness: 2 }, 'gold', 3], ['diamond_pickaxe', { efficiency: 3 }, 'gold', 6]];
const AXES = [null, ['wooden_axe', { efficiency: 1 }, 'iron', 10], ['stone_axe', { efficiency: 1 }, 'iron', 10], ['iron_axe', { efficiency: 2 }, 'gold', 3], ['diamond_axe', { efficiency: 3 }, 'gold', 6]];
// armour is for good: leggings and boots of the best kind you bought, with a leather cap and tunic
const ARMORS = [['leather'], ['chainmail', 'iron', 24], ['iron', 'gold', 12], ['diamond', 'emerald', 6]];
// potions (the game's potion item, told apart by its damage value), drunk with a tap
const POTIONS = { 101: { name: 'Speed II Potion (45 seconds)', fx: 'speed', lv: 2, secs: 45 }, 102: { name: 'Jump V Potion (45 seconds)', fx: 'jump', lv: 5, secs: 45 } };
export const CATS = ['Blocks', 'Melee', 'Armour', 'Tools', 'Ranged', 'Potions', 'Utility'];

// This player's permanent gear in the game on now (kept between deaths)
let mine = { armor: 0, pick: 0, axe: 0 };

function shopItems(t, big) {
  const T = TEAMS[t], out = [];
  const item = (cat, key, n, res, cost, opts = {}) => out.push({ cat, id: ID[key], n, res, cost, name: opts.name || `${ITEMS[ID[key]].name}${n > 1 ? ' ×' + n : ''}`, ...opts });
  item('Blocks', T.wool, 16, 'iron', 4, { name: `Wool ×16` });
  item('Blocks', T.clay, 16, 'iron', 12, { name: 'Hardened Clay ×16' });
  item('Blocks', 'glass', 4, 'iron', 12, { name: 'Blast-Proof Glass ×4', note: 'TNT can\'t break it' });
  item('Blocks', 'end_stone', 12, 'iron', 24, { note: 'TNT can\'t break it' });
  item('Blocks', 'oak_planks', 16, 'gold', 4, { name: 'Wood ×16' });
  item('Blocks', 'obsidian', 4, 'emerald', 4);
  item('Melee', 'stone_sword', 1, 'iron', 10, { sword: true });
  item('Melee', 'iron_sword', 1, 'gold', 7, { sword: true });
  item('Melee', 'diamond_sword', 1, 'emerald', big ? 3 : 4, { sword: true });
  item('Melee', 'stick', 1, 'gold', 5, { name: 'Knockback Stick', e: { knockback: 1 } });
  for (let i = 1; i < ARMORS.length; i++) {
    const [mat, res, cost] = ARMORS[i];
    item('Armour', mat + '_boots', 1, res, cost, { name: `Permanent ${mat === 'chainmail' ? 'Chainmail' : mat[0].toUpperCase() + mat.slice(1)} Armour`, note: 'Leggings and boots, kept when you die', armor: i, state: mine.armor >= i ? 'Owned' : '' });
  }
  const tier = (list, have, what) => {
    const next = list[have + 1];
    if (!next) { const top = list[have]; item('Tools', top[0], 1, top[2], top[3], { name: `${ITEMS[ID[top[0]]].name}`, state: 'Best', note: 'Kept, a tier lower, when you die' }); return; }
    item('Tools', next[0], 1, next[2], next[3], { e: next[1], tool: what, tier: have + 1, note: have ? 'Kept, a tier lower, when you die' : 'Kept, a tier lower, when you die' });
  };
  tier(PICKS, mine.pick, 'pick');
  tier(AXES, mine.axe, 'axe');
  item('Ranged', 'bow', 1, 'gold', 12);
  item('Ranged', 'bow', 1, 'gold', 20, { name: 'Bow (Power I)', e: { power: 1 } });
  item('Ranged', 'bow', 1, 'emerald', 6, { name: 'Bow (Power I, Punch I)', e: { power: 1, punch: 1 } });
  item('Ranged', 'arrow', 6, 'gold', 2);
  for (const [d, P] of Object.entries(POTIONS)) item('Potions', 'potion', 1, 'emerald', 1, { name: P.name, dmg: +d });
  item('Utility', 'golden_apple', 1, 'gold', 3);
  item('Utility', 'tnt', 1, 'gold', big ? 8 : 4, { note: 'Lights itself when placed' });
  item('Utility', 'shade_pearl', 1, 'emerald', 4, { name: 'Ender Pearl (Shade Pearl)' });
  item('Utility', 'water_bucket', 1, 'gold', big ? 3 : 2);
  return out;
}

const UPGRADES = [
  { key: 'sharp', name: 'Sharpened Swords', max: 1, desc: () => 'Sharpness I on your team\'s swords and axes', cost: (l, big) => (big ? 8 : 4) },
  { key: 'prot', name: 'Reinforced Armour', max: 4, desc: (l) => `Protection ${ROMAN[l + 1] || 'IV'} on your team's armour`, cost: (l, big) => (big ? [5, 10, 20, 30] : [2, 4, 8, 16])[l] },
  { key: 'haste', name: 'Maniac Miner', max: 2, desc: (l) => `Haste ${ROMAN[l + 1] || 'II'} for your team: break blocks faster`, cost: (l, big) => (big ? [4, 6] : [2, 4])[l] },
  { key: 'forge', name: 'Forge', max: 4, desc: (l) => ['Iron Forge: 50% more iron and gold', 'Golden Forge: twice the iron and gold', 'Emerald Forge: emeralds at your forge too', 'Molten Forge: three times the iron and gold'][Math.min(3, l)], cost: (l, big) => (big ? [4, 8, 12, 16] : [2, 4, 6, 8])[l] },
  { key: 'heal', name: 'Heal Pool', max: 1, desc: () => 'Regeneration for your team while on your island', cost: (l, big) => (big ? 3 : 1) },
  { key: 'feather', name: 'Cushioned Boots', max: 2, desc: (l) => `Feather Falling ${ROMAN[l + 1] || 'II'} on your team's boots`, cost: (l, big) => (big ? [2, 4] : [1, 2])[l] },
];
const TRAPS = [
  { key: 'trap', name: 'It\'s a Trap!', desc: 'The next enemy on your island is slowed right down' },
  { key: 'counter', name: 'Counter-Offensive', desc: 'Your team on the island gets Speed II and Jump Boost II' },
  { key: 'alarm', name: 'Alarm Trap', desc: 'Your team is told who came onto your island' },
];
const trapCost = (n) => [1, 2, 4][n];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];

// Bed Wars shopkeepers: shop_0 to shop_3 sell items for the four teams, shop_4 to shop_7 their upgrades. (Their
// real shop is the Bed Wars one below; this is so they count as villagers with work. Worked out when first asked
// for, and left out of any list of the professions, so no villager takes one up.)
for (let i = 0; i < 8; i++) Object.defineProperty(PROFESSIONS, 'shop_' + i, { enumerable: false, get: () => ({ name: i < 4 ? 'Item Shop' : 'Team Upgrades', shop: true, levels: [[{ b: ['iron_ingot', 4], s: [TEAMS[i % 4].wool, 16], max: 9999 }]] }) });

// ---------------------------------------------------------------- the game, where the world runs
function players() {
  const out = [me()];
  if (G.net) for (const a of G.net.players.values()) if (a.ready && !a.hidden && a.name) out.push(a.name);
  return [...new Set(out)];
}
function send() { if (G.net && isHost()) G.net.send({ k: 'bw', s: bwState() }); }
function say(text) { if (G.net) G.net.announce(text); else G.ui.toast(text, 5); }
// (just to one team: everyone is sent it, and only that team shows it)
function teamSay(t, text) {
  if (teamOf(me()) === t) { G.ui.toast(text, 5); sfx('click', null, { vol: 0.6, pitch: 1.5 }); }
  if (G.net && isHost()) G.net.send({ k: 'bwx', t: 'say', team: t, text });
}
const idOf = (name) => { if (G.net) for (const [id, a] of G.net.players) if (a.name === name) return id; return null; };

export function startBedwars() {
  if (!isBW() || !isHost()) return 'Only the player running this world can start the game.';
  const s = bwState();
  if (s.phase === 'play') return 'A game is already on.';
  const ps = players();
  if (ps.length < 2) return 'You need at least two players. Send your friends the join code.';
  const n = Math.min(TEAMS.length, ps.length);
  // (shuffled into teams, as evenly as they go)
  for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; }
  s.team = {}; ps.forEach((name, i) => { s.team[name] = i % n; });
  s.teams = TEAMS.map((t, i) => ({ used: i < n, bed: i < n, up: {}, traps: [] }));
  s.big = Math.ceil(ps.length / n) > 2;   // (Hypixel's prices for teams of three or four)
  s.out = []; s.winner = null; s.phase = 'play'; s.round = (s.round || 0) + 1; s.t = 0; s.ev = 0;
  newRound();
  // the shopkeepers on each team's island
  for (let i = 0; i < n; i++) {
    const t = TEAMS[i];
    for (const [where, prof] of [[t.shop, 'shop_' + i], [t.upg, 'shop_' + (4 + i)]]) {
      const k = G.entities.spawnMob('villager', ...where, { prof, persistent: true, home: { x: where[0], y: where[1], z: where[2] } });
      k.yaw = Math.atan2(t.spawn[0] - where[0], t.spawn[2] - where[2]);
    }
  }
  send();
  say(`Bed Wars! ${ps.length} players in ${n} teams. Protect your bed and break everyone else's.`);
  enterRound();
  return '';
}
const rt = { gen: {}, stacks: new Map(), trapT: 0, checkT: 0 };
function newRound() {
  G.game.clearItems();
  rt.gen = {}; rt.stacks.clear();
  // (the old shopkeepers go: new ones are put on the islands when a game starts)
  for (const m of G.entities.mobs) if (m.prof && String(m.prof).startsWith('shop_')) m.removed = true;
  for (const st of G.world.stored.values()) if (st && st.m) st.m = st.m.filter((d) => !(d && d.vst && String(d.vst.p || '').startsWith('shop_')));
  buildMap(G.world, false);
  if (G.net) G.net.send({ k: 'bwreset' });
}
// A bed in the arena was broken (any block change reaches here, where the world runs)
export function bwBlockChanged(x, y, z, oldId) {
  const s = bwState();
  if (!s || s.phase !== 'play' || !BLOCKS[oldId].bed) return;
  mapBlocks();
  TEAMS.forEach((t, i) => {
    if (!s.teams[i] || !s.teams[i].bed) return;
    if (!t.bedAt.some(([bx, by, bz]) => bx === x && by === y && bz === z)) return;
    s.teams[i].bed = false;
    sfx('explode', { x, y, z }, { vol: 0.6, pitch: 1.4 });
    say(`${t.name}'s bed was destroyed! ${t.name} will not come back after dying.`);
    send();
    checkWin();
  });
}
// A player is out (no bed to come back to): said by them, or found by the one running the world
export function playerOut(name) {
  const s = bwState();
  if (!s || s.phase !== 'play' || s.out.includes(name)) return;
  s.out.push(name);
  const t = teamOf(name);
  say(`FINAL KILL! ${name}${t >= 0 ? ' (' + TEAMS[t].name + ')' : ''} is out.`);
  send();
  checkWin();
}
function checkWin() {
  const s = bwState();
  if (!s || s.phase !== 'play') return;
  const here = new Set(players());
  const alive = s.teams.map((t, i) => t.used && Object.entries(s.team).some(([n, ti]) => ti === i && here.has(n) && !s.out.includes(n)));
  const left = alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
  if (left.length > 1) return;
  endGame(left.length ? left[0] : null, left.length ? `${TEAMS[left[0]].name} wins Bed Wars!` : 'Nobody is left: it is a draw.');
}
function endGame(winner, text) {
  const s = bwState();
  s.phase = 'over'; s.winner = winner; s.overAt = Date.now();
  say(text);
  send();
}

// The generators: each keeps one pile, which grows to its limit while nobody takes it
function feed(key, id, g, cap) {
  let it = rt.stacks.get(key);
  if (it && (it.removed || it.id !== id || Math.abs(it.pos.x - g[0] - 0.5) > 1.5 || Math.abs(it.pos.z - g[2] - 0.5) > 1.5)) it = null;
  if (it) { if (it.count < cap) it.count++; return; }
  it = G.entities.dropItem(id, 1, g[0] + 0.5, g[1] + 1.2, g[2] + 0.5, 0, 0, 0);
  if (it && it.pos) rt.stacks.set(key, it);
}
function generators(s, dt) {
  const g = rt.gen, tick = (k, every) => { g[k] = (g[k] ?? every) - dt; if (g[k] > 0) return false; g[k] = every; return true; };
  TEAMS.forEach((t, i) => {
    const T = s.teams[i];
    if (!T || !T.used) return;
    const forge = upOf(T).forge || 0, f = FORGE[forge];
    if (tick('i' + i, (s.big ? 1 : 1.5) / f)) feed('i' + i, ID.iron_ingot, t.gen, 48);
    if (tick('g' + i, (s.big ? 5 : 7) / f)) feed('g' + i, ID.gold_ingot, t.gen, 12);
    if (forge >= 3 && tick('e' + i, 60)) feed('e' + i, ID.emerald, t.gen, 2);
  });
  const dT = diaTier(s.t || 0), eT = emTier(s.t || 0);
  DIAMONDS.forEach(([x, z], j) => { if (tick('d' + j, DIA_EVERY[dT])) feed('d' + j, ID.diamond, [x, BW_Y, z], 8); });
  EMERALDS.forEach(([x, z], j) => { if (tick('m' + j, EM_EVERY[eT])) feed('m' + j, ID.emerald, [x, BW_Y, z], 4); });
}
// Traps: the first enemy onto a team's island sets off the first trap in its line (and then there's a short wait)
function checkTraps(s) {
  const where = [];
  if (G.player && !G.player.dead && !G.player.spectator) where.push([me(), G.player.pos]);
  if (G.net) for (const a of G.net.players.values()) if (a.ready && !a.hidden && a.name && a.pos) where.push([a.name, a.pos]);
  s.teams.forEach((T, i) => {
    const traps = trapsOf(T);
    if (!T.used || !traps.length || (T.trapUntil || 0) > s.t) return;
    for (const [name, pos] of where) {
      const t = teamOf(name);
      if (t < 0 || t === i || s.out.includes(name) || !inBase(pos, i)) continue;
      const key = traps.shift(), trap = TRAPS.find((x) => x.key === key);
      T.trapUntil = s.t + 15;
      if (key === 'trap') effect(name, [['slow', 8, 2]], 'You walked into a trap!');
      if (key === 'counter') for (const [n, ti] of Object.entries(s.team)) if (ti === i && !s.out.includes(n)) effect(n, [['speed', 15, 2], ['jump', 15, 2]], 'Counter-Offensive! Speed and Jump Boost');
      teamSay(i, `${trap ? trap.name : 'A trap'} was set off by ${name} (${TEAMS[t].name})!`);
      send();
      return;
    }
  });
}
// Effects for a player (wherever they are)
function effect(name, list, msg) {
  if (name === me()) { applyFx(list, msg); return; }
  if (G.net) G.net.send({ k: 'bwx', t: 'fx', to: name, fx: list, msg });
}
function applyFx(list, msg) {
  const p = G.player;
  if (!p || p.dead) return;
  for (const [fx, secs, lv] of list) if (['slow', 'speed', 'jump', 'regen', 'haste'].includes(fx)) p.addEffect(fx, Math.min(60, +secs || 0), Math.min(5, lv | 0 || 1));
  if (msg) G.ui.toast(String(msg).slice(0, 120), 4);
}
// Iron, gold, diamonds and emeralds for a player (a killer's take)
function giveTo(name, list) {
  if (name === me()) { takeLoot(list); return; }
  if (!G.net) return;
  if (isHost()) { const id = idOf(name); if (id != null) G.net.sendTo(id, { k: 'bwx', t: 'give', l: list }); }
  else G.net.send({ k: 'bwx', t: 'give', to: name, l: list });
}
function takeLoot(list) {
  const p = G.player;
  if (!p || !Array.isArray(list)) return;
  const got = [];
  for (const [id, n] of list) {
    const key = ITEMS[id] && ITEMS[id].key;
    if (!LOOT.includes(key) || !(n > 0)) continue;
    const c = Math.min(64 * 36, n | 0), left = p.inv.add(id, c);
    if (left) G.entities.dropItem(id, left, p.pos.x, p.pos.y + 1, p.pos.z);
    got.push(`${c} ${RES[Object.keys(RES).find((r) => RES[r].id === key)].name.toLowerCase()}`);
  }
  if (got.length) { G.ui.toast(`+ ${got.join(', ')}`, 3); sfx('pop', null, { vol: 0.6 }); G.ui.invChanged(); }
}

// Messages for Bed Wars, where the world runs (from a guest: `a` is who sent it) and on a guest
export function bwHostMsg(d, a) {
  const s = bwState();
  if (!s || !a || !a.name) return;
  if (d.t === 'give') {
    const to = String(d.to || ''), l = Array.isArray(d.l) ? d.l.slice(0, 4) : [];
    if (to && teamOf(to) >= 0) giveTo(to, l);
  } else if (d.t === 'up' || d.t === 'trap') {
    const t = teamOf(a.name);
    if (!buyUpgrade(t, d.t, String(d.key || ''), a.name) && t >= 0) giveTo(a.name, [[ID.diamond, Math.min(30, d.paid | 0)]]);   // (too late: someone on the team just bought it)
  }
}
export function bwGuestMsg(d) {
  if (d.t === 'give') takeLoot(d.l);
  else if (d.t === 'fx' && d.to === me()) applyFx(Array.isArray(d.fx) ? d.fx.slice(0, 4) : [], d.msg);
  else if (d.t === 'say' && d.team === teamOf(me())) { G.ui.toast(String(d.text || '').slice(0, 160), 5); sfx('click', null, { vol: 0.6, pitch: 1.5 }); }
  else if (d.t === 'beds' && G.world) removeBeds(G.world);
}
// A team upgrade or trap bought (where the world runs): false if it can't be had (already at the top)
function buyUpgrade(t, kind, key, who) {
  const s = bwState(), T = s && s.teams[t];
  if (!T || s.phase !== 'play') return false;
  if (kind === 'trap') {
    const trap = TRAPS.find((x) => x.key === key), traps = trapsOf(T);
    if (!trap || traps.length >= 3) return false;
    traps.push(key);
    teamSay(t, `${who} bought ${trap.name}`);
  } else {
    const U = UPGRADES.find((x) => x.key === key), up = upOf(T);
    if (!U || (up[key] || 0) >= U.max) return false;
    up[key] = (up[key] || 0) + 1;
    teamSay(t, `${who} bought ${U.name}${U.max > 1 ? ' ' + ROMAN[up[key]] : ''}`);
  }
  send();
  return true;
}

// ---------------------------------------------------------------- each frame
let lastRound = null, lastWorld = null, deadT = 0, wasDead = false, outNow = false, hud = null, hudT = 0, upT = 0, hudSig = '';
export function tickBedwars(dt) {
  if (!isBW()) { if (hud) hud.hidden = true; G.bwKeep = null; return; }
  G.bwKeep = keepBlock;
  const s = bwState(), p = G.player;
  if (!s) return;
  if (s.phase === 'play') s.t = (s.t || 0) + dt;   // (everyone keeps the clock going; the world's runner sets it right)
  if (isHost()) hostTick(s, dt);
  // this player: a new round puts them on their island; falling off the world is death
  const round = s.phase === 'play' ? s.round : -(s.round || 0) - 1;
  if (lastWorld !== G.world) { lastWorld = G.world; lastRound = round; wasDead = false; if (s.phase === 'play') enterRound(); }   // (just come in)
  else if (round !== lastRound) { lastRound = round; enterRound(); }
  if (p && !p.dead && !p.spectator && p.pos.y < BW_Y - 30) p.hurt(1000, null, null, 'void');
  if (p && p.dead && deadT > 0) { deadT -= dt; if (deadT <= 0) G.game.respawn(); }
  // back from the dead: your sword, your armour and your tools
  if (p) { if (wasDead && !p.dead && s.phase === 'play' && teamOf(me()) >= 0 && !p.spectator && !outNow && !s.out.includes(me())) giveKit(); wasDead = p.dead; }
  upT -= dt;
  if (upT <= 0) { upT = 0.5; teamPerks(s); if (G.screen === 'bwshop') drawShop(); }
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.25; drawHud(s); }
}
function hostTick(s, dt) {
  // always day, always clear
  // (G.wx: the weather as the sky draws it; see weather.js, which this file does not import, as the id checker can't load it)
  G.time = 0.25;
  if (G.wx && (G.wx.rain > 0.01 || G.wx.over > 0.2)) G.game.setWeatherNow('clear', 0);
  if (s.phase === 'play') {
    while ((s.ev || 0) < EVENTS.length && s.t >= EVENTS[s.ev || 0].at) {
      const e = EVENTS[s.ev || 0];
      s.ev = (s.ev || 0) + 1;
      if (e.end) { endGame(null, e.text); return; }
      if (e.beds) { s.teams.forEach((T) => { T.bed = false; }); removeBeds(G.world); if (G.net) G.net.send({ k: 'bwx', t: 'beds' }); }
      say(e.text);
      send();
    }
    generators(s, dt);
    rt.trapT -= dt;
    if (rt.trapT <= 0) { rt.trapT = 0.5; checkTraps(s); }
    // (someone who left counts as out)
    rt.checkT -= dt;
    if (rt.checkT <= 0) { rt.checkT = 2; checkWin(); }
  } else if (s.phase === 'over' && Date.now() - (s.overAt || 0) > 10000) {
    s.phase = 'lobby'; s.team = {}; s.out = []; s.winner = null;
    newRound();
    send();
  } else if (s.phase === 'lobby' && s.mapv !== MAPV) {
    // (a world made before the islands were redone gets the new ones)
    s.mapv = MAPV;
    newRound();
    send();
  }
}
// The start of a round (or the lobby between them), for this player
function enterRound() {
  const s = bwState(), p = G.player;
  if (!s || !p) return;
  mapBlocks();
  wasDead = false; outNow = false;
  const t = teamOf(me());
  if (s.phase === 'play' && t >= 0) {
    if (p.spectator || p.creative) G.game.setMode('survival');
    mine = { armor: 0, pick: 0, axe: 0 };
    p.inv.clear(); p.armor = [null, null, null, null]; p.off[0] = null;
    p.health = 20; p.food = 20;
    const sp = TEAMS[t].spawn;
    p.spawn = { x: sp[0], y: sp[1], z: sp[2] }; p.bedSpawn = null;
    p.pos = { x: sp[0], y: sp[1], z: sp[2] }; p.vel = { x: 0, y: 0, z: 0 }; p.fallDist = 0;
    p.yaw = Math.atan2(TEAMS[t].at[0], TEAMS[t].at[1]);
    if (p.dead) G.game.respawn();
    giveKit();
    G.ui.toast(`You are on the ${TEAMS[t].name} team! Your forge (the iron block at the back) makes iron and gold: spend them at the item shop. Diamonds, from the islands between the bases, buy team upgrades.`, 9);
  } else if (s.phase === 'play') {
    // (came in while a game was on: you watch until the next one)
    if (!p.spectator) G.game.setMode('spectator');
    G.ui.toast('A Bed Wars game is on. You are watching until the next one starts.', 6);
  } else {
    if (p.spectator) G.game.setMode('survival');
    p.inv.clear(); p.armor = [null, null, null, null]; p.off[0] = null;
    G.ui.invChanged(true);
    p.spawn = { x: 0.5, y: BW_Y + 1, z: 0.5 };
    if (!p.dead) { p.pos = { x: 0.5 + (Math.random() - 0.5) * 4, y: BW_Y + 1, z: 0.5 + (Math.random() - 0.5) * 4 }; p.vel = { x: 0, y: 0, z: 0 }; p.fallDist = 0; }
  }
}
// What you have after coming back: a wooden sword, your armour, your tools (and your team's upgrades on them)
function giveKit() {
  const p = G.player;
  p.inv.add(ID.wooden_sword, 1);
  dress(p);
  if (mine.pick) { const [k, e] = PICKS[mine.pick]; p.inv.add(ID[k], 1, 0, { ...e }); }
  if (mine.axe) { const [k, e] = AXES[mine.axe]; p.inv.add(ID[k], 1, 0, { ...e }); }
  teamPerks(bwState(), true);
  G.ui.invChanged(true);
}
function dress(p) {
  const legs = ARMORS[mine.armor][0];
  p.armor = [{ id: ID.leather_helmet, count: 1, dmg: 0 }, { id: ID.leather_chestplate, count: 1, dmg: 0 }, { id: ID[legs + '_leggings'], count: 1, dmg: 0 }, { id: ID[legs + '_boots'], count: 1, dmg: 0 }];
}
// Your team's upgrades, kept on your things: Sharpness, Protection, Feather Falling, Haste, and the Heal Pool
function teamPerks(s, quiet) {
  const p = G.player, t = teamOf(me());
  if (!s || s.phase !== 'play' || t < 0 || !p || p.dead || p.spectator) return;
  const up = upOf(s.teams[t]);
  let changed = false;
  const atLeast = (st, k, lv) => { if (!st || !lv || ((st.e && st.e[k]) || 0) >= lv) return; st.e = { ...(st.e || {}), [k]: lv }; changed = true; };
  if (up.sharp) for (const st of [...p.inv.slots, p.off[0]]) if (st && /_(sword|axe)$/.test(ITEMS[st.id].key)) atLeast(st, 'sharpness', 1);
  p.armor.forEach((st) => atLeast(st, 'protection', up.prot || 0));
  atLeast(p.armor[3], 'feather_falling', up.feather || 0);
  if (changed && !quiet) G.ui.invChanged();
  if (up.haste && !((p.effects.haste || 0) > 0.8 && p.lv('haste') >= up.haste)) p.addEffect('haste', 2, up.haste);
  if (up.heal && inBase(p.pos, t) && !((p.effects.regen || 0) > 0.8)) p.addEffect('regen', 2, 1);
}
// This player died (called before anything is dropped). In Bed Wars nothing is: the iron, gold, diamonds and emeralds
// go to whoever killed you (if anyone hit you in the last few seconds, even if you then fell), the rest is gone, and
// your tools come back a tier lower.
export function bwDeath(p) {
  if (!isBW() || p.creative) return false;
  const loot = [];
  for (const k of LOOT) { const n = p.inv.count(ID[k]); if (n) loot.push([ID[k], n]); }
  const by = p.lastAttacker && G.clock - (p.lastHitAt ?? -99) < 12 ? p.lastAttacker : null;
  if (by && by !== me() && loot.length) giveTo(by, loot);
  mine.pick = Math.max(Math.min(1, mine.pick), mine.pick - 1);
  mine.axe = Math.max(Math.min(1, mine.axe), mine.axe - 1);
  p.inv.clear(); p.armor = [null, null, null, null]; p.off[0] = null;
  p.xpLevel = 0; p.xp = 0;
  return true;
}
// This player died: back in five seconds while the team's bed stands, otherwise out
export function bwDied(p) {
  if (!isBW()) return false;
  const s = bwState(), t = teamOf(me());
  if (!s || s.phase !== 'play' || t < 0) { deadT = 3; return true; }
  if (s.teams[t] && s.teams[t].bed) { deadT = 5; document.getElementById('death-msg').textContent += ' · Back in 5 seconds'; return true; }
  // (no bed: out, and watching from now on)
  outNow = true;
  if (isHost()) playerOut(me()); else G.net.send({ k: 'bwout' });
  document.getElementById('death-msg').textContent += ' · Your bed is gone: you are out';
  deadT = 3;
  setTimeout(() => { if (isBW() && !G.player.dead) { G.game.setMode('spectator'); G.player.pos = { x: 0.5, y: BW_Y + 20, z: 0.5 }; } }, 3300);
  return true;
}
// Breaking blocks: only what players placed, and other teams' beds (never your own)
export function bwCanBreak(x, y, z, id) {
  if (!isBW()) return true;
  const s = bwState();
  if (BLOCKS[id].bed) {
    if (!s || s.phase !== 'play') return false;
    const t = teamOf(me());
    const own = t >= 0 && TEAMS[t].bedAt.some(([bx, by, bz]) => bx === x && by === y && bz === z);
    if (own) { G.player.hint('That is your own bed: protect it!'); return false; }
    return true;
  }
  if (mapBlocks().has(`${x},${y},${z}`)) { G.player.hint('You can only break blocks players have placed (and other teams\' beds)'); return false; }
  return true;
}
// Placing blocks: only while a game is on, inside the arena, and never on the generators or the shopkeepers
export function bwCanPlace(x, y, z) {
  if (!isBW()) return true;
  const s = bwState();
  if (!s || s.phase !== 'play') { G.player.hint('You can build once the game starts'); return false; }
  if (y < BUILD.lo || y > BUILD.hi || Math.hypot(x, z) > BUILD.r) { G.player.hint('That is past where you can build'); return false; }
  for (const [gx, , gz] of keepClear()) if (Math.abs(x - gx) <= 1 && Math.abs(z - gz) <= 1 && y > BW_Y && y <= BW_Y + 3) { G.player.hint('Keep the generators and shops clear'); return false; }
  return true;
}
// (explosions: never the islands, beds, glass or end stone)
function keepBlock(x, y, z, id) {
  return id === B.glass || id === B.end_stone || BLOCKS[id].bed || mapBlocks().has(`${x},${y},${z}`);
}
// A shopkeeper tapped: the shop
export function bwUseMob(mob) {
  if (!isBW() || !mob.prof || !String(mob.prof).startsWith('shop_')) return false;
  const s = bwState(), n = +String(mob.prof).slice(5), t = teamOf(me());
  if (!s || s.phase !== 'play' || t < 0) { G.player.hint('The shops open when the game starts'); return true; }
  if (n % 4 !== t) { G.player.hint(`That is the ${TEAMS[n % 4].name} team's shop`); return true; }
  sfx('villager', mob.pos);
  openShop(n < 4 ? 'items' : 'upgrades');
  return true;
}
// Drinking a Bed Wars potion
export function bwDrink(p, held) {
  const P = held && held.id === ID.potion && POTIONS[held.dmg];
  if (!P) return false;
  p.addEffect(P.fx, P.secs, P.lv);
  sfx('pop', null, { pitch: 0.7 });
  p.inv.consumeHeld();
  G.ui.invChanged();
  return true;
}
export const bwItemName = (s) => (s && s.id === ID.potion && POTIONS[s.dmg] ? POTIONS[s.dmg].name : null);

// ---------------------------------------------------------------- the shop
let shop = null, shopTab = 'items', shopCat = 'Blocks', shopSig = '', shopNote = '';
function openShop(tab) {
  shopTab = tab; shopNote = ''; shopSig = '';
  if (!shop) {
    shop = document.createElement('section');
    shop.className = 'screen dim';
    shop.id = 's-bwshop';
    shop.hidden = true;
    const anchor = document.getElementById('s-container');
    anchor.parentNode.insertBefore(shop, anchor);
  }
  G.ui.openScreen('bwshop');
  drawShop();
}
const h = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
const icon = (id, size = 36) => { const i = document.createElement('img'); i.src = iconURL(id); i.alt = ''; i.style.cssText = `width:${size}px;height:${size}px;image-rendering:pixelated;flex:none`; return i; };
function drawShop() {
  if (!shop) return;
  const s = bwState(), p = G.player, t = teamOf(me());
  if (!s || s.phase !== 'play' || t < 0 || !p || p.dead) { if (G.screen === 'bwshop') G.ui.back(); return; }
  const have = (r) => p.inv.count(ID[RES[r].id]);
  const T = s.teams[t];
  const sig = JSON.stringify([shopTab, shopCat, shopNote, Object.keys(RES).map(have), mine, T.up, T.traps, s.big]);
  if (sig === shopSig) return;
  shopSig = sig;
  const keepScroll = shop.firstChild ? shop.firstChild.querySelector('.bw-grid') : null, top = keepScroll ? keepScroll.scrollTop : 0;
  shop.textContent = '';
  const panel = h('div', 'width:min(820px,100%);max-height:100%;display:flex;flex-direction:column;gap:8px;background:rgba(20,20,26,0.92);border:2px solid #555;padding:10px;box-sizing:border-box;color:#fff');
  shop.appendChild(panel);
  // the two shops, and what you have to spend
  const head = h('div', 'display:flex;gap:8px;align-items:center;flex-wrap:wrap');
  const tab = (key, label) => { const b = h('button', `font-size:19px;padding:6px 12px;${shopTab === key ? 'background:#3d6b2f;border-color:#8fd16a' : ''}`, label); b.className = 'btn'; b.type = 'button'; b.style.width = 'auto'; b.addEventListener('click', () => { shopTab = key; shopNote = ''; drawShop(); }); head.appendChild(b); };
  tab('items', 'Item Shop'); tab('upgrades', 'Team Upgrades');
  const wallet = h('div', 'margin-left:auto;display:flex;gap:12px;align-items:center;font-size:19px');
  for (const r of Object.keys(RES)) { const w = h('span', `display:flex;align-items:center;gap:3px;color:${RES[r].css}`); w.append(icon(ID[RES[r].id], 24), h('span', null, String(have(r)))); wallet.appendChild(w); }
  head.appendChild(wallet);
  panel.appendChild(head);
  const grid = h('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px;overflow-y:auto;min-height:0;flex:1;touch-action:pan-y');
  grid.className = 'bw-grid';
  const card = (o) => {
    const c = h('button', `display:flex;gap:8px;align-items:center;text-align:left;padding:6px 8px;background:#2b2b33;border:2px solid ${o.ok ? '#6a6a78' : '#3a3a42'};color:#fff;font:inherit;font-size:16px;cursor:pointer;opacity:${o.ok || o.state ? 1 : 0.55};min-height:62px`);
    c.type = 'button';
    c.appendChild(icon(o.id));
    const txt = h('div', 'display:flex;flex-direction:column;gap:1px;min-width:0');
    txt.appendChild(h('div', 'font-size:17px;line-height:1.15', o.name));
    if (o.note) txt.appendChild(h('div', 'font-size:13px;color:#aaa;line-height:1.15', o.note));
    txt.appendChild(o.state ? h('div', 'font-size:15px;color:#8fd16a', o.state) : h('div', `font-size:15px;color:${RES[o.res].css}`, `${o.cost} ${RES[o.res].name}`));
    c.appendChild(txt);
    c.addEventListener('click', o.buy);
    grid.appendChild(c);
  };
  if (shopTab === 'items') {
    const cats = h('div', 'display:flex;gap:4px;flex-wrap:wrap');
    for (const c of CATS) { const b = h('button', `font-size:16px;padding:4px 10px;width:auto;${shopCat === c ? 'background:#3d6b2f;border-color:#8fd16a' : ''}`, c); b.className = 'btn'; b.type = 'button'; b.addEventListener('click', () => { shopCat = c; shopNote = ''; drawShop(); }); cats.appendChild(b); }
    panel.appendChild(cats);
    for (const o of shopItems(t, s.big)) {
      if (o.cat !== shopCat) continue;
      o.ok = !o.state && have(o.res) >= o.cost;
      o.buy = () => buyItem(o);
      card(o);
    }
  } else {
    const big = s.big, up = upOf(T), traps = trapsOf(T);
    for (const U of UPGRADES) {
      const l = up[U.key] || 0, maxed = l >= U.max;
      const o = { id: ID[{ sharp: 'iron_sword', prot: 'iron_chestplate', haste: 'golden_pickaxe', forge: 'furnace', heal: 'beacon', feather: 'iron_boots' }[U.key]] || ID.diamond, name: `${U.name}${U.max > 1 ? ` ${ROMAN[Math.min(U.max, l + (maxed ? 0 : 1))]}` : ''}`, note: U.desc(maxed ? U.max - 1 : l), res: 'diamond', cost: maxed ? 0 : U.cost(l, big), state: maxed ? (U.max > 1 ? 'All bought' : 'Bought') : '' };
      o.ok = !maxed && have('diamond') >= o.cost;
      o.buy = () => buyUp('up', U.key, o);
      card(o);
    }
    const line = h('div', 'grid-column:1/-1;font-size:16px;color:#ccc;padding:4px 2px', `Traps (${traps.length} of 3 set${traps.length ? ': ' + traps.map((k) => (TRAPS.find((x) => x.key === k) || {}).name).join(', then ') : ''}). The first enemy onto your island sets off the first one.`);
    grid.appendChild(line);
    for (const tr of TRAPS) {
      const full = traps.length >= 3;
      const o = { id: ID[{ trap: 'cobweb', counter: 'feather', alarm: 'redstone' }[tr.key]] || ID.stick, name: tr.name, note: tr.desc, res: 'diamond', cost: full ? 0 : trapCost(traps.length), state: full ? 'Line full' : '' };
      o.ok = !full && have('diamond') >= o.cost;
      o.buy = () => buyUp('trap', tr.key, o);
      card(o);
    }
  }
  panel.appendChild(grid);
  if (top) grid.scrollTop = top;
  const foot = h('div', 'display:flex;gap:8px;align-items:center');
  foot.appendChild(h('div', 'flex:1;color:#ffd866;font-size:16px;min-height:20px', shopNote));
  const done = h('button', 'width:auto;padding:6px 22px', 'Done'); done.className = 'btn'; done.type = 'button'; done.addEventListener('click', () => G.ui.back());
  foot.appendChild(done);
  panel.appendChild(foot);
}
function pay(o) {
  const p = G.player, id = ID[RES[o.res].id];
  if (o.state) return false;
  if (p.inv.count(id) < o.cost) { shopNote = `You need ${o.cost - p.inv.count(id)} more ${RES[o.res].name.toLowerCase()}`; sfx('villager', null, { pitch: 0.7 }); drawShop(); return false; }
  p.inv.remove(id, o.cost);
  return true;
}
function buyItem(o) {
  const p = G.player;
  if (!pay(o)) return;
  const give = (id, n, dmg = 0, e = null) => { const left = p.inv.add(id, n, dmg, e); if (left) G.entities.dropItem(id, left, p.pos.x, p.pos.y + 1, p.pos.z, undefined, undefined, undefined, dmg, e); };
  if (o.armor) { mine.armor = o.armor; dress(p); }
  else if (o.tool) {
    const list = o.tool === 'pick' ? PICKS : AXES;
    for (let i = 0; i < 36; i++) { const st = p.inv.slots[i]; if (st && list.some((x) => x && ID[x[0]] === st.id)) p.inv.slots[i] = null; }
    mine[o.tool] = o.tier;
    give(o.id, 1, 0, { ...o.e });
  } else {
    if (o.sword) { const i = p.inv.slots.findIndex((st) => st && st.id === ID.wooden_sword); if (i >= 0) p.inv.slots[i] = null; }
    give(o.id, o.n, o.dmg || 0, o.e ? { ...o.e } : null);
  }
  teamPerks(bwState(), true);
  shopNote = `Bought ${o.name}`;
  sfx('pop', null, { vol: 0.6 });
  G.ui.invChanged();
  drawShop();
}
function buyUp(kind, key, o) {
  const s = bwState(), t = teamOf(me());
  if (!pay(o)) return;
  if (isHost()) { if (!buyUpgrade(t, kind, key, me())) G.player.inv.add(ID.diamond, o.cost); }
  else {
    G.net.send({ k: 'bwx', t: kind, key, paid: o.cost });
    // (shown at once; the world's runner sends back how it really stands)
    const T = s.teams[t];
    if (kind === 'trap') trapsOf(T).push(key); else upOf(T)[key] = (upOf(T)[key] || 0) + 1;
  }
  shopNote = `Bought ${o.name} for your team`;
  sfx('levelup', null, { vol: 0.4 });
  G.ui.invChanged();
  drawShop();
}

// ---------------------------------------------------------------- what everyone sees
const clock = (secs) => { secs = Math.max(0, Math.floor(secs)); return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; };
function drawHud(s) {
  if (!hud) {
    hud = document.createElement('div');
    hud.style.cssText = 'position:absolute;right:calc(8px + env(safe-area-inset-right, 0px));top:calc(64px + env(safe-area-inset-top, 0px));padding:5px 9px;background:rgba(0,0,0,0.45);color:#fff;font-size:16px;line-height:1.35;pointer-events:none;min-width:150px';
    (document.getElementById('hud') || document.body).appendChild(hud);
  }
  hud.hidden = !!G.screen && G.screen !== 'death';
  const here = new Set(players()), my = teamOf(me());
  let html = '<div style="color:#ffd866">BED WARS</div>';
  if (s.phase === 'play' || s.phase === 'over') {
    const next = EVENTS.find((e) => e.at > (s.t || 0));
    if (s.phase === 'play' && next) html += `<div style="color:#ccc;font-size:14px">${next.end ? 'Game ends' : next.beds ? 'Beds go' : next.text.replace(/ generators are now /, ' ')} in ${clock(next.at - s.t)}</div>`;
    TEAMS.forEach((t, i) => {
      if (!s.teams[i] || !s.teams[i].used) return;
      const left = Object.entries(s.team).filter(([n, ti]) => ti === i && here.has(n) && !s.out.includes(n)).length;
      html += `<div><span style="color:${t.css}">■ ${t.name}</span> ${s.teams[i].bed ? '<span style="color:#7f7">✔</span>' : left ? `<span style="color:#fd6">${left}</span>` : '<span style="color:#f66">✘</span>'}${my === i ? ' <span style="color:#aaa">YOU</span>' : ''}</div>`;
    });
    if (s.phase === 'over') html += `<div style="color:#ffd866">${s.winner != null ? TEAMS[s.winner].name + ' wins!' : 'A draw'} Next round soon…</div>`;
  } else {
    html += `<div>${here.size} player${here.size === 1 ? '' : 's'} here</div><div style="color:#ccc;font-size:14px">${isHost() ? (here.size < 2 ? 'Send friends the join code' : 'Start it from the menu') : 'Waiting for the host to start'}</div>`;
    if (G.worldMeta && G.worldMeta.online) html += `<div style="color:#ccc;font-size:14px">Join code: ${G.worldMeta.online}</div>`;
  }
  if (html !== hudSig) { hudSig = html; hud.innerHTML = html; }
}
// (for the pause menu's Start button)
export const bwCanStart = () => isBW() && isHost() && bwState() && bwState().phase !== 'play';
export { isBW };

// ---------------------------------------------------------------- the Bed Wars screen (from the title screen)
let section = null;
const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
export async function openBedwarsMenu(note = '') {
  if (!section) {
    section = el('section');
    section.className = 'screen menu-bg';
    section.id = 's-bwmenu';
    section.hidden = true;
    const anchor = document.getElementById('s-container');
    anchor.parentNode.insertBefore(section, anchor);
  }
  section.textContent = '';
  section.appendChild(el('h2', null, 'Bed Wars'));
  const col = el('div', 'width:min(560px,100%);margin:0 auto;display:flex;flex-direction:column;gap:10px;align-items:stretch');
  section.appendChild(col);
  col.appendChild(el('p', 'color:#ddd;text-align:center;margin:0 0 4px', 'Hypixel-style Bed Wars for up to four teams. Spend the iron and gold from your forge at the item shop, take diamonds from the islands between the bases for team upgrades and emeralds from the middle for the best gear, then bridge across and break the other teams\' beds. When you die you lose what you carried. Without a bed, you are out. Last team standing wins.'));
  const btn = (label, fn) => { const b = el('button', null, label); b.className = 'btn'; b.type = 'button'; b.addEventListener('click', fn); col.appendChild(b); return b; };
  const status = el('p', 'color:#ffd866;text-align:center;min-height:22px;margin:4px 0', note);
  if (!G.account) {
    col.appendChild(el('p', 'color:#ff9a8a;text-align:center', 'Bed Wars is played online: sign in on the Multiplayer screen first.'));
    btn('Sign In', () => G.ui.openScreen('mp'));
  } else {
    const go = async (code) => {
      status.textContent = 'Connecting…';
      const ok = await G.ui.playOnline(code, 'play');
      if (!ok) status.textContent = document.getElementById('mp-status').textContent || 'Could not join that game.';
    };
    btn('Create a Bed Wars Game', async () => {
      status.textContent = 'Making the islands…';
      try { const w = await G.game.createOnline('Bed Wars', '', 'survival', 'bedwars'); await go(w.id); } catch (err) { status.textContent = err.message; }
    });
    const row = el('form', 'display:flex;gap:8px');
    const inp = el('input', 'flex:1;font-size:20px;padding:6px;min-width:0');
    inp.placeholder = 'A friend\'s join code, like K7PQ2X'; inp.maxLength = 200; inp.autocapitalize = 'characters';
    const jb = el('button', null, 'Join'); jb.className = 'btn'; jb.type = 'submit';
    row.append(inp, jb);
    row.addEventListener('submit', (e) => { e.preventDefault(); const code = inp.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6); if (code.length === 6) go(code); else status.textContent = 'A join code is six letters and numbers.'; });
    col.appendChild(row);
    const mine = el('div', 'display:flex;flex-direction:column;gap:6px');
    col.appendChild(mine);
    G.game.listOnline().then((res) => {
      const list = (res.worlds || []).filter((w) => w.kind === 'bedwars');
      if (!list.length) return;
      mine.appendChild(el('div', 'color:#ccc;margin-top:6px', 'Your Bed Wars games:'));
      for (const w of list.slice(0, 6)) {
        const b = el('button', null, `${w.name} · code ${w.id}${w.players ? ` · ${w.players} playing` : ''}`); b.className = 'btn'; b.type = 'button';
        b.addEventListener('click', () => go(w.id));
        mine.appendChild(b);
      }
    }, () => {});
  }
  col.appendChild(status);
  btn('Back', () => G.ui.back());
  if (G.screen !== 'bwmenu') G.ui.openScreen('bwmenu');
}
