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
import * as THREE from 'three';
import { G } from './game.js';
import { B } from './blocks.js';
import { sfx } from './audio.js';
import { moveBox, boxBlocked } from './physics.js';
import { MOB_TYPES, MODELS, Entities, players, rect, px } from './entities.js';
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
    let y = Math.min(126, ch.maxY + 1);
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
  if (G.world && G.world.dim === 'sift') { spawnSift(this, G.world); return; }
  if (otherSpawn) otherSpawn.call(this);
};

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
