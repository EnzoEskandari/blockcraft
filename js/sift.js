// The Sift (1.12.10): a fourth dimension, reached through the frame at the heart of an Ancient City.
//
// Not much of it has been shown yet (it is planned for Minecraft in 2027, and is already in Minecraft Dungeons
// II), so this is made from what has: the way in through the Ancient City's frame, a salmon-pink land of living
// sculk under teal growth and tall pale trees, pools of glowing ichor, the blubs that hop about them, and the
// tides that take the place of day and night. Its ground is made in siftland.js.
//
// The way in: hold an echo shard (found in Ancient City chests) to the frame of reinforced deepslate and the
// doorway inside it fills. Standing in it for a moment takes you across; the Sift keeps a doorway back where you
// arrive. Distances are the same on both sides.
import { CH } from './constants.js';
import * as THREE from 'three';
import { G } from './game.js';
import { B } from './blocks.js';
import { sfx } from './audio.js';
import { moveBox, boxBlocked } from './physics.js';
import { MOB_TYPES, MODELS, Entities, players, rect, px, humanoid, quadLegs, smoke, dist3 } from './entities.js';

import { findPortalFrame } from './dims.js';
import { SB } from './siftland.js';

const rand = Math.random;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- the tides
// Three a day, each taking a third of it: Flow (clear and teal), Endure (dusky and dim) and Thrive (warm and
// bright). The colours ease from one to the next.
export const TIDES = [
  { name: 'Flow Tide', sky: [0.3, 0.6, 0.66], fog: [0.56, 0.74, 0.74], daylight: 0.85, ambient: 0.3 },
  { name: 'Endure Tide', sky: [0.15, 0.11, 0.25], fog: [0.25, 0.18, 0.32], daylight: 0.42, ambient: 0.26 },
  { name: 'Thrive Tide', sky: [0.85, 0.55, 0.52], fog: [0.93, 0.72, 0.62], daylight: 1, ambient: 0.32 },
];
export function tideAt(day, time) {
  const t = (((day || 0) + (time || 0)) * 3) % 3;
  return { i: Math.floor(t), f: t - Math.floor(t) };
}
const look = { ambient: 0.3, fog: new THREE.Color(), sky: new THREE.Color(), near: 0.45, far: 0.95, daylight: 0.85 };
let lastTide = -1;
function updateLook() {
  const { i, f } = tideAt(G.day, G.time);
  const a = TIDES[i], b = TIDES[(i + 1) % 3];
  const k = f < 0.88 ? 0 : (f - 0.88) / 0.12;   // (the last part of a tide eases into the next)
  const m = (x, y) => x + (y - x) * k;
  look.sky.setRGB(m(a.sky[0], b.sky[0]), m(a.sky[1], b.sky[1]), m(a.sky[2], b.sky[2]));
  look.fog.setRGB(m(a.fog[0], b.fog[0]), m(a.fog[1], b.fog[1]), m(a.fog[2], b.fog[2]));
  look.daylight = m(a.daylight, b.daylight);
  look.ambient = m(a.ambient, b.ambient);
  G.siftLook = look;
  if (lastTide !== i) {
    if (lastTide !== -1 && G.ui) G.ui.toast(`The ${a.name} has come in`, 4);
    lastTide = i;
  }
}

