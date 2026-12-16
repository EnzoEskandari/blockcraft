// Boot, main loop, chunk streaming, block updates, saving.
import { G, loadSettings, saveSettings, store, load, remove, isTouchDevice } from './game.js';
import { cleanSign, signMesh, disposeSignMesh } from './signs.js';
import { plateCmds, tickCmds, forgetCmd, allCmds, takeAllCmds } from './cmdblocks.js';
import { buildTextures, buildIcons } from './textures.js';
import { BLOCKS, ITEMS, B, ID, RENDER, SMELTING, fuelValue, maxStack, canHarvest } from './blocks.js';
import { World, ckey, CH, GEN, BIOME_NAMES, vId, CS } from './world.js';
import { structuresNear } from './structures.js';
import { deepDark, DARK_TOP, DARK_BOTTOM } from './caves.js';
import { ench } from './enchant.js';
import { Advancements } from './advancements.js';
import { initMesher, buildChunkMesh, computeLight, setSolidLeaves } from './mesher.js';
import { R, initRenderer, setChunkMeshes, disposeChunkMeshes, updateSky, render, applyGraphics } from './render.js';
import { drawLeads, clearLeads } from './leads.js';
import { tickBeacons, clearBeacons } from './beacons.js';
import { Player } from './player.js';
import { Entities, spawnBlockParticles, explode, leafFall } from './entities.js';
import { UI } from './ui.js';
import { input, initInput, pollInput, endFrame, setTouchMode, requestLock, exitLock } from './input.js';
import { initAudio, blockSound, sfx } from './audio.js';
import { hashString } from './noise.js';
import { packSlots, unpackSlots, stack } from './inventory.js';
import { rollLoot, treasureFor } from './structures.js';
import { hash3 } from './noise.js';
import { Net, serverURL } from './net.js';
import './dimmobs.js';
import { tickDeepDark, applyDarkness } from './deepdark.js';
import { tickSift } from './sift.js';
import { itemShape } from './itemmodels.js';
import { tickWarheads, clearWarheads, carveWaiting } from './warheads.js';
import { tickWatch, stopWatch } from './watch.js';
import { tickBedwars, bwBlockChanged, buildMap, BW_Y } from './bedwars.js';
import { savePoint, latestPoint, listPoints, forgetWorld } from './rewind.js';
import { startPanorama, stopPanorama, panoramaFrame } from './panorama.js';
import { tickWeather, resetWeather, weatherState, weatherKind, setWeather } from './weather.js';
import { adoptAccountLook, accountLook, lookSaved, skinSync } from './skins.js';
import { findPortalFrame, portalCells, findNearbyPortal, buildPortal, END_SPAWN, endColumn, DIMS, DIM_BIOME_NAMES } from './dims.js';

const dayLength = () => G.settings.dayLength || 1200; // seconds; the original's day is 20 minutes
const isNight = () => G.time > 0.52 && G.time < 0.98;
// The words an admin may use for the weather and the time of day (the server knows the same ones)
const WEATHERS = { clear: 'clear', sun: 'clear', sunny: 'clear', fair: 'clear', cloudy: 'cloudy', clouds: 'cloudy', cloud: 'cloudy', overcast: 'cloudy',
  rain: 'rain', rainy: 'rain', raining: 'rain', snow: 'rain', thunder: 'thunder', storm: 'thunder', thunderstorm: 'thunder', lightning: 'thunder' };
const TIMES = { sunrise: 0, dawn: 0, morning: 0.04, day: 0.08, noon: 0.25, midday: 0.25, afternoon: 0.36, evening: 0.45, sunset: 0.49, dusk: 0.5, night: 0.56, midnight: 0.75 };
function parseTime(word) {
  const w = String(word || '').toLowerCase();
  if (w in TIMES) return TIMES[w];
  const m = w.match(/^(\d{1,2})(?::(\d{2}))?$/);
  if (m && +m[1] <= 24 && +(m[2] || 0) < 60) return ((+m[1] + (m[2] || 0) / 60 - 6) / 24 + 1) % 1;
  return null;
}
const clockText = (t) => { const m = Math.round(((t + 0.25) % 1) * 1440) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
// In multiplayer only the host runs the world; guests just show it
const isGuest = () => !!(G.net && G.net.role === 'client');
const SIM_R = 4;   // the host keeps chunks this far around each guest loaded and running

// A Charred Skull has been set down: if it completes the figure (three skulls in a row on three blocks of
// soul sand or soul soil, with a fourth under the middle one), the blocks vanish and the Wither wakes there
function summonWither(w, x, y, z) {
  const soul = (a, b, c) => { const id = w.getBlock(a, b, c); return id === B.soul_sand || id === B.soul_soil; };
  for (const [dx, dz] of [[1, 0], [0, 1]]) {
    for (let o = -2; o <= 0; o++) {
      const cells = [0, 1, 2].map((i) => [x + (o + i) * dx, z + (o + i) * dz]);
      if (!cells.every(([a, c]) => w.getBlock(a, y, c) === B.charred_skull_block && soul(a, y - 1, c))) continue;
      const [mx, mz] = cells[1];
      if (!soul(mx, y - 2, mz)) continue;
      for (const [a, c] of cells) { w.setBlock(a, y, c, 0); w.setBlock(a, y - 1, c, 0); }
      w.setBlock(mx, y - 2, mz, 0);
      G.entities.spawnMob('blight', mx + 0.5, y - 2, mz + 0.5, { persistent: true }).fresh = true;
      sfx('portal_open', { x: mx, y, z: mz }, { vol: 1.2, pitch: 0.5 });
      const msg = 'The Wither is waking...';
      if (G.net) G.net.announce(msg); else G.ui.toast(msg);
      return true;
    }
  }
  return false;
}

// Pressure plates: whatever steps on one sets off the TNT beside or under it and opens the doors next to it
const PLATE_REACH = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
function pressPlate(x, y, z) {
  const key = `${x},${y},${z}`;
  const last = S.plates.get(key);
  S.plates.set(key, G.clock);
  if (last !== undefined && G.clock - last < 0.6) return;   // still held down
  const w = G.world;
  plateCmds(x, y, z);   // (command blocks under it or beside it)
  sfx('click', { x, y, z }, { vol: 0.5, pitch: 0.7 });
  // TNT touching the plate, or under the block it lies on (and the ones round that)
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -2; dy <= 0; dy++) {
    if (dy === 0 && dx && dz) continue;
    if (w.getBlock(x + dx, y + dy, z + dz) !== B.tnt) continue;
    Game.removeBlock(x + dx, y + dy, z + dz, false);
    G.entities.primeTNT(x + dx, y + dy, z + dz);
  }
  for (const [dx, dy, dz] of PLATE_REACH) {
    const X = x + dx, Y = y + dy, Z = z + dz, id = w.getBlock(X, Y, Z);
    if (!(BLOCKS[id].door || BLOCKS[id].trapdoor) || (w.getMeta(X, Y, Z) & 4)) continue;
    if (BLOCKS[id].door) Game.toggleDoor(X, Y, Z); else Game.toggleTrapdoor(X, Y, Z);
    S.plateDoors.set(`${X},${Y},${Z}`, key);   // (it shuts again once nothing is on the plate)
  }
}
function tickPlates() {
  if (!S.plateDoors.size) return;
  const w = G.world;
  for (const [door, plate] of S.plateDoors) {
    if (G.clock - (S.plates.get(plate) ?? -9) < 1) continue;
    S.plateDoors.delete(door);
    const [x, y, z] = door.split(',').map(Number), id = w.getBlock(x, y, z);
    if (!(w.getMeta(x, y, z) & 4)) continue;
    if (BLOCKS[id].door) Game.toggleDoor(x, y, z); else if (BLOCKS[id].trapdoor) Game.toggleTrapdoor(x, y, z);
  }
}

// (beacons: see beacons.js)

// Frosted ice (Frost Walker) melts back into water: "x,y,z" -> when
function tickFrost() {
  if (!S.frost.size) return;
  const w = G.world, p = G.player;
  for (const [key, t] of S.frost) {
    if (G.clock < t) continue;
    const [x, y, z] = key.split(',').map(Number);
    // (not from under the feet of whoever is standing on it)
    if (p && Math.floor(p.pos.x) === x && Math.floor(p.pos.z) === z && Math.floor(p.pos.y - 0.1) === y) { S.frost.set(key, G.clock + 1); continue; }
    S.frost.delete(key);
    if (w.getBlock(x, y, z) === B.frosted_ice) Game.placeBlock(x, y, z, B.water, 0);
  }
}

const S = {
  offsets: [],
  lastCX: null, lastCZ: null,
  urgent: new Set(),
  updates: [],
  water: new Map(),   // liquid blocks due for another look: "x,y,z" -> { x, y, z, t }
  saplings: new Map(),
  frost: new Map(),   // frosted ice due to melt: "x,y,z" -> when
  plates: new Map(),  // pressure plates stepped on: "x,y,z" -> when last
  plateDoors: new Map(),   // doors a plate is holding open: "x,y,z" -> the plate's key
  saveTimer: 0,
};

// ---------------------------------------------------------------- chunk streaming
function buildOffsets() {
  // (made out to two chunks past what is drawn: a chunk is drawn once all eight round it are made, so the ones at the
  // edge of the view need theirs; at view distance 2 a world used to wait for them for ever while loading)
  const rd = G.settings.renderDist + 2;
  const out = [];
  for (let dz = -rd; dz <= rd; dz++) {
    for (let dx = -rd; dx <= rd; dx++) {
      const d = Math.hypot(dx, dz);
      if (d <= rd + 0.5) out.push([dx, dz, d]);
    }
  }
  out.sort((a, b) => a[2] - b[2]);
  S.offsets = out;
  S.lastCX = null;
}

function neighborsReady(c) {
  const w = G.world;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!w.getChunk(c.cx + dx, c.cz + dz)) return false;
  }
  return true;
}

function meshChunk(c) {
  const data = buildChunkMesh(G.world, c);
  setChunkMeshes(c, data);
  c.dirty = false;
  c.simDirty = false;
  c.meshed = true;
  G.entities.onChunkReady(c);
}

function guestChunks() {
  const out = [];
  // (not round an admin watching a singleplayer world: nothing there is made or brought to life for them)
  if (G.net && G.net.role === 'host' && !G.net.solo) for (const a of G.net.players.values()) if (a.ready) out.push([Math.floor(a.pos.x) >> 4, Math.floor(a.pos.z) >> 4]);
  return out;
}

// The host generates and lights (but doesn't draw) the chunks around each guest, so mobs,
// water and fire work there too
function simulateAroundGuests(budget) {
  const w = G.world;
  const t0 = performance.now();
  let ops = 0;
  for (const [gx, gz] of guestChunks()) {
    for (let dz = -SIM_R; dz <= SIM_R; dz++) for (let dx = -SIM_R; dx <= SIM_R; dx++) {
      if (ops > 0 && performance.now() - t0 > budget) return;
      const c = w.getChunk(gx + dx, gz + dz);
      if (!c) { w.generate(gx + dx, gz + dz); ops++; continue; }
      if (Math.abs(dx) < SIM_R && Math.abs(dz) < SIM_R && (!c.light || c.simDirty) && neighborsReady(c)) {
        computeLight(w, c);
        c.simDirty = false;
        G.entities.onChunkReady(c);
        ops++;
      }
    }
  }
}

const URGENT_MAX = 3;
function updateChunks(budget) {
  const w = G.world, p = G.player;
  const t0 = performance.now();
  const pcx = Math.floor(p.pos.x) >> 4, pcz = Math.floor(p.pos.z) >> 4;
  const rd = G.settings.renderDist;
  // In a fast plane (1.12.8) the land is built in the order it will come into view: straight ahead first, out to two
  // chunks past the view distance, then the sides, and nothing behind that is about to be left (see flightOrder)
  const fast = p.riding && p.riding.def.plane && Math.hypot(p.vel.x, p.vel.z) > 30 ? p.vel : null;

  // Chunks where a block has just changed are drawn again at once, the nearest first, a few a frame: when
  // a great many change together (fires spreading round a crater, a big explosion) the rest follow over the next
  // frames instead of stopping the game for all of them at once
  if (S.urgent.size) {
    let list = [...S.urgent];
    if (list.length > URGENT_MAX) {
      const far = (k) => { const c = w.chunks.get(k); return c ? Math.hypot(c.cx - pcx, c.cz - pcz) : 0; };
      list = list.map((k) => [k, far(k)]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
    }
    let n = 0;
    for (const k of list) {
      const c = w.chunks.get(k);
      if (c && n >= URGENT_MAX) break;
      S.urgent.delete(k);
      if (!c) continue;
      if (neighborsReady(c)) { meshChunk(c); n++; } else c.dirty = true;
    }
  }

  S.unloadT = (S.unloadT || 0) + 1;
  if (pcx !== S.lastCX || pcz !== S.lastCZ || (G.net && S.unloadT > 120)) {
    S.lastCX = pcx; S.lastCZ = pcz;
    S.unloadT = 0;
    const lim = rd + 3;
    const guests = guestChunks();
    for (const [k, c] of w.chunks) {
      if (Math.hypot(c.cx - pcx, c.cz - pcz) > lim && !guests.some(([gx, gz]) => Math.max(Math.abs(c.cx - gx), Math.abs(c.cz - gz)) <= SIM_R + 2)) {
        if (!isGuest()) G.entities.storeChunk(c);
        disposeChunkMeshes(c);
        w.chunks.delete(k);
      }
    }
    for (const [k, c] of w.chunks) {
      const vis = Math.hypot(c.cx - pcx, c.cz - pcz) <= rd + 0.5;
      if (c.mesh) c.mesh.visible = vis;
      if (c.water) c.water.visible = vis;
    }
  }

  let ops = 0;
  const list = fast ? flightOrder(fast, rd) : S.offsets;
  for (const [dx, dz, d] of list) {
    if (ops > 0 && performance.now() - t0 > budget) break;
    const cx = pcx + dx, cz = pcz + dz;
    const c = w.getChunk(cx, cz);
    if (!c) { w.generate(cx, cz); ops++; continue; }
    // (ahead of a plane, drawn a chunk before it comes into view, so it is there the moment it does)
    if (c.dirty && d <= rd + (fast ? 1.5 : 0.5) && neighborsReady(c)) { meshChunk(c); ops++; if (fast && d > rd + 0.5) c.mesh && (c.mesh.visible = false); }
  }
}

// The chunks round a fast plane, soonest seen first: what lies ahead within the view and out to two chunks beyond it,
// by how far it is less how far ahead (so straight ahead comes before the sides), and behind only what is close.
// Worked out again when the plane turns more than a little.
function flightOrder(v, rd) {
  const sp = Math.hypot(v.x, v.z), ux = v.x / sp, uz = v.z / sp;
  const F = S.flight;
  if (F && F.rd === rd && ux * F.ux + uz * F.uz > 0.995) return F.list;
  const out = [];
  const R = rd + 2.5;
  for (let dz = -Math.ceil(R); dz <= Math.ceil(R); dz++) for (let dx = -Math.ceil(R); dx <= Math.ceil(R); dx++) {
    const d = Math.hypot(dx, dz), ahead = dx * ux + dz * uz;
    if (d > R || (d > rd + 0.5 && ahead < d * 0.5) || (ahead < -2 && d > 3)) continue;
    out.push([dx, dz, d, d - ahead * 0.8]);
  }
  out.sort((a, b) => a[3] - b[3]);
  S.flight = { rd, ux, uz, list: out };
  return out;
}

function spawnAreaProgress() {
  const w = G.world, p = G.player;
  const pcx = Math.floor(p.pos.x) >> 4, pcz = Math.floor(p.pos.z) >> 4;
  let n = 0, done = 0;
  // (only what will be drawn: at the smallest view distance the corners of this square never are, and loading
  // used to wait for them for ever)
  const rd = G.settings.renderDist;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.hypot(dx, dz) > rd + 0.5) continue;
    n++;
    const c = w.getChunk(pcx + dx, pcz + dz);
    if (c && c.meshed) done++;
  }
  return done / n;
}

