// Singleplayer worlds an admin can watch (1.12.6). While someone signed in plays a singleplayer world, their page
// tells the server so (the world's name and mode, nothing more). Admins see it in their list of worlds. When one
// opens it, and only then, this page sends them the world as a host sends it to a guest: they fly about in it as
// a spectator. They can change nothing (Net.onHostMsg takes only where they are from them), the world is still
// saved only in this browser, and pausing still pauses.
// The player is told: once that it can happen, and on the screen for as long as somebody is watching. It can be
// turned off in Options (Let Admins Watch), and then nothing is sent at all.
import { G, load, store } from './game.js';
import { Net, serverURL, CAPS } from './net.js';

let ws = null, forWorld = null, forDim = null, wait = 0, off = false, badge = null;

const wanted = () => G.state === 'playing' && G.world && G.worldMeta && G.worldMeta.id && !G.worldMeta.online && !G.worldMeta.remote
  && G.account && G.account.token && G.settings.letWatch !== false && !!serverURL();

function drop() {
  const s = ws, net = G.net;
  ws = null; forWorld = null;
  if (s) { s.onclose = s.onmessage = s.onopen = null; try { s.close(); } catch { /* already closed */ } }
  endNet(net);
}
// Nobody is watching any more: the game is an ordinary singleplayer one again
function endNet(net) {
  if (net && net.solo && net.role === 'host') {
    net.ws = null;
    net.shutdown();
    if (G.net === net) G.net = null;
  }
  showBadge();
}
function showBadge() {
  const names = G.net && G.net.solo && G.net.role === 'host' ? [...G.net.peerInfo.values()].map((i) => i.name) : [];
  if (!badge) {
    if (!names.length) return;
    badge = document.createElement('div');
    badge.style.cssText = 'position:absolute;left:50%;top:calc(6px + env(safe-area-inset-top, 0px));transform:translateX(-50%);font-size:18px;padding:2px 10px;color:#fff;background:rgba(0,0,0,0.5);pointer-events:none;white-space:nowrap';
    (document.getElementById('hud') || document.body).appendChild(badge);
  }
  badge.hidden = !names.length;
  badge.textContent = names.length ? `${names.join(', ')} (admin) is watching` : '';
}

function open() {
  let s;
  try { s = new WebSocket(serverURL()); } catch { wait = 30; return; }
  ws = s; forWorld = G.world; forDim = G.dim;
  s.onopen = () => s.send(JSON.stringify({ t: 'solo', token: G.account.token, name: G.worldMeta.name, mode: G.player.creative ? 'creative' : 'survival', dim: G.dim, caps: CAPS }));
  s.onclose = () => { if (ws === s) { ws = null; wait = 20; endNet(G.net); } };
  s.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (ws !== s) return;
    if (m.t === 'solono') { off = G.world; return; }   // (playing on another device, or this page is too old)
    if (!wanted() || G.world !== forWorld) { drop(); return; }
    if (m.t === 'peer') {
      if (!G.net) {
        const net = new Net('host', G.account.name);
        net.solo = true; net.ws = s;
        G.net = net;
      }
      if (!G.net.solo) return;
      G.net.onRaw(m);
      G.ui.toast(`${m.name} (an admin) is watching your world. You can turn this off in Options.`, 7);
      showBadge();
      return;
    }
    if (!G.net || !G.net.solo) return;
    if (m.t === 'msg') G.net.onRaw(m);
    else if (m.t === 'left') {
      G.net.peerInfo.delete(m.id);
      const net = G.net;
      net.removePlayer(m.id);
      if (!net.peerInfo.size) endNet(net); else showBadge();
    }
  };
}

// Once a frame, from the game's loop
export function tickWatch(dt) {
  if (!wanted()) { if (ws) drop(); return; }
  if (ws && (G.world !== forWorld || G.dim !== forDim)) drop();   // (another world, or through a portal)
  if (ws || off === G.world) return;
  wait -= dt;
  if (wait > 0) return;
  wait = 3;
  if (!load('watchTold') && !(G.account && G.account.admin)) {
    store('watchTold', 1);
    G.ui.toast('While you are signed in, Blockcraft admins can watch your singleplayer worlds as you play (you will see when they do). Turn it off in Options: Let Admins Watch.', 12);
    wait = 15;   // (time to read that, and to turn it off, before anything is sent)
    return;
  }
  open();
}
export function stopWatch() { drop(); off = false; wait = 0; }