// ---------------------------------------------------------------- blubs
// Small, soft and rabbit-like, they hop about and squeak, glow softly, and bathe in ichor. Nothing hurts them
// and nothing pushes them about. Blue ones live by the ichor, pink ones in the meadows and hills, sandy ones
// in the Huskland.
const BLUB = [
  { c: [70, 150, 232], d: [40, 100, 190], e: [190, 245, 255] },   // soul engorged
  { c: [238, 150, 170], d: [196, 104, 128], e: [255, 236, 240] }, // meadows
  { c: [206, 176, 126], d: [160, 128, 84], e: [255, 244, 214] },  // carapace
];
Object.assign(MODELS, {
  blub: (v) => {
    const k = BLUB[v | 0] || BLUB[0];
    return [
      { name: 'body', size: [7, 6, 8], pos: [0, 0, 0], off: [0, 3, 0], color: k.c, paint: {
        front: (g, x, y, w) => { px(g, x + 1, y + 2, [20, 30, 40]); px(g, x + w - 2, y + 2, [20, 30, 40]); px(g, x + 1, y + 1, k.e); px(g, x + w - 2, y + 1, k.e); rect(g, x + 3, y + 4, 1, 1, k.d); },
        top: (g, x, y, w, h) => { for (let i = 0; i < 4; i++) px(g, x + 1 + ((i * 5) % (w - 2)), y + 1 + ((i * 3) % (h - 2)), k.e); },
      } },
      { name: 'ear0', parent: 'body', size: [2, 5, 1], pos: [-2, 6, 1], off: [0, 2.5, 0], color: k.c, paint: { front: (g, x, y) => rect(g, x, y + 1, 1, 3, k.e) } },
      { name: 'ear1', parent: 'body', size: [2, 5, 1], pos: [2, 6, 1], off: [0, 2.5, 0], color: k.c, paint: { front: (g, x, y) => rect(g, x + 1, y + 1, 1, 3, k.e) } },
      { name: 'tail', parent: 'body', size: [3, 3, 2], pos: [0, 3, -4.5], color: k.e },
    ];
  },
});

function blubAI(m, dt) {
  m.age += dt; m.hurtTime -= dt; m.invul -= dt;
  const w = G.world;
  const bx = Math.floor(m.pos.x), bz = Math.floor(m.pos.z);
  const inIchor = w.getBlock(bx, Math.floor(m.pos.y + 0.2), bz) === B.ichor || w.getBlock(bx, Math.floor(m.pos.y + 0.2), bz) === B.water;
  const ai = m.ai;
  ai.t -= dt;
  if (ai.t <= 0) { ai.walk = rand() < 0.55; ai.dir = rand() * TAU; ai.t = 1.5 + rand() * 3; }
  // hops: a little spring now and then on its way
  m.hopCd -= dt;
  if (m.onGround && ai.walk && m.hopCd <= 0) {
    m.hopCd = 0.5 + rand() * 0.6;
    m.vel.y = 5.2;
    m.vel.x = Math.sin(ai.dir) * 2.2; m.vel.z = Math.cos(ai.dir) * 2.2;
    m.yaw = ai.dir;
    if (rand() < 0.25) sfx('blub', m.pos, { vol: 0.5 });
  }
  if (inIchor) {
    // bathing: it bobs at the surface and paddles slowly
    m.vel.y = Math.min(m.vel.y + 20 * dt, 1.2);
    m.vel.x += (Math.sin(ai.dir) * (ai.walk ? 0.8 : 0) - m.vel.x) * Math.min(1, dt * 3);
    m.vel.z += (Math.cos(ai.dir) * (ai.walk ? 0.8 : 0) - m.vel.z) * Math.min(1, dt * 3);
    if (ai.walk) m.yaw = ai.dir;
  } else {
    m.vel.y = Math.max(m.vel.y - 24 * dt, -30);
    if (m.onGround) { m.vel.x *= Math.max(0, 1 - dt * 10); m.vel.z *= Math.max(0, 1 - dt * 10); }
  }
  const res = moveBox(w, m, m.vel.x * dt, m.vel.y * dt, m.vel.z * dt);
  if (res.y) m.vel.y = 0;
  m.onGround = res.ground;
  m.inWater = inIchor;
  m.soundCd -= dt;
  if (m.soundCd <= 0) { m.soundCd = 5 + rand() * 9; sfx('blub', m.pos, { vol: 0.7 }); }
  if (m.pos.y < -30) m.removed = true;
  m.animate(dt, Math.hypot(m.vel.x, m.vel.z), 0);
}
function blubAnim(m) {
  const P = m.model.parts;
  // squashes as it lands and stretches as it springs
  const s = m.baseScale || 1 / 16, up = m.onGround ? 1 : 1.18;
  m.model.inner.scale.set(s / Math.sqrt(up), s * up, s / Math.sqrt(up));
  if (P.ear0) { const e = Math.sin(m.age * 3) * 0.15 + (m.onGround ? 0 : -0.5); P.ear0.rotation.x = e; P.ear1.rotation.x = e; }
}