// ---------------------------------------------------------------- block changes
function onBlockChange(x, y, z, oldId, newId) {
  const w = G.world;
  const cx = x >> 4, cz = z >> 4;
  S.urgent.add(ckey(cx, cz));
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = w.getChunk(cx + dx, cz + dz);
    if (c) { c.simDirty = true; if (dx || dz) c.dirty = true; }
  }
  if (BLOCKS[oldId].sign && !BLOCKS[newId].sign && w.signs.delete(`${x},${y},${z}`)) S.signsDirty = true;
  if (oldId === B.command_block && newId !== B.command_block) forgetCmd(x, y, z);
  S.rwDirty = true;
  if (G.net) G.net.blockChanged(x, y, z, newId);
  if (isGuest()) return;   // falling sand, water and the rest happen on the host
  if (w.empty && G.worldMeta.kind === 'bedwars') bwBlockChanged(x, y, z, oldId);
  S.updates.push(x, y, z);
  if (newId === B.charred_skull_block) summonWither(w, x, y, z);
  if (G.vibe && y < 72) G.vibe(x + 0.5, y + 0.5, z + 0.5, 'block');   // (sculk and the Warden hear it: deepdark.js)
  // any change can start, stop or turn a flow: the liquid here and next to it takes another look
  scheduleLiquid(w, x, y, z);
  for (const [dx, dy, dz] of NEIGHBORS6) scheduleLiquid(w, x + dx, y + dy, z + dz);
  // breaking a portal block or its frame collapses the whole portal
  if ((oldId === B.obsidian || oldId === B.nether_portal) && newId !== oldId && !S.collapsing) {
    S.collapsing = true;
    for (const [dx, dy, dz] of NEIGHBORS6) {
      if (w.getBlock(x + dx, y + dy, z + dz) !== B.nether_portal) continue;
      for (const [a, b, c] of portalCells(w, x + dx, y + dy, z + dz)) w.setBlock(a, b, c, 0);
    }
    S.collapsing = false;
  }
}

// Is the block here still held up? Torches and signs hang on the wall they were put on (or stand on the
// block below); plants need their soil.
const WALLS = [[1, 0], [-1, 0], [0, 1], [0, -1]];              // torch meta 1-4: the wall to the east, west, south, north
const SIGN_BACK = [[0, -1], [-1, 0], [0, 1], [1, 0]];          // wall sign meta 0-3 (facing south, east, north, west): the wall behind
function supported(w, x, y, z, id, def) {
  if (id === B.torch || def.sign) {
    const m = w.getMeta(x, y, z);
    if (id === B.torch && m >= 1 && m <= 4) return w.isSolid(x + WALLS[m - 1][0], y, z + WALLS[m - 1][1]);
    if (def.sign === 2) return w.isSolid(x + SIGN_BACK[m & 3][0], y, z + SIGN_BACK[m & 3][1]);
    return w.isSolid(x, y - 1, z);
  }
  if (!def.support) return true;
  const below = w.getBlock(x, y - 1, z);
  if (def.support === 'solid') return BLOCKS[below].opaque || below === B.oak_fence;
  return def.support().includes(below);
}

function processUpdates() {
  const w = G.world;
  let n = 0;
  while (S.updates.length && n++ < 300) {
    const z = S.updates.pop(), y = S.updates.pop(), x = S.updates.pop();
    for (let yy = y; yy <= y + 1; yy++) {
      const id = w.getBlock(x, yy, z);
      if (!id) continue;
      const def = BLOCKS[id];
      const below = w.getBlock(x, yy - 1, z);
      if (def.gravity && (below === 0 || (BLOCKS[below].replaceable && !BLOCKS[below].solid))) {
        let ny = yy - 1;
        while (ny > 0) {
          const b = w.getBlock(x, ny - 1, z);
          if (b !== 0 && !(BLOCKS[b].replaceable && !BLOCKS[b].solid)) break;
          ny--;
        }
        w.setBlock(x, yy, z, 0);
        w.setBlock(x, ny, z, id);
      } else if (!supported(w, x, yy, z, id, def)) {
        Game.removeBlock(x, yy, z, true);
      }
    }
    // torches and signs on the walls of this block come off with it
    for (const [dx, dz] of WALLS) {
      const id = w.getBlock(x + dx, y, z + dz);
      if ((id === B.torch || id === B.wall_sign) && !supported(w, x + dx, y, z + dz, id, BLOCKS[id])) Game.removeBlock(x + dx, y, z + dz, true);
    }
  }
}

// ---------------------------------------------------------------- signs
// The words on nearby signs are drawn on small flat panels just in front of each board
const signMeshes = new Map();   // "x,y,z" -> { mesh, text }
function clearSignMeshes() {
  for (const m of signMeshes.values()) disposeSignMesh(m.mesh);
  signMeshes.clear();
}
function updateSigns(dt) {
  S.signT = (S.signT || 0) - dt;
  if (S.signT > 0 && !S.signsDirty) return;
  S.signT = 0.5;
  S.signsDirty = false;
  const w = G.world, p = G.player;
  for (const [key, lines] of w.signs) {
    const [x, y, z] = key.split(',').map(Number);
    const id = w.getChunk(x >> 4, z >> 4) ? w.getBlock(x, y, z) : 0;
    const near = BLOCKS[id].sign && Math.hypot(x - p.pos.x, y - p.pos.y, z - p.pos.z) < 40;
    let m = signMeshes.get(key);
    const text = lines.join('\n');
    if (m && (!near || m.text !== text)) { disposeSignMesh(m.mesh); signMeshes.delete(key); m = null; }
    if (!near) continue;
    if (!m) {
      m = { mesh: signMesh(id, w.getMeta(x, y, z), x, y, z, lines), text };
      R.scene.add(m.mesh);
      signMeshes.set(key, m);
    }
    const [sky, blk] = w.getLight(x, y, z);
    m.mesh.material.color.setScalar(Math.min(1, 0.25 + Math.max(sky / 15 * G.daylight, blk / 15)));
  }
  for (const [key, m] of signMeshes) {
    if (w.signs.has(key)) continue;
    disposeSignMesh(m.mesh);
    signMeshes.delete(key);
  }
}

// ---------------------------------------------------------------- liquids
// As in Minecraft: a liquid block is a source (meta 0), flowing (meta 1-7, how far it is from a source)
// or falling (meta 8, pouring down from above). Liquid falls first; on the ground it spreads towards the
// nearest drop within a few blocks (everywhere if there is none). A flowing block only stays while a
// stronger neighbour or liquid above feeds it, so anything cut off from its source drains away. Water runs
// 7 blocks; lava 3 and slowly (7 and faster in the Nether). Two water sources make a third between them.
const FALLING = 8;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const isLiquid = (id) => id === B.water || id === B.lava;
const liquidRules = (id) => (id === B.water ? { drop: 1, slope: 4, delay: 0.25 }
  : G.dim === 'nether' ? { drop: 1, slope: 4, delay: 0.5 } : { drop: 2, slope: 2, delay: 1.5 });
const amountOf = (meta) => (meta === 0 || meta & FALLING ? 8 : 8 - (meta & 7));

// Washed away by flowing liquid: air, grass, flowers, crops, torches, fire
function washable(id) {
  if (id === 0) return true;
  const d = BLOCKS[id];
  return !d.solid && !isLiquid(id) && (d.replaceable || d.render === RENDER.CROSS || d.render === RENDER.TORCH);
}
// Can this liquid move into the cell (or update it, if it is a weaker flow of the same liquid)?
function openFor(w, x, y, z, id) {
  const b = w.getBlock(x, y, z);
  return b === id ? w.getMeta(x, y, z) !== 0 : washable(b);
}

function scheduleLiquid(w, x, y, z) {
  const id = w.getBlock(x, y, z);
  if (!isLiquid(id)) return;
  const k = x + ',' + y + ',' + z;
  if (!S.water.has(k)) S.water.set(k, { x, y, z, t: G.clock + liquidRules(id).delay });
}

function processWater() {
  const w = G.world;
  // flowing liquid in saved edits takes a look once its chunk loads (it may have been cut off)
  if (w.liquidLoaded && w.liquidLoaded.length) { for (const [x, y, z] of w.liquidLoaded) scheduleLiquid(w, x, y, z); w.liquidLoaded.length = 0; }
  if (!S.water.size) return;
  const due = [];
  for (const [k, e] of S.water) {
    if (e.t > G.clock) continue;
    due.push(e);
    S.water.delete(k);
    if (due.length >= 400) break;
  }
  for (const e of due) {
    if (e.y < 1 || e.y >= CH - 1 || !w.getChunk(e.x >> 4, e.z >> 4)) continue;
    liquidTick(w, e.x, e.y, e.z);
  }
}

function liquidTick(w, x, y, z) {
  const id = w.getBlock(x, y, z);
  if (!isLiquid(id)) return;
  const meta = w.getMeta(x, y, z);
  if (meta !== 0) {
    const want = settledLevel(w, x, y, z, id);
    if (want < 0) { w.setBlock(x, y, z, 0); return; }
    if (want !== meta) { w.setBlock(x, y, z, id, want); return; }   // the change brings it back for another look
  }
  if (mixLiquids(w, x, y, z)) return;
  spreadLiquid(w, x, y, z, id, meta);
}

// What a flowing block should be now, from what feeds it (-1: nothing does, it dries up)
function settledLevel(w, x, y, z, id) {
  let best = 0, sources = 0;
  for (const [dx, dz] of SIDES) {
    if (w.getBlock(x + dx, y, z + dz) !== id) continue;
    const m = w.getMeta(x + dx, y, z + dz);
    if (m === 0) sources++;
    best = Math.max(best, amountOf(m));
  }
  if (id === B.water && sources >= 2) {
    const below = w.getBlock(x, y - 1, z);
    if (BLOCKS[below].solid || (below === id && w.getMeta(x, y - 1, z) === 0)) return 0;
  }
  if (w.getBlock(x, y + 1, z) === id) return FALLING;
  const amt = best - liquidRules(id).drop;
  return amt <= 0 ? -1 : 8 - amt;
}

function spreadLiquid(w, x, y, z, id, meta) {
  const r = liquidRules(id);
  const source = meta === 0;
  const below = w.getBlock(x, y - 1, z);
  if (y > 1 && id === B.lava && below === B.water) {
    // lava pouring onto water turns the water to stone
    w.setBlock(x, y - 1, z, B.stone);
    fizz(x, y - 1, z);
    return;
  }
  if (y > 1 && openFor(w, x, y - 1, z, id)) {
    flowInto(w, x, y - 1, z, id, FALLING);
    // only the edge of a lake spills sideways as well as down
    let around = 0;
    for (const [dx, dz] of SIDES) if (w.getBlock(x + dx, y, z + dz) === id && w.getMeta(x + dx, y, z + dz) === 0) around++;
    if (!source || around < 3) return;
  } else if (!source && below === id) return;   // resting on its own kind: it just joins it
  const next = meta & FALLING ? r.drop : (meta & 7) + r.drop;
  if (next > 7) return;
  for (const [dx, dz] of spreadDirections(w, x, y, z, id, r.slope)) flowInto(w, x + dx, y, z + dz, id, next);
}

// Liquid heads for the nearest place within `slope` blocks where it can fall; with none in reach it goes everywhere
function spreadDirections(w, x, y, z, id, slope) {
  let best = 1000, out = [];
  for (const [dx, dz] of SIDES) {
    const nx = x + dx, nz = z + dz;
    if (!openFor(w, nx, y, nz, id)) continue;
    const d = openFor(w, nx, y - 1, nz, id) ? 0 : slopeDistance(w, nx, y, nz, id, 1, -dx, -dz, slope);
    if (d < best) { best = d; out = []; }
    if (d === best) out.push([dx, dz]);
  }
  return out;
}
function slopeDistance(w, x, y, z, id, depth, fx, fz, slope) {
  let best = 1000;
  for (const [dx, dz] of SIDES) {
    if (dx === fx && dz === fz) continue;
    const nx = x + dx, nz = z + dz;
    if (!openFor(w, nx, y, nz, id)) continue;
    if (openFor(w, nx, y - 1, nz, id)) return depth;
    if (depth < slope) best = Math.min(best, slopeDistance(w, nx, y, nz, id, depth + 1, -dx, -dz, slope));
  }
  return best;
}

function flowInto(w, x, y, z, id, meta) {
  const b = w.getBlock(x, y, z);
  if (b === id) {
    const m = w.getMeta(x, y, z);
    // only ever made stronger: falling beats flowing, and nearer the source beats further
    if (m === 0 || m === meta || (meta === FALLING ? false : m === FALLING || (m & 7) <= meta)) return;
  } else if (!washable(b)) return;
  else if (b !== 0) {
    if (id === B.water && b !== B.fire) Game.removeBlock(x, y, z, true);
    else w.setBlock(x, y, z, 0);
  }
  w.setBlock(x, y, z, id, meta);
}

function fizz(x, y, z) {
  sfx('extinguish', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, { vol: 0.6 });
  for (let i = 0; i < 6; i++) G.entities.particles.spawn(x + Math.random(), y + 1, z + Math.random(), 0, 1, 0, 0.7, 0.7, 0.7, 0.15, 0.8, -0.06);
}

// Lava touched by water from above or the side hardens: a source into obsidian, flowing lava into
// cobblestone (true if this block changed)
function mixLiquids(w, x, y, z) {
  const id = w.getBlock(x, y, z);
  if (!isLiquid(id)) return false;
  for (const [dx, dy, dz] of NEIGHBORS6) {
    const nx = x + dx, ny = y + dy, nz = z + dz;
    if (!isLiquid(w.getBlock(nx, ny, nz)) || w.getBlock(nx, ny, nz) === id) continue;
    // the lava of the pair, and the water must not be underneath it
    const [lx, ly, lz] = id === B.lava ? [x, y, z] : [nx, ny, nz];
    const waterY = id === B.lava ? ny : y;
    if (waterY < ly) continue;
    w.setBlock(lx, ly, lz, w.getMeta(lx, ly, lz) === 0 ? B.obsidian : B.cobblestone);
    fizz(lx, ly, lz);
    if (id === B.lava) return true;
  }
  return false;
}

function tickFurnaces(dt) {
  const w = G.world;
  for (const c of w.containers.values()) {
    if (c.type !== 'furnace') continue;
    const [inp, fuel, out] = c.slots;
    const result = inp ? SMELTING.get(inp.id) : null;
    const canSmelt = !!result && (!out || (out.id === result && out.count < maxStack(result)));
    if (c.burn > 0) c.burn = Math.max(0, c.burn - dt);
    if (c.burn <= 0 && canSmelt && fuel && fuelValue(fuel.id)) {
      c.burnMax = c.burn = fuelValue(fuel.id);
      fuel.count--;
      if (fuel.id === ID.lava_bucket) c.slots[1] = { id: ID.bucket, count: 1, dmg: 0 };   // the bucket is left behind
      else if (!fuel.count) c.slots[1] = null;
      c.changed = true;
    }
    if (c.burn > 0 && canSmelt) {
      c.cook += dt;
      if (c.cook >= 10) {
        c.cook = 0;
        inp.count--;
        if (!inp.count) c.slots[0] = null;
        if (out) out.count++; else c.slots[2] = stack(result, 1);
        c.xp = (c.xp || 0) + smeltXp(result);
        c.changed = true;
      }
    } else c.cook = Math.max(0, c.cook - dt * 2);
    const id = w.getBlock(c.x, c.y, c.z);
    const lit = c.burn > 0;
    if (lit && id === B.furnace) w.setBlock(c.x, c.y, c.z, B.furnace_lit, w.getMeta(c.x, c.y, c.z));
    else if (!lit && id === B.furnace_lit) w.setBlock(c.x, c.y, c.z, B.furnace, w.getMeta(c.x, c.y, c.z));
  }
}

// ---------------------------------------------------------------- fire
const NEIGHBORS6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function flammableNear(w, x, y, z) {
  for (const [dx, dy, dz] of NEIGHBORS6) if (BLOCKS[w.getBlock(x + dx, y + dy, z + dz)].flammable) return true;
  return false;
}

