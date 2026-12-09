// Bed Wars (1.12.8): an online world made for it (`kind: 'bedwars'`): islands floating in empty sky, one for each of
// up to four teams, with a bed, a spawner that drops iron and gold, and a shopkeeper who sells for them; emeralds
// appear on the island in the middle. While your team's bed stands you come back a few seconds after dying; once it
// is broken, the next death puts you out. The last team with anyone left wins, and the islands are made afresh for
// the next round.
//
// Whoever runs the world runs the game (`world.flags.bw`: the phase, the teams' beds, who is on which team and who
// is out) and sends it to everyone ('bw'); each player looks after their own deaths and says when they are out
// ('bwout'). The islands are always the same blocks (`mapBlocks`), so a new round puts every block in the arena back
// as it was, on every player's copy at once ('bwreset'), without sending the blocks.
import { G } from './game.js';
import { B, ID, BLOCKS } from './blocks.js';
import { sfx } from './audio.js';
import { CH } from './constants.js';
import { ckey } from './world.js';
import { PROFESSIONS } from './villagers.js';

export const BW_Y = 64;   // the height of the islands' tops
const D = 42;             // how far each team's island is from the middle
const ARENA = 90;         // everything within this many blocks of the middle is the arena
export const TEAMS = [
  { name: 'Red', wool: 'red_wool', css: '#ff5a50', at: [0, -D], bed: 0 },
  { name: 'Blue', wool: 'blue_wool', css: '#5a8cff', at: [D, 0], bed: 1 },
  { name: 'Green', wool: 'lime_wool', css: '#58e05a', at: [0, D], bed: 2 },
  { name: 'Yellow', wool: 'yellow_wool', css: '#ffd84a', at: [-D, 0], bed: 3 },
];
const isBW = () => !!(G.worldMeta && G.worldMeta.kind === 'bedwars' && G.world);
const isHost = () => !(G.net && G.net.role === 'client');
const me = () => (G.net ? G.net.name : (G.account && G.account.name) || 'me');
export const bwState = () => (G.world && G.world.flags.bw) || null;

// ---------------------------------------------------------------- the islands
// Every block of the arena as it is at the start of a round: "x,y,z" -> id | meta << 8. Each team's island looks back
// towards the middle: its bed at the far end, its spawner at the near end, its shopkeeper to one side.
let MAP = null;
export function mapBlocks() {
  if (MAP) return MAP;
  MAP = new Map();
  const put = (x, y, z, id, meta = 0) => MAP.set(`${x},${y},${z}`, id | (meta << 8));
  const pad = (cx, cz, r, top) => {
    for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
      put(cx + x, BW_Y, cz + z, top);
      if (Math.abs(x) < r && Math.abs(z) < r) put(cx + x, BW_Y - 1, cz + z, B.end_stone);
      if (Math.abs(x) < r - 1 && Math.abs(z) < r - 1) put(cx + x, BW_Y - 2, cz + z, B.end_stone);
    }
  };
  // the middle: stone bricks round an emerald spawner
  pad(0, 0, 5, B.stone_bricks);
  put(0, BW_Y, 0, B.emerald_block);
  for (const t of TEAMS) {
    const [cx, cz] = t.at, ox = Math.sign(cx), oz = Math.sign(cz);   // (outward, away from the middle)
    pad(cx, cz, 4, B[t.wool]);
    // the bed, three blocks out from the island's middle, along the edge
    const m = Math.abs(ox) ? (ox > 0 ? 1 : 3) : (oz > 0 ? 2 : 0);   // (which way its head points, as when placed)
    const hd = [[0, -1], [1, 0], [0, 1], [-1, 0]][m];
    const fx = cx + ox * 3 - hd[0] * 0, fz = cz + oz * 3;
    const bx = Math.abs(ox) ? fx : cx, bz = Math.abs(oz) ? fz : cz;
    put(bx, BW_Y + 1, bz, B.bed_foot, [2, 3, 0, 1][m]);
    put(bx + hd[0], BW_Y + 1, bz + hd[1], B.bed_head, [2, 3, 0, 1][m]);
    t.bedAt = [[bx, BW_Y + 1, bz], [bx + hd[0], BW_Y + 1, bz + hd[1]]];
    // the spawner, at the edge nearest the middle
    t.gen = [cx - ox * 3, BW_Y, cz - oz * 3];
    put(t.gen[0], BW_Y, t.gen[2], B.iron_block);
    t.spawn = [cx + 0.5, BW_Y + 1, cz + 0.5];
    t.shop = [cx + (oz ? 3 : 0) + 0.5, BW_Y + 1, cz + (ox ? 3 : 0) + 0.5];
  }
  return MAP;
}
const teamOf = (name) => { const s = bwState(); return s && s.team && Number.isInteger(s.team[name]) ? s.team[name] : -1; };