Object.assign(MOB_TYPES, {
  blub: { name: 'Blub', hp: 10, w: 0.5, h: 0.55, speed: 1.6, noFall: true, heavy: true, glow: 0.55, xp: 0, drops: [], ai: blubAI, animate: blubAnim, anim: 'blub',
    sound: 'blub', pitch: 1.6, damageScale: () => 0,
    // (which look it has: from where it is first found, or blue if hatched from an egg)
    variants: (o) => (Number.isInteger(o && o.look) ? o.look : 0) },
});

// The Sift's own creatures: blubs come out near players, more of them by the ichor
function blubLook(w, x, z) {
  const ch = w.getChunk(x >> 4, z >> 4);
  const b = ch ? ch.biomes[((z & 15) << 4) | (x & 15)] : SB.MEADOW;
  return b === SB.HUSK ? 2 : b === SB.HILLS ? 1 : -1;
}
function spawnSift(E, w) {
  const alive = players().filter((q) => !q.dead);
  if (!alive.length) return;
  if (E.mobs.filter((m) => m.type === 'blub' && !m.dead).length >= 10 + 4 * (alive.length - 1)) return;
  if (rand() > 0.3) return;
  const p = alive[(rand() * alive.length) | 0];
  for (let t = 0; t < 4; t++) {
    const a = rand() * TAU, d = 14 + rand() * 24;
    const x = Math.floor(p.pos.x + Math.cos(a) * d), z = Math.floor(p.pos.z + Math.sin(a) * d);
    const ch = w.getChunk(x >> 4, z >> 4);
    if (!ch || !ch.meshed) continue;
    let y = Math.min(CH - 2, ch.maxY + 1);
    while (y > 1 && !w.isSolid(x, y - 1, z) && w.getBlock(x, y - 1, z) !== B.ichor) y--;
    if (y <= 1) continue;
    const under = w.getBlock(x, y - 1, z);
    const byIchor = under === B.ichor;
    let look = blubLook(w, x, z);
    if (look < 0) look = byIchor || rand() < 0.4 ? 0 : 1;
    const n = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const sx = x + 0.5 + (rand() - 0.5) * 3, sz = z + 0.5 + (rand() - 0.5) * 3;
      if (boxBlocked(w, sx, y, sz, 0.25, 0.55)) continue;
      E.spawnMob('blub', sx, y, sz, { look });
    }
    return;
  }
}
const otherSpawn = Entities.prototype.spawnDim;
Entities.prototype.spawnDim = function () {
  if (G.world && G.world.dim === 'sift') { spawnSift(this, G.world); spawnTide(this, G.world); return; }
  if (otherSpawn) otherSpawn.call(this);
};

