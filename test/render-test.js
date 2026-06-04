'use strict';

// Offline smoke test: renders one full frame with a mock bot and prints the
// resulting cell grid as plain text so we can eyeball the layout without a TTY
// or a live server.

const { Screen, Input, C } = require('../src/terminal');
const { App } = require('../src/app');

// --- fake terminal -------------------------------------------------------
const screen = new Screen();
screen.width = 110; screen.height = 32;
screen._alloc();
let sink = '';
screen.out = { write: (s) => { sink += s; }, columns: 110, rows: 32 };

const input = new Input();
input.start = () => {}; input.stop = () => {};

// --- mock bot ------------------------------------------------------------
function mockBlock(pos) {
  if (pos.y > 64) return { name: 'air', boundingBox: 'empty' };
  // a river running through
  if (Math.abs(pos.x - 3) < 2 && pos.y === 64) return { name: 'water', boundingBox: 'empty' };
  if (pos.y === 64) {
    const n = (pos.x * 7 + pos.z * 13) % 11;
    if (n === 0) return { name: 'oak_log', boundingBox: 'block' };
    if (n === 1) return { name: 'oak_leaves', boundingBox: 'block' };
    if (n === 2) return { name: 'stone', boundingBox: 'block' };
    if (n === 3) return { name: 'sand', boundingBox: 'block' };
    return { name: 'grass_block', boundingBox: 'block' };
  }
  return { name: 'stone', boundingBox: 'block' };
}

const players = {};
for (const [u, ping] of [['Notch', 23], ['jeb_', 91], ['Dinnerbone', 240], ['SteveAFK', 5], ['Alex', null]]) {
  players[u] = { username: u, ping };
}

const bot = {
  username: 'SteveAFK',
  health: 18, food: 15,
  experience: { level: 30 },
  game: { dimension: 'minecraft:overworld' },
  time: { timeOfDay: 6000 },
  player: { ping: 42 },
  players,
  entities: {
    1: { type: 'player', position: { x: 5, y: 65, z: 2 } },
    2: { kind: 'Hostile mobs', position: { x: -4, y: 65, z: -3 } },
    3: { kind: 'Passive mobs', position: { x: 2, y: 65, z: 6 } },
  },
  entity: { position: { x: 0.5, y: 65, z: 0.5 }, yaw: Math.PI / 4 },
  world: { columns: { a: 1, b: 1, c: 1 } },
  blockAt: (pos) => mockBlock(pos),
};

// --- drive ---------------------------------------------------------------
const app = new App(screen, input, { host: 'play.example.net', port: 25565, username: 'SteveAFK', auth: 'offline' });
app.bot = bot;
app.status = 'play';
app.spawnAt = Date.now() - 3725 * 1000;
app.afkActions = 7;
app.addChat(C.gold + '<Notch>' + C.reset + ' welcome to the server, this is a longer line meant to test the wrapping behavior inside the chat panel');
app.addChat(C.green + '<jeb_>' + C.reset + ' hello there');
app.sysLine('Anti-AFK enabled');
app.inputLine = '/time set day';

// populate performance + movement so those panels show real-looking values
app.samplePerf();
app.perf.fps = 4.5; app.perf.pps = 38; app.perf.netDown = 2.1; app.perf.netUp = 0.4; app.perf.loopLag = 2;
app.moveActions = 12;
app.lastMove = { dir: 'forward', at: Date.now() };

app.draw();

// --- dump cell grid as text ---------------------------------------------
let outStr = '';
for (let y = 0; y < screen.height; y++) {
  let row = '';
  for (let x = 0; x < screen.width; x++) row += screen.buf[y * screen.width + x].ch;
  outStr += row.replace(/\s+$/, '') + '\n';
}
process.stdout.write(outStr);
process.stdout.write('\n[render-test] one frame drawn, ' + sink.length + ' bytes emitted, no errors.\n');
