// Multiplayer. One player hosts: their browser runs the world (mobs, water, fire, furnaces, time of day)
// and the others join as guests. Guests send what they do to the host and draw what the host tells them.
// Messages travel through the Blockcraft server (server.js), which only relays them within a room code.
import * as THREE from 'three';
import { G, store, load } from './game.js';
import { validSkin, mySkin } from './skins.js';
import { R, itemModel, tintModel } from './render.js';
import { buildModel, holdInHand, lightAt, explosionFx, explosionDamage, spawnBlockParticles } from './entities.js';
import { decideUse, applyUse, CARS } from './mounts.js';
import { takePlaneInv } from './planes.js';
import { takeTurretList, spawnTurret, rememberPlayer } from './turret.js';
import { setCmd, takeCmd, triggerCmd, applyToMe } from './cmdblocks.js';
import { siloMsg, spawnSilo } from './silo.js';
import { craterMsg } from './warheads.js';
import { playerOut, buildMap, bwHostMsg, bwGuestMsg } from './bedwars.js';
import { decideTie } from './leads.js';
import { hatch } from './eggs.js';
import { BLOCKS, B, ITEMS } from './blocks.js';
import { packSlots, unpackSlots } from './inventory.js';
import { cleanEnch } from './enchant.js';
import { rayBox } from './physics.js';
import { sfx, blockSound } from './audio.js';
import { followWeather, weatherKind, weatherQuick } from './weather.js';

const r2 = (v) => Math.round(v * 100) / 100;
const MOB_RANGE = 72;          // guests see the host's mobs this far away
const FX_RANGE = 64;
const VFX_RANGE = 220;         // (missiles are seen from much further off)           // and arrows, potions and explosions this far
const ITEM_RANGE = 48;         // and dropped items this far
const CONTAINER_BLOCKS = new Set([B.chest, B.furnace, B.furnace_lit]);

export function serverURL() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  if (!/^https?:$/.test(location.protocol)) return null;
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
}

function containerSig(c) {
  return JSON.stringify([packSlots(c.slots), Math.round((c.burn || 0) * 10), Math.round(c.burnMax || 0), Math.round((c.cook || 0) * 10)]);
}

// ---------------------------------------------------------------- other players
function nameTag(text) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = '600 30px system-ui, sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 20;
  c.height = 42;
  g.font = font;
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 10, 22);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false });
  const s = new THREE.Sprite(mat);
  s.scale.set((c.width / c.height) * 0.28, 0.28, 1);
  s.renderOrder = 20;
  return s;
}

// Another player as seen by this browser. On the host it is also what mobs chase and hurt.
export class Avatar {
  look() { return this.skin || this.slot; }

  constructor(id, name, slot, skin = '') {
    this.id = id;
    this.netId = id;
    this.name = name;
    this.slot = slot;
    this.skin = skin;   // the skin they wear ('' for a player from before skins: told apart by shirt colour)
    this.isPlayer = true;
    this.remote = true;
    this.def = { name };
    this.ready = false;
    this.gone = false;
    this.pos = { x: 0, y: -200, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.hw = 0.3;
    this.h = 1.8;
    this.yaw = 0; this.pitch = 0;
    this.held = 0;
    this.dead = false;
    this.mode = 'survival';
    this.sleeping = false;
    this.sneaking = false;
    this.burning = false;
    this.hp = 20;
    this.effects = {};
    this.state = null;
    this.swings = 0;
    this.swingT = 1;
    this.phase = 0;
    this.hurtTime = 0;
    this.deathTime = 0;
    this.model = buildModel('player', this.look());
    R.scene.add(this.model.root);
    this.tag = nameTag(name);
    R.scene.add(this.tag);
    this.heldShown = -1;
    this.heldMesh = null;
    this.offId = 0;
    this.offShown = -1;
    this.offMesh = null;
    this.shield = 0;
    this.worn = '';
    this.model.root.visible = this.tag.visible = false;
  }

  // Armour shows on the model: it is rebuilt with whatever is worn now
  wear(worn) {
    this.worn = worn;
    const old = this.model;
    if (this.heldMesh) { this.heldMesh.parent.remove(this.heldMesh); this.heldMesh = null; }
    if (this.offMesh) { this.offMesh.parent.remove(this.offMesh); this.offMesh = null; }
    this.offShown = -1;
    this.model = buildModel('player', worn ? `${this.look()}|${worn}` : this.look());
    const root = this.model.root;
    root.position.copy(old.root.position);
    root.rotation.copy(old.root.rotation);
    root.visible = old.root.visible;
    R.scene.remove(old.root);
    old.mat.dispose();
    R.scene.add(root);
    this.heldShown = -1;
  }

  get eyeY() { return this.pos.y + 1.62 - (this.sneaking ? 0.12 : 0); }
  lookDir() {
    const cp = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp };
  }

  // On the host, whatever happens to this player is sent to their browser
  hurt(dmg, fromX, fromZ, kind, axe = false, by = null) {
    if (this.dead || this.mode !== 'survival') return;
    // (m: which mob did it, so the guest's Thorns can hurt it back)
    G.net.sendTo(this.id, { k: 'hurt', d: dmg, x: fromX, z: fromZ, c: kind, ax: axe ? 1 : undefined, m: by && by.netId != null ? by.netId : undefined });
    this.hurtTime = 0.35;
  }
  addEffect(n, t) { G.net.sendTo(this.id, { k: 'fx', n, t }); }

  // [x, y, z, yaw, pitch, held, flags, swings, hp, creative, [helmet, chestplate, leggings, boots], off hand]
  applyState(s) {
    const first = !this.state;
    this.state = s;
    this.yaw = s[3]; this.pitch = s[4];
    this.held = s[5];
    const f = s[6];
    const dead = !!(f & 1);
    if (dead && !this.dead) this.deathTime = 0;
    this.dead = dead;
    this.sneaking = !!(f & 2);
    this.sleeping = !!(f & 4);
    this.burning = !!(f & 16);
    this.gold = !!(f & 32);
    this.shield = f & 64 ? 1 : f & 128 ? 2 : 0;   // a shield is up: in the main hand, or the off hand
    this.ghost = !!(f & 256);   // spectating: there, and on the list, but not to be seen (or chased, or waited for)
    this.offId = s[11] | 0;
    this.seat = (s[12] | 0) / 100;   // riding: how high the seat is
    this.swim = !!s[13];
    if (s[7] !== this.swings) { if (!first) this.swingT = 0; this.swings = s[7]; }
    if (s[8] < this.hp) this.hurtTime = 0.35;
    this.hp = s[8];
    this.mode = s[9] ? 'creative' : 'survival';
    const worn = Array.isArray(s[10]) && s[10].some((v) => v) ? s[10].slice(0, 4).map((v) => v | 0).join(',') : '';
    if (worn !== this.worn) this.wear(worn);
    if (first || Math.hypot(s[0] - this.pos.x, s[1] - this.pos.y, s[2] - this.pos.z) > 8) { this.pos.x = s[0]; this.pos.y = s[1]; this.pos.z = s[2]; }
    this.ready = true;
  }