// ---------------------------------------------------------------- the Sift's monsters (1.13.2)
// In the dim Endure Tide the Sift's sculkers come out (Dungeons II's names): Stalkers, lean sculk hunters on long
// legs that leap at you, and Hurlers, tall and swollen, that throw flasks of ichor from a distance. When the tide
// turns they slink off.
const ST_SKIN = [20, 46, 56], ST_DARK = [10, 26, 32], ST_GLOW = [250, 120, 110];
const HU_SKIN = [204, 124, 112], HU_DARK = [150, 80, 76], HU_SAC = [70, 200, 210];
Object.assign(MODELS, {
  stalker: () => [
    { name: 'body', size: [10, 7, 18], pos: [0, 15, 0], color: ST_SKIN, paint: { top: (g, x, y, w, h) => { for (let i = 2; i < h - 2; i += 3) rect(g, x + (w >> 1) - 1, y + i, 2, 1, ST_GLOW); } } },
    { name: 'head', size: [8, 6, 9], pos: [0, 16, 9], off: [0, 0, 4.5], color: ST_DARK, paint: { front: (g, x, y, w, h) => { rect(g, x + 1, y + h - 2, w - 2, 1, ST_GLOW); rect(g, x + 2, y + h - 3, w - 4, 1, [250, 220, 200]); } } },
    { name: 'ear0', parent: 'head', size: [1, 5, 4], pos: [-4.5, 4, 2], color: ST_GLOW },
    { name: 'ear1', parent: 'head', size: [1, 5, 4], pos: [4.5, 4, 2], color: ST_GLOW },
    { name: 'tail', size: [2, 2, 12], pos: [0, 16, -9], off: [0, 0, -6], color: ST_DARK, rot: [0.4, 0, 0] },
    ...quadLegs([3, 13, 3], [-4, 4], 13, [-7, 7], ST_DARK, { all: (g, x, y, w, h) => rect(g, x, y + h - 2, w, 2, ST_GLOW) }),
  ],
  hurler: () => humanoid([3, 14, 3], HU_SKIN, HU_DARK, HU_DARK, {
    front: (g, x, y, w) => { rect(g, x + 1, y + 3, 2, 1, [30, 30, 30]); rect(g, x + w - 3, y + 3, 2, 1, [30, 30, 30]); rect(g, x + 2, y + 6, w - 4, 1, HU_DARK); },
  }, { body: (g, x, y, w, h) => { rect(g, x + 1, y + 2, w - 2, h - 4, HU_SAC); rect(g, x + 2, y + 4, w - 4, 2, [180, 250, 250]); } }),
});
// the Stalker leaps at its prey when it is close
function stalkerTick(m) {
  m.leapCd = (m.leapCd ?? 2) - 1 / 60;
  const t = m.target;
  if (!t || !m.onGround || m.leapCd > 0) return;
  const dx = t.pos.x - m.pos.x, dz = t.pos.z - m.pos.z, d = Math.hypot(dx, dz);
  if (d < 2.5 || d > 7) return;
  m.leapCd = 3 + rand() * 2;
  m.vel.x = dx / d * 9; m.vel.z = dz / d * 9; m.vel.y = 7;
  sfx('stalker', m.pos, { vol: 0.9 });
}
const drop2 = (key, min, max, chance) => (chance ? { key, min: 1, max: 1, roll: chance } : { key, min, max });
Object.assign(MOB_TYPES, {
  stalker: { name: 'Stalker', hp: 26, w: 1, h: 1.1, speed: 3.9, hostile: true, always: true, damage: 5, sight: 22, glow: 0.3, tick: stalkerTick,
    sound: 'stalker', pitch: 0.9, anim: 'quad', xp: 8, drops: [drop2('sculk', 0, 2), drop2('resonite', 0, 0, 0.08)] },
  hurler: { name: 'Hurler', hp: 24, w: 0.7, h: 2.3, speed: 2.2, hostile: true, always: true, potions: true, sight: 20, glow: 0.2,
    sound: 'hurler', pitch: 0.8, anim: 'human', xp: 8, init: (m) => { m.model.inner.scale.setScalar(1.2 / 16); m.baseScale = 1.2 / 16; }, drops: [drop2('sculk', 0, 2), drop2('resonite', 0, 0, 0.06)] },
});
function spawnTide(E, w) {
  const tide = tideAt(G.day, G.time).i;
  const alive = players().filter((q) => !q.dead && q.mode === 'survival');
  const sculkers = E.mobs.filter((m) => (m.type === 'stalker' || m.type === 'hurler') && !m.dead);
  // (when the Endure Tide has gone out, they go too, out of sight)
  if (tide !== 1) { for (const m of sculkers) if (!players().some((q) => dist3(q, m) < 24)) m.removed = true; return; }
  if (!alive.length || sculkers.length >= 6 + 3 * (alive.length - 1) || rand() > 0.5) return;
  const p = alive[(rand() * alive.length) | 0];
  for (let t = 0; t < 4; t++) {
    const a = rand() * TAU, d = 22 + rand() * 18;
    const x = Math.floor(p.pos.x + Math.cos(a) * d), z = Math.floor(p.pos.z + Math.sin(a) * d);
    const ch = w.getChunk(x >> 4, z >> 4);
    if (!ch || !ch.meshed) continue;
    let y = Math.min(CH - 2, ch.maxY + 1);
    while (y > 1 && !w.isSolid(x, y - 1, z)) y--;
    if (y <= 1 || w.getBlock(x, y, z) === B.ichor || boxBlocked(w, x + 0.5, y, z + 0.5, 0.5, 2.3)) continue;
    E.spawnMob(rand() < 0.7 ? 'stalker' : 'hurler', x + 0.5, y, z + 0.5);
    return;
  }
}