// Fire burns neighbouring wood, leaves, wool and plants, creeps along slowly, and burns itself out: each
// flame lasts half a minute at most, and a big fire stops spreading until it has died down, so it can be
// put out (punch the flames, or pour water on them)
function tickFires(host) {
  const w = G.world;
  const many = w.fires.size > 40;
  if (host) for (const [key, f] of w.fires) {
    if (f.t === 0) { f.t = G.clock + 1.5 + Math.random() * 1.5; continue; }
    if (G.clock < f.t) continue;
    f.t = G.clock + 1.5 + Math.random() * 1.5;
    const [x, y, z] = key.split(',').map(Number);
    if (!w.getChunk(x >> 4, z >> 4)) continue;
    if (w.getBlock(x, y, z) !== B.fire) { w.fires.delete(key); continue; }
    const below = w.getBlock(x, y - 1, z);
    const fuel = flammableNear(w, x, y, z);
    if (!fuel && !BLOCKS[below].solid) { w.setBlock(x, y, z, 0); w.fires.delete(key); continue; }
    f.age += 1;
    if (below !== B.netherrack && ((!fuel && f.age > 1 + Math.random() * 3) || f.age > 10 + Math.random() * 4)) { w.setBlock(x, y, z, 0); w.fires.delete(key); continue; }
    // burn neighbours
    for (const [dx, dy, dz] of NEIGHBORS6) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const nid = w.getBlock(nx, ny, nz);
      const fl = BLOCKS[nid].flammable;
      if (!fl || Math.random() * 400 > fl) continue;
      if (nid === B.tnt) { Game.removeBlock(nx, ny, nz, false); G.entities.primeTNT(nx, ny, nz); continue; }
      Game.removeBlock(nx, ny, nz, false);
      if (!many && Math.random() < 0.45) Game.ignite(nx, ny, nz);
    }
    // spread to nearby air next to something that burns
    if (!many && fuel) {
      const sx = x + Math.floor(Math.random() * 3) - 1, sy = y + Math.floor(Math.random() * 4) - 1, sz = z + Math.floor(Math.random() * 3) - 1;
      const sid = w.getBlock(sx, sy, sz);
      if ((sid === 0 || (BLOCKS[sid].replaceable && sid !== B.water && sid !== B.lava && sid !== B.fire)) && flammableNear(w, sx, sy, sz) && Math.random() < 0.15) Game.ignite(sx, sy, sz);
    }
  }
  // flames and smoke, and anything standing in fire catches alight
  const p = G.player;
  let shown = 0;
  for (const key of w.fires.keys()) {
    if (shown++ > 60) break;
    const [x, y, z] = key.split(',').map(Number);
    if (Math.abs(x - p.pos.x) > 24 || Math.abs(z - p.pos.z) > 24) continue;
    if (!host && w.getBlock(x, y, z) !== B.fire) { w.fires.delete(key); continue; }
    if (Math.random() < 0.3) G.entities.particles.spawn(x + Math.random(), y + 0.3 + Math.random() * 0.6, z + Math.random(), 0, 1.2, 0, 1, 0.55 + Math.random() * 0.3, 0.1, 0.1, 0.45, -0.05);
    if (Math.random() < 0.08) G.entities.particles.spawn(x + Math.random(), y + 0.9, z + Math.random(), 0, 1, 0, 0.3, 0.3, 0.3, 0.18, 1.2, -0.08);
  }
  if (host) for (const m of G.entities.mobs) {
    if (m.dead) continue;
    const id = w.getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.1), Math.floor(m.pos.z));
    if (id === B.fire) m.fire = Math.max(m.fire, 4);
  }
}

// Wheat grows one stage every minute or two
function tickCrops() {
  const w = G.world;
  for (const [key, t] of w.crops) {
    if (t === 0) { w.crops.set(key, G.clock + 40 + Math.random() * 80); continue; }
    if (G.clock < t) continue;
    const [x, y, z] = key.split(',').map(Number);
    if (!w.getChunk(x >> 4, z >> 4)) continue;
    const id = w.getBlock(x, y, z);
    if (id < B.wheat_0 || id > B.wheat_2) { w.crops.delete(key); continue; }
    w.setBlock(x, y, z, id + 1);
    if (id + 1 >= B.wheat_3) w.crops.delete(key);
    else w.crops.set(key, G.clock + 40 + Math.random() * 80);
  }
}

function tickSaplings() {
  const w = G.world;
  for (const [key, t] of S.saplings) {
    if (G.clock < t) continue;
    S.saplings.delete(key);
    const [x, y, z] = key.split(',').map(Number);
    const kind = BLOCKS[w.getBlock(x, y, z)].sapling;
    if (!kind) continue;
    let clear = true;
    for (let i = 1; i < 6; i++) if (w.getBlock(x, y + i, z) !== 0) clear = false;
    if (!clear) { S.saplings.set(key, G.clock + 60); continue; }
    w.setBlock(x, y, z, 0);
    w.placeTree(null, kind, x, y, z, Math.random());
  }
}

// ---------------------------------------------------------------- game API used by the UI and player
// Blocks Silk Touch can't bring home whole
const NO_SILK = new Set([B.spawner, B.farmland, B.dirt_path, B.bedrock, B.end_portal_frame, B.end_portal_frame_filled]);
// Experience kept in a furnace for each thing it smelts, handed over when the result is taken out
const SMELT_XP = { iron_ingot: 0.7, gold_ingot: 1, copper_ingot: 0.7, diamond: 1, emerald: 1, coal: 0.1, lapis_lazuli: 0.2, redstone: 0.3, nether_quartz: 0.2, charcoal: 0.15, brick: 0.3, glass: 0.1, stone: 0.1, deepslate: 0.1, terracotta: 0.35, nether_brick: 0.1, netherite_scrap: 2 };
const smeltXp = (id) => { const it = ITEMS[id]; return it ? SMELT_XP[it.key] ?? (it.food ? 0.35 : 0.1) : 0; };