  update(dt) {
    const m = this.model, root = m.root, P = m.parts, s = this.state;
    if (!s) return;
    const ox = this.pos.x, oz = this.pos.z;
    const k = Math.min(1, dt * 14);
    this.pos.x += (s[0] - this.pos.x) * k;
    this.pos.y += (s[1] - this.pos.y) * k;
    this.pos.z += (s[2] - this.pos.z) * k;
    const hs = dt > 0 ? Math.min(8, Math.hypot(this.pos.x - ox, this.pos.z - oz) / dt) : 0;
    this.hurtTime -= dt;
    if (this.dead) this.deathTime += dt;
    const show = !this.dead || this.deathTime < 1.2;
    root.visible = show && !this.hidden && !this.ghost;
    this.tag.visible = show && !this.sneaking && !this.dead && !this.hidden && !this.ghost;

    this.phase += hs * dt * 4;
    const sw = Math.sin(this.phase) * Math.min(1, hs / 2) * 0.9;
    // (sitting on a mount, at its seat; stretched out, swimming)
    const seat = this.seat || 0;
    root.rotation.order = 'YXZ';
    root.position.set(this.pos.x, this.pos.y + (this.sleeping ? 0.3 : seat ? seat - 0.62 : this.swim ? 0.55 : 0), this.pos.z);
    let d = this.yaw + Math.PI - root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    root.rotation.y += d * Math.min(1, dt * 12);
    const lean = this.sleeping ? -Math.PI / 2 : this.swim ? 1.3 : 0;
    root.rotation.x = this.sleeping ? lean : root.rotation.x + (lean - root.rotation.x) * Math.min(1, dt * 8);
    root.rotation.z = this.dead ? Math.min(1, this.deathTime * 3) * Math.PI / 2 : 0;
    P.leg0.rotation.x = seat ? -1.4 : sw; P.leg1.rotation.x = seat ? -1.4 : -sw;
    P.arm1.rotation.x = this.shield === 2 ? -0.75 : -sw * 0.8 - (this.offId ? 0.3 : 0);
    // the right arm swings and holds things
    if (this.swingT < 1) {
      this.swingT = Math.min(1, this.swingT + dt / 0.3);
      P.arm0.rotation.x = -Math.sin(this.swingT * Math.PI) * 1.7 - 0.3;
    } else P.arm0.rotation.x = this.shield === 1 ? -0.75 : sw * 0.8 - (this.held ? 0.3 : 0);
    P.body.rotation.x = this.sneaking ? 0.45 : 0;
    m.inner.position.y = this.sneaking ? -0.15 : 0;
    P.head.rotation.x = Math.max(-1.4, Math.min(1.4, -this.pitch));
    if (this.held !== this.heldShown) this.showHeld();
    if (this.offId !== this.offShown) {
      this.offShown = this.offId;
      if (this.offMesh) { this.offMesh.parent.remove(this.offMesh); this.offMesh = null; }
      if (this.offId) { try { this.offMesh = holdInHand(this.model, this.offId, 10, true); } catch { /* not something that can be drawn */ } }
    }
    if (this.burning && Math.random() < dt * 12) {
      G.entities.particles.spawn(this.pos.x + (Math.random() - 0.5) * 0.6, this.pos.y + Math.random() * 1.8, this.pos.z + (Math.random() - 0.5) * 0.6, 0, 1, 0, 1, 0.6, 0.1, 0.1, 0.4, -0.05);
    }
    tintModel(root, lightAt(this.pos.x, this.pos.y + 1.2, this.pos.z), this.hurtTime > 0 ? 0.6 : 0);
    this.tag.position.set(this.pos.x, this.pos.y + (this.sleeping ? 0.9 : 2.15), this.pos.z);
  }

  showHeld() {
    this.heldShown = this.held;
    if (this.heldMesh) { this.heldMesh.parent.remove(this.heldMesh); this.heldMesh = null; }
    if (!this.held) return;
    try { this.heldMesh = holdInHand(this.model, this.held); } catch { /* not something that can be drawn */ }
  }

  dispose() {
    this.gone = true;
    R.scene.remove(this.model.root);
    R.scene.remove(this.tag);
    this.model.mat.dispose();
    this.tag.material.map.dispose();
    this.tag.material.dispose();
  }
}

// What this page knows how to do (the server's MIN_PAGE)
export const CAPS = 20;   // (20 knows two-byte blocks and a world 320 high, 19 the Deep Dark and the Sift, 18 Bed Wars' shops and upgrades, 17 Bed Wars, 16 helicopters)
// ---------------------------------------------------------------- session
export class Net {
  constructor(role, name) {
    this.role = role;
    this.name = name;
    this.id = role === 'host' ? 0 : -1;
    this.code = null;
    this.ws = null;
    this.players = new Map();     // id -> Avatar (everyone but this browser's player)
    this.out = [];                // block changes waiting to be sent
    this.stateT = 0; this.mobT = 0; this.timeT = 0; this.contT = 0; this.saveT = 0;
    this.lastSwing = 0; this.swings = 0;
    this.mobSeq = 0;
    this.mobIndex = new Map();
    this.proxies = new Map();     // guest: host mob id -> Mob copy
    this.watch = new Map();       // host: container key -> Set of guest ids looking at it
    this.openKey = null;          // guest: container this player has open
    this.tradeSig = '';
    this.itemSeq = 0;
    this.itemIndex = new Map();   // host: item id -> item
    this.itemProxies = new Map(); // guest: host item id -> item copy
    this.drops = [];              // guest: items waiting to be dropped by the host
    this.applying = false;
    this.breaking = false;
    this.closed = false;
    this.hostName = role === 'host' ? name : '';
    this.pendingHello = [];       // host: players who arrived while the world was still loading
    this.peerInfo = new Map();    // host: who each connection really is (from the server, not from them)
  }

