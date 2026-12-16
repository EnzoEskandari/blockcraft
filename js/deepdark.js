// The Deep Dark (1.12.10): sculk sensors that hear you, shriekers that cry out, the Darkness that follows, and
// the Warden. (Where the Deep Dark is, and its sculk, are made in caves.js; its Ancient Cities in structures.js.)
//
// As in Minecraft. Walking, running and jumping, and blocks broken or placed, are vibrations; sneaking is not.
// A sensor within 8 blocks clicks and glows. A shrieker within 8 blocks of a player's vibration shrieks: one
// that grew there (meta 1, not one a player placed) also brings on Darkness for everyone within 40 blocks and
// raises the warning level. The fourth warning calls the Warden, which climbs out of the ground nearby.
// The Warden is blind. It follows vibrations and smells whoever comes close; every vibration a player makes
// near it makes it angrier with that player, and once angry enough it hunts them. It hits very hard, and if
// it cannot reach you it fires a sonic boom that goes through walls and armour. Left in peace for a minute,
// it digs back down.
// Everything here runs on the host; guests see the Warden as they see any other mob.
import { CH } from './constants.js';
import { G } from './game.js';
import { B, BLOCKS, RENDER, ID } from './blocks.js';
import { R } from './render.js';
import { sfx } from './audio.js';
import { moveBox, boxBlocked } from './physics.js';
import { MOB_TYPES, MODELS, players, rect, px, smoke } from './entities.js';
import { DARK_TOP } from './caves.js';

const rand = Math.random;
const TAU = Math.PI * 2;
const isHost = () => !(G.net && G.net.role === 'client');
const drop = (key, min, max) => ({ key, min, max });

// ---------------------------------------------------------------- the Warden: looks
const W_SKIN = [18, 54, 64], W_DARK = [10, 32, 40], W_GLOW = [60, 214, 218], W_SOUL = [170, 250, 246];
Object.assign(MODELS, {
  warden: () => [
    { name: 'leg0', size: [6, 13, 6], pos: [-3.5, 13, 0], off: [0, -6.5, 0], color: W_DARK },
    { name: 'leg1', size: [6, 13, 6], pos: [3.5, 13, 0], off: [0, -6.5, 0], color: W_DARK },
    { name: 'body', size: [18, 21, 11], pos: [0, 13, 0], off: [0, 10.5, 0], color: W_SKIN, paint: {
      // the souls caught in its chest, glowing through the ribs
      front: (g, x, y, w) => {
        for (let r = 3; r < 15; r += 3) { rect(g, x + 2, y + r, 5, 1, W_GLOW); rect(g, x + w - 7, y + r, 5, 1, W_GLOW); }
        rect(g, x + (w >> 1) - 1, y + 2, 2, 14, W_DARK);
        for (const [a, b] of [[4, 5], [12, 8], [7, 11], [13, 4], [5, 13]]) px(g, x + a, y + b, W_SOUL);
      },
      back: (g, x, y, w) => { for (const [a, b] of [[3, 4], [14, 9], [9, 15]]) rect(g, x + a, y + b, 2, 2, W_GLOW); },
    } },
    { name: 'head', size: [14, 13, 10], pos: [0, 34, 0], off: [0, 6.5, 0], color: W_SKIN, paint: {
      // no eyes: it is blind. A wide dark mouth.
      front: (g, x, y, w, h) => { rect(g, x + 3, y + h - 4, w - 6, 2, W_DARK); px(g, x + 2, y + 3, W_GLOW); px(g, x + w - 3, y + 3, W_GLOW); },
    } },
    { name: 'ear0', parent: 'head', size: [8, 9, 1], pos: [-7, 9, 0], off: [-4, 2, 0], color: W_GLOW, paint: { all: (g, x, y, w, h) => rect(g, x + 1, y + 1, w - 2, h - 2, [36, 150, 160]) } },
    { name: 'ear1', parent: 'head', size: [8, 9, 1], pos: [7, 9, 0], off: [4, 2, 0], color: W_GLOW, paint: { all: (g, x, y, w, h) => rect(g, x + 1, y + 1, w - 2, h - 2, [36, 150, 160]) } },
    { name: 'arm0', size: [8, 28, 8], pos: [-13, 33, 0], off: [0, -14, 0], color: W_SKIN, paint: { all: (g, x, y, w, h) => rect(g, x, y + h - 4, w, 4, W_DARK) } },
    { name: 'arm1', size: [8, 28, 8], pos: [13, 33, 0], off: [0, -14, 0], color: W_SKIN, paint: { all: (g, x, y, w, h) => rect(g, x, y + h - 4, w, 4, W_DARK) } },
  ],
});

