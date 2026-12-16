// The land of the Sift (1.12.10): what its ground is made of. (What lives there, its sky and its tides are in sift.js.)
//
// Made after what has been shown of it so far: a salmon-pink land of living sculk under a teal growth, with
// tall pale trees and pools of glowing blue ichor (Minecraft LIVE, September 2026, and Minecraft Dungeons II).
// Its three lands borrow their names from Dungeons II: Singer's Meadow (rolling, with ichor pools), Lullaby
// Hills (high and steep), and Humbler Huskland (pale sand, with the bones of huge husks lying in it).
import { B } from './blocks.js';
import { Simplex, mulberry32, hash3, fbm2 } from './noise.js';
import { CS, CH } from './constants.js';

export const SB = { MEADOW: 50, HILLS: 51, HUSK: 52 };
export const SIFT_BIOME_NAMES = { 50: "Singer's Meadow", 51: 'Lullaby Hills', 52: 'Humbler Huskland' };
export const ICHOR_LEVEL = 64;

function noises(world) {
  if (!world._sift) {
    const r = mulberry32((world.seed ^ 0x51f75) >>> 0);
    world._sift = { a: new Simplex(r), b: new Simplex(r), c: new Simplex(r), d: new Simplex(r) };
  }
  return world._sift;
}

// The height of the ground and the land at a place, and how deep any ichor pool there is
export function siftColumn(world, x, z) {
  const n = noises(world);
  const land = n.a.noise2(x * 0.0035, z * 0.0035);
  const hill = n.b.noise2(x * 0.006 + 40, z * 0.006 - 13);
  let biome = land < -0.32 ? SB.HUSK : hill > 0.18 ? SB.HILLS : SB.MEADOW;
  const roll = fbm2(n.c, x * 0.012, z * 0.012, 3);
  let h;
  if (biome === SB.HUSK) h = 64 + Math.round(roll * 3 + Math.abs(n.d.noise2(x * 0.05, z * 0.02)) * 3);
  else {
    // the hills rise out of the meadow (and the meadow lifts a little towards them)
    const up = Math.max(0, Math.min(1, (hill - 0.05) / 0.3));
    h = 66 + Math.round(roll * 4 + up * up * (10 + Math.abs(fbm2(n.d, x * 0.02, z * 0.02, 3)) * 26));
  }
  // ichor pools lie in hollows of the meadow
  let pool = 0;
  if (biome === SB.MEADOW) {
    const p = n.d.noise2(x * 0.03 + 77, z * 0.03 - 5);
    if (p > 0.45 && h <= ICHOR_LEVEL + 4) { pool = Math.min(6, 1 + Math.round((p - 0.45) * 16)); h = ICHOR_LEVEL; }
  }
  // (husk sand blends into the meadow over a short way)
  if (biome !== SB.HUSK && land < -0.27) biome = SB.HUSK;
  return { h, biome, pool };
}

const at = (lx, y, lz) => (y << 8) | (lz << 4) | lx;

