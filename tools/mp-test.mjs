// The two-player test: run before every update that touches anything other players see.
//   node tools/mp-test.mjs            (from the repo folder; needs Google Chrome)
//   CHROME=/path/to/chrome node tools/mp-test.mjs
// It starts its own copy of the server on a spare port with a throwaway data folder and made-up accounts (nothing
// touches the real server or anyone's account), opens two headless Chromes, and plays a short session between them:
// joining, blocks both ways, chat, creatures, a helicopter, a turret, a crater, Keep Inventory and freezing, the
// player running the world leaving, the server restarting under them (an update), and a round of Bed Wars (the shops, upgrades, the generators' piles, a killer's take). Each check prints ok or FAIL;
// it exits with 1 if any failed. Add a check here for every new thing players share.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8795 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TMP = mkdtempSync(join(tmpdir(), 'blockcraft-mp-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  (' + detail + ')' : ''}`); };

// ---------------------------------------------------------------- the server
let server = null;
function startServer() {
  server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: join(TMP, 'data'), ADMINS: 'zz_nobody', DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (d) => { if (process.env.VERBOSE) process.stderr.write(d); });
  server.stdout.on('data', (d) => { if (process.env.VERBOSE) process.stdout.write(d); });
}
async function serverUp() {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/healthz')).ok) return true; } catch { /* not yet */ } await sleep(250); }
  return false;
}
async function restartServer() {
  const old = server;
  await new Promise((r) => { old.once('exit', r); old.kill('SIGTERM'); });
  startServer();
  return serverUp();
}

// ---------------------------------------------------------------- the browsers (over the DevTools protocol)
async function browser(name) {
  const dir = join(TMP, 'chrome-' + name);
  const proc = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--no-first-run', '--disable-extensions', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', '--window-size=640,400', '--remote-debugging-port=0', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
  let port = null;
  for (let i = 0; i < 80 && !port; i++) { await sleep(150); const f = join(dir, 'DevToolsActivePort'); if (existsSync(f)) port = readFileSync(f, 'utf8').split('\n')[0]; }
  if (!port) throw new Error('Chrome did not start (set CHROME to its path)');
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
  let id = 0;
  const waiting = new Map();
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    // (with VERBOSE=1, what goes wrong inside the page is shown)
    if (process.env.VERBOSE && m.method === 'Runtime.exceptionThrown') console.log(`[${name} error]`, (m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    if (process.env.VERBOSE && m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) console.log(`[${name} ${m.params.type}]`, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  });
  const call = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  // run code in the page (an async function body, `G` and friends at hand) and get what it returns
  const run = async (body, timeout = 240000) => {
    if (process.env.VERBOSE) console.log(`[${name}] ${body.replace(/\s+/g, ' ').slice(0, 90)}`);
    const expr = `(async () => { const { G } = await import('/js/game.js'); const B = (await import('/js/blocks.js')).B, ID = (await import('/js/blocks.js')).ID;
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await f()) return true; } catch {} await sleep(200); } return false; };
      ${body} })()`;
    const r = await Promise.race([call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }), sleep(timeout).then(() => ({ timeout: true }))]);
    if (r.timeout) throw new Error(`${name}: timed out`);
    if (r.result && r.result.exceptionDetails) throw new Error(`${name}: ${r.result.exceptionDetails.exception ? r.result.exceptionDetails.exception.description : r.result.exceptionDetails.text}`);
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await call('Page.enable');
  await call('Runtime.enable');
  const go = async (url) => { await call('Page.navigate', { url }); await sleep(2500); await run('await until(() => G.game, 30000);'); };
  return { name, run, go, close: () => { try { ws.close(); } catch { /* gone */ } proc.kill(); } };
}