// The islands put in place for a new world (before any land is made), or put back for a new round: every block in the
// arena that differs from the islands goes back to what it was (blocks people placed go, broken ones come back)
export function buildMap(w, fresh) {
  const M = mapBlocks();
  const set = (x, y, z, v) => {
    if (w.chunks.get(ckey(x >> 4, z >> 4))) w.setBlock(x, y, z, v & 255, v >> 8); else w.setBlockAnywhere(x, y, z, v & 255, v >> 8);
  };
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
    for (const [k, v] of M) { const [x, y, z] = k.split(',').map(Number); if (w.getBlock(x, y, z) !== (v & 255) && w.chunks.get(ckey(x >> 4, z >> 4))) set(x, y, z, v); }
  } finally { if (net) net.applying = was; }
}

// ---------------------------------------------------------------- the shop
// What a team's shopkeeper sells (prices in iron, gold and emeralds), as villager trades: see villagers.js
export function shopTrades(t) {
  const T = (cost, key, n, what) => ({ b: [what, cost], s: [key, n], max: 9999 });
  return [
    T(4, TEAMS[t].wool, 16, 'iron_ingot'), T(4, 'oak_planks', 16, 'gold_ingot'), T(24, 'end_stone', 12, 'iron_ingot'), T(4, 'obsidian', 4, 'emerald'),
    T(10, 'stone_sword', 1, 'iron_ingot'), T(7, 'iron_sword', 1, 'gold_ingot'), T(4, 'diamond_sword', 1, 'emerald'),
    T(10, 'wooden_pickaxe', 1, 'iron_ingot'), T(3, 'iron_pickaxe', 1, 'gold_ingot'),
    T(4, 'iron_helmet', 1, 'gold_ingot'), T(8, 'iron_chestplate', 1, 'gold_ingot'), T(6, 'iron_leggings', 1, 'gold_ingot'), T(3, 'iron_boots', 1, 'gold_ingot'),
    T(12, 'bow', 1, 'gold_ingot'), T(2, 'arrow', 6, 'gold_ingot'), T(8, 'pistol', 1, 'gold_ingot'), T(2, 'bullet', 16, 'gold_ingot'),
    T(3, 'golden_apple', 1, 'gold_ingot'), T(4, 'tnt', 1, 'gold_ingot'), T(4, 'shade_pearl', 1, 'emerald'),
  ];
}

// Bed Wars shopkeepers, one for each team (shop_0 to shop_3): everything at once, never running out, no levels. (Worked
// out when first asked for, and left out of any list of the professions, so no villager takes one up.)
for (let i = 0; i < 4; i++) Object.defineProperty(PROFESSIONS, 'shop_' + i, { enumerable: false, get: () => ({ name: 'Shop', shop: true, levels: [shopTrades(i)] }) });