export const Game = {
  removeBlock(x, y, z, drop, byPlayer) {
    const w = G.world;
    const id = w.getBlock(x, y, z);
    if (!id) return;
    const def = BLOCKS[id];
    if (byPlayer) {
      blockSound(def.sound, 'break', { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      spawnBlockParticles(x, y, z, id);
    }
    if (G.net && byPlayer) G.net.breaking = true;
    w.setBlock(x, y, z, 0);
    if (G.net) G.net.breaking = false;
    // doors and beds are two blocks; break the other half too
    if (def.door) {
      const oy = id === B.oak_door ? y + 1 : y - 1;
      if (BLOCKS[w.getBlock(x, oy, z)].door) w.setBlock(x, oy, z, 0);
    } else if (def.bed) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (BLOCKS[w.getBlock(x + dx, y, z + dz)].bed) { w.setBlock(x + dx, y, z + dz, 0); break; }
    }
    // a player needs a good enough pickaxe for stone, ores and obsidian to drop anything
    const held = byPlayer && G.player ? G.player.inv.held : null;
    if (drop && (!byPlayer || canHarvest(def, held))) {
      // Silk Touch brings the block itself; Fortune more of what ores (and gravel) give
      const silk = !!ench(held, 'silk_touch') && !def.noItem && !NO_SILK.has(id);
      const fortune = silk ? 0 : ench(held, 'fortune');
      let drops = silk ? [[id, 1]] : def.drops ? def.drops(Math.random) : [[id, 1]];
      if (fortune && def.fortune) {
        const more = Math.max(0, Math.floor(Math.random() * (fortune + 2)) - 1);
        drops = drops.map(([did, n]) => [did, n * (more + 1)]);
      } else if (fortune && id === B.gravel) drops = [[Math.random() < [0.12, 0.14, 0.25, 1][fortune] ? ID.flint : B.gravel, 1]];
      for (const [did, n] of drops) G.entities.dropItem(did, n, x + 0.5, y + 0.3, z + 0.5, (Math.random() - 0.5) * 2, 3, (Math.random() - 0.5) * 2);
      // ores leave experience when they give up their gems
      if (byPlayer && def.xp && !silk) G.entities.spawnXp(x + 0.5, y + 0.4, z + 0.5, def.xp[0] + Math.floor(Math.random() * (def.xp[1] - def.xp[0] + 1)), 0.2);
      if (byPlayer && G.adv) G.adv.mined(id, drops);
    }
    const key = `${x},${y},${z}`;
    const c = w.containers.get(key);
    if (c) {
      // a guest's copy may be out of date, so the host sends the real contents
      if (!isGuest()) for (const s of c.slots) if (s) G.entities.dropStack(s, x + 0.5, y + 0.5, z + 0.5);
      w.containers.delete(key);
      if (G.ui.container && G.ui.container.data === c) G.ui.back();
    }
    S.saplings.delete(key);
  },

  placeBlock(x, y, z, id, meta) {
    G.world.setBlock(x, y, z, id, meta);
    this.trackBlock(x, y, z, id);
  },

  // Saplings, crops and fire the world has to keep ticking
  trackBlock(x, y, z, id) {
    const key = `${x},${y},${z}`;
    if (BLOCKS[id].sapling) S.saplings.set(key, G.clock + 60 + Math.random() * 120);
    if (id >= B.wheat_0 && id <= B.wheat_2) G.world.crops.set(key, 0);
    if (id === B.fire && !G.world.fires.has(key)) G.world.fires.set(key, { t: 0, age: 0 });
  },

  // Taking smelted things out of a furnace hands over the experience it has kept (parts of a point by chance)
  furnaceXp(c) {
    const xp = c.xp || 0;
    if (!xp) return;
    c.xp = 0;
    const n = Math.floor(xp) + (Math.random() < xp % 1 ? 1 : 0);
    const p = G.player;
    if (n) G.entities.spawnXp(p.pos.x, p.pos.y + 1, p.pos.z, n, 0);
    if (G.net && G.net.role === 'client') G.net.send({ k: 'fx0', key: `${c.x},${c.y},${c.z}` });   // the host forgets it too
  },

  // Frost Walker boots: still water around your feet freezes for a few seconds
  frostWalk(p, level) {
    const w = G.world, r = 2 + level, by = Math.floor(p.pos.y - 0.1), cx = Math.floor(p.pos.x), cz = Math.floor(p.pos.z);
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (dx * dx + dz * dz > r * r + 1) continue;
      const x = cx + dx, z = cz + dz;
      if (w.getBlock(x, by, z) !== B.water || w.getMeta(x, by, z) !== 0 || w.getBlock(x, by + 1, z) !== 0) continue;
      this.placeBlock(x, by, z, B.frosted_ice, 0);
      S.frost.set(`${x},${by},${z}`, G.clock + 4 + Math.random() * 4);
    }
  },

  // Fire needs something solid under it or something flammable beside it
  canBurnAt(x, y, z) {
    const w = G.world;
    return BLOCKS[w.getBlock(x, y - 1, z)].solid || flammableNear(w, x, y, z);
  },

  ignite(x, y, z) {
    const w = G.world;
    if (y < 1 || y >= CH - 1) return;
    // fire inside an empty obsidian frame opens a nether portal instead
    const frame = w.dim !== 'end' ? findPortalFrame(w, x, y, z) : null;
    if (frame) {
      for (const [a, b, c] of frame.cells) w.setBlock(a, b, c, B.nether_portal, frame.axis);
      sfx('portal', { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      return;
    }
    w.setBlock(x, y, z, B.fire);
    w.fires.set(`${x},${y},${z}`, { t: 0, age: 0 });
  },

  pressPlate,
  // An admin switches between survival, creative and spectating in any world (it lasts until they leave the
  // world). Spectating: flying, passing through blocks, touching nothing, and seen by nobody.
  setMode(mode) {
    const p = G.player, meta = G.worldMeta;
    if (!p || !meta) return;
    if (meta.watching) { G.ui.toast('You can only watch this world.'); return; }
    mode = mode === 'creative' || mode === 'spectator' ? mode : 'survival';
    S.modeFor = { world: meta.online || meta.id, mode };
    const was = !!p.spectator;
    p.spectator = mode === 'spectator';
    p.mode = mode === 'survival' ? 'survival' : 'creative';
    if (p.spectator) {
      if (p.riding) p.dismount();
      p.flying = true; p.sprinting = p.sneaking = p.swimming = false;
    } else if (was) {
      // back in the world: out of any rock they were inside, and no harm from the drop if they were high up
      p.unstick();
      p.vel.x = p.vel.y = p.vel.z = 0; p.fallDist = 0; p.safeLanding = G.clock + 15;
      // (someone who came in unseen is now here like anyone else)
      if (G.net && G.net.spec) { G.spectate = false; G.net.appear(); }
    }
    if (mode === 'survival') { p.flying = false; p.fallStart = p.pos.y; }
    if (G.screen === 'creative' || G.screen === 'inventory') G.ui.closeAll();
    G.ui.invChanged();
    G.ui.toast(mode === 'spectator' ? 'Spectator mode: nobody sees you, and you pass through blocks' : mode === 'creative' ? 'Creative mode' : 'Survival mode', mode === 'spectator' ? 4 : undefined);
  },
  // An admin goes to a spot (no height given: the ground there)
  // First person, then from behind (third person), then from in front (second person), and round again
  nextView() {
    const order = ['first', 'third', 'second'];
    G.settings.view = order[(order.indexOf(G.settings.view) + 1) % order.length];
    saveSettings();
    G.ui.syncOptions();
    G.ui.toast({ first: 'First person', third: 'Third person: from behind you', second: 'Second person: facing you' }[G.settings.view]);
  },

  // (for command blocks: the words for the time of day and the weather an admin's commands know)
  parseTime,
  weatherWord: (word) => WEATHERS[String(word || '').toLowerCase()] || null,
  teleport(x, y, z) {
    if (G.player.riding) G.player.dismount();
    const p = G.player, w = G.world;
    if (!p || !Number.isFinite(x + z)) return;
    if (!Number.isFinite(y)) {
      y = G.dim === 'overworld' || G.dim === 'sift' ? w.column(Math.floor(x), Math.floor(z)).h + 1 : p.pos.y;
      // (above anything that has been built there, where that is known)
      for (let k = 0; k < 40 && w.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)); k++) y++;
    }
    p.pos.x = Math.floor(x) + 0.5; p.pos.y = y + 0.2; p.pos.z = Math.floor(z) + 0.5;
    p.vel.x = p.vel.y = p.vel.z = 0; p.fallDist = 0; p.fallStart = p.pos.y; p.safeLanding = G.clock + 15;
  },
  // An admin sets the time of day or the weather (whoever runs the world does it, and the rest are told)
  setTime(t) {
    if (!Number.isFinite(t) || isGuest()) return;
    G.time = ((t % 1) + 1) % 1;
    if (G.net) G.net.send({ k: 't', t: G.time, d: G.day || 0, n: G.nightsNoSleep || 0, w: weatherKind(), q: 1 });
  },
  setWeatherNow(kind, secs) {
    if (isGuest() || !setWeather(kind, secs)) return;
    if (G.net) G.net.send({ k: 't', t: G.time, d: G.day || 0, n: G.nightsNoSleep || 0, w: weatherKind(), q: 1 });
  },
  // An admin clears away every dropped item in the world: those lying about and those kept with parts of the
  // world not loaded just now (done where the world runs; guests' copies go when the host's do). How many went.
  clearItems() {
    if (isGuest()) return 0;
    let n = 0;
    for (const it of G.entities.items) if (!it.removed) { it.removed = true; n += 1; }
    for (const st of G.world.stored.values()) if (st && st.i && st.i.length) { n += st.i.length; st.i = []; }
    return n;
  },
  // Commands typed in a world that is not online (an admin's own): the online ones go to the server
  command(text) {
    if (!(G.account && G.account.admin)) return;
    const [cmd, ...args] = String(text).trim().replace(/^\//, '').split(/\s+/).filter((w) => w.toLowerCase() !== 'set');
    const c = (cmd || '').toLowerCase(), num = (v) => /^-?\d+(\.\d+)?$/.test(v || '');
    const say = (msg) => G.ui.toast(msg, 7);
    if (c === 'time') {
      const t = parseTime(args[0]);
      if (t == null) return say('Say /time day, noon, sunset, night, midnight or sunrise, or an hour like /time 15.');
      if (G.dim !== 'overworld') return say('There is no day or weather here.');
      Game.setTime(t);
      return say(`The time is now ${clockText(t)}.`);
    }
    if (c === 'weather') {
      const k = WEATHERS[(args[0] || '').toLowerCase()];
      if (!k) return say('Say /weather clear, cloudy, rain or thunder (and, if you like, for how many minutes).');
      if (G.dim !== 'overworld') return say('There is no day or weather here.');
      Game.setWeatherNow(k, num(args[1]) ? Math.max(0.2, Math.min(600, +args[1])) * 60 : 0);
      return say(`The weather is now ${k === 'thunder' ? 'a thunderstorm' : k}.`);
    }
    if (c === 'tp' && num(args[0]) && num(args[1]) && args.length <= 3 && (args.length < 3 || num(args[2]))) {
      const n = args.map(Number);
      if (n.length === 3) Game.teleport(n[0], Math.max(1, Math.min(CH + 80, n[1])), n[2]); else Game.teleport(n[0], null, n[1]);
      return say(`Teleported to ${n.map(Math.floor).join(', ')}.`);
    }
    if (c === 'tpbiome' || c === 'biome') { tpBiome(args.join(' '), say); return; }
    if (c === 'clearitems' || (c === 'clear' && /^items?$/i.test(args[0] || ''))) { const n = Game.clearItems(); return say(`Cleared ${n} dropped item${n === 1 ? '' : 's'}.`); }
    if (c === 'tick') return Game.tickCommand(args, say);
    if (c === 'gamerule') return Game.gameruleCommand(args, say);
    if (['creative', 'survival', 'spectator', 'spectate'].includes(c)) return Game.setMode(c === 'spectate' ? 'spectator' : c);
    if (c === 'gamemode' || c === 'gm') return Game.setMode(/^(c|1|creative)$/i.test(args[0] || '') ? 'creative' : /^(sp|3|spectator|spectate)$/i.test(args[0] || '') ? 'spectator' : 'survival');
    return say('In a world that is not online: /tpbiome name, /time, /weather, /tick freeze|unfreeze|step, /gamerule keepInventory true|false, /tp x y z, /clearitems, /creative, /survival, /spectator.');
  },
  // The pause menu's button: through the server in an online world (it checks who is asking)
  toggleMode() {
    const want = G.player.creative ? 'survival' : 'creative';
    if (G.net && G.worldMeta.online) G.net.raw({ t: 'cmd', text: '/' + want }); else if (G.account && G.account.admin) Game.setMode(want);
  },
  // (and its other button: into spectating, and back out of it into creative)
  toggleSpectator() {
    const want = G.player.spectator ? 'creative' : 'spectator';
    if (G.net && G.worldMeta.online) G.net.raw({ t: 'cmd', text: '/' + want }); else if (G.account && G.account.admin) Game.setMode(want);
  },
  toggleDoor(x, y, z) {
    const w = G.world;
    const id = w.getBlock(x, y, z);
    if (!BLOCKS[id].door) return;
    const by = id === B.oak_door_top ? y - 1 : y;
    const m = w.getMeta(x, by, z) ^ 4;
    w.setBlock(x, by, z, B.oak_door, m);
    if (w.getBlock(x, by + 1, z) === B.oak_door_top) w.setBlock(x, by + 1, z, B.oak_door_top, m);
    sfx('door', { x, y, z });
  },

  toggleTrapdoor(x, y, z) {
    const w = G.world;
    const id = w.getBlock(x, y, z);
    if (!BLOCKS[id].trapdoor) return;
    w.setBlock(x, y, z, id, w.getMeta(x, y, z) ^ 4);
    sfx('door', { x, y, z });
  },

  // What is written on a sign (up to four short lines)
  signText(x, y, z) { return G.world.signs.get(`${x},${y},${z}`) || []; },
  setSign(x, y, z, lines, fromNet) {
    const w = G.world;
    if (!BLOCKS[w.getBlock(x, y, z)].sign) return;
    const clean = cleanSign(lines);
    const key = `${x},${y},${z}`;
    if (clean.some(Boolean)) w.signs.set(key, clean); else w.signs.delete(key);
    S.signsDirty = true;
    if (G.net && !fromNet) G.net.signChanged(x, y, z, clean);
  },

  useBed(x, y, z) {
    const p = G.player;
    if (G.dim !== 'overworld') {
      // beds blow up outside the overworld
      this.removeBlock(x, y, z, false);
      explode(x + 0.5, y + 0.5, z + 0.5, 5);
      for (let k = 0; k < 8; k++) {
        const fx = x + Math.floor((Math.random() - 0.5) * 6), fy = y + Math.floor((Math.random() - 0.5) * 2), fz = z + Math.floor((Math.random() - 0.5) * 6);
        if (G.world.getBlock(fx, fy, fz) === 0 && this.canBurnAt(fx, fy, fz)) this.ignite(fx, fy, fz);
      }
      return;
    }
    p.bedSpawn = { x, y, z };
    // (a villager asleep in it gets up and finds another)
    if (isGuest()) G.net.send({ k: 'vw', x, y, z }); else G.entities.wakeVillagerAt(x, y, z);
    if (!isNight() && weatherKind() !== 'thunder') { G.ui.toast('Respawn point set. You can only sleep at night or through a thunderstorm'); return; }
    if (G.entities.hostilesNear(x + 0.5, y, z + 0.5, 8)) { G.ui.toast('You may not rest now, there are monsters nearby'); return; }
    G.ui.toast('Respawn point set');
    G.adv.did('sleep');
    G.sleeping = { t: 0, x: x + 0.5, y: y + 0.6, z: z + 0.5 };
    p.pos = { x: x + 0.5, y: y + 0.56, z: z + 0.5 };
    p.vel = { x: 0, y: 0, z: 0 };
    p.pitch = 0.2;
  },

  wakeUp() {
    if (!G.sleeping) return;
    G.sleeping = null;
    G.ui.sleepOverlay(0);
    const p = G.player;
    p.pos.y = Math.floor(p.pos.y) + 0.5625;
    p.vel = { x: 0, y: 0, z: 0 };
    p.fallDist = 0;
  },

  container(x, y, z, type) {
    if (isGuest()) return G.net.openContainer(x, y, z, type);
    const w = G.world;
    const key = `${x},${y},${z}`;
    let c = w.containers.get(key);
    if (!c) {
      c = type === 'chest'
        ? { type, slots: new Array(27).fill(null) }
        : { type, slots: [null, null, null], burn: 0, burnMax: 0, cook: 0 };
      c.x = x; c.y = y; c.z = z;
      // structure chests are filled the first time they are opened
      const loot = w.lootChests.get(key);
      if (loot && type === 'chest') {
        c.slots = rollLoot(loot, hash3(w.seed, x, y, z) * 4294967296);
        w.lootChests.delete(key);
        if (String(loot).startsWith('bastion')) G.adv.did('bastion_loot');
        if (loot === 'buried_treasure') G.adv.did('treasure');
        // a map found here leads to the nearest buried treasure (where there is none for miles, it is only paper)
        for (const sl of c.slots) if (sl && sl.id === ID.treasure_map) { sl.dmg = treasureFor(w, x, z); if (!sl.dmg) { sl.id = ID.paper; sl.count = 3; } }
      }
      w.containers.set(key, c);
    }
    return c;
  },

  listWorlds() {
    const list = load('worlds', []);
    return Array.isArray(list) ? list.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0)) : [];
  },

  createWorld(name, seedText, mode) {
    keepSaves();
    const seed = makeSeed(seedText);
    const meta = { id: Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), name, seed, mode: mode === 'creative' ? 'creative' : 'survival', created: Date.now(), lastPlayed: Date.now() };
    const list = this.listWorlds();
    list.unshift(meta);
    store('worlds', list);
    startWorld(meta, null);
  },

  loadWorld(id) {
    const meta = this.listWorlds().find((w) => w.id === id);
    if (!meta) return;
    keepSaves();
    // you come back in whichever dimension you left in
    // (nothing runs while the saves are looked through: whatever world was open is gone from now)
    if (G.world) teardown();
    G.state = 'switching';
    newestGlobals(id, loadGlobals(id)).then((g) => {
      const dim = (g && g.player && g.player.dim) || 'overworld';
      return loadDim(id, dim, g).then(({ data, globals }) => startWorld({ ...meta, dim }, data, { globals }));
    }).catch((err) => { console.error(err); G.state = 'title'; G.ui.showTitle(); G.ui.toast('Could not open that world.'); });
  },

  // A whole world (every dimension, the player, the time) as one file to keep somewhere safe
  exportWorld(id) {
    const meta = this.listWorlds().find((w) => w.id === id);
    if (!meta) return null;
    const parts = {};
    for (const d of DIMS) { const v = load('world.' + dimKey(id, d)); if (v) parts[d] = v; }
    const g = load('world.' + id + '@g');
    if (g) parts.globals = g;
    return { blockcraft: 'world', version: 1, exported: Date.now(), meta, parts };
  },

  // Adds a world from a backup file as a new world (it never replaces one); returns its meta
  importWorld(file) {
    if (!file || file.blockcraft !== 'world' || !file.meta || !file.parts || typeof file.parts !== 'object') throw new Error('That is not a Blockcraft world backup.');
    const m = file.meta;
    const list = this.listWorlds();
    const id = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    const taken = new Set(list.map((w) => w.name));
    let name = String(m.name || 'Imported World').slice(0, 32);
    if (taken.has(name)) { let n = 2; while (taken.has(`${name} (${n})`)) n++; name = `${name} (${n})`; }
    const meta = { id, name, seed: Number(m.seed) >>> 0, mode: m.mode === 'creative' ? 'creative' : 'survival', created: m.created || Date.now(), lastPlayed: Date.now() };
    const written = [];
    const put = (key, v) => { if (!store(key, v)) throw new Error('Not enough room in this browser to add that world.'); written.push(key); };
    try {
      for (const d of DIMS) if (file.parts[d]) put('world.' + dimKey(id, d), file.parts[d]);
      if (file.parts.globals) put('world.' + id + '@g', file.parts.globals);
      list.unshift(meta);
      put('worlds', list);
    } catch (err) {
      for (const k of written) if (k !== 'worlds') remove(k);
      throw err;
    }
    return meta;
  },

  deleteWorld(id) {
    forgetWorld(id);
    store('worlds', this.listWorlds().filter((w) => w.id !== id));
    for (const d of DIMS) remove('world.' + dimKey(id, d));
    remove('world.' + id + '@g');
  },

  quitToTitle() {
    stopWatch();
    G.settings.view = 'first';   // (the next world starts from your own eyes)
    saveWorld();
    if (G.net) G.net.close();
    teardown();
    G.state = 'title';
    exitLock();
    G.ui.showTitle();
  },

  respawn() {
    G.sleeping = null;
    G.player.respawn();
    // you always come back to life in the overworld
    if (G.dim !== 'overworld') { this.travel('overworld', 'spawn'); return; }
    G.ui.startPlaying();
    if (!G.touchMode) requestLock();
  },

  // ------------------------------------------------------------ dimensions
  // Through a portal ('portal'), into the End ('end'), or back to your bed or the world spawn ('spawn')
  travel(to, how) {
    if (S.travelling || !G.player || !G.worldMeta || G.worldMeta.watching) return;
    S.travelling = true;
    const p = G.player, meta = G.worldMeta;
    let arrival, pos;
    if (how === 'portal') {
      // (the Sift lies alongside the overworld, block for block; the Nether is eight times smaller)
      const sift = to === 'sift' || G.dim === 'sift';
      const f = sift ? 1 : to === 'nether' ? 1 / 8 : 8;
      arrival = { type: 'portal', x: Math.floor(p.pos.x * f), y: Math.floor(Math.max(to === 'nether' ? 34 : 50, Math.min(CH - 12, p.pos.y))), z: Math.floor(p.pos.z * f) };
      if (sift) arrival.kind = 'sift';
      pos = { x: arrival.x + 0.5, y: arrival.y, z: arrival.z + 0.5 };
    } else if (how === 'end') {
      arrival = { type: 'end' };
      pos = { x: END_SPAWN.x + 0.5, y: END_SPAWN.y, z: END_SPAWN.z + 0.5 };
    } else {
      arrival = { type: 'spawn' };
      pos = respawnPoint(p);
    }
    arrival.from = G.dim;   // (where you came from, for the achievements)
    const carry = playerData(p);
    carry.pos = pos;
    carry.dim = to;
    sfx('travel', null, { vol: 0.6 });
    G.ui.showBusy(DIM_TITLE[to]);
    if (meta.online) {
      if (!meta.remote) saveWorld();
      const net = G.net;
      G.net = null;
      if (net) { net.sendMe(carry); net.shutdown(); }
      teardown();
      G.state = 'title';
      exitLock();
      S.carry = { id: meta.online, d: carry };
      S.arrival = arrival;
      Game.joinWorld(meta.online, (t) => G.ui.showBusy(t), to)
        .catch((err) => { S.carry = null; S.arrival = null; G.ui.showTitle(); G.ui.openScreen('mp'); G.ui.mpStatus(err && err.message ? err.message : 'Could not travel there.'); })
        .finally(() => { S.travelling = false; });
      return;
    }
    saveWorld(carry);
    G.state = 'switching';
    loadDim(meta.id, to, loadGlobals(meta.id)).then(({ data, globals }) => {
      startWorld({ ...meta, dim: to }, data, { player: carry, globals, arrival });
      S.travelling = false;
    });
  },

  // Stepping into the exit portal after beating the dragon: the ending, then home
  finishEnd() {
    if (S.travelling || G.screen === 'credits') return;
    exitLock();
    G.ui.showCredits(() => this.travel('overworld', 'spawn'));
  },

  // End gateways jump between the main island and the outer islands
  gateway() {
    const w = G.world, p = G.player;
    if ((S.gatewayCd || 0) > G.clock) return;
    S.gatewayCd = G.clock + 4;
    const outward = Math.hypot(p.pos.x, p.pos.z) < 500;
    const a = Math.atan2(p.pos.z, p.pos.x);
    let tx = Math.round(Math.cos(a) * (outward ? 1010 : 90)), tz = Math.round(Math.sin(a) * (outward ? 1010 : 90)), ty = 70;
    if (outward) {
      for (let d = 1010; d < 1700; d += 8) {
        const x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d);
        const c = endColumn(w, x, z);
        if (c) { tx = x; tz = z; ty = c.top + 1; break; }
      }
    } else {
      const c = endColumn(w, tx, tz);
      if (c) ty = c.top + 1;
    }
    p.pos = { x: tx + 0.5, y: ty, z: tz + 0.5 };
    p.vel = { x: 0, y: 0, z: 0 };
    p.fallDist = 0;
    p.portalCooldown = true;
    sfx('teleport', p.pos);
    S.arrival = { type: 'gateway', x: tx, y: ty, z: tz, outward };
    G.state = 'loading';
    G.ui.showLoading(0);
  },

  renderDistChanged() { buildOffsets(); },
  // Textures was changed between Fast (leaves drawn solid) and the rest: the land is built again
  leavesChanged() {
    const solid = G.settings.textures === 'fast';
    if (solid === S.solidLeaves) return;
    S.solidLeaves = solid;
    setSolidLeaves(solid);
    if (G.world) for (const c of G.world.chunks.values()) c.dirty = true;
  },

  // ------------------------------------------------------------ online worlds
  // Online worlds live on the Blockcraft server, each with its own permanent link. Whoever is in the
  // world first runs it and sends the save to the server every few seconds; the rest join them.
  playerData,

  async listOnline() {
    const away = 'Online worlds only work on the Blockcraft website (your onrender.com link).';
    if (!serverURL()) throw new Error(away);
    let r;
    try { r = await fetch('/api/worlds', { cache: 'no-store', headers: authHeader(G.account) }); } catch { throw new Error('Could not reach the server. Check your connection.'); }
    if (!(r.headers.get('content-type') || '').includes('json')) throw new Error(away);
    const b = await r.json();
    if (!r.ok) throw new Error(b.error || away);
    noteBuild(b.build);
    return b;
  },

  // ------------------------------------------------------------ accounts
  // Signing in makes you the same player on any device; your items are saved under your account
  async signIn(name, password, create) {
    let r;
    try {
      r = await fetch(create ? '/api/signup' : '/api/login', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, password }),
      });
    } catch { throw new Error('Could not reach the server. Check your connection.'); }
    const b = await r.json().catch(() => ({}));
    if (!r.ok || !b.token) throw new Error(b.error || 'Accounts only work on the Blockcraft website.');
    G.account = { ...b.account, token: b.token };
    delete G.account.look;
    store('account', G.account);
    syncLook(b.account);
    return G.account;
  },

  async signOut() {
    const a = G.account;
    G.account = null;
    remove('account');
    if (a) fetch('/api/logout', { method: 'POST', headers: authHeader(a) }).catch(() => {});
  },

  // Still signed in? (a session lasts until you sign out)
  async checkAccount() {
    const a = G.account;
    if (!a) return null;
    try {
      const r = await fetch('/api/me', { headers: authHeader(a), cache: 'no-store' });
      if (r.status === 401) { G.account = null; remove('account'); return null; }
      const b = await r.json().catch(() => null);
      if (b && b.account && G.account) { G.account.admin = !!b.account.admin; store('account', G.account); syncLook(b.account); }
    } catch { /* offline: keep it */ }
    return G.account;
  },

  // Admins: every account on the server, and doing something about one of them
  async adminPlayers() {
    const r = await fetch('/api/admin/players', { headers: authHeader(G.account), cache: 'no-store' });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'Could not load the players.');
    return b.players || [];
  },
  async adminAction(action, name, reason) {
    const r = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json', ...authHeader(G.account) }, body: JSON.stringify({ action, name, reason }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b.error || 'That did not work.');
    return b.msg;
  },

  async createOnline(name, seedText, mode, kind) {
    const r = await fetch('/api/worlds', {
      method: 'POST', headers: { 'content-type': 'application/json', ...authHeader(G.account) },
      body: JSON.stringify({ name, seed: makeSeed(seedText), mode, kind }),
    });
    if (!r.ok) throw new Error('Could not create the world. Check your connection.');
    return r.json();
  },

  // Deletes your own world for everyone; someone else's just leaves your list (resolves { removed: true })
  // (onlyList: your own world just leaves your list and stays there for everyone else)
  async deleteOnline(id, onlyList = false) {
    const r = await fetch('/api/worlds/' + id + (onlyList ? '?only=list' : ''), { method: 'DELETE', headers: authHeader(G.account) });
    const b = await r.json().catch(() => ({}));
    // (a world only this browser still had is just forgotten here)
    if (!r.ok && r.status !== 404) throw new Error(b.error || 'Could not delete that world.');
    for (const d of DIMS) remove('online.' + dimKey(id, d));
    remove('online.' + id + '@me');
    remove('online.' + id + '@who');
    return b;
  },

  // Online worlds this browser keeps a copy of (in case the server ever loses one)
  localOnlineWorlds() {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const m = (localStorage.key(i) || '').match(/^blockcraft\.online\.([A-Z2-9]{6})$/);
        const b = m && load('online.' + m[1]);
        if (!b || !b.meta || b.meta.id !== m[1]) continue;
        // only the worlds this account has played here: someone else signed in on the same device does not
        // get to see them (a world is joined with its maker's code, and no other way)
        const me = G.account ? G.account.name.toLowerCase() : '';
        const who = load('online.' + m[1] + '@who'), rec = load('online.' + m[1] + '@me');
        const played = Array.isArray(who) ? who.includes(me) : !!(rec && String(rec.name).toLowerCase() === me);
        if (me && played) out.push({ id: b.meta.id, name: b.meta.name, mode: b.meta.mode, seed: b.meta.seed, created: b.meta.created });
      }
    } catch { /* storage unavailable */ }
    return out;
  },

  // Each dimension of an online world runs on its own: the first player in it runs it. Without `dim`
  // the server puts you back wherever you last were.
  async joinWorld(id, onStatus, dim) {
    const acc = G.account;
    // this browser's copies of the world, in case the server has lost them or has older ones
    const haves = {};
    for (const d of DIMS) { const b = load('online.' + dimKey(id, d)); if (b && b.meta) haves[d] = { v: b.v || 0, meta: b.meta }; }
    // and of this player's own items there, in case the server lost them
    const rec = load('online.' + id + '@me');
    const mine = rec && rec.data && String(rec.name).toLowerCase() === String(acc.name).toLowerCase() ? rec.data : null;
    const res = await Net.connect(id, acc, haves, onStatus, dim, mine, !!G.spectate);
    noteBuild(res.build);
    G.net = res.net;
    const room = DIMS.includes(res.dim) ? res.dim : 'overworld';
    if (res.snap) { startRemoteWorld(res.snap, id, room, res.me); return; }
    const backup = load('online.' + dimKey(id, room));
    let data = null;
    if (res.host.useLocal && backup) data = backup.data;
    else if (res.host.save) { try { data = JSON.parse(res.host.save); } catch { data = null; } }
    const m = res.host.meta;
    S.saveVersion = Math.max(res.host.v || 0, (backup && backup.v) || 0);
    startWorld({ online: id, id: null, dim: room, name: m.name, seed: m.seed, mode: m.mode, kind: m.kind === 'bedwars' ? 'bedwars' : undefined, created: m.created, me: acc.id, meName: acc.name }, data, { me: res.me });
  },

  // (admins) Singleplayer worlds being played right now, and into one as a spectator (watch.js)
  async listSolo() {
    const r = await fetch('/api/solo', { headers: authHeader(G.account), cache: 'no-store' });
    const b = await r.json().catch(() => ({}));
    return r.ok && Array.isArray(b.worlds) ? b.worlds : [];
  },
  async watchWorld(id, onStatus) {
    const res = await Net.connect(id, G.account, {}, onStatus, null, null, true, true);
    G.net = res.net;
    startRemoteWorld(res.snap, null, DIMS.includes(res.dim) ? res.dim : 'overworld', null, id);
  },
  // The player left, or went through a portal: if they are soon back, so is the one watching
  watchEnded(id, name) {
    teardown();
    G.state = 'title';
    exitLock();
    const run = (S.rejoinRun || 0) + 1;
    S.rejoinRun = run;
    const stop = (text) => { S.rejoinRun = run + 1; G.ui.showTitle(); G.ui.openScreen('mp'); G.ui.mpStatus(text); };
    G.ui.showBusy(`${name || 'The player'} left that world`, 'Seeing if they come back…', () => stop(''));
    let tries = 0;
    const again = async () => {
      if (S.rejoinRun !== run) return;
      try { await Game.watchWorld(id, (t) => G.ui.showBusy(t)); } catch {
        if (S.rejoinRun !== run) return;
        if (++tries < 5) setTimeout(again, 3000); else stop(`${name || 'The player'} is not playing that world any more.`);
      }
    };
    setTimeout(again, 4000);
  },

  // Back into the same online world after the server restarted (an update) without leaving it (1.12.8): the world
  // stays on the screen and goes on, and the new connection takes over from the old one when it is ready. Whoever
  // ran the world keeps running it and sends it straight up; a guest keeps their copy and takes the host's blocks
  // as they are now. If it comes out differently (someone else now runs the world), it is the old way after all.
  softRejoin(old, wait) {
    const id = G.worldMeta.online, dim = G.dim, wasHost = old.role === 'host', world = G.world;
    const run = (S.rejoinRun || 0) + 1;
    S.rejoinRun = run;
    G.ui.toast('Reconnecting to the server… you can keep playing', 6);
    let tries = 0;
    const attempt = async () => {
      if (S.rejoinRun !== run || G.world !== world || G.net !== old) return;
      const acc = G.account;
      const mine = playerData(G.player);
      const haves = {};
      if (wasHost) { const b = load('online.' + dimKey(id, dim)); if (b && b.meta) haves[dim] = { v: Math.max(b.v || 0, S.saveVersion || 0), meta: b.meta }; }
      let res;
      try { res = await Net.connect(id, acc, haves, () => {}, dim, mine, !!old.spec); } catch (err) {
        if (S.rejoinRun !== run || G.world !== world) return;
        if (err && err.retry && ++tries < 40) { setTimeout(attempt, Math.min(1500 + tries * 1000, 8000)); if (tries % 4 === 0) G.ui.toast('Still reconnecting… you can keep playing', 5); return; }
        G.net = null;
        G.game.rejoin(id, 0, 'Lost connection', 'Your world is saved. Reconnecting…');
        return;
      }
      if (S.rejoinRun !== run || G.world !== world || G.net !== old) { res.net.shutdown(); return; }
      noteBuild(res.build);
      if (wasHost && res.host) {
        // still ours to run: the new connection takes over, and the world goes up as it is now
        G.net = res.net;
        S.saveVersion = Math.max(S.saveVersion || 0, res.host.v || 0);
        saveWorld();
        G.ui.toast('Back online', 3);
        return;
      }
      if (!wasHost && res.snap && res.snap.seed === world.seed) {
        G.net = res.net;
        takeSnapshot(res.snap);
        G.ui.toast('Back online', 3);
        return;
      }
      // (it came out the other way round: in again from the start)
      res.net.shutdown();
      G.net = null;
      G.game.rejoin(id, 0, 'Reconnecting to the world…', 'Your world is saved.');
    };
    setTimeout(attempt, wait);
  },

  // Back into the same online world after the connection dropped or the player running it left
  rejoin(id, wait, msg, sub = '') {
    if (G.worldMeta && G.worldMeta.online && !G.worldMeta.remote) saveWorld();   // keeps a copy in this browser
    const carry = G.player && !G.player.dead ? playerData(G.player) : null;
    const dim = G.dim;
    if (G.net) G.net.shutdown();
    G.net = null;
    teardown();
    G.state = 'title';
    exitLock();
    // keep trying for a few minutes while the server restarts (an update takes about a minute)
    const run = (S.rejoinRun || 0) + 1;
    S.rejoinRun = run;
    const giveUp = (text) => {
      S.rejoinRun = run + 1;
      S.carry = null;
      G.ui.showTitle();
      G.ui.openScreen('mp');
      G.ui.mpStatus(text);
    };
    const cancel = () => giveUp('Stopped reconnecting. Your world is saved; open it again whenever you like.');
    G.ui.showBusy(msg, sub, cancel);
    let tries = 0;
    const attempt = async () => {
      if (S.rejoinRun !== run) return;
      S.carry = carry ? { id, d: carry } : null;
      try { await Game.joinWorld(id, (t) => G.ui.showBusy(t), dim); } catch (err) {
        if (S.rejoinRun !== run) return;
        if (err && err.retry && ++tries < 40) {
          G.ui.showBusy(msg, `Your world is saved. Waiting for the server to come back… (try ${tries + 1})`, cancel);
          setTimeout(attempt, Math.min(1500 + tries * 1000, 8000));
          return;
        }
        giveUp(err && err.message ? err.message : 'Could not get back into the world.');
      }
    };
    setTimeout(attempt, wait);
  },

  // Sent to a guest when they join: everything they need to build the same world
  worldSnapshot(account, name) {
    const w = G.world, p = G.player;
    return {
      k: 'world', host: G.net.spec ? '' : G.net.name, name: G.worldMeta.name, seed: w.seed, mode: G.worldMeta.mode,
      time: G.time, day: G.day || 0, nns: G.nightsNoSleep || 0, weather: weatherState(),
      spawn: w.worldSpawn || p.spawn, edits: packEdits(w), guest: playerRecord(w.guests, account, name),
      legacy: w.legacy ? [...w.legacy] : null, gens: packGens(w), signs: Object.fromEntries(w.signs), cmds: allCmds(), kind: G.worldMeta.kind || undefined, bw: w.flags.bw || undefined, frozen: G.frozen ? 1 : 0, at: G.net.solo ? { ...p.pos } : undefined, keepInv: G.keepInv ? 1 : 0, craters: w.flags.craters || [],
    };
  },

  saveNow() { saveWorld(); },

  // ------------------------------------------------------------ Keep Inventory
  // Set where the world runs, and sent to everyone in it
  setKeepInv(v, fromNet) {
    if (!G.world || (isGuest() && !fromNet)) return false;
    G.keepInv = !!v;
    if (!isGuest()) { if (G.keepInv) G.world.flags.keepInventory = true; else delete G.world.flags.keepInventory; }
    if (G.net && !isGuest()) G.net.send({ k: 'kinv', v: G.keepInv ? 1 : 0 });
    return true;
  },
  // /gamerule keepInventory true|false
  gameruleCommand(args, say) {
    if (!/^keepinventory$/i.test(args[0] || '')) return say('The game rule there is: keepInventory (say /gamerule keepInventory true or false).');
    const v = (args[1] || '').toLowerCase();
    if (!v) return say(`keepInventory is ${G.keepInv ? 'true' : 'false'}.`);
    if (!['true', 'false', 'on', 'off'].includes(v)) return say('Say /gamerule keepInventory true or false.');
    this.setKeepInv(v === 'true' || v === 'on');
    return say(G.keepInv ? 'Keep Inventory is on: nobody loses their things when they die.' : 'Keep Inventory is off: what you carry drops where you die.');
  },

  // ------------------------------------------------------------ /tick
  // Freezes the world (or lets it go again), for everyone in it; set where the world runs
  setFrozen(v, fromNet) {
    if (!G.world || (isGuest() && !fromNet)) return false;
    G.frozen = !!v;
    S.stepLeft = 0;
    if (!isGuest()) { if (G.frozen) G.world.flags.frozen = 1; else delete G.world.flags.frozen; }
    if (G.net && !isGuest()) G.net.send({ k: 'frz', v: G.frozen ? 1 : 0 });
    return true;
  },
  // While frozen, lets it run for a few seconds
  tickStep(secs, fromNet) {
    if (!G.world || (isGuest() && !fromNet) || !G.frozen) return false;
    S.stepLeft = Math.max(0.05, Math.min(60, +secs || 1));
    if (G.net && !isGuest()) G.net.send({ k: 'frz', v: 1, st: S.stepLeft });
    return true;
  },
  tickCommand(args, say) {
    const a = (args[0] || '').toLowerCase();
    if (a === 'freeze' || a === 'stop') { this.setFrozen(true); return say('The world is frozen: nothing moves but the players. /tick unfreeze lets it go again.'); }
    if (a === 'unfreeze' || a === 'resume' || a === 'go' || a === 'play') { this.setFrozen(false); return say('The world is moving again.'); }
    if (a === 'step') {
      if (!G.frozen) return say('/tick step only works while the world is frozen.');
      const n = Math.max(0.05, Math.min(60, parseFloat(args[1]) || 1));
      this.tickStep(n);
      return say(`The world runs for ${n} second${n === 1 ? '' : 's'}.`);
    }
    if (!a) return say(G.frozen ? 'The world is frozen. Say /tick unfreeze to let it go, or /tick step 2 to run it for 2 seconds.' : 'The world is running. Say /tick freeze to stop everything but the players.');
    return say('Say /tick freeze, /tick unfreeze, or /tick step and a number of seconds.');
  },

  // ------------------------------------------------------------ rewinding (rewind.js keeps the points)
  // Which world and dimension the points belong to
  rewindKey() { const m = G.worldMeta; return m ? (m.online ? 'online:' : '') + dimKey(m.online || m.id, G.dim) : ''; },
  // Why this player can't rewind here, if they can't
  rewindBlocked() {
    const m = G.worldMeta;
    if (!m || !G.world) return 'Go into a world first.';
    if (m.remote) return `Only ${G.net && G.net.hostName ? G.net.hostName : 'whoever is running this world'} can rewind it: the rewind points are kept on their device.`;
    if (G.net && !G.net.solo && G.net.players.size > 1 && !(G.account && G.account.admin)) return 'While other players are here, only an admin can rewind this world.';
    return '';
  },
  // Keeps the world as it is now; true once it is kept. (Unless forced, not again within a minute.)
  async rewindPoint(label, force) {
    const m = G.worldMeta;
    if (!m || !G.world || !G.player || m.remote || S.noSave) return false;
    if (G.player.dead || !(G.player.health > 0)) return false;   // (never a point to come back to dead)
    if (!force && Date.now() - (S.rwLast || 0) < 60000) return false;
    S.rwLast = Date.now();
    try {
      const { data, globals } = buildSave();
      const key = this.rewindKey(), t = Date.now();
      // (everyone else in an online world keeps how they are right now, for a rewind to this point)
      if (m.online && G.net) G.net.send({ k: 'rwp', t });
      // (1.11.12: with the player too, so a rewind gives back what you had then, alive)
      if (m.online) await savePoint(key, label, { t, what: 'online', data: JSON.stringify({ ...data, time: globals.time, day: globals.day, nightsNoSleep: globals.nightsNoSleep, worldSpawn: globals.worldSpawn }), me: globals.player });
      else await savePoint(key, label, { t, what: 'world', data: JSON.stringify(data), g: globals });
      return true;
    } catch { return false; }
  },
  // Puts the world back as it was at a rewind point; returns what went wrong, if anything
  rewindTo(point) {
    const m = G.worldMeta, why = this.rewindBlocked();
    if (why) return why;
    if (!point || point.w !== this.rewindKey()) return 'That rewind point is from another world.';
    let data;
    try { data = JSON.parse(point.data); } catch { return 'That rewind point is damaged.'; }
    const when = new Date(point.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    // you go back to how you were then: your items, health and where you stood (points kept before 1.11.12
    // don't have that, so you keep what you have now), and never dead
    const me = alive((m.online ? point.me : point.g && point.g.player) || playerData(G.player));
    if (m.online) {
      // the old world goes to the server, and everyone here comes back in to it as they were then
      if (!G.net) return 'You are not connected to the server.';
      data.guests = G.world.guests || {};
      S.saveVersion = (S.saveVersion || 0) + 1;
      const text = JSON.stringify(data);
      G.net.uploadSave(text, S.saveVersion);
      G.net.sendMe(me);
      store('online.' + dimKey(m.online, G.dim), { v: S.saveVersion, meta: { id: m.online, name: m.name, seed: m.seed, mode: m.mode, created: m.created }, data });
      G.net.send({ k: 'rw', n: G.net.name, at: when, t: point.t });
      S.noSave = true;
      store('rewound', { msg: `The world was rewound to ${when}.`, how: G.spectate ? 'spectate' : 'play' });
      const code = G.net.code;
      G.ui.back(); G.ui.toast('Rewinding the world…', 5);
      setTimeout(() => { if (G.net) G.net.shutdown(); location.href = location.pathname + (code ? '?world=' + code : ''); }, 700);
      return '';
    }
    // singleplayer: the old save goes back in place of this one, and the world is loaded again
    const g = { ...(point.g || {}), player: me, saved: Date.now() };
    data.at = g.saved;
    const ok = store('world.' + dimKey(m.id, G.dim), G.dim === 'overworld' ? { ...data, ...g } : data) && store('world.' + m.id + '@g', g);
    S.noSave = true;
    if (G.net) G.net.close();
    teardown();
    S.noSave = false;
    store('rewound', { msg: `The world was rewound to ${when}.` });
    G.ui.closeAll();
    // (with the save storage full, it goes in the backup storage, and the world loads once it is there)
    if (ok) this.loadWorld(m.id);
    else savePoint(dimKey(m.id, point.w.split('~')[1] || 'overworld') + '#save', 'Saved', { t: g.saved, what: 'world', data: JSON.stringify(data), g }, 2).then(() => this.loadWorld(m.id), () => this.loadWorld(m.id));
    return '';
  },
  // (someone else rewound the online world: everyone comes back in to it)
  rewoundByHost(d) {
    if (!G.net || !isGuest()) return;
    const code = G.net.code;
    S.noSave = true;
    // (how this player was then, kept here when the point was, goes to the server before coming back in; then
    // nothing more is sent from here)
    const list = load('rwme.' + dimKey(code, G.dim), []);
    const then = Array.isArray(list) ? list.filter((x) => x && x.t <= (+d.t || 0) + 1000 && x.rec && x.rec.pos).pop() : null;
    if (then) G.net.sendMe(alive(then.rec));
    else if (G.player && (G.player.dead || !(G.player.health > 0))) G.net.sendMe(alive(playerData(G.player)));
    const net = G.net;
    setTimeout(() => net.shutdown(), 300);
    store('rewound', { msg: `${String(d.n || 'The host').slice(0, 16)} rewound the world to ${String(d.at || 'earlier').slice(0, 12)}.`, how: G.spectate ? 'spectate' : 'play' });
    G.ui.toast(`${String(d.n || 'The host').slice(0, 16)} is rewinding the world. Coming back in…`, 6);
    setTimeout(() => { location.href = location.pathname + (code ? '?world=' + code : ''); }, 2500);
  },
  // (the host kept a rewind point: this guest keeps how they are now with it, the last 30)
  keepMyPoint(t) {
    if (!G.net || !isGuest() || !G.player || G.player.dead || !(G.player.health > 0) || !Number.isFinite(+t)) return;
    const k = 'rwme.' + dimKey(G.net.code, G.dim);
    const list = load(k, []);
    const out = (Array.isArray(list) ? list : []).filter((x) => x && x.t < +t).slice(-29);
    out.push({ t: +t, rec: playerData(G.player) });
    store(k, out);
  },
  // (a warhead's crater: its signs go)
  afterCrater() { S.signsDirty = true; S.rwDirty = true; },

  // Sent back to the title screen (signed in somewhere else)
  leaveOnline(msg) {
    teardown();
    G.state = 'title';
    exitLock();
    G.ui.showTitle();
    G.ui.openScreen('mp');
    G.ui.mpStatus(msg);
  },
};