// ---------------------------------------------------------------- the session
async function main() {
  startServer();
  if (!(await serverUp())) { console.log('FAIL the server did not start'); process.exit(1); }
  const host = await browser('host'), guest = await browser('guest');
  try {
    const pw = () => crypto.randomBytes(9).toString('hex');
    for (const [b, n] of [[host, 'hosttest'], [guest, 'guesttest']]) {
      await b.go(BASE + '/');
      await b.run(`G.noLock = true; G.settings.renderDist = 2; await G.game.signIn(${JSON.stringify(n)}, ${JSON.stringify(pw())}, true); return true;`);
    }
    const code = await host.run(`const w = await G.game.createOnline('MP Test', '42', 'creative'); await G.game.joinWorld(w.id, () => {}); await until(() => G.state === 'playing', 90000);
      G.entities.spawnHostiles = () => {}; G.player.flying = true; return w.id;`, 150000);
    check('the host opens an online world', !!code);
    const joined = await guest.run(`await G.game.joinWorld(${JSON.stringify(code)}, () => {}); await until(() => G.state === 'playing', 120000); G.entities.spawnHostiles = () => {}; G.player.flying = true; return G.net && G.net.role;`, 180000);
    check('the guest joins by its code', joined === 'client', joined);
    const seen = await host.run(`return await until(() => [...G.net.players.values()].some((a) => a.ready && a.name === 'guesttest'), 30000);`);
    check('each sees the other', seen && await guest.run(`return await until(() => [...G.net.players.values()].some((a) => a.name === 'hosttest'), 30000);`));
    // blocks both ways
    const spot = await host.run(`const p = G.player; const x = Math.floor(p.pos.x) + 2, y = Math.floor(p.pos.y) + 3, z = Math.floor(p.pos.z); G.world.setBlock(x, y, z, B.gold_block); return [x, y, z];`);
    check('a block the host places reaches the guest', await guest.run(`return await until(() => G.world.getBlock(${spot}) === B.gold_block, 30000);`));
    await guest.run(`G.world.setBlock(${spot[0]}, ${spot[1] + 1}, ${spot[2]}, B.diamond_block); return true;`);
    check('a block the guest places reaches the host', await host.run(`return await until(() => G.world.getBlock(${spot[0]}, ${spot[1] + 1}, ${spot[2]}) === B.diamond_block, 30000);`));
    // (1.13.2) blocks have two bytes and the world is 320 high: a new kind of block, high up, reaches the guest
    await host.run(`G.world.setBlock(${spot[0]}, 300, ${spot[2]}, B.soul_lantern); G.world.setBlock(${spot[0]}, 299, ${spot[2]}, B.resonite_block); return true;`);
    check('a soul lantern placed at height 300 reaches the guest', await guest.run(`return await until(() => G.world.getBlock(${spot[0]}, 300, ${spot[2]}) === B.soul_lantern && G.world.getBlock(${spot[0]}, 299, ${spot[2]}) === B.resonite_block, 30000);`));
    // chat
    await guest.run(`G.net.say('hello from the guest'); return true;`);
    check('chat reaches the host', await host.run(`return await until(() => document.getElementById('chat-log').textContent.includes('hello from the guest'), 20000);`));
    // a creature the host's world has, seen by the guest
    await host.run(`const p = G.player; G.entities.spawnMob('pig', p.pos.x + 3, p.pos.y, p.pos.z + 3); return true;`);
    check('a creature appears for the guest', await guest.run(`return await until(() => G.entities.mobs.some((m) => m.proxy && m.type === 'pig'), 30000);`));
    // a helicopter: set down by the host, flown by the guest, seen moving by the host
    await host.run(`const p = G.player; const m = G.entities.spawnMob('helicopter', p.pos.x - 4, p.pos.y, p.pos.z); m.yaw = 0; return true;`);
    const flew = await guest.run(`await until(() => G.entities.mobs.some((m) => m.type === 'helicopter'), 30000);
      const m = G.entities.mobs.find((x) => x.type === 'helicopter'), p = G.player;
      p.pos.x = m.pos.x + 1.5; p.pos.z = m.pos.z; p.flying = false; await sleep(500);
      p.inv.slots[p.inv.selected] = null; p.use({ mob: m }, true);
      await until(() => p.riding === m, 15000);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); await sleep(9000); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      return { riding: p.riding === m, y: p.pos.y };`, 60000);
    check('the guest gets in a helicopter', flew && flew.riding);
    const heliY = await host.run(`await sleep(1500); const m = G.entities.mobs.find((x) => x.type === 'helicopter'); return m ? m.pos.y : null;`);
    check('the host sees the guest\'s helicopter climb', heliY != null && flew && Math.abs(heliY - flew.y) < 6 && heliY > spot[1], `${heliY && heliY.toFixed(1)} vs ${flew && flew.y.toFixed(1)}`);
    await guest.run(`G.player.dismount(); await sleep(2000); return true;`);
    // a turret the guest sets down lives on the host (within the reach the host allows: 8 blocks of where it sees them)
    await guest.run(`const t = await import('/js/turret.js'); const p = G.player; t.placeTurret(p.pos.x + 2, p.pos.y, p.pos.z + 2, 0, 'turret'); return true;`);
    check('a turret the guest sets down is in the host\'s world', await host.run(`return await until(() => G.entities.mobs.some((m) => m.type === 'turret'), 20000);`));
    // a crater, carved the same on both
    const cr = await host.run(`const WH = await import('/js/warheads.js'); const p = G.player; const x = Math.floor(p.pos.x) + 14, z = Math.floor(p.pos.z) + 14;
      let y = 120; while (y > 1 && !G.world.getBlock(x, y, z)) y--; WH.detonate(x + 0.5, y + 1, z + 0.5, 2, 10, null); await sleep(500);
      let n = 0; for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) for (let dy = -9; dy <= 4; dy++) n = (n * 31 + G.world.getBlock(x + dx, y + dy, z + dz)) | 0; return [x, y, z, n];`);
    const gn = await guest.run(`await sleep(3000); const [x, y, z] = ${JSON.stringify(cr)}; let n = 0; for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) for (let dy = -9; dy <= 4; dy++) n = (n * 31 + G.world.getBlock(x + dx, y + dy, z + dz)) | 0; return n;`);
    check('a crater is the same for both', gn === cr[3]);
    // world settings that reach everyone
    await host.run(`G.game.setKeepInv(true); G.game.setFrozen(true); return true;`);
    check('Keep Inventory and freezing reach the guest', await guest.run(`return await until(() => G.keepInv && G.frozen, 15000);`));
    await host.run(`G.game.setFrozen(false); return true;`);
    // (1.12.10) the Warden and a blub in the host's world, seen by the guest; the Warden's Darkness reaches them
    await host.run(`const p = G.player; G.entities.spawnMob('warden', p.pos.x + 5, p.pos.y, p.pos.z - 5); G.entities.spawnMob('blub', p.pos.x - 5, p.pos.y, p.pos.z - 5, { look: 1 }); return true;`);
    check('the guest sees a Warden and a pink blub', await guest.run(`return await until(() => G.entities.mobs.some((m) => m.proxy && m.type === 'warden') && G.entities.mobs.some((m) => m.proxy && m.type === 'blub' && m.variant === 1), 30000);`));
    const gmode = await guest.run(`return G.player.mode;`);
    if (gmode === 'survival') check('the Warden\'s Darkness reaches the guest', await guest.run(`return await until(() => G.player.effects.darkness > 0, 20000);`));
    await host.run(`for (const m of G.entities.mobs) if (m.type === 'warden' || m.type === 'blub') m.removed = true; return true;`);
    // the guest goes into the Sift and comes back
    const sift = await guest.run(`G.game.travel('sift', 'portal'); const ok = await until(() => G.dim === 'sift' && G.state === 'playing', 90000); await sleep(3000);
      const p = G.player; const under = G.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y) - 1, Math.floor(p.pos.z));
      let land = 0; for (let dx = -12; dx <= 12; dx++) for (let dz = -12; dz <= 12; dz++) for (let y = 40; y < 110; y++) { const id = G.world.getBlock(Math.floor(p.pos.x) + dx, y, Math.floor(p.pos.z) + dz); if (id === B.sift_sculk || id === B.sand || id === B.ichor) { land++; break; } }
      return { ok, dim: G.dim, under, land, gate: G.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y), Math.floor(p.pos.z)) === B.sift_portal };`, 150000);
    check('the guest travels into the Sift, which has its own land', sift && sift.ok && sift.land > 400 && sift.gate, JSON.stringify(sift));
    const home = await guest.run(`G.player.portalCooldown = true; G.game.travel('overworld', 'portal'); return await until(() => G.dim === 'overworld' && G.state === 'playing' && G.net && G.net.role === 'client', 120000);`, 150000);
    check('and comes back to the host\'s world as a guest', home);
    // an update: the server restarts under both of them
    const before = await guest.run(`window.__pageId = window.__pageId || Math.random(); window.__world = G.world; return window.__pageId;`);
    await host.run(`window.__world = G.world; return true;`);
    check('the server restarts (an update)', await restartServer());
    const hostBack = await host.run(`return await until(() => G.state === 'playing' && G.net && G.net.ws && G.net.ws.readyState === 1, 90000);`, 120000);
    const guestBack = await guest.run(`return await until(() => G.state === 'playing' && G.net && G.net.ws && G.net.ws.readyState === 1 && [...G.net.players.values()].some((a) => a.name === 'hosttest'), 120000);`, 150000);
    check('both are back in the world after the restart', hostBack && guestBack);
    check('the gold block is still there for the guest', await guest.run(`return await until(() => G.world.getBlock(${spot}) === B.gold_block, 20000);`));
    const same = await guest.run(`return window.__pageId;`);
    check('the guest\'s page did not reload', same === before);
    check('neither was taken out of the world while it reconnected', await host.run(`return G.world === window.__world;`) && await guest.run(`return G.world === window.__world;`));
    // a block placed after the restart still goes both ways
    await host.run(`G.world.setBlock(${spot[0]}, ${spot[1] + 2}, ${spot[2]}, B.emerald_block); return true;`);
    check('blocks still reach the guest after the restart', await guest.run(`return await until(() => G.world.getBlock(${spot[0]}, ${spot[1] + 2}, ${spot[2]}) === B.emerald_block, 30000);`));
    // the player running the world leaves: the guest takes over
    await host.run(`G.game.quitToTitle(); return true;`);
    const took = await guest.run(`return await until(() => G.state === 'playing' && G.net && G.net.role === 'host', 90000);`, 120000);
    check('the guest takes over when the host leaves', took);
    check('the world is still the same for the guest', await guest.run(`return G.world.getBlock(${spot}) === B.gold_block;`));
    // ---------------- Bed Wars
    await guest.run(`G.game.quitToTitle(); return true;`);
    const bw = await host.run(`const w = await G.game.createOnline('Bed Wars', '', 'survival', 'bedwars'); await G.game.joinWorld(w.id, () => {}); await until(() => G.state === 'playing', 90000);
      return { id: w.id, empty: !!G.world.empty, mid: G.world.getBlock(3, 64, 3) === B.emerald_block, kind: G.worldMeta.kind };`, 150000);
    check('a Bed Wars world is empty sky with the islands in it', bw.empty && bw.mid && bw.kind === 'bedwars');
    await guest.run(`await G.game.joinWorld(${JSON.stringify(bw.id)}, () => {}); await until(() => G.state === 'playing', 120000); return true;`, 180000);
    check('the guest joins the Bed Wars world and sees the islands', await guest.run(`return await until(() => G.world.empty && G.world.getBlock(3, 64, 3) === B.emerald_block && [...G.net.players.values()].some((a) => a.name === 'hosttest'), 30000);`));
    const why = await host.run(`await until(() => [...G.net.players.values()].some((a) => a.ready), 30000); const BW = await import('/js/bedwars.js'); return BW.startBedwars();`);
    check('the host starts a game', why === '', why);
    const teams = await host.run(`const s = G.world.flags.bw; return s.team;`);
    const gs = await guest.run(`await until(() => G.world.flags.bw.phase === 'play', 20000); await sleep(1500); const BW = await import('/js/bedwars.js'); const s = G.world.flags.bw, t = s.team['guesttest'];
      const sp = BW.TEAMS[t].spawn; return { t, near: Math.hypot(G.player.pos.x - sp[0], G.player.pos.z - sp[2]) < 3, survival: !G.player.creative && !G.player.spectator, empty: G.player.inv.slots.filter(Boolean).every((x) => x.id === ID.wooden_sword) };`);
    check('each player is put on their own team\'s island with just a sword', teams && teams.hosttest !== teams.guesttest && gs.near && gs.survival && gs.empty, JSON.stringify(gs));
    check('each team has an item shop and an upgrades shop', await guest.run(`const t = G.world.flags.bw.team['guesttest']; return await until(() => G.entities.mobs.some((m) => m.prof === 'shop_' + t) && G.entities.mobs.some((m) => m.prof === 'shop_' + (4 + t)), 20000);`));
    check('each player starts with a wooden sword and leather armour', await guest.run(`const p = G.player; return p.inv.count(ID.wooden_sword) === 1 && p.armor[0] && p.armor[0].id === ID.leather_helmet;`));
    // the generators keep one pile each (in 1.12.8 every ingot was its own item, hundreds of them: the lag)
    const piles = await host.run(`await sleep(12000); const BW = await import('/js/bedwars.js'); BW.mapBlocks(); const g = BW.TEAMS[G.world.flags.bw.team['hosttest']].gen;
      const near = G.entities.items.filter((it) => !it.removed && it.id === ID.iron_ingot && Math.abs(it.pos.x - g[0] - 0.5) < 3 && Math.abs(it.pos.z - g[2] - 0.5) < 3);
      return { n: near.length, count: near.reduce((s, it) => s + it.count, 0), all: G.entities.items.length };`);
    check('a forge keeps its iron in one pile', piles.n === 1 && piles.count > 3 && piles.all <= 8, JSON.stringify(piles));
    // the shop: the guest buys wool with iron, by tapping it in the shop
    const bought = await guest.run(`const BW = await import('/js/bedwars.js'); const t = G.world.flags.bw.team['guesttest'];
      const k = G.entities.mobs.find((m) => m.prof === 'shop_' + t); const p = G.player; p.inv.add(ID.iron_ingot, 8);
      BW.bwUseMob(k); if (G.screen !== 'bwshop') return 'no shop';
      const b = [...document.querySelectorAll('#s-bwshop button')].find((x) => x.textContent.startsWith('Wool ×16')); if (!b) return 'no wool'; b.click();
      const r = { wool: p.inv.count(ID[BW.TEAMS[t].wool]), iron: p.inv.count(ID.iron_ingot) }; G.ui.back(); return r;`);
    check('the item shop sells 16 wool for 4 iron', bought && bought.wool === 16 && bought.iron === 4, JSON.stringify(bought));
    // a team upgrade, bought by the guest with diamonds, reaches the world's runner and goes on the guest's sword
    const up = await guest.run(`const BW = await import('/js/bedwars.js'); const t = G.world.flags.bw.team['guesttest'];
      const k = G.entities.mobs.find((m) => m.prof === 'shop_' + (4 + t)); const p = G.player; p.inv.add(ID.diamond, 4);
      BW.bwUseMob(k); const b = [...document.querySelectorAll('#s-bwshop button')].find((x) => x.textContent.startsWith('Sharpened Swords')); if (!b) return 'no upgrade'; b.click(); G.ui.back();
      await until(() => p.inv.slots.some((s) => s && s.id === ID.wooden_sword && s.e && s.e.sharpness === 1), 15000);
      return { dia: p.inv.count(ID.diamond), sharp: p.inv.slots.some((s) => s && s.id === ID.wooden_sword && s.e && s.e.sharpness === 1), t };`);
    check('a team upgrade bought with diamonds goes on the team\'s swords', up && up.dia === 0 && up.sharp && await host.run(`return await until(() => (G.world.flags.bw.teams[${up && up.t}].up || {}).sharp === 1, 15000);`), JSON.stringify(up));
    // beds: your own can't be broken; the other team's can, and everyone is told
    const beds = await guest.run(`const BW = await import('/js/bedwars.js'); BW.mapBlocks(); const s = G.world.flags.bw, mine = s.team['guesttest'], theirs = s.team['hosttest'];
      const [a] = BW.TEAMS[mine].bedAt, [b] = BW.TEAMS[theirs].bedAt;
      const ownOk = BW.bwCanBreak(...a, G.world.getBlock(...a)), mapOk = BW.bwCanBreak(0, 64, 0, B.emerald_block);
      const p = G.player; p.pos = { x: b[0] + 0.5, y: b[1] + 0.2, z: b[2] + 1.6 };
      p.breakBlock({ x: b[0], y: b[1], z: b[2], id: G.world.getBlock(...b) }); return { ownOk, mapOk, theirs };`);
    check('your own bed and the islands can\'t be broken', beds.ownOk === false && beds.mapOk === false);
    check('breaking the other team\'s bed is seen by everyone', await host.run(`return await until(() => G.world.flags.bw.teams[${beds.theirs}].bed === false, 20000);`)
      && await guest.run(`return await until(() => G.world.flags.bw.teams[${beds.theirs}].bed === false, 20000);`));
    // the guest dies with a bed (killed by the host): back on their island in five seconds with only their kit; the gold
    // they carried goes to the host, and nothing is left lying about
    const hostGold = await host.run(`return G.player.inv.count(ID.gold_ingot);`);
    const back = await guest.run(`const p = G.player; p.inv.add(ID.gold_ingot, 7); p.lastAttacker = 'hosttest'; p.lastHitAt = G.clock; p.hurt(1000, null, null, 'player'); await until(() => p.dead, 5000);
      const ok = await until(() => !p.dead, 15000); await sleep(500);
      const BW = await import('/js/bedwars.js'); const sp = BW.TEAMS[G.world.flags.bw.team['guesttest']].spawn;
      return { ok, home: Math.hypot(p.pos.x - sp[0], p.pos.z - sp[2]) < 3, gold: p.inv.count(ID.gold_ingot), wool: p.inv.count(ID[BW.TEAMS[G.world.flags.bw.team['guesttest']].wool]), sword: p.inv.count(ID.wooden_sword) };`);
    check('with a bed, you come back on your island with just your kit', back.ok && back.home && back.gold === 0 && back.wool === 0 && back.sword === 1, JSON.stringify(back));
    check('what you carried goes to whoever killed you', await host.run(`return await until(() => G.player.inv.count(ID.gold_ingot) >= ${hostGold} + 7, 15000);`)
      && await host.run(`return !G.entities.items.some((it) => !it.removed && (it.id === ID.gold_ingot && it.count === 7 || it.id === ID.wooden_sword));`));
    // the host, without a bed, is out: the guest's team wins, and the islands come back for the next round
    await host.run(`G.player.hurt(1000, null, null, 'test'); return true;`);
    check('without a bed you are out, and the other team wins', await guest.run(`return await until(() => G.world.flags.bw.phase === 'over' && G.world.flags.bw.winner === G.world.flags.bw.team['guesttest'], 20000);`));
    check('the next round starts with the islands as they were', await guest.run(`return await until(() => G.world.flags.bw.phase === 'lobby', 90000) && await until(async () => { const BW = await import('/js/bedwars.js'); const [b] = BW.TEAMS[${beds.theirs}].bedAt; return G.world.getBlock(...b) !== 0; }, 60000);`, 200000));
  } catch (err) {
    check('the session ran to the end', false, err.message);
  } finally {
    host.close(); guest.close();
    server.kill();
    await sleep(500);
    try { rmSync(TMP, { recursive: true, force: true }); } catch { /* left for the system to clear */ }
  }
  const failed = results.filter((x) => !x).length;
  console.log(failed ? `${failed} check(s) failed` : `All ${results.length} two-player checks passed.`);
  process.exit(failed ? 1 : 0);
}
main();