// fuse is how a guest learns what it is doing: 0 hunting or roaming, 0..1 climbing out, 2..3 digging back down,
// 4..5 charging a sonic boom
function wardenAnim(m, dt) {
  const P = m.model.parts;
  const f = m.proxy ? m.fuse || 0 : m.st === 'emerge' ? Math.min(1, m.stT / EMERGE) : m.st === 'dig' ? 2 + Math.min(1, m.stT / DIG) : m.boom > 0 ? 4 + (1 - m.boom / BOOM_CHARGE) : 0;
  m.fuse = f;
  let sink = 0;
  if (f > 0 && f <= 1) sink = 1 - f;
  else if (f >= 2 && f < 4) sink = f - 2;
  m.model.inner.position.y = -sink * 2.9;
  if (sink > 0 && sink < 1 && rand() < dt * 30) G.entities.particles.spawn(m.pos.x + (rand() - 0.5) * 1.6, m.pos.y + 0.1, m.pos.z + (rand() - 0.5) * 1.6, (rand() - 0.5) * 2, 2 + rand() * 2, (rand() - 0.5) * 2, 0.1, 0.22, 0.26, 0.12, 0.8, 1);
  // the tendrils on its head quiver when it hears something, and stand out when it is angry
  const q = (m.heard || 0) > 0 ? Math.sin(m.age * 40) * 0.25 : 0;
  m.heard = Math.max(0, (m.heard || 0) - dt);
  if (P.ear0) { P.ear0.rotation.z = 0.3 + q + (m.angry ? 0.3 : 0); P.ear1.rotation.z = -0.3 - q - (m.angry ? 0.3 : 0); }
  // both arms up while a sonic boom is charging
  if (f >= 4) { P.arm0.rotation.x = -1.4; P.arm1.rotation.x = -1.4; }
}

// ---------------------------------------------------------------- the Warden: what it does
const EMERGE = 6.5, DIG = 5, BOOM_CHARGE = 1.7;
const ANGRY = 80;     // anger with a player at which it hunts them
const HIT = 24;       // a punch (most of a heart bar through good armour)
function hearAt(m, x, y, z, who, amount) {
  if (m.dead || m.st === 'dig') return;
  if (Math.hypot(x - m.pos.x, y - m.pos.y, z - m.pos.z) > 16) return;
  m.heard = 1;
  m.calm = 0;
  m.lead = { x, y, z };   // where to go and look
  if (who && amount) m.anger.set(who, Math.min(150, (m.anger.get(who) || 0) + amount));
}