  // ------------------------------------------------------------ connecting
  // Enter an online world. If nobody is in it, this player runs it (resolves { net, host }),
  // otherwise they join whoever does (resolves { net, snap }).
  // `mine` is this browser's copy of the player's own record, used only if the server lost theirs.
  // A failure worth trying again (server restarting or unreachable) rejects with err.retry set.
  static connect(worldId, account, haves, onStatus = () => {}, dim = null, mine = null, spec = false, watch = false) {
    const url = serverURL();
    if (!url) return Promise.reject(new Error('Multiplayer only works on the Blockcraft website.'));
    if (!account) return Promise.reject(new Error('Sign in to play online.'));
    const name = account.name;
    const net = new Net('pending', name);
    net.code = watch ? null : worldId;
    if (watch) net.solo = worldId;   // (an admin watching somebody's singleplayer world: watch.js)
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (msg, retry = false) => { if (!settled) { settled = true; reject(Object.assign(new Error(msg), { retry })); } net.shutdown(); };
      let ws;
      try { ws = new WebSocket(url); } catch { fail('Could not reach the multiplayer server.', true); return; }
      net.ws = ws;
      let timer = setTimeout(() => fail('The multiplayer server did not answer. Check your connection and try again.', true), 25000);
      ws.onopen = () => {
        onStatus('Joining…');
        if (watch) { ws.send(JSON.stringify({ t: 'watch', id: worldId, token: account.token, caps: CAPS })); return; }
        ws.send(JSON.stringify({ t: 'world', id: worldId, dim, token: account.token, haves, mine, spec: spec || undefined, caps: CAPS }));   // (caps: 15 leaves craters in unloaded land for later, 14 reads blocks saved as runs, 13 knows Keep Inventory, 12 keeps its own rewind points, 11 knows warheads, /tick and rewinding, 10 knows missile silos, 9 knows missile turrets, 8 knows planes and turrets, 7 knows pandas and polar bears, 6 knows sports cars and supercars, 5 knows cars, 4 keeps what is in bundles, 1 hides spectators, 2 reloads when an admin says so, 3 has weather and sets it and the time when told)
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        clearTimeout(timer);
        if (!settled) fail('Could not reach the multiplayer server. It only runs on the Blockcraft website.', true);
        else net.lost();
      };
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'error') { clearTimeout(timer); fail(m.msg, !!m.retry); return; }
        if (m.t === 'hostworld') {
          clearTimeout(timer);
          net.role = 'host'; net.id = 0; net.hostName = name;
          net.spec = !!m.spec;   // (spectating: the server agreed this player goes unseen)
          settled = true;
          resolve({ net, host: m, dim: m.dim, me: m.me || null, build: m.build });
          return;
        }
        if (m.t === 'joined') {
          net.role = 'client'; net.id = m.id;
          net.spec = !!m.spec;
          onStatus('Downloading the world…');
          // the world comes from the player who is running it: a big one over a slow connection takes a while
          clearTimeout(timer);
          timer = setTimeout(() => fail('The player running this world did not send it in time. Ask them to keep Blockcraft open on their screen, then try again.', true), 90000);
          net.send({ k: 'hello', name, skin: mySkin() });
          net.onWorld = (snap) => { clearTimeout(timer); settled = true; resolve({ net, snap, dim: m.dim, me: m.me || null, build: m.build }); };
          net.onKick = (msg) => { clearTimeout(timer); fail(msg); };
          return;
        }
        net.onRaw(m);
      };
    });
  }

  // The host sends the whole world to the server so it is kept even when everyone leaves
  uploadSave(data, v) { this.raw({ t: 'save', data, v }); }
  // Every player keeps their own record (inventory, position, dimension) on the server, and a copy here
  // in case the server ever loses it
  sendMe(data) {
    this.raw({ t: 'me', data });
    if (this.code && G.account) {
      store('online.' + this.code + '@me', { name: G.account.name, data });
      // which accounts have played this world in this browser: its spare copy is shown to them and nobody else
      const who = load('online.' + this.code + '@who'), me = G.account.name.toLowerCase();
      const list = Array.isArray(who) ? who : [];
      if (!list.includes(me)) store('online.' + this.code + '@who', [...list, me].slice(-20));
    }
  }

  raw(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  // Guests talk to the host; the host talks to everyone
  send(d) { this.raw({ t: 'to', to: this.role === 'client' ? 0 : '*', d }); }
  sendTo(id, d) { this.raw({ t: 'to', to: id, d }); }
  sendExcept(id, d) {
    const ids = [...this.players.keys()].filter((x) => x !== id);
    if (ids.length) this.raw({ t: 'to', to: ids, d });
  }
  sendNear(x, z, range, d, except = null) {
    const ids = [];
    for (const a of this.players.values()) if (a.id !== except && a.ready && Math.hypot(a.pos.x - x, a.pos.z - z) < range) ids.push(a.id);
    if (ids.length) this.raw({ t: 'to', to: ids, d });
  }

  shutdown() {
    this.closed = true;
    if (this.ws) { this.ws.onclose = null; try { this.ws.close(); } catch { /* already closed */ } }
    for (const a of this.players.values()) a.dispose();
    this.players.clear();
  }

  // Leaving on purpose (quit to title)
  close() {
    if (this.role === 'client') this.saveGuest();
    this.shutdown();
    if (G.net === this) G.net = null;
  }

  // The connection dropped by itself (or the server is restarting for an update): get back in. Whoever ran
  // the world goes first so they keep running it with their newest copy; everyone else follows.
  lost() {
    if (this.closed) return;
    this.shutdown();
    // (1.12.8) still in the world: it goes on as it is while this page gets back in behind the scenes (the world stays,
    // this closed connection stands in until then: see Game.softRejoin)
    if (G.net === this && !this.solo && G.state === 'playing' && G.world && G.worldMeta && G.worldMeta.online && G.game.softRejoin) {
      G.game.softRejoin(this, this.role === 'host' ? 700 : 2500 + Math.min(this.id, 8) * 400);
      return;
    }
    if (G.net === this) G.net = null;
    if (this.solo) { G.game.watchEnded(this.solo, this.hostName); return; }
    const wait = this.role === 'host' ? 700 : 2500 + Math.min(this.id, 8) * 400;
    G.game.rejoin(this.code, wait, this.restarting ? 'Blockcraft is updating' : 'Lost connection', 'Your world is saved. Reconnecting…');
  }

  onRaw(m) {
    if (m.t === 'msg') { this.onMsg(m.from, m.d); return; }
    if (m.t === 'peer') { this.peerInfo.set(m.id, { name: m.name, account: m.account, spec: !!m.spec }); return; }   // they say hello once their page is ready
    if (m.t === 'replaced') {
      // save everything first (the world if we run it, our inventory if not), then step aside
      if (this.role === 'host') G.game.saveNow();
      else this.saveGuest();
      this.shutdown();
      if (G.net === this) G.net = null;
      G.game.leaveOnline('You joined this world from another tab or device, so you left it here.');
      return;
    }
    if (m.t === 'restart') {
      // the server is about to restart (an update): send everything now
      this.restarting = true;
      if (this.role === 'host') G.game.saveNow();
      else this.saveGuest();
      return;
    }
    if (m.t === 'cmd') { G.ui.toast(String(m.msg || ''), 7); return; }   // (shown to you alone, not in the chat)
    if (m.t === 'admin') { this.adminDid(m); return; }
    if (m.t === 'left') { this.removePlayer(m.id); return; }
    if (m.t === 'rehost') {
      // whoever was running the world left: reconnect, and the first one back takes over
      this.saveGuest();
      this.shutdown();
      if (G.net === this) G.net = null;
      if (this.solo) { G.game.watchEnded(this.solo, this.hostName); return; }
      G.game.rejoin(this.code, m.wait || 0, this.hostName ? `${this.hostName} left. Taking over the world…` : 'Reconnecting to the world…');
    }
  }

  // An admin killed, kicked or banned this player
  adminDid(m) {
    const by = String(m.by || 'An admin').slice(0, 16);
    if (m.a === 'mode') { G.game.setMode(m.mode); return; }
    if (m.a === 'reload') {
      // save first (whoever runs the world sends it to the server), then load the page afresh and walk back in
      const code = this.code;
      if (this.role === 'host') G.game.saveNow(); else this.saveGuest();
      G.ui.toast('Updating the game…', 5);
      setTimeout(() => { location.href = location.pathname + (code ? '?world=' + code : ''); }, this.role === 'host' ? 1800 : 700);
      return;
    }
    if (m.a === 'goto') { G.game.teleport(m.x, m.top ? null : m.y, m.z); return; }
    // (the time and the weather are set by whoever runs the world, and reach everyone else from there)
    if (m.a === 'time') { if (this.role === 'host') G.game.setTime(m.v); return; }
    if (m.a === 'weather') { if (this.role === 'host') G.game.setWeatherNow(m.v, m.secs); return; }
    if (m.a === 'gamerule') { if (this.role === 'host') G.game.setKeepInv(!!m.v); return; }
    if (m.a === 'tick') { if (this.role === 'host') { if (m.v === 'step') G.game.tickStep(m.n); else G.game.setFrozen(m.v === 'freeze'); } return; }
    if (m.a === 'clearitems') { if (this.role === 'host') { const n = G.game.clearItems(); this.chat(null, `Cleared ${n} dropped item${n === 1 ? '' : 's'}.`); } return; }
    if (m.a === 'kill') {
      const p = G.player;
      if (p && !p.dead) { p.lastAttacker = by; p.die('admin'); }
      return;
    }
    // whoever ran the world saves it for everyone else first
    if (this.role === 'host') G.game.saveNow(); else this.saveGuest();
    this.shutdown();
    if (G.net === this) G.net = null;
    if (m.a === 'ban') G.game.signOut();
    G.game.leaveOnline(m.a === 'ban' ? `You were banned from multiplayer by ${by}${m.reason ? ': ' + String(m.reason).slice(0, 80) : '.'}` : `You were kicked from the world by ${by}.`);
  }

  // ------------------------------------------------------------ players
  // Who mobs can see: on the host that is everyone, on a guest only this player
  targets() {
    const out = [G.player];
    if (this.role === 'host') for (const a of this.players.values()) if (a.ready && !a.gone && !a.hidden && !a.ghost) out.push(a);   // (nothing goes for someone spectating)
    return out;
  }

  addPlayer(id, name, slot, skin) {
    if (this.role === 'host' && !this.solo && G.world && name) rememberPlayer(name);   // (for turrets' lists)
    let a = this.players.get(id);
    skin = validSkin(skin);
    if (a && a.name === name && (a.skin || '') === skin) return a;
    if (a) a.dispose();
    a = new Avatar(id, name, slot, skin);
    this.players.set(id, a);
    return a;
  }

  removePlayer(id) {
    const a = this.players.get(id);
    if (!a) return;
    a.dispose();
    this.players.delete(id);
    for (const s of this.watch.values()) s.delete(id);
    if (this.role === 'host' && !a.hidden) {
      this.chat(null, `${a.name} left the game`);
      this.send({ k: 'chat', t: `${a.name} left the game`, sys: 1 });
      this.sendRoster();
    }
  }

  // (`only`: just to that guest: someone spectating is told who is here without anyone being told of them)
  sendRoster(only = null) {
    // whoever is spectating is on nobody's list: not the one running the world, not a guest
    const l = this.spec ? [] : [[0, this.name, 0, mySkin()]];
    for (const a of this.players.values()) if (!a.hidden) l.push([a.id, a.name, a.slot, a.skin || '']);
    if (only !== null) this.sendTo(only, { k: 'roster', l }); else this.send({ k: 'roster', l });
  }

  // Someone who came in unseen (an admin spectating) stops spectating: from now on they are here like anyone
  // else. Whoever runs the world puts them on the list and says so; the server counts them among the players.
  appear() {
    if (!this.spec) return;
    this.spec = false;
    this.raw({ t: 'spec', v: 0 });
    if (this.role === 'host') { this.sendRoster(); this.announce(`${this.name} joined the game`); }
    else this.send({ k: 'show' });
  }

  allAsleep() {
    if (this.role !== 'host') return false;
    for (const a of this.players.values()) if (a.ready && !a.sleeping && !a.dead && !a.hidden && !a.ghost) return false;
    return true;
  }

  localState() {
    const p = G.player;
    const held = p.inv.held;
    const gold = p.armor.some((a) => a && ITEMS[a.id] && ITEMS[a.id].material === 'golden');
    const flags = (p.dead ? 1 : 0) | (p.sneaking && !p.flying ? 2 : 0) | (G.sleeping ? 4 : 0) | (p.flying ? 8 : 0) | (p.burning > 0 ? 16 : 0) | (gold ? 32 : 0)
      | (p.shieldUp ? (p.shieldHand === 1 ? 64 : 128) : 0) | (p.spectator ? 256 : 0);
    return [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z), r2(p.yaw), r2(p.pitch), held ? held.id : 0, flags, this.swings, Math.ceil(p.health), p.creative ? 1 : 0,
      p.armor.map((a) => (a ? a.id : 0)), p.off[0] ? p.off[0].id : 0, p.riding ? Math.round(p.riding.def.seat * 100) : 0, p.swimming ? 1 : 0];
  }

  chat(from, text) { G.ui.chatLine(from ? `<${from}> ${text}` : text, !from); }

  say(text) {
    text = String(text).trim().slice(0, 120);
    if (!text) return;
    // commands (/list, and for admins /kill, /ban...) go to the server, not to everyone
    // (/tpbiome is worked out here, where the land is known; the rest go to the server)
    if (/^\/(tpbiome|biome)(\s|$)/i.test(text)) { G.game.command(text); return; }
    if (text[0] === '/') { if (!this.solo) this.raw({ t: 'cmd', text }); else if (this.role === 'host') G.game.command(text); return; }
    if (this.spec) { G.ui.toast('You are spectating: nobody can hear you.', 4); return; }
    this.chat(this.name, text);
    if (this.role === 'host') this.send({ k: 'chat', n: this.name, t: text });
    else this.send({ k: 'chat', t: text });
  }

  announce(text) {
    this.chat(null, text);
    this.send({ k: 'chat', t: text, sys: 1 });
  }

  saveGuest() {
    if (!G.player || !G.world) return;
    this.sendMe(G.game.playerData(G.player));
  }

  // ------------------------------------------------------------ hooks called by the game
  // What someone wrote on a sign goes to everyone (through the host)
  signChanged(x, y, z, lines) { this.send({ k: 'sign', x, y, z, l: lines }); }

  blockChanged(x, y, z, id) {
    if (this.applying) return;
    this.out.push([x, y, z, id, G.world.getMeta(x, y, z), this.breaking ? 1 : 0]);
  }

  explosion(x, y, z, power) {
    const d = { k: 'boom', x: r2(x), y: r2(y), z: r2(z), pw: power };
    if (this.role === 'client') this.send(d);
    else this.sendNear(x, z, FX_RANGE, d);
  }

  // A missile or flares, from whoever fired them, to everyone in sight of them
  vfx(t, a) {
    const d = { k: 'vfx', t, a: a.map((v) => (typeof v === 'number' ? r2(v) : v)) };
    if (this.role === 'host') this.sendNear(a[0], a[2], VFX_RANGE, d);
    else this.send(d);
  }

  projectile(kind, a) {
    if (this.role !== 'host') return;
    this.sendNear(a[0], a[2], FX_RANGE, { k: kind, a: a.map((v) => (typeof v === 'number' ? r2(v) : v)) });
  }

  // Guest: the host drops the item, so everyone sees the same one
  requestDrop(id, count, x, y, z, vx, vy, vz, dmg, e) {
    const stub = { pickupDelay: 0.6, e: e || 0, a: [id, count, dmg, r2(x), r2(y), r2(z), r2(vx), r2(vy), r2(vz)] };
    this.drops.push(stub);
    return stub;
  }

  // ------------------------------------------------------------ fighting other players
  pickPlayer(ox, oy, oz, dx, dy, dz, maxDist) {
    let best = null, bt = maxDist;
    for (const a of this.players.values()) {
      if (!a.ready || a.dead) continue;
      const t = rayBox(ox, oy, oz, dx, dy, dz, a.pos.x - a.hw, a.pos.y, a.pos.z - a.hw, a.pos.x + a.hw, a.pos.y + a.h, a.pos.z + a.hw);
      if (t >= 0 && t < bt) { bt = t; best = a; }
    }
    return best ? { player: best, t: bt } : null;
  }

  pvp(a, dmg, x, z, fire = 0) {
    a.hurtTime = 0.35;
    const d = { d: Math.round(dmg * 100) / 100, x: r2(x), z: r2(z), ...(fire ? { f: fire } : {}) };
    if (this.role === 'host') this.sendTo(a.id, { k: 'hurt', ...d, c: 'player', by: this.name });
    else this.send({ k: 'pvp', to: a.id, ...d });
  }

  // Hurt by another player: knocked back even in Creative, damaged in Survival
  hurtByPlayer(d, by) {
    const p = G.player;
    if (!p || p.dead) return;
    if (p.creative) {
      const dx = p.pos.x - d.x, dz = p.pos.z - d.z, n = Math.hypot(dx, dz) || 1;
      p.vel.x += (dx / n) * 6; p.vel.z += (dz / n) * 6; p.vel.y = Math.max(p.vel.y, 5.5);
      return;
    }
    p.lastAttacker = by; p.lastHitAt = G.clock;
    p.hurt(+d.d || 0, d.x, d.z, 'player');
    if (d.f > 0) p.addEffect('burn', Math.min(8, +d.f));   // Fire Aspect
  }

  // A guest opening a chest or furnace gets the host's copy
  openContainer(x, y, z, type) {
    const w = G.world;
    const key = `${x},${y},${z}`;
    let c = w.containers.get(key);
    if (!c) {
      c = type === 'chest' ? { type, slots: new Array(27).fill(null) } : { type, slots: [null, null, null], burn: 0, burnMax: 0, cook: 0 };
      c.x = x; c.y = y; c.z = z;
      w.containers.set(key, c);
    }
    c.pending = true;
    c.sig = containerSig(c);
    this.openKey = key;
    this.send({ k: 'co', x, y, z, t: type });
    return c;
  }

  // ------------------------------------------------------------ incoming
  applyBlocks(l, from) {
    const w = G.world;
    if (!w) return;
    const p = G.player;
    this.applying = true;
    try {
      for (const [x, y, z, id, meta, brk] of l) {
        const key = `${x},${y},${z}`;
        const old = w.getBlock(x, y, z);
        w.setBlockAnywhere(x, y, z, id, meta);
        if (brk && old && p && Math.abs(x - p.pos.x) < 40 && Math.abs(z - p.pos.z) < 40) {
          spawnBlockParticles(x, y, z, old);
          blockSound(BLOCKS[old].sound, 'break', { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
        }
        if (id === B.fire) w.fires.set(key, { t: 0, age: 0 });
        if (this.role !== 'host') continue;
        // what Game.placeBlock and Game.ignite would have set up
        G.game.trackBlock(x, y, z, id);
        const c = w.containers.get(key);
        if (c && !CONTAINER_BLOCKS.has(id)) {
          // a guest broke a chest or furnace: its contents spill out
          for (const s of c.slots) if (s) G.entities.dropStack(s, x + 0.5, y + 0.5, z + 0.5);
          w.containers.delete(key);
          if (G.ui.container && G.ui.container.data === c) G.ui.back();
        }
      }
    } finally { this.applying = false; }
  }

  onMsg(from, d) {
    if (!d || typeof d !== 'object') return;
    if (this.role === 'host') this.onHostMsg(from, d);
    else this.onGuestMsg(d);
  }

  onHostMsg(from, d) {
    if (this.solo && d.k !== 'hello' && d.k !== 'p') return;   // (an admin watching a singleplayer world touches nothing: see watch.js)
    const a = this.players.get(from);
    const w = G.world;
    switch (d.k) {
      case 'hello': {
        // still loading the world ourselves: answer once it is ready
        if (!w || G.state === 'title' || !G.player) { this.pendingHello.push([from, d]); return; }
        const used = new Set([...this.players.values()].map((x) => x.slot));
        let slot = 1;
        while (used.has(slot)) slot++;
        // the server told us who this is when they connected; their items are saved under that account
        const info = this.peerInfo.get(from);
        if (!info) return;
        const name = info.name;
        const a = this.addPlayer(from, name, slot, typeof d.skin === 'string' ? d.skin : '');
        a.account = info.account;
        a.hidden = !!info.spec;
        this.sendTo(from, G.game.worldSnapshot(info.account, name));
        if (a.hidden) { this.sendRoster(from); break; }   // spectating: nobody is told, and they are not on the list
        this.sendRoster();
        this.announce(`${name} joined the game`);
        break;
      }
      case 'p': if (a) a.applyState(d.s); break;
      case 'show':
        // (someone who was spectating unseen has stepped into the world)
        if (!a || !a.hidden) return;
        a.hidden = false;
        { const info = this.peerInfo.get(from); if (info) info.spec = false; }
        this.sendRoster();
        this.announce(`${a.name} joined the game`);
        break;
      case 'bs':
        if (!Array.isArray(d.l)) return;
        this.applyBlocks(d.l, from);
        this.sendExcept(from, { k: 'bs', l: d.l });
        break;
      case 'pvp': {
        if (!a) return;
        if (d.to === 0) this.hurtByPlayer(d, a.name);
        else if (this.players.has(d.to)) this.sendTo(d.to, { k: 'hurt', d: d.d, x: d.x, z: d.z, c: 'player', by: a.name, f: d.f });
        break;
      }
      case 'drop':
        for (const s of Array.isArray(d.l) ? d.l : []) {
          const [id, count, dmg, x, y, z, vx, vy, vz, pd, e] = s;
          if (!ITEMS[id] || !(count > 0) || count > 64 * 40) continue;
          const it = G.entities.dropItem(id, count | 0, x, y, z, vx, vy, vz, dmg, cleanEnch(e));
          if (it) it.pickupDelay = Math.min(3, +pd || 0.6);
        }
        break;
      case 'pick': {
        const it = this.itemIndex.get(d.n);
        if (!a || a.hidden || a.ghost || !it || it.removed || it.age < it.pickupDelay - 0.3) return;
        if (Math.hypot(a.pos.x - it.pos.x, a.pos.z - it.pos.z) > 5) return;
        const give = Math.min(it.count, Math.max(0, d.r | 0));
        if (!give) return;
        it.count -= give;
        if (!it.count) it.removed = true;
        this.sendTo(from, { k: 'got', i: it.id, c: give, d: it.dmg || 0, e: it.e || undefined });
        break;
      }
      case 'hit': {
        const m = this.mobIndex.get(d.id);
        if (!m || m.dead || m.removed) return;
        if (m.invul < 0.15) m.invul = 0;   // the guest already waited out the cooldown; allow for network jitter
        const f = d.f && typeof d.f === 'object' ? d.f : null;
        m.hurt(+d.d || 0, d.x, d.z, d.p ? 'remote' : false, d.kb ?? 1, a || null, f ? { fire: Math.min(8, +f.fire || 0), loot: Math.min(3, f.loot | 0), arrow: +f.arrow || 0, bolt: f.bolt ? 1 : 0, shot: f.shot | 0, fb: f.fb ? 1 : 0 } : null);
        break;
      }
      case 'mu': {
        const m = this.mobIndex.get(d.id);
        if (m && !m.removed && m.def.mount) this.sendTo(from, { k: 'mur', id: d.id, r: decideUse(m, from, d.i | 0, !!d.s) });
        break;
      }
      case 'bwout': if (a && a.name) playerOut(a.name); break;   // (a guest is out of Bed Wars)
      case 'bwx': if (a && a.name && !a.hidden) bwHostMsg(d, a); break;   // (Bed Wars: upgrades bought, a killer's take)
      case 'tie': decideTie(from, d.x | 0, d.y | 0, d.z | 0); break;   // (a guest at a fence post with their leads)
      case 'egg': {
        // (a guest used a spawn egg, near where they are, in a world in Creative)
        if (!a || !w || ![d.x, d.y, d.z, d.yaw].every(Number.isFinite) || Math.hypot(d.x - a.pos.x, d.y - a.pos.y, d.z - a.pos.z) > 12) return;
        hatch(String(d.t), d.x, d.y, d.z, d.yaw);
        break;
      }
      case 'mo': {
        const m = this.mobIndex.get(d.id);
        if (m && m.riderId === from) { m.riderId = null; m.vDirty = true; }
        break;
      }
      case 'bo': {
        if (!a || !w || ![d.x, d.y, d.z, d.yaw].every(Number.isFinite) || Math.hypot(d.x - a.pos.x, d.y - a.pos.y, d.z - a.pos.z) > 8) return;
        if (d.t === 'turret' || d.t === 'missile_turret') { spawnTurret(d.x, d.y, d.z, d.yaw, a.name || 'player', d.t); break; }
        if (d.t === 'missile_silo') { spawnSilo(d.x, d.y, d.z, d.yaw, a.name || 'player'); break; }
        const m = G.entities.spawnMob(CARS[d.t] || 'boat', d.x, d.y, d.z);
        m.yaw = d.yaw;
        break;
      }
      case 'fbr': {
        // (a guest hit a fireball back: the nearest one to where they say it was)
        if (!a || ![d.x, d.y, d.z, d.dx, d.dy, d.dz].every(Number.isFinite)) return;
        if (G.entities.reflectFireball) G.entities.reflectFireball(d.x, d.y, d.z, { x: d.dx, y: d.dy, z: d.dz });
        break;
      }
      case 'stare': {
        const m = this.mobIndex.get(d.id);
        if (!m || m.dead || m.angry) return;
        m.angry = true; m.angryTime = 0; m.retarget = 0; m.attacker = a;
        sfx('shade', m.pos, { vol: 1.2 });
        break;
      }
      case 'co': {
        const c = G.game.container(d.x | 0, d.y | 0, d.z | 0, d.t === 'furnace' ? 'furnace' : 'chest');
        const key = `${d.x | 0},${d.y | 0},${d.z | 0}`;
        for (const s of this.watch.values()) s.delete(from);
        if (!this.watch.has(key)) this.watch.set(key, new Set());
        this.watch.get(key).add(from);
        c.netSig = containerSig(c);
        this.sendTo(from, { k: 'c', key, ...this.containerMsg(c) });
        break;
      }
      case 'cc': for (const s of this.watch.values()) s.delete(from); break;
      // a guest took what a furnace had smelted, and the experience it kept
      case 'fx0': { const c = w && w.containers.get(String(d.key)); if (c) c.xp = 0; break; }
      case 'c': {
        const c = w && w.containers.get(d.key);
        if (!c || !Array.isArray(d.s)) return;
        unpackSlots(d.s, c.slots.length).forEach((s, i) => { c.slots[i] = s; });
        c.netSig = containerSig(c);
        const watchers = [...(this.watch.get(d.key) || [])].filter((id) => id !== from);
        if (watchers.length) this.raw({ t: 'to', to: watchers, d: { k: 'c', key: d.key, ...this.containerMsg(c) } });
        if (G.ui.container && G.ui.container.data === c) G.ui.refreshContainer();
        break;
      }
      // a guest traded with one of the villagers: it wears the offer out and the villager learns from it
      case 'tu': {
        const m = this.mobIndex.get(d.id);
        if (m && m.trades && !m.dead) m.traded(d.i | 0, Math.max(1, Math.min(64, d.n | 0)));
        break;
      }
      // a guest wants the bed a villager is sleeping in
      case 'vw': G.entities.wakeVillagerAt(d.x | 0, d.y | 0, d.z | 0); break;
      // command blocks: only someone in Creative may set one up or try it out; anyone may set one off
      case 'cbset': if (a && a.mode === 'creative') setCmd(d.x | 0, d.y | 0, d.z | 0, d.d, from); break;
      case 'cbrun': if (a && ['click', 'plate', 'test'].includes(d.why)) triggerCmd(d.x | 0, d.y | 0, d.z | 0, d.why, a.mode === 'creative'); break;
      case 'sign':
        G.game.setSign(d.x | 0, d.y | 0, d.z | 0, d.l, true);
        this.sendExcept(from, { k: 'sign', x: d.x | 0, y: d.y | 0, z: d.z | 0, l: G.game.signText(d.x | 0, d.y | 0, d.z | 0) });
        break;
      case 'chat': {
        if (!a || a.hidden) return;
        const t = String(d.t || '').slice(0, 120);
        if (d.sys) { this.chat(null, t); this.sendExcept(from, { k: 'chat', t, sys: 1 }); }
        else { this.chat(a.name, t); this.sendExcept(from, { k: 'chat', n: a.name, t }); }
        break;
      }
      // a guest's missile or flares: seen here, and passed on to everyone near
      case 'vfx':
        if (!a || !Array.isArray(d.a) || (d.t !== 'ms' && d.t !== 'fl')) return;
        if (G.onVfx) G.onVfx(d.t, d.a);
        this.sendNear(+d.a[0] || 0, +d.a[2] || 0, VFX_RANGE, { k: 'vfx', t: d.t, a: d.a.slice(0, 9) }, from);
        break;
      // a guest's plane's slots, or a turret's list, as they set them
      case 'pinv': { const m = this.mobIndex.get(d.id); if (m && m.riderId === from) takePlaneInv(m, d.inv); break; }
      // a guest loads, unloads or launches a missile silo near them
      case 'silo': { const m = this.mobIndex.get(d.id); if (m && a && Math.hypot(m.pos.x - a.pos.x, m.pos.z - a.pos.z) < 10) siloMsg(m, d, a.name); break; }
      case 'tlist': { const m = this.mobIndex.get(d.id); if (m && a && Math.hypot(m.pos.x - a.pos.x, m.pos.z - a.pos.z) < 10) takeTurretList(m, d.off); break; }
      case 'boom':
        explosionFx(d.x, d.y, d.z, d.pw);
        explosionDamage(d.x, d.y, d.z, d.pw, a, false);
        this.sendNear(d.x, d.z, FX_RANGE, d, from);
        break;
      case 'save': if (a && a.account && d.d && w) { w.guests[a.account] = d.d; } break;
      default: break;
    }
  }

  onGuestMsg(d) {
    const w = G.world, p = G.player;
    switch (d.k) {
      case 'world': this.hostName = d.host === '' ? '' : d.host || 'the host'; if (this.onWorld) { const f = this.onWorld; this.onWorld = null; f(d); } break;
      case 'kick': if (this.onKick) this.onKick(d.msg); break;
      case 'roster': {
        const keep = new Set();
        for (const [id, name, slot, skin] of d.l) {
          if (id === this.id) continue;
          keep.add(id);
          this.addPlayer(id, name, slot, skin);
        }
        for (const id of [...this.players.keys()]) if (!keep.has(id)) { this.players.get(id).dispose(); this.players.delete(id); }
        break;
      }
      case 'ps': for (const s of d.l) { const a = this.players.get(s[0]); if (a) a.applyState(s.slice(1)); } break;
      case 'bs': if (w) this.applyBlocks(d.l, 0); break;
      case 'm': {
        if (!w) return;
        for (const a of d.l) {
          const m = this.proxies.get(a[0]);
          if (m && !m.removed) {
            m.applyNet(a);
            if (a[9] && m.def.villager) m.applyVillager(a[9]);   // (a villager sent again has changed: a new level, a new job)
            if (a[9]) m.applyGear(a[9]);   // (and a mount: saddled, armoured, tamed, or someone has got on or off)
          }
          else if (a[9]) this.proxies.set(a[0], G.entities.spawnProxy(a));
        }
        for (const id of d.g) {
          const m = this.proxies.get(id);
          if (m && !m.dead) m.removed = true;
          this.proxies.delete(id);
        }
        for (const a of d.it || []) {
          const it = this.itemProxies.get(a[0]);
          if (it && !it.removed) { it.net = { x: a[1], y: a[2], z: a[3] }; it.count = a[4]; }
          else if (a.length > 5) this.itemProxies.set(a[0], G.entities.spawnItemProxy(a));
        }
        for (const id of d.ig || []) {
          const it = this.itemProxies.get(id);
          if (it) it.removed = true;
          this.itemProxies.delete(id);
        }
        break;
      }
      case 'mur': {
        const m = this.proxies.get(d.id);
        if (m && p && d.r && typeof d.r === 'object') applyUse(p, m, d.r);
        break;
      }
      case 'hurt':
        if (!p || p.dead) return;
        if (d.c === 'player') this.hurtByPlayer(d, d.by);
        else p.hurt(+d.d || 0, d.x ?? null, d.z ?? null, d.c, !!d.ax, d.m != null ? this.proxies.get(d.m) || null : null);
        break;
      // a mob this player killed: its experience, and the kill counts for their achievements
      case 'xp': if (p) G.entities.gotKill({ t: String(d.t || ''), x: +d.x || 0, y: +d.y || 0, z: +d.z || 0, n: Math.min(2000, d.n | 0), a: +d.a || 0, b: d.b ? 1 : 0, s: d.s | 0, f: d.f ? 1 : 0, e: d.e ? 1 : 0 }); break;
      case 'fx': if (p && !p.dead) p.addEffect(d.n, +d.t || 0); break;
      case 'got': {
        if (!p) return;
        const e = cleanEnch(d.e);
        const left = p.inv.add(d.i, d.c, d.d, e);
        sfx('pop', null, { vol: 0.5 });
        G.ui.invChanged();
        if (left) G.entities.dropItem(d.i, left, p.pos.x, p.pos.y + 1, p.pos.z, undefined, undefined, undefined, d.d, e);
        break;
      }
      case 't':
        G.time = d.t; G.day = d.d; G.nightsNoSleep = d.n;
        if (d.w) followWeather(d.w, d.q);
        break;
      case 'wake':
        if (G.sleeping) { G.game.wakeUp(); G.ui.toast('Good morning'); }
        break;
      case 'c': {
        const c = w && w.containers.get(d.key);
        if (!c) return;
        unpackSlots(d.s, c.slots.length).forEach((s, i) => { c.slots[i] = s; });
        c.burn = d.b || 0; c.burnMax = d.bm || 0; c.cook = d.ck || 0; c.xp = +d.xp || 0;
        c.pending = false;
        c.sig = containerSig(c);
        if (G.ui.container && G.ui.container.data === c) G.ui.refreshContainer();
        break;
      }
      case 'cx': {
        const c = w && w.containers.get(d.key);
        if (c && G.ui.container && G.ui.container.data === c) G.ui.back();
        if (w) w.containers.delete(d.key);
        break;
      }
      case 'chat': this.chat(d.sys ? null : d.n, String(d.t || '')); break;
      case 'sign': G.game.setSign(d.x | 0, d.y | 0, d.z | 0, d.l, true); break;
      case 'cbset': takeCmd(d.x | 0, d.y | 0, d.z | 0, d.d); break;
      case 'cbx': applyToMe(d); break;
      case 'boom': explosionFx(d.x, d.y, d.z, d.pw); break;
      case 'crater': craterMsg(d); break;
      case 'frz': if (d.st) { G.game.setFrozen(true, true); G.game.tickStep(d.st, true); } else G.game.setFrozen(!!d.v, true); break;
      case 'rw': G.game.rewoundByHost(d); break;
      case 'rwp': G.game.keepMyPoint(d.t); break;
      case 'kinv': G.game.setKeepInv(!!d.v, true); break;
      case 'bw': if (w && d.s && typeof d.s === 'object') w.flags.bw = d.s; break;   // (Bed Wars: the game as it stands)
      case 'bwreset': if (w) buildMap(w, false); break;
      case 'bwx': if (w) bwGuestMsg(d); break;
      case 'ar': { const a = d.a; G.entities.spawnArrow(a[0], a[1], a[2], a[3], a[4], a[5], 'fx', { effect: a[6] ? 'slow' : null, bullet: a[7] ? 'bullet' : null, tracer: a[7] === 2 }); break; }
      case 'vfx': if (G.onVfx) G.onVfx(d.t, d.a); break;
      case 'th': { const a = d.a; G.entities.spawnPotion(a[0], a[1], a[2], a[3], a[4], a[5], a[6], true); break; }
      case 'fb': case 'ac': case 'cb': case 'sk': G.entities.projectileFx(d.k, d.a); break;
      default: break;
    }
  }

  containerMsg(c) {
    return { s: packSlots(c.slots), b: Math.round((c.burn || 0) * 10) / 10, bm: c.burnMax || 0, ck: Math.round((c.cook || 0) * 10) / 10, xp: Math.round((c.xp || 0) * 100) / 100 };
  }

  // ------------------------------------------------------------ every frame
  update(dt) {
    if (this.closed || !G.world || !G.player) return;
    // the server is told where this player is every few seconds (for admins, and for where they were last seen)
    this.atT = (this.atT || 0) - dt;
    if (this.atT <= 0) { this.atT = 3; const q = G.player.pos; this.raw({ t: 'at', x: q.x, y: q.y, z: q.z }); }
    this.saveT -= dt;
    if (this.saveT <= 0) { this.saveT = 5; this.saveGuest(); }
    for (const a of this.players.values()) a.update(dt);
    // count this player's arm swings so others see them
    if (R.swing > this.lastSwing + 0.2) this.swings = (this.swings + 1) % 1000;
    this.lastSwing = R.swing;

    this.stateT -= dt;
    if (this.stateT <= 0) {
      this.stateT = 1 / 15;
      const me = this.localState();
      if (this.role === 'client') this.send({ k: 'p', s: me });
      else if (this.players.size) {
        const l = [[0, ...me]];
        for (const a of this.players.values()) if (a.state) l.push([a.id, ...a.state]);
        this.send({ k: 'ps', l });
      }
    }
    if (this.out.length) {
      this.send({ k: 'bs', l: this.out });
      this.out = [];
    }
    if (this.drops.length) {
      this.send({ k: 'drop', l: this.drops.map((s) => [...s.a, s.pickupDelay, s.e]) });
      this.drops = [];
    }
    if (this.role === 'host') this.hostTick(dt);
    else this.guestTick(dt);
  }

  hostTick(dt) {
    if (this.pendingHello.length && G.player) {
      const list = this.pendingHello;
      this.pendingHello = [];
      for (const [from, d] of list) this.onHostMsg(from, d);
    }
    this.mobT -= dt;
    if (this.mobT <= 0) { this.mobT = 0.1; this.syncMobs(); }
    this.timeT -= dt;
    if (this.timeT <= 0 && this.players.size) {
      this.timeT = 1;
      this.send({ k: 't', t: G.time, d: G.day || 0, n: G.nightsNoSleep || 0, w: weatherKind(), q: weatherQuick() ? 1 : undefined });
    }
    this.contT -= dt;
    if (this.contT <= 0) {
      this.contT = 0.2;
      const w = G.world;
      for (const [key, ids] of this.watch) {
        if (!ids.size) { this.watch.delete(key); continue; }
        const c = w.containers.get(key);
        if (!c) { this.raw({ t: 'to', to: [...ids], d: { k: 'cx', key } }); this.watch.delete(key); continue; }
        const sig = containerSig(c);
        if (sig !== c.netSig) { c.netSig = sig; this.raw({ t: 'to', to: [...ids], d: { k: 'c', key, ...this.containerMsg(c) } }); }
      }
    }
  }

  syncMobs() {
    const mobs = G.entities.mobs, items = G.entities.items;
    this.mobIndex.clear();
    for (const m of mobs) {
      if (!m.netId) m.netId = ++this.mobSeq;
      this.mobIndex.set(m.netId, m);
    }
    this.itemIndex.clear();
    for (const it of items) {
      if (!it.netId) it.netId = ++this.itemSeq;
      this.itemIndex.set(it.netId, it);
    }
    for (const a of this.players.values()) {
      if (!a.ready) continue;
      const known = a.known || (a.known = new Set());
      const l = [], seen = new Set();
      for (const m of mobs) {
        if (m.removed) continue;
        const d = Math.hypot(m.pos.x - a.pos.x, m.pos.z - a.pos.z);
        if (d > (known.has(m.netId) ? MOB_RANGE + 8 : MOB_RANGE)) continue;
        seen.add(m.netId);
        const st = m.netState();
        if (!known.has(m.netId) || m.vDirty) { st.push(m.netSpawn()); known.add(m.netId); }
        l.push(st);
      }
      const g = [];
      for (const id of known) if (!seen.has(id)) { g.push(id); known.delete(id); }
      // items: sent when they first come in range, then only when they move or change
      const ki = a.knownItems || (a.knownItems = new Map());
      const it = [], ig = [], iseen = new Set();
      for (const e of items) {
        if (e.removed) continue;
        const d = Math.hypot(e.pos.x - a.pos.x, e.pos.z - a.pos.z);
        if (d > (ki.has(e.netId) ? ITEM_RANGE + 8 : ITEM_RANGE)) continue;
        iseen.add(e.netId);
        const x = r2(e.pos.x), y = r2(e.pos.y), z = r2(e.pos.z);
        const sig = `${x},${y},${z},${e.count}`;
        if (!ki.has(e.netId)) it.push([e.netId, x, y, z, e.count, e.id, e.dmg || 0, Math.max(0, r2(e.pickupDelay - e.age)), ...(e.e ? [e.e] : [])]);
        else if (ki.get(e.netId) !== sig) it.push([e.netId, x, y, z, e.count]);
        ki.set(e.netId, sig);
      }
      for (const id of ki.keys()) if (!iseen.has(id)) { ig.push(id); ki.delete(id); }
      if (l.length || g.length || it.length || ig.length) this.sendTo(a.id, { k: 'm', l, g, it, ig });
    }
    for (const m of mobs) m.vDirty = false;
  }

  guestTick(dt) {
    this.contT -= dt;
    if (this.contT <= 0) {
      this.contT = 0.15;
      const ui = G.ui.container;
      const c = ui && (ui.kind === 'chest' || ui.kind === 'furnace') ? ui.data : null;
      const key = c ? `${c.x},${c.y},${c.z}` : null;
      if (key !== this.openKey) {
        if (this.openKey) this.send({ k: 'cc' });
        this.openKey = key;
      }
      if (c && !c.pending) {
        const sig = containerSig(c);
        if (sig !== c.sig) { c.sig = sig; this.send({ k: 'c', key, s: packSlots(c.slots) }); }
      }
    }
  }
}