const DIM_TITLE = { nether: 'Entering the Nether', end: 'Entering the End', sift: 'Entering the Sift', overworld: 'Returning to the Overworld' };
const dimKey = (id, dim) => (dim && dim !== 'overworld' ? `${id}~${dim}` : id);

// Worlds from before the Caves & Ores update keep their old caves and ores wherever anyone had been: every
// chunk that was ever loaded, everything built or dug and the land around it, the world spawn, beds and
// where the players were. The rest of the world gets the new caves, deepslate and ores.
function legacyChunks(data, g, me, dim = 'overworld') {
  const out = new Set((data.spawned || []).filter(Number.isFinite));
  const add = (cx, cz, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) out.add(ckey(cx + dx, cz + dz)); };
  for (const k of Object.keys(data.edits || {})) { const [cx, cz] = k.split(',').map(Number); if (Number.isFinite(cx + cz)) add(cx, cz, 3); }
  for (const k of Object.keys(data.entities || {})) { const n = Number(k); if (Number.isFinite(n)) add(Math.floor(n / 65536) - 32768, (n % 65536) - 32768, 1); }
  const people = [g && g.player, me, ...Object.values(data.guests || {})].filter((q) => q && typeof q === 'object');
  const here = (q) => (q.dim || 'overworld') === dim;
  const spots = dim === 'overworld' ? [g && g.worldSpawn, data.worldSpawn, ...people.map((q) => here(q) && q.pos), ...people.map((q) => q.bed)] : people.map((q) => here(q) && q.pos);
  for (const p of spots) if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) add(Math.floor(p.x) >> 4, Math.floor(p.z) >> 4, 5);
  return out;
}