function wardenAI(m, dt) {
  m.age += dt; m.hurtTime -= dt; m.invul -= dt; m.attackCd -= dt;
  if (m.dead) {
    m.deathTime += dt;
    m.model.root.rotation.z = Math.min(1, m.deathTime * 2) * Math.PI / 2;
    if (m.deathTime > 1.2) { smoke(m.pos.x, m.pos.y + 1.4, m.pos.z, 20, 1); m.removed = true; }
    return;
  }
  const w = G.world;
  if (!m.anger) m.anger = new Map();
  if (!m.st) { m.st = 'roam'; m.stT = 0; }
  m.stT += dt;
  const ps = players().filter((q) => !q.dead && q.mode === 'survival' && !q.spectator && !q.ghost);
  // (hit by a player: furious with them)
  if (m.hurtTime > 0.3 && m.hitBy) {
    const by = m.hitBy === 'local' ? G.player : m.hitBy;
    if (by && by.isPlayer) m.anger.set(by, 150);
  }
  // calming down, a little every second
  for (const [q, v] of m.anger) { const nv = v - dt; if (nv <= 0 || q.dead || q.gone || !ps.includes(q)) m.anger.delete(q); else m.anger.set(q, nv); }
  // it smells whoever comes close, now and then
  m.sniff = (m.sniff ?? 3) - dt;
  if (m.sniff <= 0 && m.st !== 'emerge') {
    m.sniff = 4 + rand() * 3;
    let near = null, nd = 6;
    for (const q of ps) { const d = Math.hypot(q.pos.x - m.pos.x, q.pos.y - m.pos.y, q.pos.z - m.pos.z); if (d < nd) { nd = d; near = q; } }
    if (near) { sfx('warden_sniff', m.pos); hearAt(m, near.pos.x, near.pos.y, near.pos.z, near, 35); }
  }
  // it brings Darkness on everyone near it
  m.darkCd = (m.darkCd ?? 0) - dt;
  if (m.darkCd <= 0) {
    m.darkCd = 6;
    for (const q of ps) if (Math.hypot(q.pos.x - m.pos.x, q.pos.y - m.pos.y, q.pos.z - m.pos.z) < 20) q.addEffect('darkness', 13);
  }
  // its heart beats faster the angrier it is
  m.beat = (m.beat ?? 0) - dt;
  if (m.beat <= 0) {
    let top = 0;
    for (const v of m.anger.values()) top = Math.max(top, v);
    m.beat = 1.6 - Math.min(1, top / ANGRY) * 0.9;
    sfx('heartbeat', m.pos, { vol: 0.9 });
  }

  let target = null, best = 0;
  for (const [q, v] of m.anger) if (v > best) { best = v; target = q; }
  m.angry = best >= ANGRY;
  m.target = m.angry ? target : null;
  let tx = m.pos.x, tz = m.pos.z, spd = 0;

  if (m.st === 'emerge') {
    if (m.stT === dt || m.stT < dt * 1.5) sfx('warden_emerge', m.pos, { vol: 1.2 });
    if (m.stT >= EMERGE) { m.st = 'roam'; m.stT = 0; sfx('warden_roar', m.pos, { vol: 1.3 }); }
  } else if (m.st === 'dig') {
    if (m.stT >= DIG) { m.removed = true; return; }
  } else {
    if (m.angry) {
      m.calm = 0;
      const t = target;
      const dx = t.pos.x - m.pos.x, dz = t.pos.z - m.pos.z, d = Math.hypot(dx, dz), dy = t.pos.y - m.pos.y;
      tx = t.pos.x; tz = t.pos.z; spd = 3.7;
      m.lead = { x: t.pos.x, y: t.pos.y, z: t.pos.z };
      // a punch close up
      if (d < 2.3 && Math.abs(dy) < 2.5 && m.attackCd <= 0) {
        m.attackCd = 1.8;
        m.hit(t, HIT);
        if (t === G.player) { t.vel.x += dx / (d || 1) * 6; t.vel.z += dz / (d || 1) * 6; t.vel.y = 5; }
        sfx('warden_hit', m.pos);
        m.stuck = 0;
      }
      // the sonic boom, for a target it cannot get to
      m.boomCd = (m.boomCd ?? 2) - dt;
      if (m.boom > 0) {
        spd = 0;
        m.boom -= dt;
        if (m.boom <= 0) sonicBoom(m, t);
      } else if (m.boomCd <= 0 && d < 15 && (d > 5 || Math.abs(dy) > 3 || m.stuck > 2)) {
        m.boom = BOOM_CHARGE; m.boomCd = 5;
        sfx('sonic_charge', m.pos, { vol: 1.2 });
      }
    } else if (m.lead) {
      // something was heard there: go and see
      tx = m.lead.x; tz = m.lead.z; spd = 1.7;
      if (Math.hypot(tx - m.pos.x, tz - m.pos.z) < 1.5) m.lead = null;
    }
    m.calm = (m.calm || 0) + (m.angry || m.lead ? 0 : dt);
    if (m.calm > 60 && !m.fromEgg) { m.st = 'dig'; m.stT = 0; sfx('warden_dig', m.pos, { vol: 1.1 }); }
  }

  // walking
  const busy = m.st !== 'roam';
  const dx = tx - m.pos.x, dz = tz - m.pos.z, d = Math.hypot(dx, dz);
  let mx = 0, mz = 0;
  if (!busy && spd > 0 && d > 0.6) {
    mx = dx / d; mz = dz / d;
    let a = Math.atan2(mx, mz) - m.yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    m.yaw += a * Math.min(1, dt * 6);
  } else if (m.target) m.yaw = Math.atan2(m.target.pos.x - m.pos.x, m.target.pos.z - m.pos.z);
  const k = Math.min(1, dt * 8);
  m.vel.x += (mx * spd - m.vel.x) * k;
  m.vel.z += (mz * spd - m.vel.z) * k;
  m.vel.y = busy ? 0 : Math.max(m.vel.y - 32 * dt, -40);
  if (!busy) {
    const ox = m.pos.x, oz = m.pos.z;
    const res = moveBox(w, m, m.vel.x * dt, m.vel.y * dt, m.vel.z * dt);
    if (res.y) m.vel.y = 0;
    m.onGround = res.ground;
    if ((res.x || res.z) && m.onGround) m.vel.y = 8.6;   // (up a block)
    const moved = Math.hypot(m.pos.x - ox, m.pos.z - oz);
    m.stuck = spd > 0 && moved < spd * dt * 0.25 ? (m.stuck || 0) + dt : 0;
  }
  if (m.pos.y < -30) m.removed = true;
  m.animate(dt, busy ? 0 : Math.hypot(m.vel.x, m.vel.z), 0);
}