export function generateSift(world, chunk) {
  const blocks = chunk.blocks, seed = world.seed;
  const x0 = chunk.cx * CS, z0 = chunk.cz * CS;
  for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
    const x = x0 + lx, z = z0 + lz;
    const { h, biome, pool } = siftColumn(world, x, z);
    chunk.biomes[lz * CS + lx] = biome;
    blocks[at(lx, 0, lz)] = B.bedrock;
    const floor = h - pool;
    for (let y = 1; y <= floor; y++) {
      let id = B.deepslate;
      if (biome === SB.HUSK) id = y > floor - 4 ? B.sand : y > floor - 9 ? B.sandstone : B.deepslate;
      else if (y === floor) id = B.sift_sculk;
      else if (y > floor - 4) id = hash3(seed ^ 0x5f1, x, y, z) < 0.2 ? B.sculk : B.sift_sculk;
      else if (y > floor - 7 && hash3(seed ^ 0x5f2, x, y, z) < 0.3) id = B.tuff;
      blocks[at(lx, y, lz)] = id;
    }
    for (let y = floor + 1; y <= h; y++) blocks[at(lx, y, lz)] = B.ichor;
    // teal sprouts over the meadows and hills
    if (!pool && biome !== SB.HUSK && h + 1 < CH && hash3(seed ^ 0x5f3, x, 1, z) < 0.32) blocks[at(lx, h + 1, lz)] = B.sift_sprouts;
    if (biome === SB.HUSK && h + 1 < CH && hash3(seed ^ 0x5f4, x, 1, z) < 0.01) blocks[at(lx, h + 1, lz)] = B.dead_bush;
  }
  // (1.13.2) Resonite, deep down in the Sift's deepslate, in clusters (only in land first seen from then on)
  if (world.genAt(chunk.cx, chunk.cz) >= 8) {
    for (let y = 4; y < 44; y++) for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
      const x = x0 + lx, z = z0 + lz, i = at(lx, y, lz);
      if (blocks[i] !== B.deepslate) continue;
      if (hash3(seed ^ 0x2e50, x >> 2, y >> 2, z >> 2) < 0.0018 && hash3(seed ^ 0x2e51, x, y, z) < 0.35) blocks[i] = B.resonite_ore;
    }
  }
  // The tall pale trees (and the husks' bones), from origins up to a few blocks outside this chunk so they
  // come out whole whichever chunk is made first
  const put = (x, y, z, id) => {
    const lx = x - x0, lz = z - z0;
    if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || y < 1 || y >= CH - 1) return;
    const i = at(lx, y, lz), cur = blocks[i];
    if (cur === 0 || cur === B.sift_sprouts || (id === B.bone_block && cur === B.sift_leaves)) blocks[i] = id;
  };
  const R = 26;   // (the longest husk reaches about 26 blocks from where it begins)
  for (let z = z0 - R; z < z0 + CS + R; z++) for (let x = x0 - R; x < x0 + CS + R; x++) {
    const r = hash3(seed ^ 0x7ee51f, x, 0, z);
    if (r > 0.004) continue;
    const c = siftColumn(world, x, z);
    if (c.pool) continue;
    if (c.biome === SB.HUSK) { if (r < 0.0007) husk(put, x, c.h, z, hash3(seed, x, 9, z)); }
    else siftTree(put, x, c.h + 1, z, hash3(seed, x, 11, z), c.biome === SB.HILLS ? 0.7 : 1);
  }
}

// A pale tree: a tall smooth trunk, a branch or two near the top, and wide flat crowns of teal
function siftTree(put, x, y, z, r, size) {
  const rng = mulberry32((r * 4294967296) >>> 0);
  const tall = Math.round((9 + rng() * 9) * size);
  for (let k = 0; k < tall; k++) put(x, y + k, z, B.bone_block);
  const crown = (cx, cy, cz, rad) => {
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > rad + 0.3) continue;
      put(cx + dx, cy, cz + dz, B.sift_leaves);
      if (d < rad - 1.2) put(cx + dx, cy + 1, cz + dz, B.sift_leaves);
      if (d > rad - 1 && rng() < 0.35) put(cx + dx, cy - 1, cz + dz, B.sift_leaves);   // (a ragged hanging edge)
    }
  };
  crown(x, y + tall, z, Math.round(3 + rng() * 2 * size));
  const branches = 1 + Math.floor(rng() * 2);
  for (let b = 0; b < branches; b++) {
    const a = rng() * Math.PI * 2, len = 3 + Math.floor(rng() * 3), from = y + Math.floor(tall * (0.45 + rng() * 0.25));
    let bx = x, bz = z;
    for (let k = 1; k <= len; k++) { bx = x + Math.round(Math.cos(a) * k); bz = z + Math.round(Math.sin(a) * k); put(bx, from + (k >> 1), bz, B.bone_block); }
    crown(bx, from + (len >> 1) + 1, bz, 2 + Math.floor(rng() * 2));
  }
}

// The bones of a huge husk half sunk in the sand: a spine and ribs arching over it
function husk(put, x, h, z, r) {
  const rng = mulberry32((r * 4294967296) >>> 0);
  const along = rng() < 0.5, len = 14 + Math.floor(rng() * 10), H = 6 + Math.floor(rng() * 4);
  const P = (a, y, b) => (along ? put(x + a, y, z + b, B.bone_block) : put(x + b, y, z + a, B.bone_block));
  for (let a = 0; a < len; a++) P(a, h + H - Math.round(Math.abs(a - len / 2) / len * 4), 0);
  for (let a = 2; a < len - 2; a += 3) {
    const top = h + H - Math.round(Math.abs(a - len / 2) / len * 4);
    const wide = 4 + Math.floor(rng() * 3);
    for (let k = 0; k <= 12; k++) {
      const t = k / 12, ang = t * Math.PI;
      const by = Math.round(top - (1 - Math.sin(ang)) * (top - h) * 1.05);
      const bb = Math.round(-Math.cos(ang) * wide);
      if (by > h - 2) P(a, by, bb);
    }
  }
  // a skull at one end
  for (let a = -3; a <= -1; a++) for (let b = -2; b <= 2; b++) for (let y = 0; y < 3; y++) if (Math.abs(b) === 2 || y !== 1 || a === -3) P(a, h + 1 + y, b);
}