// Every later update works the same way: a save says which generator version it was last played with
// (gen), and the chunks made by older ones (gens). Opening a save from an older version marks everywhere
// people had been as made by that version, so only land nobody has seen gets what the update adds.
function rememberGens(w, data, g, me) {
  w.gens = new Map();
  for (const [v, list] of Object.entries(data.gens || {})) {
    const n = Number(v);
    if (n >= 2 && n < GEN && Array.isArray(list)) for (const k of list) if (Number.isFinite(k)) w.gens.set(k, n);
  }
  const was = data.gen >= 2 ? data.gen : w.dim === 'overworld' ? 1 : 2;   // (other dimensions' saves had no number before 1.7)
  if (was >= 2 && was < GEN) {
    for (const k of legacyChunks(data, g, me, w.dim)) {
      if (!(w.legacy && w.legacy.has(k)) && !w.gens.has(k)) w.gens.set(k, was);
      if (w.dim !== 'overworld') w.spawned.add(k);   // these dimensions did not keep a list of chunks until now
    }
  }
}

function packGens(w) {
  const out = {};
  for (const [k, v] of w.gens) (out[v] || (out[v] = [])).push(k);
  return out;
}

// The time, the world spawn and the player: from the save storage, or from a copy in the backup storage if newer
async function newestGlobals(id, g) {
  try {
    for (const d of DIMS) {
      const p = (await listPoints(dimKey(id, d) + '#save'))[0];
      if (p && p.g && p.g.saved > ((g && g.saved) || 0)) g = p.g;
    }
  } catch { /* no backup storage here */ }
  return g;
}
// A dimension's save: the one in the save storage, or (when that was full) the newer one kept in the backup
// storage. Resolves { data, globals }.
async function loadDim(id, dim, g) {
  const data = load('world.' + dimKey(id, dim));
  const at = (data && (data.at || data.saved)) || (dim === 'overworld' && g && g.saved) || 0;
  try {
    const pt = await latestPoint(dimKey(id, dim) + '#save');
    if (pt && pt.g && pt.t > at) {
      const d = JSON.parse(pt.data);
      const globals = g && g.saved > pt.g.saved ? g : pt.g;
      return { data: dim === 'overworld' ? { ...d, ...globals } : d, globals };
    }
  } catch { /* no backup storage here */ }
  return { data, globals: g };
}

// ---------------------------------------------------------------- /tpbiome
// An admin goes to the nearest place with the land they name (/tpbiome cherry grove, /tpbiome deep dark):
// the world is searched in widening rings around them, without making any of it, and they are put on the
// ground there (or, for the Deep Dark, on the floor of one of its caves).
const biomeKey = (t) => String(t).toLowerCase().replace(/['_\s-]+/g, '');
export function biomesHere() {
  const out = [];
  if (G.dim === 'overworld') { for (const [id, n] of Object.entries(BIOME_NAMES)) if (n) out.push([+id, n]); out.push(['dark', 'Deep Dark'], ['city', 'Ancient City']); }
  else if (G.dim === 'nether') { for (const id of [20, 21, 22, 23, 24, 40, 41, 42, 43]) out.push([id, DIM_BIOME_NAMES[id]]); }
  else if (G.dim === 'sift') { for (const id of [50, 51, 52]) out.push([id, DIM_BIOME_NAMES[id]]); }
  return out;
}
G.biomesHere = biomesHere;   // (for the chat's hints, ui.js)
let searching = false;
async function tpBiome(text, say) {
  const w = G.world, p = G.player;
  if (!w || !p || w.empty) return say('There are no lands to go to here.');
  const list = biomesHere();
  if (!list.length) return say('There is only one kind of land here.');
  const want = biomeKey(text);
  const pick = want && (list.find(([, n]) => biomeKey(n) === want) || list.find(([, n]) => biomeKey(n).startsWith(want)) || list.find(([, n]) => biomeKey(n).includes(want)));
  if (!pick) return say(`Say /tpbiome and one of: ${list.map(([, n]) => n).join(', ')}.`);
  if (searching) return say('Still looking...');
  const [id, name] = pick;
  // an Ancient City: in front of the great frame at its heart
  if (id === 'city') {
    const c = [...structuresNear(w, p.pos.x, p.pos.z, 3000, 'great_city'), ...structuresNear(w, p.pos.x, p.pos.z, 3000, 'ancient_city')].sort((a, b) => a.dist - b.dist)[0];
    if (!c || !c.plan.city) return say('There is no Ancient City within 3000 blocks (they are only in land nobody had explored before 1.13).');
    const great = c.type === 'great_city';
    Game.teleport(c.x, c.plan.city.y + (great ? 1 : 0), c.z - (great ? 14 : 8));
    p.yaw = Math.PI; p.pitch = 0.05;   // (facing the frame)
    return say(`Teleported to the nearest Ancient City, ${Math.round(c.dist)} blocks away (${c.x}, ${c.z}). The way to the Sift is in front of you.`);
  }
  const x0 = Math.floor(p.pos.x), z0 = Math.floor(p.pos.z);
  const here = (x, z) => (id === 'dark' ? deepDark(w, x, z) >= 0.8 : w.column(x, z).biome === id);
  searching = true;
  say(`Looking for the nearest ${name}...`);
  let found = null;
  try {
    // (rings 24 blocks apart, out to 8000 blocks; now and then the game gets a moment to draw)
    for (let r = 0, n = 0; r <= 8000 && !found; r += 24) {
      const steps = Math.max(1, Math.round(2 * Math.PI * r / 24));
      const a0 = Math.random() * 6.283;
      for (let k = 0; k < steps; k++) {
        const a = a0 + k / steps * 6.283, x = Math.round(x0 + Math.cos(a) * r), z = Math.round(z0 + Math.sin(a) * r);
        if (r === 0 && here(x, z)) continue;   // (already standing in it: look for the next one)
        if (here(x, z)) { found = { x, z, d: r }; break; }
        if (++n % 1500 === 0) await new Promise((res) => setTimeout(res, 0));
      }
    }
  } finally { searching = false; }
  if (!found || G.world !== w) return found ? undefined : say(`There is no ${name} within 8000 blocks.`);
  let y = null;
  if (id === 'dark' || G.dim === 'nether') {
    // a floor to stand on, from a copy of that land made just for looking (whatever was built there is not in it)
    const look = new World(w.seed, w.dim);
    look.gens = w.gens; look.legacy = w.legacy;
    const ch = look.generate(found.x >> 4, found.z >> 4);
    const at = (lx, yy, lz) => ch.blocks[(yy << 8) | (lz << 4) | lx];
    const solid = (b) => b && b !== B.lava && b !== B.water && BLOCKS[b].solid;
    const lo = id === 'dark' ? DARK_BOTTOM : 32, hi = id === 'dark' ? DARK_TOP : 110;
    // (and, where that part of the world is loaded, nothing in the way there now: not a portal someone opened)
    const clear = (x, yy, z) => !w.getChunk(x >> 4, z >> 4) || (!w.getBlock(x, yy, z) && !w.getBlock(x, yy + 1, z));
    for (let t = 0; t < 256 && y == null; t++) {
      const lx = ((found.x & 15) + t) & 15, lz = ((found.z & 15) + (t >> 4)) & 15;
      const wx = (found.x & ~15) + lx, wz = (found.z & ~15) + lz;
      for (let yy = lo; yy <= hi; yy++) if (solid(at(lx, yy - 1, lz)) && !at(lx, yy, lz) && !at(lx, yy + 1, lz) && clear(wx, yy, wz)) { y = yy; found.x = wx; found.z = wz; break; }
    }
    if (y == null) return say(`Found the ${name} at ${found.x}, ${found.z}, but nowhere to stand there.`);
  }
  Game.teleport(found.x, y, found.z);
  say(`Teleported to the nearest ${name}, ${found.d} blocks away (${found.x}, ${y == null ? '' : y + ', '}${found.z}).`);
}

// Time of day and the player (singleplayer), kept apart from each dimension's blocks
function loadGlobals(id) { return load('world.' + id + '@g') || load('world.' + id); }

// The server says which version of the game it runs. If that changed since this page loaded, the game
// was updated while it was open: worlds are saved, but reloading gets the new version.
function noteBuild(b) {
  if (!b) return;
  if (!S.build) S.build = b;
  else if (S.build !== b) S.outdated = true;
}

// Ask the browser to keep this site's saves even when it is short of space (where browsers allow it)
function keepSaves() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch { /* not supported */ }
}

// Where you come back to life: your bed, or the world spawn (always in the overworld)
function respawnPoint(p) {
  const b = p.bedSpawn;
  return b ? { x: b.x + 0.5, y: b.y + 1, z: b.z + 0.5 } : { ...p.spawn };
}

// After a dimension loads: come out of a portal (found or built), onto the End platform, or through a gateway
function arrive(a) {
  const w = G.world, p = G.player;
  const set = (x, y, z, id, m = 0) => w.setBlock(x, y, z, id, m);
  if (a.type === 'portal') {
    // (through the Sift's doorways: they come out at one of their own, in a frame of reinforced deepslate)
    const sift = a.kind === 'sift';
    const found = findNearbyPortal(w, a.x, a.y, a.z, G.dim === 'nether' ? 16 : 32, sift ? B.sift_portal : B.nether_portal);
    const spot = found ? { x: found.x + 0.5, y: found.y, z: found.z + 0.5 } : sift ? buildPortal(w, a.x, G.dim === 'sift' ? Math.max(a.y, w.column(a.x, a.z).h + 1) : a.y, a.z, set, B.reinforced_deepslate, B.sift_portal) : buildPortal(w, a.x, a.y, a.z, set);
    p.pos = { ...spot };
    p.portalCooldown = true;
  } else if (a.type === 'end') {
    const { x, y, z } = END_SPAWN;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      set(x + dx, y - 1, z + dz, B.obsidian);
      for (let k = 0; k <= 2; k++) set(x + dx, y + k, z + dz, 0);
    }
    p.pos = { x: x + 0.5, y, z: z + 0.5 };
    p.yaw = Math.PI / 2;
  } else if (a.type === 'gateway') {
    if (!w.isSolid(a.x, a.y - 1, a.z)) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) set(a.x + dx, a.y - 1, a.z + dz, B.end_stone);
    // a way back from the outer islands
    if (a.outward && w.getBlock(a.x + 3, a.y + 1, a.z) !== B.end_gateway) {
      set(a.x + 3, a.y, a.z, B.bedrock); set(a.x + 3, a.y + 1, a.z, B.end_gateway); set(a.x + 3, a.y + 2, a.z, B.bedrock);
    }
    p.pos = { x: a.x + 0.5, y: a.y, z: a.z + 0.5 };
  } else return;
  p.vel = { x: 0, y: 0, z: 0 };
  p.fallDist = 0;
}

const authHeader = (a) => (a && a.token ? { authorization: 'Bearer ' + a.token } : {});