// A blast of sound straight at its target: through walls, through armour, and it throws them back
function sonicBoom(m, t) {
  const sx = m.pos.x, sy = m.pos.y + 1.9, sz = m.pos.z;
  const ex = t.pos.x, ey = t.pos.y + 1, ez = t.pos.z;
  sfx('sonic_boom', m.pos, { vol: 1.4 });
  const n = Math.ceil(Math.hypot(ex - sx, ey - sy, ez - sz));
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    for (let k = 0; k < 3; k++) G.entities.particles.spawn(sx + (ex - sx) * f, sy + (ey - sy) * f, sz + (ez - sz) * f, (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.6, 0.5, 0.95, 0.95, 0.22, 0.5, 0);
  }
  if (Math.hypot(ex - sx, ez - sz) > 20) return;
  t.hurt(10, sx, sz, 'magic', false, m);
  if (t === G.player) {
    const d = Math.hypot(ex - sx, ez - sz) || 1;
    t.vel.x += (ex - sx) / d * 14; t.vel.z += (ez - sz) / d * 14; t.vel.y = 6;
  }
}

Object.assign(MOB_TYPES, {
  warden: { name: 'Warden', hp: 500, w: 0.9, h: 2.9, speed: 3.7, hostile: true, always: true, persistent: true, heavy: true, fireImmune: true, blastProof: false, noFall: true, xp: 5,
    damage: HIT, glow: 0.42, ai: wardenAI, animate: wardenAnim, anim: 'golem', sound: 'warden', pitch: 0.5, drops: [drop('sculk', 3, 5), drop('echo_shard', 0, 1)],
    init: (m, o) => { m.anger = new Map(); m.st = o && o.emerge ? 'emerge' : 'roam'; m.stT = 0; if (o && o.fromEgg) m.fromEgg = true; } },
});

// ---------------------------------------------------------------- vibrations, sensors and shriekers
// (1.13.2) What someone wears: resonite boots make no sound sculk can hear (a guest's armour comes in their
// state as "helmet,chestplate,leggings,boots" numbers)
const wearing = (q, slot, id) => (q === G.player ? !!(q.armor && q.armor[slot] && q.armor[slot].id === id) : String(q.worn || '').split(',')[slot] == id);
export const silentFeet = (q) => wearing(q, 3, ID.resonite_boots);
const queue = [];
// Something made a vibration at (x, y, z): `who` is the player who made it, if one did (only on the host)
export function vibe(x, y, z, kind, who = null) {
  if (!isHost() || !G.world || G.world.empty) return;
  if (queue.length < 40) queue.push({ x, y, z, kind, who });
}
G.vibe = vibe;

// How near the Warden is to coming: the warning level (0 to 4) of each world, as long as it is open
const warnings = new WeakMap();
export const warning = (w) => { let st = warnings.get(w); if (!st) warnings.set(w, (st = { n: 0, at: G.clock, last: -99 })); return st; };
const cool = new Map();   // "x,y,z" of a sensor or shrieker -> the clock time it can go off again
const steps = new Map();  // player -> where they were at the last look
let lookT = 0;