// ---------------------------------------------------------------- the Monarch (1.13.2)
// The Sift's queen of the sculk, in the hollow it keeps (structures.js, 'monarch_hollow'): a great winged thing of
// sculk and bone. It circles, dives at you, sends out rings of sound from above, and calls Stalkers to it. Beaten,
// it drops a hoard of resonite. Left alone, it heals and goes back to its hollow.
const MO = [18, 34, 50], MO_D = [10, 20, 30], MO_G = [110, 240, 230], MO_B = [214, 210, 190];
Object.assign(MODELS, {
  monarch: () => {
    const wing = (n, x, z, s) => ({ name: n, size: [26, 1, 18 * s], pos: [x, 14, z], off: [x < 0 ? -13 : 13, 0, 0], color: MO_D, paint: { all: (g, gx, gy, w, h) => {
      rect(g, gx + 1, gy + 1, w - 2, h - 2, MO);
      for (let i = 3; i < w - 2; i += 5) rect(g, gx + i, gy + 2, 2, h - 4, MO_G);
      rect(g, gx + 2, gy + (h >> 1), w - 4, 1, MO_B);
    } } });
    return [
      { name: 'body', size: [8, 8, 22], pos: [0, 14, 0], color: MO_B, paint: { top: (g, x, y, w, h) => { for (let i = 2; i < h; i += 4) rect(g, x + 1, y + i, w - 2, 2, MO_G); } } },
      { name: 'head', size: [9, 8, 8], pos: [0, 15, 11], off: [0, 0, 4], color: MO, paint: { front: (g, x, y, w) => { rect(g, x + 1, y + 2, 3, 2, MO_G); rect(g, x + w - 4, y + 2, 3, 2, MO_G); rect(g, x + 2, y + 6, w - 4, 1, MO_D); } } },
      { name: 'ant0', parent: 'head', size: [1, 10, 1], pos: [-3, 9, 6], rot: [0.6, 0, -0.3], color: MO_G },
      { name: 'ant1', parent: 'head', size: [1, 10, 1], pos: [3, 9, 6], rot: [0.6, 0, 0.3], color: MO_G },
      wing('wing0', -4, 4, 1), wing('wing1', 4, 4, 1), wing('wing2', -4, -6, 0.8), wing('wing3', 4, -6, 0.8),
      { name: 'tail', size: [4, 4, 12], pos: [0, 13, -11], off: [0, 0, -6], color: MO_B },
    ];
  },
});
function monarchAnim(m) {
  const P = m.model.parts, f = Math.sin(m.age * (m.angry ? 9 : 5)) * 0.55;
  P.wing0.rotation.z = f; P.wing1.rotation.z = -f; P.wing2.rotation.z = f * 0.8; P.wing3.rotation.z = -f * 0.8;
  m.model.inner.position.y = Math.sin(m.age * 2) * 0.2;
  if (!m.dead && (m.proxy || m.st !== 'home')) {
    const p = G.player;
    if (p && dist3(p, m) < 56) G.boss = { name: m.def.name, hp: Math.max(0, m.hp), max: m.maxHp, until: G.clock + 1 };
  }
}
function steerTo(m, tx, ty, tz, spd, dt, turn = 2) {
  const dx = tx - m.pos.x, dy = ty - m.pos.y, dz = tz - m.pos.z, d = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, dt * turn);
  m.vel.x += (dx / d * spd - m.vel.x) * k; m.vel.y += (dy / d * spd - m.vel.y) * k; m.vel.z += (dz / d * spd - m.vel.z) * k;
  const res = moveBox(G.world, m, m.vel.x * dt, m.vel.y * dt, m.vel.z * dt);
  if (res.x) m.vel.x *= -0.5; if (res.y) m.vel.y *= -0.5; if (res.z) m.vel.z *= -0.5;
  if (Math.hypot(m.vel.x, m.vel.z) > 0.5) m.yaw = Math.atan2(m.vel.x, m.vel.z);
  return d;
}
function monarchAI(m, dt) {
  m.age += dt; m.hurtTime -= dt; m.invul -= dt; m.attackCd -= dt;
  if (m.dead) {
    m.deathTime += dt;
    m.model.root.rotation.z = m.deathTime * 3;
    m.pos.y -= dt * 3;
    if (rand() < dt * 30) smoke(m.pos.x + (rand() - 0.5) * 3, m.pos.y + 1, m.pos.z + (rand() - 0.5) * 3, 1, 1);
    if (m.deathTime > 2.5) m.removed = true;
    monarchAnim(m);
    return;
  }
  const home = m.home, w = G.world;
  const ps = players().filter((q) => !q.dead && q.mode === 'survival' && Math.hypot(q.pos.x - home.x, q.pos.z - home.z) < 40);
  let t = m.target && ps.includes(m.target) ? m.target : null;
  if (!t && ps.length) t = ps.reduce((a, b) => (dist3(a, m) < dist3(b, m) ? a : b));
  m.target = t;
  m.st = m.st || 'home';
  m.stT = (m.stT || 0) + dt;
  if (!t) {
    // nobody in its hollow: it goes home and heals
    m.st = 'home'; m.angry = false;
    m.hp = Math.min(m.maxHp, m.hp + dt * 4);
    steerTo(m, home.x + Math.cos(m.age * 0.3) * 6, home.y + 8, home.z + Math.sin(m.age * 0.3) * 6, 3, dt);
  } else {
    m.angry = m.st === 'dive';
    if (m.st === 'home') { m.st = 'circle'; m.stT = 0; sfx('monarch', m.pos, { vol: 1.4 }); }
    // every so often it calls Stalkers to it
    m.callCd = (m.callCd ?? 10) - dt;
    if (m.callCd <= 0) {
      m.callCd = 18;
      const near = G.entities.mobs.filter((q) => q.type === 'stalker' && !q.dead && dist3(q, m) < 40).length;
      for (let i = 0; i < 2 - Math.floor(near / 2); i++) {
        const a = rand() * TAU, x = Math.floor(t.pos.x + Math.cos(a) * 8), z = Math.floor(t.pos.z + Math.sin(a) * 8);
        let y = Math.floor(t.pos.y) + 6;
        while (y > 1 && !w.isSolid(x, y - 1, z)) y--;
        if (!boxBlocked(w, x + 0.5, y, z + 0.5, 0.5, 1.1)) { const s2 = G.entities.spawnMob('stalker', x + 0.5, y, z + 0.5); smoke(x + 0.5, y + 0.5, z + 0.5, 12, 1); if (s2) s2.target = t; }
      }
      sfx('monarch', m.pos, { vol: 1.2 });
    }
    if (m.st === 'circle') {
      const a = m.age * 0.9, r = 11;
      steerTo(m, t.pos.x + Math.cos(a) * r, t.pos.y + 9, t.pos.z + Math.sin(a) * r, 7, dt);
      if (m.stT > 4 + rand() * 2) { m.st = rand() < 0.35 ? 'pulse' : 'dive'; m.stT = 0; }
    } else if (m.st === 'dive') {
      const d = steerTo(m, t.pos.x, t.pos.y + 1, t.pos.z, 15, dt, 4);
      if (d < 2.6 && m.attackCd <= 0) {
        m.attackCd = 1;
        m.hit(t, 9);
        if (t === G.player) { t.vel.y = 7; t.vel.x += (t.pos.x - m.pos.x) * 2; t.vel.z += (t.pos.z - m.pos.z) * 2; }
        m.st = 'circle'; m.stT = 0;
      }
      if (m.stT > 3) { m.st = 'circle'; m.stT = 0; }
    } else if (m.st === 'pulse') {
      // it hangs in the air above you, gathers itself, and a ring of sound beats down on everything below
      steerTo(m, t.pos.x, t.pos.y + 7, t.pos.z, 4, dt);
      if (m.stT > 1.6) {
        sfx('sonic_boom', m.pos, { vol: 1.3 });
        for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; G.entities.particles.spawn(m.pos.x + Math.cos(a) * 2, m.pos.y, m.pos.z + Math.sin(a) * 2, Math.cos(a) * 8, -3, Math.sin(a) * 8, 0.45, 0.95, 0.9, 0.2, 0.7, 0); }
        for (const q of ps) if (Math.hypot(q.pos.x - m.pos.x, q.pos.z - m.pos.z) < 7 && q.pos.y < m.pos.y + 1) { q.hurt(7, m.pos.x, m.pos.z, 'magic', false, m); q.addEffect('slow', 4); }
        m.st = 'circle'; m.stT = 0;
      }
    }
    // (it does not stray far from its hollow)
    if (Math.hypot(m.pos.x - home.x, m.pos.z - home.z) > 46) { m.st = 'circle'; }
  }
  m.soundCd -= dt;
  if (m.soundCd <= 0) { m.soundCd = 6 + rand() * 6; sfx('monarch', m.pos, { vol: 1 }); }
  m.animate(dt, 1, 0);
}
Object.assign(MOB_TYPES, {
  monarch: { name: 'The Monarch', hp: 400, w: 2.6, h: 1.6, speed: 7, hostile: true, always: true, persistent: true, heavy: true, boss: true, flies: true, fireImmune: true, noFall: true,
    glow: 0.5, xp: 200, ai: monarchAI, animate: monarchAnim, anim: 'monarch', sound: 'monarch', pitch: 0.6,
    init: (m) => { m.model.inner.scale.setScalar(2.2 / 16); m.baseScale = 2.2 / 16; },
    drops: [drop2('resonite', 12, 20), drop2('resonite_block', 1, 2), drop2('echo_shard', 3, 6)] },
});