// The player's character is kept with their account. A change made here is sent a moment later (so that
// trying on ten hats is one message); if it cannot be, it stays marked and goes the next time.
let lookTimer = 0;
function pushLook() {
  clearTimeout(lookTimer);
  if (!G.account || !serverURL()) return;
  lookTimer = setTimeout(async () => {
    const a = G.account, sent = accountLook();
    if (!a) return;
    try {
      const r = await fetch('/api/look', { method: 'POST', headers: { 'content-type': 'application/json', ...authHeader(a) }, body: JSON.stringify(sent) });
      if (r.ok && accountLook().code === sent.code) lookSaved();
    } catch { /* offline */ }
  }, 900);
}
skinSync.changed = pushLook;
// (the account as the server has just described it: its look is taken on, or ours sent up)
function syncLook(acc) {
  if (!G.account || !acc || !acc.id) return;
  if (adoptAccountLook(acc.id, acc.look)) pushLook();
  if (G.ui && G.state === 'title') { G.ui.drawAvatar(); if (G.screen === 'skins') G.ui.buildSkins(); }
}

// A player's saved inventory in an online world, by account. Worlds from before accounts saved it by
// name: the account with that username (usernames are unique) takes it over the first time.
function playerRecord(guests, account, name) {
  if (!guests || !account) return null;
  if (guests[account]) return guests[account];
  const old = Object.keys(guests).find((k) => !k.startsWith('u_') && k.toLowerCase() === String(name).toLowerCase());
  if (!old) return null;
  guests[account] = guests[old];
  delete guests[old];
  return guests[account];
}

function makeSeed(seedText) {
  if (!seedText) return (Math.random() * 4294967296) >>> 0;
  if (/^-?\d+$/.test(seedText)) return Number(BigInt.asUintN(32, BigInt(seedText)));
  return hashString(seedText);
}

// Each chunk's changed blocks, as runs (1.12): a string of "gap+length:value" in base 36, where the gap is from
// the end of the run before, the length is left out when it is 1 and the value when it is 0 (air). Blocks next
// to each other are next to each other in the chunk's order, so a crater or a dug-out room is a few runs, not
// one entry a block (a nuke went from about a megabyte of save to a few dozen kilobytes). Saves from before
// 1.12 hold [index, value, index, value…] arrays, still read by unpackEdits.
function packChunkEdits(m) {
  const keys = [...m.keys()].sort((a, b) => a - b);
  const out = [];
  let end = 0;
  for (let j = 0; j < keys.length;) {
    const start = keys[j], v = m.get(start);
    let n = 1;
    while (j + n < keys.length && keys[j + n] === start + n && m.get(keys[j + n]) === v) n++;
    out.push((start - end).toString(36) + (n > 1 ? '+' + n.toString(36) : '') + (v ? ':' + v.toString(36) : ''));
    end = start + n;
    j += n;
  }
  return out.join(',');
}
function unpackChunkEdits(text, m) {
  let end = 0;
  for (const tok of text.split(',')) {
    if (!tok) continue;
    const c = tok.indexOf(':'), body = c < 0 ? tok : tok.slice(0, c), v = c < 0 ? 0 : parseInt(tok.slice(c + 1), 36);
    const p = body.indexOf('+'), gap = parseInt(p < 0 ? body : body.slice(0, p), 36), n = p < 0 ? 1 : parseInt(body.slice(p + 1), 36);
    if (!(gap >= 0) || !(n >= 1) || !(v >= 0)) return;
    const start = end + gap;
    for (let i = 0; i < n && start + i < CS * CS * CH; i++) m.set(start + i, v);
    end = start + n;
  }
}
function packEdits(w) {
  const edits = {};
  // (a chunk that has not changed since it was last packed, or since it was loaded, is not packed again: saving
  // costs what has changed, not the whole world, every time)
  for (const [k, m] of w.edits) {
    if (!m.size) continue;
    const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
    let text = w.packed.get(k);
    if (text === undefined) { text = packChunkEdits(m); w.packed.set(k, text); }
    edits[cx + ',' + cz] = text;
  }
  return edits;
}

function unpackEdits(w, edits) {
  for (const [k, arr] of Object.entries(edits || {})) {
    const [cx, cz] = k.split(',').map(Number);
    if (!Number.isFinite(cx + cz)) continue;
    const m = new Map();
    if (typeof arr === 'string') { unpackChunkEdits(arr, m); w.packed.set(ckey(cx, cz), arr); }
    else if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) m.set(arr[i], arr[i + 1]);
    w.edits.set(ckey(cx, cz), m);
  }
}

function playerData(p) {
  return {
    pos: { ...p.pos }, yaw: p.yaw, pitch: p.pitch, health: p.health, food: p.food, saturation: p.saturation,
    inv: packSlots(p.inv.slots), selected: p.inv.selected, spawn: p.spawn, flying: p.flying,
    armor: packSlots(p.armor), off: packSlots(p.off)[0], bed: p.bedSpawn, dim: G.dim || 'overworld',
    // experience (level, points toward the next), what the enchanting table offers, and achievements
    xl: p.xpLevel, xp: p.xp, es: p.enchSeed, adv: [...p.adv], advp: p.advData,
  };
}

// A player's record, never dead (a rewind brings you back alive)
function alive(rec) {
  if (!rec || typeof rec !== 'object') return rec;
  return rec.health > 0 ? rec : { ...rec, health: 20, food: Math.max(rec.food || 0, 20), saturation: Math.max(rec.saturation || 0, 5) };
}

function applyPlayerData(p, d) {
  Object.assign(p.pos, d.pos);
  p.yaw = d.yaw || 0; p.pitch = d.pitch || 0;
  p.health = d.health ?? 20; p.food = d.food ?? 20; p.saturation = d.saturation ?? 5;
  p.inv.slots = unpackSlots(d.inv, 36);
  p.inv.selected = d.selected || 0;
  p.spawn = d.spawn || { ...p.pos };
  p.flying = !!d.flying && p.creative;
  p.armor = unpackSlots(d.armor, 4);
  p.off[0] = unpackSlots([d.off || 0], 1)[0];
  p.bedSpawn = d.bed || null;
  p.xpLevel = Math.max(0, d.xl | 0); p.xp = Math.max(0, +d.xp || 0);
  if (Number.isFinite(d.es)) p.enchSeed = d.es >>> 0;
  p.adv = new Set(Array.isArray(d.adv) ? d.adv.filter((k) => typeof k === 'string') : []);
  p.advData = d.advp && typeof d.advp === 'object' ? d.advp : {};
  if (p.health <= 0) { p.health = 20; p.pos = { ...p.spawn }; }
}

// A guest back in after a reconnect, without leaving: the host's blocks as they are now replace this copy's (the chunks
// that differ are made again from them), and what lives in the world is sent afresh by the host
function takeSnapshot(snap) {
  const w = G.world;
  const fresh = new World(snap.seed, G.dim);
  unpackEdits(fresh, snap.edits);
  const keys = new Set([...w.edits.keys(), ...fresh.edits.keys()]);
  for (const k of keys) {
    const a = w.edits.get(k), b = fresh.edits.get(k);
    let same = !!a === !!b && (!a || a.size === b.size);
    if (same && a) for (const [i, v] of a) if (b.get(i) !== v) { same = false; break; }
    if (same) continue;
    if (b) w.edits.set(k, b); else w.edits.delete(k);
    w.packed.delete(k);
    const c = w.chunks.get(k);
    if (c) { disposeChunkMeshes(c); w.chunks.delete(k); }   // (made again from the host's blocks, next frame)
  }
  if (snap.signs && typeof snap.signs === 'object') { w.signs = new Map(Object.entries(snap.signs).map(([k, v]) => [k, cleanSign(v)])); S.signsDirty = true; }
  takeAllCmds(w, snap.cmds);
  G.frozen = !!snap.frozen; G.keepInv = !!snap.keepInv;
  if (snap.bw && typeof snap.bw === 'object') w.flags.bw = snap.bw;
  if (Array.isArray(snap.craters)) w.flags.craters = snap.craters.slice(0, 200).map((K) => ({ ...K, left: Array.isArray(K.left) ? [...K.left] : [] }));
  G.time = snap.time ?? G.time; G.day = snap.day || 0;
  resetWeather(snap.weather);
  // (the creatures and items the old connection knew go: the host sends them all again)
  if (G.player.riding && G.player.riding.proxy) G.player.dismount();
  for (const m of G.entities.mobs) if (m.proxy) m.removed = true;
  for (const it of G.entities.items) if (it.proxy) it.removed = true;
}

// A guest's copy of the world the host is running
function startRemoteWorld(snap, onlineId, dim = 'overworld', me = null, watching = null) {
  initAudio();
  teardown();
  G.worldMeta = { id: null, remote: true, online: onlineId, watching, kind: snap.kind === 'bedwars' ? 'bedwars' : undefined, dim, name: snap.name, seed: snap.seed, mode: snap.mode === 'creative' ? 'creative' : 'survival' };
  G.dim = dim;
  const w = new World(snap.seed, dim);
  if (Array.isArray(snap.legacy) && snap.legacy.length) w.legacy = new Set(snap.legacy);   // the host's old-cave chunks
  for (const [v, list] of Object.entries(snap.gens || {})) if (Array.isArray(list)) for (const k of list) w.gens.set(k, Number(v));   // and chunks from other older versions
  if (snap.signs && typeof snap.signs === 'object') w.signs = new Map(Object.entries(snap.signs).map(([k, v]) => [k, cleanSign(v)]));
  S.signsDirty = true;
  takeAllCmds(w, snap.cmds);
  if (snap.kind === 'bedwars') { w.empty = true; if (snap.bw && typeof snap.bw === 'object') w.flags.bw = snap.bw; }
  G.frozen = !!snap.frozen;
  G.keepInv = !!snap.keepInv;
  if (Array.isArray(snap.craters)) w.flags.craters = snap.craters.slice(0, 200).map((K) => ({ ...K, left: Array.isArray(K.left) ? [...K.left] : [] }));   // (craters still to be carved in land nobody has been to since)
  w.onChange = onBlockChange;
  w.onGenerate = carveWaiting;
  w.villagerTrades = new Map();
  w.deadMobs = new Set();
  w.guests = {};
  unpackEdits(w, snap.edits);
  G.world = w;
  const p = new Player();
  p.mode = G.worldMeta.mode;
  if (S.modeFor && S.modeFor.world === (G.worldMeta.online || G.worldMeta.id)) { p.mode = S.modeFor.mode === 'survival' ? 'survival' : 'creative'; p.spectator = S.modeFor.mode === 'spectator'; if (p.spectator) p.flying = true; } else S.modeFor = null;
  // spectating: unseen, unharmed, flying, and touching nothing (their items stay as they were)
  if (watching || (G.net && G.net.spec && G.worldMeta.online)) { p.mode = 'creative'; p.spectator = true; p.flying = true; }
  G.player = p;
  if (!G.entities) G.entities = new Entities();
  G.clock = 0;
  G.time = snap.time ?? 0.03;
  G.day = snap.day || 0;
  resetWeather(snap.weather);
  G.nightsNoSleep = snap.nns || 0;
  w.worldSpawn = snap.spawn || null;
  const pd = me || snap.guest;
  if (watching && snap.at) { p.pos = { x: snap.at.x, y: snap.at.y + 3, z: snap.at.z + 4 }; p.spawn = { ...p.pos }; p.yaw = 0; p.pitch = -0.3; }
  else if (pd) applyPlayerData(p, pd);
  else {
    const sp = snap.spawn || { x: 0, y: 80, z: 0 };
    p.pos = { x: sp.x + (Math.random() - 0.5) * 3, y: sp.y, z: sp.z + (Math.random() - 0.5) * 3 };
    p.spawn = { ...sp };
    p.yaw = Math.PI * 0.75;
  }
  takeCarry(p, onlineId);
  buildOffsets();
  G.state = 'loading';
  G.ui.showLoading(0);
}

// After reconnecting, a player keeps exactly what they had a moment ago
function takeCarry(p, onlineId) {
  const c = S.carry;
  S.carry = null;
  if (c && onlineId && c.id === onlineId) applyPlayerData(p, c.d);
}

// ---------------------------------------------------------------- worlds
function teardown() {
  stopPanorama();
  clearSignMeshes();
  if (G.world) for (const c of G.world.chunks.values()) disposeChunkMeshes(c);
  if (G.entities) G.entities.clear();
  if (G.player && G.player.body) G.player.body.dispose();
  clearLeads();
  clearBeacons();
  G.world = null;
  S.urgent.clear();
  S.updates.length = 0;
  S.water.clear();
  S.saplings.clear();
  S.frost.clear();
  S.plates.clear(); S.plateDoors.clear();
  G.sleeping = null;
  G.frozen = false; S.stepLeft = 0; G.keepInv = false;
  clearWarheads();
  S.rwLast = 0; S.rwTimer = 0; S.rwDirty = false;
}

function startWorld(meta, data, opts = {}) {
  initAudio();
  teardown();
  const dim = meta.dim || 'overworld';
  G.worldMeta = meta;
  G.dim = dim;
  const w = new World(meta.seed, dim);
  w.onChange = onBlockChange;
  w.onGenerate = carveWaiting;
  w.villagerTrades = new Map(Object.entries((data && data.villagers) || {}));
  w.deadMobs = new Set((data && data.deadMobs) || []);
  // (village golems due back: key -> seconds of play still to wait)
  w.golemDue = new Map(Object.entries((data && data.golems) || {}).filter(([, t]) => Number.isFinite(t)).map(([k, t]) => [k, Math.max(0, t)]));
  w.guests = (data && data.guests) || {};
  w.stored = new Map(Object.entries((data && data.entities) || {}).map(([k, v]) => [Number(k), v]));
  w.spawned = new Set((data && data.spawned) || []);
  w.flags = (data && data.flags) || {};
  // Bed Wars: nothing but sky, and (in a new world) the islands, before any land is made (bedwars.js)
  if (meta.kind === 'bedwars') {
    w.empty = true;
    if (!w.flags.bw) w.flags.bw = { phase: 'lobby', round: 0, team: {}, teams: [], out: [] };
    if (!data) buildMap(w, true);
  }
  G.frozen = !!w.flags.frozen;   // (/tick freeze lasts until /tick unfreeze, even through a save)
  // Keep Inventory: chosen when the world was made (a new world has no data yet), or later in the Game Menu
  if (!data && Game.newKeepInv) w.flags.keepInventory = true;
  Game.newKeepInv = false;
  G.keepInv = !!w.flags.keepInventory;
  w.signs = new Map(Object.entries((data && data.signs) || {}).map(([k, v]) => [k, cleanSign(v)]));
  S.signsDirty = true;
  if (dim === 'overworld' && data) {
    w.legacy = data.gen >= 2 ? (data.legacy && data.legacy.length ? new Set(data.legacy) : null)
      : legacyChunks(data, opts.globals || data, opts.me || opts.player);
  }
  if (data) rememberGens(w, data, opts.globals || data, opts.me || opts.player);
  G.world = w;
  const p = new Player();
  p.mode = meta.mode;
  if (S.modeFor && S.modeFor.world === (G.worldMeta.online || G.worldMeta.id)) { p.mode = S.modeFor.mode === 'survival' ? 'survival' : 'creative'; p.spectator = S.modeFor.mode === 'spectator'; if (p.spectator) p.flying = true; } else S.modeFor = null;
  // spectating: unseen, unharmed, flying, and touching nothing (their items stay as they were)
  if (G.net && G.net.spec && G.worldMeta.online) { p.mode = 'creative'; p.spectator = true; p.flying = true; }
  G.player = p;
  if (!G.entities) G.entities = new Entities();
  G.clock = 0;
  const g = opts.globals || data;   // time of day, the world spawn and (singleplayer) the player
  if (data) {
    unpackEdits(w, data.edits);
    // (frosted ice that never got to melt, because the game was closed, is water again)
    for (const [k, m] of w.edits) for (const [i, v] of m) if (vId(v) === B.frosted_ice) { m.set(i, B.water); w.packed.delete(k); }
    for (const c of data.containers || []) {
      const [x, y, z] = c.k.split(',').map(Number);
      const n = c.type === 'chest' ? 27 : 3;
      w.containers.set(c.k, { type: c.type, slots: unpackSlots(c.slots, n), burn: c.burn || 0, burnMax: c.burnMax || 0, cook: c.cook || 0, xp: +c.xp || 0, x, y, z });
    }
    for (const k of data.saplings || []) S.saplings.set(k, 30 + Math.random() * 120);
  }
  if (g) {
    G.day = g.day || 0;
    G.nightsNoSleep = g.nightsNoSleep || 0;
    G.time = g.time ?? 0.03;
    resetWeather(g.weather);
  } else {
    G.time = 0.03;
    G.day = 0;
    G.nightsNoSleep = 0;
    resetWeather(null);
  }
  // where new players appear (always somewhere in the overworld)
  let sp = g && (g.worldSpawn || (g.player && g.player.spawn));
  if (!sp && meta.kind === 'bedwars') sp = { x: 0.5, y: BW_Y + 1, z: 0.5 };
  if (!sp && dim === 'overworld') { const f = w.findSpawn(); sp = { x: f.x, y: f.h + 1, z: f.z }; }
  w.worldSpawn = sp || null;
  // in an online world everyone's inventory is kept under their account
  const pd = opts.player || (meta.online ? opts.me || playerRecord(w.guests, meta.me, meta.meName) : g && g.player);
  if (pd) applyPlayerData(p, pd);
  else {
    p.pos = { ...sp };
    p.spawn = { ...sp };
    p.yaw = Math.PI * 0.75;
    if (p.creative) {
      ['grass', 'dirt', 'stone', 'cobblestone', 'oak_planks', 'oak_log', 'glass', 'torch', 'bricks'].forEach((k, i) => { p.inv.slots[i] = stack(B[k], 64); });
    }
  }
  takeCarry(p, meta.online);
  if (opts.arrival) S.arrival = opts.arrival;
  buildOffsets();
  G.state = 'loading';
  G.ui.showLoading(0);
}