export function tickDeepDark(dt) {
  const w = G.world;
  if (!w || w.empty || !G.entities) return;
  if (G.dim === 'overworld') darknessAmbience(dt);
  if (!isHost() || G.dim !== 'overworld') { queue.length = 0; return; }
  // Footsteps: every quarter of a second, each player who has walked half a block or more without sneaking
  lookT -= dt;
  if (lookT <= 0) {
    lookT = 0.25;
    const ps = players().filter((q) => !q.dead && !q.spectator && !q.ghost);
    for (const q of ps) {
      const last = steps.get(q);
      steps.set(q, { x: q.pos.x, y: q.pos.y, z: q.pos.z });
      if (!last || q.sneaking || q.flying || q.sleeping || silentFeet(q)) continue;
      const moved = Math.hypot(q.pos.x - last.x, q.pos.z - last.z) + Math.abs(q.pos.y - last.y) * 0.6;
      if (moved > 0.5 && moved < 20) vibe(q.pos.x, q.pos.y, q.pos.z, 'step', q);
    }
    for (const q of steps.keys()) if (!ps.includes(q)) steps.delete(q);
  }
  // each vibration: the Wardens hear it, sensors click, a shrieker cries out
  const wardens = G.entities.mobs.filter((m) => m.type === 'warden' && !m.dead && !m.proxy);
  while (queue.length) {
    const v = queue.shift();
    // (a block broken or put down is put down to whoever is right there)
    let who = v.who;
    if (!who && v.kind === 'block') {
      let nd = 6;
      for (const q of players()) { const d = Math.hypot(q.pos.x - v.x, q.pos.y + 1 - v.y, q.pos.z - v.z); if (!q.dead && d < nd) { nd = d; who = q; } }
    }
    const player = who && who.mode === 'survival' && !who.spectator ? who : null;
    for (const m of wardens) hearAt(m, v.x, v.y, v.z, player, v.kind === 'step' ? (player && player.sprinting ? 18 : 12) : player ? 25 : 0);
    if (v.y > DARK_TOP + 40) continue;   // (sculk lives deep down; nothing to hear it up here)
    listen(w, v, player);
  }
  // a Warden that has lost everyone wanders back towards whatever it last heard (in wardenAI); the warning
  // level slowly falls, a step every ten minutes without a shriek
  const st = warning(w);
  if (st.n > 0 && G.clock - st.at > 600) { st.n--; st.at = G.clock; }
}

function listen(w, v, player) {
  const X = Math.floor(v.x), Y = Math.floor(v.y), Z = Math.floor(v.z);
  let shrieker = null, sd = Infinity;
  for (let dy = -8; dy <= 8; dy++) {
    const y = Y + dy;
    if (y < 1 || y > CH - 2) continue;
    for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) {
      const id = w.getBlock(X + dx, y, Z + dz);
      if (id !== B.sculk_sensor && id !== B.sculk_shrieker) continue;
      const d = dx * dx + dy * dy + dz * dz;
      if (d > 64) continue;
      if (id === B.sculk_sensor) sensorClick(X + dx, y, Z + dz);
      else if (player && d < sd) { sd = d; shrieker = [X + dx, y, Z + dz]; }
    }
  }
  if (shrieker) shriek(w, shrieker[0], shrieker[1], shrieker[2], player);
}