// ---------------------------------------------------------------- the game, where the world runs
function players() {
  const out = [me()];
  if (G.net) for (const a of G.net.players.values()) if (a.ready && !a.hidden && a.name) out.push(a.name);
  return [...new Set(out)];
}
function send() { if (G.net && isHost()) G.net.send({ k: 'bw', s: bwState() }); }
function say(text) { if (G.net) G.net.announce(text); else G.ui.toast(text, 5); }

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
  s.teams = TEAMS.map((t, i) => ({ used: i < n, bed: i < n }));
  s.out = []; s.winner = null; s.phase = 'play'; s.round = (s.round || 0) + 1;
  newRound();
  // a shopkeeper on each team's island (the old ones go)
  for (const m of G.entities.mobs) if (m.prof && String(m.prof).startsWith('shop_')) m.removed = true;
  for (const st of G.world.stored.values()) if (st && st.m) st.m = st.m.filter((d) => !(d && d.vst && String(d.vst.p || '').startsWith('shop_')));
  for (let i = 0; i < n; i++) { const t = TEAMS[i]; const k = G.entities.spawnMob('villager', ...t.shop, { prof: 'shop_' + i, persistent: true, home: { x: t.shop[0], y: t.shop[1], z: t.shop[2] } }); k.yaw = Math.atan2(-t.at[0], -t.at[1]); }
  send();
  say(`Bed Wars! ${ps.length} players in ${n} teams. Protect your bed and break everyone else's.`);
  enterRound();
  return '';
}
function newRound() {
  G.game.clearItems();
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
  say(`${name}${t >= 0 ? ' (' + TEAMS[t].name + ')' : ''} is out!`);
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
  s.phase = 'over';
  s.winner = left.length ? left[0] : null;
  s.overAt = Date.now();
  say(left.length ? `${TEAMS[left[0]].name} wins Bed Wars!` : 'Nobody is left: it is a draw.');
  send();
}