// What is saved of this dimension (data) and, apart, the time and the player (globals)
function buildSave(playerOverride) {
  const w = G.world, p = G.player;
  G.entities.saveVillagers();
  const edits = packEdits(w);
  const containers = [];
  for (const [k, c] of w.containers) containers.push({ k, type: c.type, slots: packSlots(c.slots), burn: c.burn, burnMax: c.burnMax, cook: c.cook, ...(c.xp ? { xp: Math.round(c.xp * 100) / 100 } : {}) });
  // this dimension's blocks and creatures
  const data = {
    v: 2,
    at: Date.now(),   // (when: to tell it from a copy kept in the backup storage)
    dim: G.dim,
    guests: w.guests || {},
    entities: G.entities.savedEntities(),
    spawned: [...w.spawned],
    villagers: Object.fromEntries(w.villagerTrades),
    deadMobs: [...w.deadMobs],
    golems: Object.fromEntries([...(w.golemDue || [])].map(([k, t]) => [k, Math.round(t)])),
    flags: w.flags || {},
    edits, containers, saplings: [...S.saplings.keys()],
    signs: Object.fromEntries(w.signs),
    // made by the Caves & Ores generator, except these chunks (older worlds' places people had been)
    // and by the current generator, except the chunks first seen with an older one
    gen: GEN, legacy: w.legacy ? [...w.legacy] : [], gens: packGens(w),
  };
  // the time of day, the world spawn, and the player
  const globals = {
    time: G.time, day: G.day || 0, nightsNoSleep: G.nightsNoSleep || 0, weather: weatherState(),
    worldSpawn: w.worldSpawn, player: playerOverride || playerData(p), saved: Date.now(),
  };
  return { data, globals };
}

function saveWorld(playerOverride) {
  if (!G.worldMeta || !G.world || !G.player || S.noSave) return;
  // a guest's world belongs to the host, who keeps their inventory too
  if (G.worldMeta.remote) { if (G.net) G.net.saveGuest(); return; }
  const { data, globals } = buildSave(playerOverride);
  const meta = G.worldMeta;
  if (meta.online) {
    // the server keeps online worlds (and each player's own record); this browser keeps a spare copy
    const room = { ...data, time: globals.time, day: globals.day, nightsNoSleep: globals.nightsNoSleep, worldSpawn: globals.worldSpawn };
    S.saveVersion = (S.saveVersion || 0) + 1;
    if (G.net) { G.net.uploadSave(JSON.stringify(room), S.saveVersion); G.net.sendMe(globals.player); }
    store('online.' + dimKey(meta.online, G.dim), { v: S.saveVersion, meta: { id: meta.online, name: meta.name, seed: meta.seed, mode: meta.mode, created: meta.created }, data: room });
    return;
  }
  // singleplayer: each dimension has its own save; the overworld's also holds the globals (older saves read it)
  const ok = store('world.' + dimKey(meta.id, G.dim), G.dim === 'overworld' ? { ...data, ...globals } : data) && store('world.' + meta.id + '@g', globals);
  const list = Game.listWorlds();
  const m = list.find((x) => x.id === G.worldMeta.id);
  if (m) { m.lastPlayed = Date.now(); store('worlds', list); }
  if (!ok) {
    // This browser's save storage is full (it holds only a few megabytes for every world together). Nothing is
    // lost: the world is kept in its other, much bigger storage instead (where the rewind points are), and
    // loadWorld takes it from there when it is newer than the save that would not fit.
    const key = dimKey(meta.id, G.dim) + '#save';
    savePoint(key, 'Saved', { t: globals.saved, what: 'world', data: JSON.stringify(data), g: globals }, 2)
      .then(() => { S.backupOk = Date.now(); }, () => G.ui.toast('Could not save this world: browser storage is full or blocked. Delete a world you don\'t need to make room.', 8));
    if (!S.toldFull || Date.now() - S.toldFull > 300000) { S.toldFull = Date.now(); G.ui.toast('This browser\'s save space is full, so your world is being saved in its backup storage instead. Deleting worlds you don\'t need makes room.', 8); }
  }
}

// ---------------------------------------------------------------- loop
// Each frame is drawn when the screen is ready for one. With Frame Rate set to Unlimited (in a world,
// and while the page is in view) frames are drawn as fast as the device can make them instead: the screen
// shows no more of them than before, but the fps figure says what the device can really do.
let last = performance.now();
const asap = new MessageChannel();
asap.port1.onmessage = () => loop(performance.now());
function loop(now) {
  const free = G.settings.fpsLimit === 'unlimited' && G.state === 'playing' && !document.hidden;
  if (free) asap.port2.postMessage(0); else requestAnimationFrame(loop);
  // (never more than 250 a second, or the steps get too small to count)
  if (free && now - last < 4) return;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  frame(dt);
}

// One game frame; also callable directly (G.step) to drive the game without animation frames
function frame(dt) {
  // the title screen and its menus: the turning picture of the latest update behind them
  if (G.state === 'title') { panoramaFrame(dt); return; }
  if (G.state === 'loading') {
    updateChunks(40);
    if (G.net) G.net.update(dt);
    const prog = spawnAreaProgress();
    G.ui.showLoading(prog);
    if (prog >= 1) {
      G.state = 'playing';
      G.ui.startPlaying();
      G.ui.invChanged();
      if (!G.touchMode) requestLock();
      if (S.arrival) { const a = S.arrival; S.arrival = null; arrive(a); if (a.from) G.adv.entered(G.dim, a.from); if (a.type === 'gateway') G.adv.did('gateway'); }
      // (back from a rewind: out of any blocks that came back where you stand, and the first rewind point)
      const rw = load('rewound');
      if (rw) { remove('rewound'); G.player.unstick(); G.ui.toast(rw.msg || 'The world was rewound.', 6); }
      S.rwTimer = 0;
      if (!isGuest()) setTimeout(() => { if (G.state === 'playing') Game.rewindPoint('When you came in', true); }, 4000);
      // an online world is on the server from the moment someone is in it
      if (G.worldMeta && G.worldMeta.online && !G.worldMeta.remote) saveWorld();
      if (S.outdated && !S.toldOutdated) {
        S.toldOutdated = true;
        G.ui.toast('Blockcraft was updated! Your world is saved. Reload the page to get the new version.');
        G.ui.toastTimer = 8;
      }
    }
    return;
  }
  if (G.state !== 'playing') return;
  G.clock += dt;
  pollInput(dt);
  // the world keeps going for everyone else while one player has the menu open
  tickWatch(dt);
  tickBedwars(dt);
  const paused = (G.screen === 'pause' || G.screen === 'options') && (!G.net || (G.net.solo && G.net.role === 'host'));
  const host = !isGuest();
  // /tick freeze: the world stands still (the time, creatures, items, missiles, water, fire, smoke) while the
  // players go on moving and building; /tick step lets it run a few seconds
  if (S.stepLeft > 0) S.stepLeft -= dt;
  const frozen = !!G.frozen && !(S.stepLeft > 0);
  G.frozenNow = frozen;
  if (!paused) {
    const before = G.time;
    if (!frozen) G.time += dt / dayLength();
    if (G.time >= 1) {
      G.time -= 1;
      G.day = (G.day || 0) + 1;
      G.nightsNoSleep = (G.nightsNoSleep || 0) + 1;
    }
    if (G.sleeping) {
      // Sleep: the screen fades out, then the night is skipped. In multiplayer everyone has to be in bed.
      const s = G.sleeping;
      s.t += dt;
      const everyone = !G.net || G.net.allAsleep();
      G.ui.sleepOverlay(Math.min(everyone ? 1 : 0.6, s.t / 2));
      G.player.pos.x = s.x; G.player.pos.y = s.y; G.player.pos.z = s.z;
      if (G.net && !everyone && s.t > 1.5 && !s.told) { s.told = true; G.ui.toast('Waiting for everyone to sleep · jump to get up'); }
      if (G.net && input.jumpPressed && s.t > 0.5) Game.wakeUp();
      else if (everyone && host && s.t >= 2.6) {
        // (a storm slept through in the daytime is simply over; a night's sleep brings a fair morning)
        const night = isNight();
        if (night) { if (before > 0.5) G.day = (G.day || 0) + 1; G.time = 0.0; }
        if (weatherKind() !== 'clear') setWeather('clear');
        G.nightsNoSleep = 0;
        Game.wakeUp();
        G.ui.toast(night ? 'Good morning' : 'The storm has passed');
        if (G.net) { G.net.send({ k: 't', t: G.time, d: G.day, n: 0, w: weatherKind() }); G.net.send({ k: 'wake' }); }
      }
      input.moveX = input.moveZ = 0; input.jump = false;
    }
    G.player.update(dt, input);
    G.entities.update(dt);
    tickWarheads(frozen ? 0 : dt);
    if (!frozen) leafFall(dt);
    if (host) {
      if (!frozen) {
        processUpdates();
        processWater();
        tickFurnaces(dt);
        tickSaplings();
        tickCrops();
      }
      tickCmds(dt);   // (command blocks still work, so one can unfreeze it)
    }
    if (!frozen) {
      tickFires(host);
      tickFrost();
    }
    tickBeacons(dt);
    tickDeepDark(frozen ? 0 : dt);
    tickPlates();
    G.adv.tick(dt);
    updateSigns(dt);
  }
  if (G.net) {
    G.net.update(dt);
    if (host) simulateAroundGuests(4);
  }
  // (more time a frame for building land while a fast plane is getting ahead of it)
  // (more time a frame for the land while a plane outruns it: the faster, the more)
  const flyS = G.player.riding && G.player.riding.def.plane ? Math.hypot(G.player.vel.x, G.player.vel.z) : 0;
  updateChunks(paused ? 14 : flyS > 100 ? (isTouchDevice ? 13 : 16) : flyS > 60 ? 12 : 7);
  G.player.updateCamera(dt);
  tickWeather(paused || frozen ? 0 : dt, host);
  // Shadows are the dearest thing drawn. Where the game cannot keep up with them (an old tablet), they
  // are turned down a step at a time, unless the player has set them by hand.
  // (Realistic graphics on a machine that cannot keep up with them go back to Max, and say so)
  const tooMuch = R.gfx.real;
  if (!paused && G.clock > 15 && document.visibilityState === 'visible' && (tooMuch || (R.gfx.shadows !== 'off' && !G.settings.shadowsPicked && R.shared.uShadowOn.value))) {
    // (by the clock on the wall: the game's own steps never count for less than a twentieth of a second)
    const now = performance.now();
    if (!S.perfAt || now - S.perfLast > 1000) { S.perfAt = now; S.perfN = 0; }
    S.perfLast = now; S.perfN++;
    if (now - S.perfAt >= 8000) {
      S.slow = S.perfN / ((now - S.perfAt) / 1000) < 18 ? (S.slow || 0) + 1 : 0;
      S.perfAt = 0;
      if (S.slow >= 2 && tooMuch) {
        S.slow = 0;
        G.settings.lighting = 'max';
        applyGraphics();
        saveSettings();
        G.ui.syncOptions();
        G.ui.toast('Realistic graphics were too much for this computer, so Lighting was set back to Max. You can change it in Options.', 9);
      } else if (S.slow >= 2) {
        const steps = ['off', 'low', 'medium', 'high', 'max'];
        G.settings.shadowQ = steps[Math.max(0, steps.indexOf(R.gfx.shadows) - 1)];
        S.slow = 0;
        applyGraphics();
        saveSettings();
        G.ui.syncOptions();
        G.ui.toast(G.settings.shadowQ === 'off' ? 'Shadows were turned off to keep the game smooth. You can turn them back on in Options.' : 'Shadows were turned down to keep the game smooth. You can change them in Options.', 8);
      }
    }
  }
  tickSift(dt);
  updateSky(G.time, paused || frozen ? 0 : dt, G.player.camInWater, G.player.camInLava);
  applyDarkness(dt);
  G.ui.update(dt);
  drawLeads();
  render();
  endFrame();
  S.saveTimer += dt;
  if (S.saveTimer > (G.net ? 10 : 30)) { S.saveTimer = 0; saveWorld(); }
  // (in an online world, a word to the server every few minutes: a free Render server goes to sleep after 15
  // minutes without any, and the game's own connection may not count, which put everyone out now and then)
  if (G.net) {
    S.wakeT = (S.wakeT || 0) + dt;
    if (S.wakeT > 240) { S.wakeT = 0; fetch('/api/build', { cache: 'no-store' }).then((r) => r.json()).then((b) => noteBuild(b.build)).catch(() => {}); }
  }
  // a rewind point every few minutes, if anything has changed
  S.rwTimer = (S.rwTimer || 0) + dt;
  if (S.rwTimer > 180 && S.rwDirty && host) { S.rwTimer = 0; S.rwDirty = false; Game.rewindPoint('Every few minutes', true); }
}

// ---------------------------------------------------------------- boot
function boot(hotData) {
  loadSettings();
  G.settings.view = 'first';   // (every visit starts from your own eyes)
  S.solidLeaves = G.settings.textures === 'fast';
  setSolidLeaves(S.solidLeaves);
  buildTextures();
  buildIcons();
  try { itemShape(ID.stick); } catch { /* no canvas read here */ }   // (reading a picture back for the first time can take a moment: now, not when the first item drops)
  initMesher();
  initRenderer(document.getElementById('app'));
  G.canvas = R.renderer.domElement;
  G.game = Game;
  G.adv = new Advancements();
  G.step = frame;
  G.startPanorama = startPanorama;
  G.ui = new UI();
  G.ui.init();
  initInput();
  const t = G.settings.touch;
  setTouchMode(t === 'on' || (t === 'auto' && isTouchDevice));
  G.ui.showTitle();
  document.getElementById('boot').hidden = true;
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') saveWorld(); });
  window.addEventListener('pagehide', () => { if (G.state === 'playing') saveWorld(); });
  try {
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) {
      window.claude.hot.snapshot(() => {
        if (G.state === 'playing') saveWorld();
        return { worldId: G.state === 'playing' && G.worldMeta ? G.worldMeta.id : null };
      });
    }
  } catch { /* hot reload unavailable */ }
  if (hotData && hotData.worldId) Game.loadWorld(hotData.worldId);
  G.account = load('account');
  // (the character kept with the account, in case it was changed on another device)
  if (G.account && serverURL()) Game.checkAccount();
  // which version of the game this page is (to notice later if the server gets updated)
  if (serverURL()) fetch('/api/build', { cache: 'no-store' }).then((r) => r.json()).then((b) => noteBuild(b.build)).catch(() => {});
  // a world link (…?world=ID) goes straight into that online world
  const link = new URLSearchParams(location.search).get('world');
  // (coming back after a rewind: straight in, the way you were, without being asked how)
  const back = load('rewound');
  if (link && !(hotData && hotData.worldId)) G.ui.openOnline(link.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), back && back.how);
  requestAnimationFrame(loop);
}

function start(data) {
  try { boot(data || {}); }
  catch (err) {
    console.error(err);
    const b = document.getElementById('boot');
    b.hidden = false;
    b.textContent = 'Blockcraft could not start: ' + (err && err.message ? err.message : err) + '. This game needs WebGL 2 (Safari 15+, Chrome, Edge or Firefox).';
  }
}

const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start);
else start((hot && hot.data) || {});