function sensorClick(x, y, z) {
  const k = `${x},${y},${z}`;
  if ((cool.get(k) || 0) > G.clock) return;
  cool.set(k, G.clock + 1.5);
  sfx('sculk_click', { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
  if (G.net) G.net.vfx('sk', [x, y, z, 0]);
  sensorFx(x, y, z);
}
export function sensorFx(x, y, z) {
  if (!G.entities) return;
  for (let i = 0; i < 8; i++) G.entities.particles.spawn(x + 0.5 + (rand() - 0.5) * 0.5, y + 0.6, z + 0.5 + (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.4, 1 + rand(), (rand() - 0.5) * 0.4, 0.3, 0.9, 0.95, 0.08, 0.6, -0.2);
}

function shriek(w, x, y, z, player) {
  const k = `${x},${y},${z}`;
  if ((cool.get(k) || 0) > G.clock) return;
  // (one shriek every ten seconds or so, wherever it comes from)
  const st = warning(w);
  if (G.clock - st.last < 10) return;
  st.last = G.clock;
  cool.set(k, G.clock + 10);
  sfx('shriek', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, { vol: 1.4 });
  if (G.net) G.net.vfx('sk', [x, y, z, 1]);
  shriekFx(x, y, z);
  // a shrieker a player put down only shrieks
  if (w.getMeta(x, y, z) !== 1) return;
  for (const q of players()) if (!q.dead && q.mode === 'survival' && Math.hypot(q.pos.x - x, q.pos.y - y, q.pos.z - z) < 40) q.addEffect('darkness', 12);
  st.n = Math.min(4, st.n + 1);
  st.at = G.clock;
  if (st.n === 2 || st.n === 3) sfx('warden_near', { x: x + 0.5, y: y - 4, z: z + 0.5 }, { vol: st.n === 3 ? 1.2 : 0.8 });
  if (st.n >= 4) {
    // the Warden comes, unless one is already about
    if (G.entities.mobs.some((m) => m.type === 'warden' && !m.dead && Math.hypot(m.pos.x - x, m.pos.z - z) < 48)) return;
    const spot = wardenSpot(w, x, y, z);
    if (!spot) return;
    st.n = 3;   // (if it is lost, the very next shriek brings another)
    const m = G.entities.spawnMob('warden', spot.x, spot.y, spot.z, { emerge: true });
    if (m) { m.st = 'emerge'; m.stT = 0; if (player) m.anger.set(player, 40); }
    if (G.adv) G.adv.did('warden_called');
  }
}
export function shriekFx(x, y, z) {
  if (!G.entities) return;
  for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    G.entities.particles.spawn(x + 0.5 + Math.cos(a) * 0.3, y + 0.9 + r * 0.3, z + 0.5 + Math.sin(a) * 0.3, Math.cos(a) * 1.2, 1.6 + r * 0.4, Math.sin(a) * 1.2, 0.3, 0.8, 0.85, 0.12, 0.9, -0.1);
  }
}

// Somewhere near a shrieker with room for the Warden to stand
function wardenSpot(w, x, y, z) {
  for (let t = 0; t < 40; t++) {
    const sx = x + Math.round((rand() - 0.5) * 10), sz = z + Math.round((rand() - 0.5) * 10);
    for (let sy = y + 3; sy >= y - 4; sy--) {
      if (!w.isSolid(sx, sy - 1, sz) || boxBlocked(w, sx + 0.5, sy, sz + 0.5, 0.5, 2.95)) continue;
      return { x: sx + 0.5, y: sy, z: sz + 0.5 };
    }
  }
  return null;
}

// ---------------------------------------------------------------- Darkness
// The screen fades nearly black and back again, every couple of seconds, while the effect lasts
let dark = 0, cave = 0;
const BLACK_FOG = { r: 0.012, g: 0.014, b: 0.02 };
export function applyDarkness(dt) {
  const p = G.player;
  // Deep underground, where no daylight reaches, the fog fades to black instead of the sky's colour (as in
  // Minecraft), so a great cavern's far side is dark rather than bright
  let want0 = 0;
  if (p && G.world && G.dim === 'overworld' && p.pos.y < 50) {
    const L = G.world.getLight(Math.floor(p.pos.x), Math.floor(p.pos.y + 1.6), Math.floor(p.pos.z));
    if (L && L[0] < 6) want0 = Math.min(1, (6 - L[0]) / 4) * Math.min(1, (50 - p.pos.y) / 10);
  }
  cave += (want0 - cave) * Math.min(1, dt * 1.5);
  if (cave > 0.005) {
    const sh0 = R.shared, k = cave * 0.94, mixc = (c) => { c.r += (BLACK_FOG.r - c.r) * k; c.g += (BLACK_FOG.g - c.g) * k; c.b += (BLACK_FOG.b - c.b) * k; };
    mixc(sh0.uFogColor.value); R.scene.fog.color.copy(sh0.uFogColor.value);
    if (R.skyUniforms) { const su = R.skyUniforms; mixc(su.uTop.value); mixc(su.uHorizon.value); su.uSunset.value *= 1 - cave; su.uHalo.value *= 1 - cave; }
    if (R.sun) { R.sun.visible = R.moon.visible = R.clouds.visible = cave < 0.5 && R.sun.visible; R.stars.visible = R.stars.visible && cave < 0.5; }
  }
  const on = p && p.effects && p.effects.darkness > 0 && !p.dead && !wearing(p, 0, ID.resonite_helmet);   // (a resonite helmet keeps it out)
  const want = on ? 0.62 + 0.3 * Math.sin(G.clock * 2.4) : 0;
  dark += (want - dark) * Math.min(1, dt * (on ? 2 : 1.2));
  if (dark < 0.005) dark = 0;
  const sh = R.shared;
  sh.uDark.value = dark;
  if (!dark) return;
  const far = Math.max(6, sh.uFogFar.value * (1 - dark * 0.85));
  sh.uFogFar.value = far; sh.uFogNear.value = Math.min(sh.uFogNear.value, far * 0.3);
  sh.uFogColor.value.multiplyScalar(1 - dark);
  R.scene.fog.far = far; R.scene.fog.near = sh.uFogNear.value; R.scene.fog.color.copy(sh.uFogColor.value);
  if (R.skyUniforms) { R.skyUniforms.uTop.value.multiplyScalar(1 - dark); R.skyUniforms.uHorizon.value.multiplyScalar(1 - dark); }
}

// Down in the Deep Dark, now and then, a far-off groan out of the dark
let ambT = 20;
function darknessAmbience(dt) {
  const p = G.player;
  if (!p || p.pos.y > DARK_TOP + 2) return;
  ambT -= dt;
  if (ambT > 0) return;
  ambT = 25 + rand() * 40;
  const ch = G.world.getChunk(Math.floor(p.pos.x) >> 4, Math.floor(p.pos.z) >> 4);
  if (!ch || !ch.blocks.includes(B.sculk)) return;
  sfx('deep_dark', { x: p.pos.x + (rand() - 0.5) * 16, y: p.pos.y, z: p.pos.z + (rand() - 0.5) * 16 }, { vol: 0.7 });
}

// (a guest sees the sensors and shriekers go off near them)
const otherVfx = G.onVfx;
G.onVfx = (t, a) => {
  if (t === 'sk') {
    if (!Array.isArray(a) || !a.slice(0, 3).every(Number.isFinite)) return;
    const [x, y, z, kind] = a;
    if (kind === 1) { sfx('shriek', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, { vol: 1.4 }); shriekFx(x, y, z); }
    else { sfx('sculk_click', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }); sensorFx(x, y, z); }
    return;
  }
  if (otherVfx) otherVfx(t, a);
};

// ---------------------------------------------------------------- sculk catalysts (1.13.2)
// A creature that dies within 8 blocks of a sculk catalyst feeds it: the catalyst blooms, and sculk spreads over
// the ground where it fell, more of it the more experience the creature was worth, with now and then a sensor
// or a shrieker growing out of it (one that cannot call the Warden, as in Minecraft).
const spreadable = (id) => { const b = BLOCKS[id]; return !!(b && id && b.solid && b.opaque && b.hardness >= 0 && b.render === RENDER.CUBE && !b.light && id !== B.chest && id !== B.sculk && id !== B.sculk_catalyst && id !== B.spawner); };
G.onMobDied = (m, xp) => {
  const w = G.world;
  if (!w || w.empty || !isHost()) return;
  const X = Math.floor(m.pos.x), Y = Math.floor(m.pos.y), Z = Math.floor(m.pos.z);
  let cat = null;
  for (let dy = -8; dy <= 8 && !cat; dy++) for (let dz = -8; dz <= 8 && !cat; dz++) for (let dx = -8; dx <= 8; dx++) if (w.getBlock(X + dx, Y + dy, Z + dz) === B.sculk_catalyst) { cat = [X + dx, Y + dy, Z + dz]; break; }
  if (!cat) return;
  sfx('sculk_click', { x: cat[0] + 0.5, y: cat[1] + 1, z: cat[2] + 0.5 }, { vol: 1.2 });
  if (G.net) G.net.vfx('sk', [cat[0], cat[1], cat[2], 0]);
  sensorFx(cat[0], cat[1], cat[2]);
  let n = 3 + Math.min(20, (xp | 0) * 2);
  for (let t = 0; t < n * 4 && n > 0; t++) {
    const x = X + Math.round((rand() - 0.5) * 7), z = Z + Math.round((rand() - 0.5) * 7);
    for (let y = Y + 2; y >= Y - 3; y--) {
      if (!spreadable(w.getBlock(x, y, z)) || w.getBlock(x, y + 1, z) !== 0) continue;
      w.setBlock(x, y, z, B.sculk);
      const r = rand();
      if (r < 0.06) w.setBlock(x, y + 1, z, B.sculk_sensor);
      else if (r < 0.08) w.setBlock(x, y + 1, z, B.sculk_shrieker);
      n--;
      break;
    }
  }
};
