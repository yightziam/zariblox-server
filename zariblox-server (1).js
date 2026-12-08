// Zariblox server: rooms + friends presence.  Run:  npm i ws  &&  node zariblox-server.js
const http = require('http');
const { WebSocketServer } = require('ws');
const server = http.createServer((q, r) => r.end('Zariblox server OK'));
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 20000 });
const NAME = /^[A-Za-z0-9_]{3,14}$/, ROOM = /^[A-Za-z0-9_-]{1,24}$/;
const CODE = /^[A-Z0-9]{6}$/;
const codes = new Map();    // short friend code -> client
const users = new Map();    // nickname -> client
const rooms = new Map();    // room -> Set(client)
const watchers = new Map(); // ws -> Set(nicknames)
let nextId = 1;

const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const pres = n => { const u = users.get(n); return { name: n, online: !!u, place: u && u.place || null, room: u && u.room || null, look: u && u.look || null }; };
const notify = n => { for (const [w, set] of watchers) if (set.has(n)) send(w, { type: 'presence', list: [pres(n)] }); };
const pub = c => ({ id: c.id, name: c.name || 'Player', x: c.x, y: c.y, z: c.z, rot: c.rot });
function toRoom(room, o, except) { const set = rooms.get(room); if (set) for (const c of set) if (c !== except) send(c.ws, o); }
function leave(c) {
  if (!c.inRoom) return;
  const set = rooms.get(c.inRoom);
  if (set) { set.delete(c); if (!set.size) rooms.delete(c.inRoom); }
  toRoom(c.inRoom, { type: 'player-left', id: c.id });
  c.inRoom = null;
}

wss.on('connection', ws => {
  const c = { ws, id: String(nextId++), name: null, look: null, place: null, room: null, inRoom: null, x: 0, y: 0, z: 0, rot: 0 };
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'hello' && NAME.test(m.name)) {
      if (c.name && users.get(c.name) === c) { users.delete(c.name); notify(c.name); }
      if (c.code && codes.get(c.code) === c) codes.delete(c.code);
      c.name = m.name; c.look = m.look || null; users.set(c.name, c);
      const cd = String(m.code || '').toUpperCase();
      if (CODE.test(cd)) { const o = codes.get(cd); if (o && o !== c && o.name !== c.name) send(ws, { type: 'code-taken' }); else { c.code = cd; codes.set(cd, c); } }
      notify(c.name);
    } else if (m.type === 'watch' && Array.isArray(m.names)) {
      const set = new Set(m.names.filter(n => NAME.test(n)).slice(0, 100));
      watchers.set(ws, set); send(ws, { type: 'presence', list: [...set].map(pres) });
    } else if (m.type === 'lookup') {
      const q = String(m.q || m.name || '').slice(0, 20), u = codes.get(q.toUpperCase()) || (NAME.test(q) ? users.get(q) : null);
      send(ws, { type: 'lookup', name: u ? u.name : q, found: !!u, look: u && u.look });
    } else if (m.type === 'status') {
      c.room = ROOM.test(m.room) ? m.room : null; c.place = c.room ? m.place || null : null; if (c.name) notify(c.name);
    } else if (m.type === 'join' && ROOM.test(m.room)) {
      leave(c); if (!c.name && NAME.test(m.name)) c.name = m.name;
      c.inRoom = m.room; if (!rooms.has(m.room)) rooms.set(m.room, new Set());
      const set = rooms.get(m.room);
      send(ws, { type: 'welcome', id: c.id, players: [...set].map(pub) });
      toRoom(m.room, { type: 'player-joined', player: pub(c) }, c); set.add(c);
    } else if (m.type === 'leave') leave(c);
    else if (m.type === 'move' && c.inRoom) { c.x = +m.x || 0; c.y = +m.y || 0; c.z = +m.z || 0; c.rot = +m.rot || 0; }
    else if (m.type === 'chat' && c.inRoom) toRoom(c.inRoom, { type: 'chat', author: c.name || 'Player', message: String(m.message || '').slice(0, 180) }, c);
    else if (m.type === 'reaction' && c.inRoom) toRoom(c.inRoom, { type: 'reaction', emoji: String(m.emoji || '').slice(0, 8) }, c);
  });
  ws.on('close', () => { leave(c); if (c.code && codes.get(c.code) === c) codes.delete(c.code); watchers.delete(ws); if (c.name && users.get(c.name) === c) { users.delete(c.name); notify(c.name); } });
});

setInterval(() => { for (const [room, set] of rooms) { const players = [...set].map(pub); for (const c of set) send(c.ws, { type: 'state', players }); } }, 100);
server.listen(process.env.PORT || 8080, () => console.log('Zariblox server on', process.env.PORT || 8080));