// ---------------------------------------------------------------- the way in
// An echo shard held to an Ancient City's frame (or any empty frame of reinforced deepslate) fills it
export function openSiftPortal(t, p) {
  const w = G.world;
  if (G.dim !== 'overworld' && G.dim !== 'sift') return false;
  // the empty space beside the block pointed at, and around it
  const tries = [[t.x + (t.nx || 0), t.y + (t.ny || 0), t.z + (t.nz || 0)], [t.x + 1, t.y, t.z], [t.x - 1, t.y, t.z], [t.x, t.y + 1, t.z], [t.x, t.y, t.z + 1], [t.x, t.y, t.z - 1]];
  for (const [x, y, z] of tries) {
    const frame = findPortalFrame(w, x, y, z, B.reinforced_deepslate);
    if (!frame) continue;
    for (const [a, b, c] of frame.cells) w.setBlock(a, b, c, B.sift_portal, frame.axis);
    sfx('portal_open', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, { vol: 1.3 });
    if (G.adv) G.adv.did('sift_open');
    return true;
  }
  if (p && p.hint) p.hint('An echo shard opens an empty frame of reinforced deepslate, like the one at the heart of an Ancient City');
  return false;
}

G.openSiftPortal = openSiftPortal;   // (player.js asks for it this way)

// ---------------------------------------------------------------- every frame
export function tickSift(dt) {
  if (G.dim !== 'sift') { lastTide = -1; return; }
  updateLook();
  // spores drift up from the canopies, and ichor glimmers
  const p = G.player;
  if (p && G.entities && rand() < dt * 6) {
    const x = p.pos.x + (rand() - 0.5) * 24, z = p.pos.z + (rand() - 0.5) * 24, y = p.pos.y + (rand() - 0.3) * 10;
    G.entities.particles.spawn(x, y, z, (rand() - 0.5) * 0.3, 0.3 + rand() * 0.4, (rand() - 0.5) * 0.3, 0.6, 1, 0.95, 0.06, 4, -0.02);
  }
}