// ---------------------------------------------------------------- each frame
let genT = { iron: 0, gold: 0, emerald: 0 }, lastRound = null, lastWorld = null, deadT = 0, hud = null;
export function tickBedwars(dt) {
  if (!isBW()) { if (hud) hud.hidden = true; return; }
  const s = bwState(), p = G.player;
  if (!s) return;
  // always day, always clear
  // (G.wx: the weather as the sky draws it; see weather.js, which this file does not import, as villagers.js and the id
  // checker load it)
  if (isHost()) { G.time = 0.25; if (G.wx && (G.wx.rain > 0.01 || G.wx.over > 0.2)) G.game.setWeatherNow('clear', 0); }
  // where the world runs: the spawners, and the end of a round
  if (isHost()) {
    if (s.phase === 'play') {
      genT.iron -= dt; genT.gold -= dt; genT.emerald -= dt;
      const near = (x, z, id) => G.entities.items.filter((it) => !it.removed && it.id === id && Math.abs(it.pos.x - x) < 2 && Math.abs(it.pos.z - z) < 2).reduce((n, it) => n + it.count, 0);
      const drop = (g, id, cap) => { if (near(g[0] + 0.5, g[2] + 0.5, id) < cap) G.entities.dropItem(id, 1, g[0] + 0.5, g[1] + 1.2, g[2] + 0.5, 0, 0.5, 0); };
      mapBlocks();
      if (genT.iron <= 0) { genT.iron = 1.2; TEAMS.forEach((t, i) => { if (s.teams[i] && s.teams[i].used) drop(t.gen, ID.iron_ingot, 48); }); }
      if (genT.gold <= 0) { genT.gold = 6; TEAMS.forEach((t, i) => { if (s.teams[i] && s.teams[i].used) drop(t.gen, ID.gold_ingot, 16); }); }
      if (genT.emerald <= 0) { genT.emerald = 30; drop([0, BW_Y, 0], ID.emerald, 4); }
      // (someone who left counts as out)
      s.checkT = (s.checkT || 0) - dt;
      if (s.checkT <= 0) { s.checkT = 2; checkWin(); }
    } else if (s.phase === 'over' && Date.now() - (s.overAt || 0) > 10000) {
      s.phase = 'lobby'; s.team = {}; s.out = []; s.winner = null;
      newRound();
      send();
    }
  }
  // this player: a new round puts them on their island with nothing; falling off the world is death
  const round = s.phase === 'play' ? s.round : -(s.round || 0) - 1;
  if (lastWorld !== G.world) { lastWorld = G.world; lastRound = round; if (s.phase === 'play') enterRound(); }   // (just come in)
  else if (round !== lastRound) { lastRound = round; enterRound(); }
  if (p && !p.dead && !p.spectator && p.pos.y < BW_Y - 30) p.hurt(1000, null, null, 'void');
  if (p && p.dead && deadT > 0) { deadT -= dt; if (deadT <= 0) G.game.respawn(); }
  drawHud(s);
}
// The start of a round (or the lobby between them), for this player
function enterRound() {
  const s = bwState(), p = G.player;
  if (!s || !p) return;
  mapBlocks();
  const t = teamOf(me());
  if (s.phase === 'play' && t >= 0) {
    if (p.spectator || p.creative) G.game.setMode('survival');
    p.inv.clear(); p.armor = [null, null, null, null]; p.off[0] = null;
    p.health = 20; p.food = 20;
    const sp = TEAMS[t].spawn;
    p.spawn = { x: sp[0], y: sp[1], z: sp[2] }; p.bedSpawn = null;
    p.pos = { x: sp[0], y: sp[1], z: sp[2] }; p.vel = { x: 0, y: 0, z: 0 }; p.fallDist = 0;
    p.yaw = Math.atan2(TEAMS[t].at[0], TEAMS[t].at[1]);
    if (p.dead) G.game.respawn();
    G.ui.invChanged(true);
    G.ui.toast(`You are on the ${TEAMS[t].name} team! Iron and gold come out of the iron block on your island: spend them at your shopkeeper.`, 8);
  } else if (s.phase === 'play') {
    // (came in while a game was on: you watch until the next one)
    if (!p.spectator) G.game.setMode('spectator');
    G.ui.toast('A Bed Wars game is on. You are watching until the next one starts.', 6);
  } else {
    if (p.spectator) G.game.setMode('survival');
    p.spawn = { x: 0.5, y: BW_Y + 1, z: 0.5 };
    if (!p.dead) { p.pos = { x: 0.5 + (Math.random() - 0.5) * 4, y: BW_Y + 1, z: 0.5 + (Math.random() - 0.5) * 4 }; p.vel = { x: 0, y: 0, z: 0 }; p.fallDist = 0; }
  }
}
// This player died: back in five seconds while the team's bed stands, otherwise out
export function bwDied(p) {
  if (!isBW()) return false;
  const s = bwState(), t = teamOf(me());
  if (!s || s.phase !== 'play' || t < 0) { deadT = 3; return true; }
  if (s.teams[t] && s.teams[t].bed) { deadT = 5; document.getElementById('death-msg').textContent += ' · Back in 5 seconds'; return true; }
  // (no bed: out, and watching from now on)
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

// ---------------------------------------------------------------- what everyone sees
function drawHud(s) {
  if (!hud) {
    hud = document.createElement('div');
    hud.style.cssText = 'position:absolute;right:calc(10px + env(safe-area-inset-right, 0px));top:calc(70px + env(safe-area-inset-top, 0px));padding:6px 10px;background:rgba(0,0,0,0.45);color:#fff;font-size:17px;line-height:1.35;pointer-events:none;min-width:150px';
    (document.getElementById('hud') || document.body).appendChild(hud);
  }
  hud.hidden = !!G.screen && G.screen !== 'death';
  const here = new Set(players());
  let html = '<div style="color:#ffd866">BED WARS</div>';
  if (s.phase === 'play' || s.phase === 'over') {
    TEAMS.forEach((t, i) => {
      if (!s.teams[i] || !s.teams[i].used) return;
      const left = Object.entries(s.team).filter(([n, ti]) => ti === i && here.has(n) && !s.out.includes(n)).length;
      html += `<div><span style="color:${t.css}">■ ${t.name}</span> ${s.teams[i].bed ? '✔ bed' : '✘ no bed'} · ${left} left${teamOf(me()) === i ? ' (you)' : ''}</div>`;
    });
    if (s.phase === 'over') html += `<div style="color:#ffd866">${s.winner != null ? TEAMS[s.winner].name + ' wins!' : 'A draw'} Next round soon…</div>`;
  } else {
    html += `<div>${here.size} player${here.size === 1 ? '' : 's'} here</div><div style="color:#ccc;font-size:15px">${isHost() ? (here.size < 2 ? 'Send friends the join code' : 'Start it from the menu') : 'Waiting for the host to start'}</div>`;
    if (G.worldMeta && G.worldMeta.online) html += `<div style="color:#ccc;font-size:15px">Join code: ${G.worldMeta.online}</div>`;
  }
  if (hud.innerHTML !== html) hud.innerHTML = html;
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
  col.appendChild(el('p', 'color:#ddd;text-align:center;margin:0 0 4px', 'Up to four teams on floating islands. Spend the iron and gold your island makes at your shopkeeper, bridge across, and break the other teams\' beds. Without a bed you are out when you die. Last team standing wins.'));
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
