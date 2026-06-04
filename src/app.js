'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');
const mineflayer = require('mineflayer');
const { supportedVersions, ping } = require('minecraft-protocol');
const { C } = require('./terminal');
const { renderMap } = require('./map');
const log = require('./logger');

const PROFILE_DIR = path.join(os.homedir(), '.yamc', 'accounts');
const MAX_VERSION = supportedVersions[supportedVersions.length - 1];

// A minimal off-screen cell buffer with the same put/text surface the map
// renderer expects, so we can scan the world at low frequency and just blit
// the cached result every frame.
class Cells {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.ch = new Array(w * h).fill(' ');
    this.st = new Array(w * h).fill('');
  }
  put(x, y, ch, style = '') {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x; this.ch[i] = ch; this.st[i] = style;
  }
  text(x, y, str, style = '', max = Infinity) {
    let cx = x; const lim = Math.min(x + max, this.w);
    for (const c of String(str)) { if (cx >= lim) break; this.put(cx, y, c, style); cx++; }
    return cx;
  }
  clear() { this.ch.fill(' '); this.st.fill(''); }
  blit(screen, ox, oy) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        screen.put(ox + x, oy + y, this.ch[i], this.st[i]);
      }
  }
}

class App {
  constructor(screen, input, config) {
    this.screen = screen;
    this.input = input;
    this.config = config;
    this.bot = null;

    this.status = 'connecting'; // connecting | msa | play | ended | error
    this.statusMsg = 'Establishing connection…';
    this.msa = null;            // { user_code, verification_uri }
    this.serverInfo = null;     // { version, protocol, players, latency } from ping
    this.activeVersion = config.version || 'auto';

    this.chat = [];             // array of ansi strings
    this.maxChat = 500;
    this.chatScroll = 0;        // 0 = pinned to bottom

    this.inputLine = '';
    this.spawnAt = 0;
    this.afkOn = true;
    this.afkActions = 0;
    this.lastAfkAt = 0;
    this.afkInterval = (config.afkInterval || 25) * 1000;
    this.autoReconnect = config.autoReconnect !== false;
    this.reconnectAttempts = 0;

    this.mapBuf = null;
    this.mapDue = 0;

    // ---- client performance sampling ----
    this.perf = {
      rss: 0, heapUsed: 0, heapTotal: 0, cpu: 0, fps: 0,
      netDown: 0, netUp: 0, pps: 0, loopLag: 0,
    };
    this._frames = 0;             // draws since last sample
    this._pktIn = 0;              // packets since last sample
    this._lastCpu = process.cpuUsage();
    this._lastSampleAt = Date.now();
    this._lastNet = { read: 0, written: 0 };

    // ---- manual movement nudges ----
    this.moveActions = 0;
    this.lastMove = null;         // { dir, at }
    this._moveTimers = {};

    this._timer = null;
    this._afkTimer = null;
    this._perfTimer = null;
    this._spinIdx = 0;
    this._onResize = () => { this.screen.resize(); this.draw(); };
  }

  // ---- lifecycle ---------------------------------------------------------

  start() {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    this.input.on('key', (k) => this.onKey(k));
    process.stdout.on('resize', this._onResize);
    this.connect();
    this._timer = setInterval(() => this.draw(), 220);
    this._perfTimer = setInterval(() => this.samplePerf(), 1000);
    this.draw();
  }

  // Roll up process / network / render usage once a second.
  samplePerf() {
    const now = Date.now();
    const dt = Math.max(0.001, (now - this._lastSampleAt) / 1000);
    const mem = process.memoryUsage();
    this.perf.rss = mem.rss / 1048576;
    this.perf.heapUsed = mem.heapUsed / 1048576;
    this.perf.heapTotal = mem.heapTotal / 1048576;

    const cpu = process.cpuUsage(this._lastCpu);
    this._lastCpu = process.cpuUsage();
    this.perf.cpu = ((cpu.user + cpu.system) / 1000) / (dt * 1000) * 100; // %

    this.perf.fps = this._frames / dt; this._frames = 0;
    this.perf.pps = this._pktIn / dt; this._pktIn = 0;

    const sock = this.bot && this.bot._client && this.bot._client.socket;
    if (sock) {
      const r = sock.bytesRead || 0;
      const w = sock.bytesWritten || 0;
      this.perf.netDown = Math.max(0, r - this._lastNet.read) / dt / 1024;
      this.perf.netUp = Math.max(0, w - this._lastNet.written) / dt / 1024;
      this._lastNet = { read: r, written: w };
    } else {
      this.perf.netDown = 0; this.perf.netUp = 0;
    }

    this.perf.loopLag = Math.max(0, (now - this._lastSampleAt) - 1000);
    this._lastSampleAt = now;
  }

  // Fully dismantle a bot + its underlying connection so the server stops
  // counting us as online. `graceful` lets the TCP FIN flush before we exit;
  // otherwise we hard-destroy the socket immediately (used before reconnects).
  destroyBot(bot, { graceful = false } = {}) {
    if (!bot) return;
    try { bot.removeAllListeners(); } catch {}
    try { if (bot._client) bot._client.removeAllListeners(); } catch {}
    try { bot.quit('yamc: leaving'); } catch {}
    try { if (bot._client && bot._client.end) bot._client.end('yamc'); } catch {}
    if (!graceful) {
      try { if (bot._client && bot._client.socket) bot._client.socket.destroy(); } catch {}
    }
  }

  teardownBot(opts) {
    if (this.bot) {
      log.event('teardown bot', { wasStatus: this.status });
      this.destroyBot(this.bot, opts);
      this.bot = null;
    }
  }

  // Single entry point for reconnecting: cancel pending timers, kill the old
  // connection, then connect after a gap long enough for the server to free
  // our slot (avoids "you are already connected" on proxies/queues).
  reconnectNow(why = 'Reconnecting…', delay = 2000) {
    clearTimeout(this._reconnTimer);
    this.reconnectAttempts = 0;
    this.teardownBot();
    this.status = 'connecting';
    this.statusMsg = why;
    this.sysLine(C.cyan + why + C.reset);
    this._reconnTimer = setTimeout(() => this.connect(), delay);
    this.draw();
  }

  connect() {
    this.teardownBot();              // never overlap two live connections
    clearTimeout(this._reconnTimer);
    this.status = 'connecting';
    this.statusMsg = `Pinging ${this.config.host}:${this.config.port}…`;
    this.msa = null;
    this._lastNet = { read: 0, written: 0 }; // fresh socket = fresh counters
    this.draw();

    // If the user pinned a version, just use it. Otherwise ping first so we can
    // pick a version the client can actually speak (and fall back to the client
    // max for ViaBackwards servers, instead of letting auto-detect blow up).
    if (this.config.version) {
      this.spawnBot(this.config.version);
      return;
    }
    this.pingThenConnect();
  }

  pingThenConnect() {
    const { host, port } = this.config;
    let done = false;
    const proceed = (version) => {
      if (done) return;
      done = true;
      this.spawnBot(version);
    };
    // Guard against a hung ping.
    const guard = setTimeout(() => {
      log.warn('server ping timed out; letting client auto-detect');
      proceed(undefined);
    }, 8000);

    try {
      ping({ host, port }, (err, res) => {
        clearTimeout(guard);
        if (err || !res || !res.version) {
          log.warn('server ping failed; letting client auto-detect',
            err ? (err.message || String(err)) : 'no version in response');
          return proceed(undefined);
        }
        const name = String(res.version.name || '');
        this.serverInfo = {
          version: name,
          protocol: res.version.protocol,
          players: res.players ? `${res.players.online}/${res.players.max}` : '?',
          latency: res.latency,
        };
        log.event('server ping', this.serverInfo);

        if (supportedVersions.includes(name)) {
          proceed(name); // client speaks this version natively
        } else {
          // Server is newer/older than we support — try our max and rely on the
          // server's Via(Backwards) to translate.
          log.warn('server version not natively supported — using client max for Via translation', {
            server: name, serverProtocol: res.version.protocol, using: MAX_VERSION,
          });
          this.sysLine(C.gold + `Server is ${name}; client can't speak that. ` + C.reset +
            C.faint + `Trying ${MAX_VERSION} (needs ViaVersion + ViaBackwards on the server).` + C.reset);
          proceed(MAX_VERSION);
        }
      });
    } catch (e) {
      clearTimeout(guard);
      log.warn('ping threw; letting client auto-detect', e && e.message);
      proceed(undefined);
    }
  }

  spawnBot(version) {
    const opts = {
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      auth: this.config.auth,
      hideErrors: true,
      profilesFolder: PROFILE_DIR,
      checkTimeoutInterval: 30 * 1000,
      onMsaCode: (data) => {
        this.status = 'msa';
        this.msa = data;
        this.draw();
      },
    };
    if (version) opts.version = version;

    this.status = 'connecting';
    this.statusMsg = `Connecting to ${this.config.host}:${this.config.port}…`;
    this.activeVersion = version || 'auto';
    log.event('connecting', {
      host: this.config.host, port: this.config.port,
      auth: this.config.auth, version: this.activeVersion,
    });
    this.draw();

    let bot;
    try {
      bot = mineflayer.createBot(opts);
    } catch (e) {
      this.status = 'error';
      this.statusMsg = 'Failed to start: ' + (e.message || e);
      log.error('createBot threw', e);
      this.draw();
      return;
    }
    this.bot = bot;
    this.wireBot(bot);
  }

  wireBot(bot) {
    // Count inbound packets for the packets/sec readout.
    if (bot._client) bot._client.on('packet', () => { this._pktIn++; });

    bot.on('login', () => {
      this.status = 'play';
      this.statusMsg = 'Logged in';
      this.reconnectAttempts = 0;
      log.event('login (authenticated)', { username: bot.username, version: bot.version });
    });

    bot.once('spawn', () => {
      this.status = 'play';
      this.spawnAt = Date.now();
      this.sysLine(C.green + 'Joined the server.' + C.reset);
      this.startAfk();
      const pos = bot.entity && bot.entity.position;
      log.event('spawn', {
        username: bot.username, version: bot.version,
        dimension: bot.game && bot.game.dimension,
        pos: pos ? { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) } : null,
      });
    });

    bot.on('message', (jsonMsg, position) => {
      // Log server messages as readable text — these often carry the real
      // reason for a problem (e.g. "already connected"). The action bar can
      // update many times a second, so de-dupe it to avoid flooding the log.
      let plain = '';
      try { plain = jsonMsg.toString(); } catch {}
      if (plain) {
        if (position === 'game_info') {
          if (plain !== this._lastActionBar) {
            this._lastActionBar = plain;
            log.info('chat[game_info]', plain);
          }
        } else {
          log.info(`chat[${position || 'chat'}]`, plain);
        }
      }
      if (position === 'game_info') return; // keep action-bar spam out of the UI
      try { this.addChat(jsonMsg.toAnsi()); }
      catch { this.addChat(plain); }
    });

    bot.on('kicked', (reason) => {
      let txt = reason;
      try { txt = typeof reason === 'string' ? reason : JSON.stringify(reason); } catch {}
      txt = String(txt);
      log.warn('kicked', txt);
      this.sysLine(C.red + 'Kicked: ' + C.reset + txt.slice(0, 200));
      // A protocol/version kick means Via isn't bridging the gap.
      if (/outdated_client|outdated_server|outdated client|outdated server|protocol|unsupported|version/i.test(txt)) {
        const hint = `Version kick. Server is ${this.serverInfo ? this.serverInfo.version : '?'}, ` +
          `client tried ${this.activeVersion}. Install BOTH ViaVersion AND ViaBackwards ` +
          `(ViaVersion alone only lets newer clients join older servers).`;
        log.warn('version-kick hint', hint);
        this.sysLine(C.gold + hint + C.reset);
        this.autoReconnect = false; // retrying the same version won't help
      }
      this.endSession('Kicked from server');
    });

    bot.on('end', (reason) => {
      log.event('end', String(reason || ''));
      if (this.status === 'error') return;
      this.endSession('Disconnected' + (reason ? ` (${reason})` : ''));
    });

    bot.on('error', (err) => {
      const msg = err && err.message ? err.message : String(err);
      this.status = 'error';
      log.error('bot error', err instanceof Error ? err : msg);
      // A version/data mismatch is the most common first-run snag — explain it.
      if (/No data available for version|unsupported protocol|version is not supported/i.test(msg)) {
        this.statusMsg = `Server version unsupported by this client (${msg}). ` +
          `Set a supported version with ".version <v>" (max ${MAX_VERSION}), ` +
          `or use a server on ${MAX_VERSION} or older.`;
        this.autoReconnect = false; // retrying won't help until the version changes
      } else {
        this.statusMsg = 'Error: ' + msg;
      }
      this.sysLine(C.red + 'Error: ' + C.reset + msg);
      this.draw();
    });

    bot.on('death', () => { log.event('death'); this.sysLine(C.red + '☠ You died.' + C.reset); });
    bot.on('health', () => {/* analytics reads live values */});
  }

  endSession(why) {
    this.stopAfk();
    this.status = 'ended';
    this.statusMsg = why;
    this.sysLine(C.muted + why + C.reset);
    if (this.autoReconnect && this.config.auth) {
      this.reconnectAttempts++;
      const delay = Math.min(30, 5 * this.reconnectAttempts);
      this.statusMsg = `${why} · reconnecting in ${delay}s (#${this.reconnectAttempts})`;
      this._reconnTimer = setTimeout(() => this.connect(), delay * 1000);
    }
    this.draw();
  }

  // ---- anti-afk ----------------------------------------------------------

  startAfk() {
    this.stopAfk();
    if (!this.afkOn) return;
    this._afkTimer = setInterval(() => this.doAfk(), this.afkInterval);
  }
  stopAfk() {
    if (this._afkTimer) { clearInterval(this._afkTimer); this._afkTimer = null; }
  }
  doAfk() {
    const bot = this.bot;
    if (!bot || !bot.entity || this.status !== 'play') return;
    try {
      const yaw = bot.entity.yaw + (Math.random() - 0.5) * 1.5;
      const pitch = (Math.random() - 0.5) * 0.4;
      bot.look(yaw, pitch, false);
      bot.swingArm();
      bot.setControlState('jump', true);
      setTimeout(() => { try { bot.setControlState('jump', false); } catch {} }, 350);
      this.afkActions++;
      this.lastAfkAt = Date.now();
    } catch {}
  }
  toggleAfk() {
    this.afkOn = !this.afkOn;
    log.event('anti-afk toggled', { on: this.afkOn });
    this.sysLine((this.afkOn ? C.green : C.gold) + 'Anti-AFK ' + (this.afkOn ? 'enabled' : 'disabled') + C.reset);
    if (this.afkOn) this.startAfk(); else this.stopAfk();
  }

  // ---- chat --------------------------------------------------------------

  addChat(ansi) {
    this.chat.push(ansi);
    if (this.chat.length > this.maxChat) this.chat.shift();
    if (this.chatScroll > 0) this.chatScroll++; // keep view stable when scrolled up
  }
  sysLine(ansi) { this.addChat(C.faint + '· ' + C.reset + ansi); }

  // ---- input -------------------------------------------------------------

  onKey(k) {
    if (k.name === 'C-c') return this.quit();
    if (k.name === 'C-l') { this.screen.resize(); return this.draw(); }

    if (k.name === 'pageup') { this.chatScroll += 3; return this.draw(); }
    if (k.name === 'pagedown') { this.chatScroll = Math.max(0, this.chatScroll - 3); return this.draw(); }

    // Arrow keys = minor movement nudges (the Move panel).
    if (k.name === 'up') return this.nudge('forward');
    if (k.name === 'down') return this.nudge('back');
    if (k.name === 'left') return this.nudge('left');
    if (k.name === 'right') return this.nudge('right');

    if (k.name === 'enter') return this.submitInput();
    if (k.name === 'backspace') { this.inputLine = this.inputLine.slice(0, -1); return this.draw(); }
    if (k.name === 'C-u') { this.inputLine = ''; return this.draw(); }
    if (k.name === 'C-w') { this.inputLine = this.inputLine.replace(/\s*\S+\s*$/, ''); return this.draw(); }
    if (k.name === 'escape') { this.inputLine = ''; this.chatScroll = 0; return this.draw(); }
    if (k.name === 'char') { this.inputLine += k.ch; return this.draw(); }
  }

  // A brief control-state pulse — enough to step a block or two, not run off.
  nudge(dir) {
    const bot = this.bot;
    if (!bot || !bot.entity || this.status !== 'play') return;
    try {
      bot.setControlState(dir, true);
      clearTimeout(this._moveTimers[dir]);
      this._moveTimers[dir] = setTimeout(() => {
        try { bot.setControlState(dir, false); } catch {}
      }, 300);
      bot.swingArm();
      this.moveActions++;
      this.lastMove = { dir, at: Date.now() };
    } catch (e) {
      log.warn('nudge failed', e instanceof Error ? e.message : String(e));
    }
    this.draw();
  }

  submitInput() {
    const line = this.inputLine.trim();
    this.inputLine = '';
    this.chatScroll = 0;
    if (!line) return this.draw();

    if (line.startsWith('.')) return this.clientCommand(line.slice(1));

    if (this.bot && this.status === 'play') {
      try { this.bot.chat(line); }
      catch (e) { this.sysLine(C.red + 'Could not send: ' + e.message + C.reset); }
    } else {
      this.sysLine(C.gold + 'Not connected — message not sent.' + C.reset);
    }
    this.draw();
  }

  clientCommand(cmd) {
    const [name, ...rest] = cmd.split(/\s+/);
    const arg = rest.join(' ');
    switch ((name || '').toLowerCase()) {
      case 'afk': this.toggleAfk(); break;
      case 'reconnect':
        this.reconnectNow('Reconnecting…');
        break;
      case 'say': if (this.bot && arg) this.bot.chat(arg); break;
      case 'version': case 'ver': {
        const v = arg.trim();
        if (!v) {
          this.sysLine(C.cyan + 'Version: ' + C.reset +
            (this.config.version || 'auto-detect') + C.faint + `  (max ${MAX_VERSION})` + C.reset);
          break;
        }
        if (v === 'auto') { this.config.version = undefined; }
        else if (!supportedVersions.includes(v)) {
          this.sysLine(C.red + `Unsupported version "${v}". ` + C.reset +
            C.faint + `Supported up to ${MAX_VERSION}.` + C.reset);
          break;
        } else { this.config.version = v; }
        this.autoReconnect = this.config.auth ? true : this.autoReconnect;
        this.reconnectNow('Version set to ' + (this.config.version || 'auto') + ' — reconnecting…');
        break;
      }
      case 'quit': case 'exit': this.quit(); return;
      case 'clear': this.chat = []; break;
      case 'log':
        this.sysLine(C.cyan + 'Log file: ' + C.reset + (log.getPath() || '(none)'));
        break;
      case 'help':
        this.sysLine(C.cyan + 'Commands: ' + C.reset +
          '.afk  .reconnect  .version <v|auto>  .log  .clear  .quit');
        this.sysLine(C.cyan + 'Keys: ' + C.reset +
          'arrows ▸ move · /<cmd> ▸ server · PgUp/PgDn ▸ scroll · Ctrl+C ▸ quit');
        break;
      default:
        this.sysLine(C.gold + 'Unknown command: .' + name + '  (try .help)' + C.reset);
    }
    this.draw();
  }

  quit() {
    if (this._quitting) return;     // ignore a second Ctrl+C while leaving
    this._quitting = true;
    log.event('quit requested');
    this.stopAfk();
    clearInterval(this._timer);
    clearInterval(this._perfTimer);
    clearTimeout(this._reconnTimer);
    for (const k in this._moveTimers) clearTimeout(this._moveTimers[k]);
    process.stdout.removeListener('resize', this._onResize);

    // Disconnect gracefully and let the TCP FIN flush so the server frees our
    // slot before the process dies (otherwise a quick relaunch sees us still
    // "connected"). Then exit.
    this.teardownBot({ graceful: true });
    this.input.stop();
    this.screen.showCursor();
    this.screen.leaveAlt();
    process.stdout.write('\n' + C.grass + 'yamc · disconnecting…' + C.reset + '\n');
    const lp = log.getPath();
    if (lp) process.stdout.write(C.faint + 'log: ' + lp + C.reset + '\n');
    setTimeout(() => { log.event('exit'); process.exit(0); }, 300);
  }

  // ---- layout + draw -----------------------------------------------------

  layout() {
    const W = this.screen.width;
    const H = this.screen.height;
    const headerH = 3;
    const inputH = 3;
    const midTop = headerH;
    const midH = H - headerH - inputH;
    const leftW = Math.min(40, Math.max(22, Math.floor(W * 0.28)));
    const rightX = leftW;
    const rightW = W - leftW;
    const tabH = Math.max(5, Math.floor(midH * 0.52));
    const chatH = midH - tabH;
    const analyticsH = Math.min(10, Math.max(8, Math.floor(midH * 0.32)));
    const mapH = midH - analyticsH;
    const analyticsY = midTop + mapH;

    // Split the bottom strip: Telemetry | Performance | Move, collapsing the
    // optional panels first on narrow terminals.
    let telW = rightW, perfW = 0, moveW = 0;
    if (rightW >= 46) { moveW = 15; telW = rightW - moveW; }
    if (telW >= 58) { perfW = 28; telW = telW - perfW; }

    const analytics = { x: rightX, y: analyticsY, w: telW, h: analyticsH };
    const perf = perfW
      ? { x: rightX + telW, y: analyticsY, w: perfW, h: analyticsH } : null;
    const move = moveW
      ? { x: rightX + telW + perfW, y: analyticsY, w: moveW, h: analyticsH } : null;

    return {
      W, H, headerH, inputH, midTop, midH, leftW, rightX, rightW,
      tabH, chatH, analyticsH, mapH,
      tab: { x: 0, y: midTop, w: leftW, h: tabH },
      chatBox: { x: 0, y: midTop + tabH, w: leftW, h: chatH },
      map: { x: rightX, y: midTop, w: rightW, h: mapH },
      analytics, perf, move,
      input: { x: 0, y: H - inputH, w: W, h: inputH },
    };
  }

  // Crash-safe wrapper: a rendering exception is logged (with stack) and
  // surfaced in-client instead of taking down the whole process. Repeated
  // identical errors are logged once to avoid flooding the file every frame.
  draw() {
    try {
      this._draw();
      this._frames++;
    } catch (e) {
      const sig = (e && e.message) || String(e);
      if (sig !== this._lastDrawErr) {
        this._lastDrawErr = sig;
        log.error('render error in draw()', e instanceof Error ? e : String(e));
      }
      try {
        this.screen.hideCursor();
        this.screen.placeCursor(0, this.screen.height - 1);
        this.screen.out.write(C.reset + C.red + ' render error (logged): ' +
          (e && e.message ? e.message : String(e)).slice(0, 80) + ' ' + C.reset);
      } catch {}
    }
  }

  _draw() {
    const s = this.screen;
    const L = this.layout();
    s.clear();

    this.drawHeader(L);
    this.drawTablist(L.tab);
    this.drawChat(L.chatBox);
    this.drawMap(L.map);
    this.drawAnalytics(L.analytics);
    if (L.perf) this.drawPerformance(L.perf);
    if (L.move) this.drawMovement(L.move);
    const caret = this.drawInput(L.input);

    if (this.status !== 'play') this.drawOverlay(L);

    if (caret && this.status === 'play') {
      s.showCursor();
      s.render();
      s.placeCursor(caret.x, caret.y);
    } else {
      s.hideCursor();
      s.render();
    }
  }

  drawHeader(L) {
    const s = this.screen;
    s.box(0, 0, L.W, 3, { style: C.border });
    const dot = this.statusDot();
    s.text(2, 1, '▘ yamc', C.grass + C.bold);
    s.text(11, 1, dot.ch + ' ' + dot.label, dot.style);
    const right = new Date().toLocaleTimeString();
    s.text(L.W - right.length - 2, 1, right, C.muted);
    const mid = `${this.config.host}:${this.config.port}`;
    const mx = Math.floor((L.W - mid.length) / 2);
    s.text(mx, 1, mid, C.cyan);
  }

  statusDot() {
    switch (this.status) {
      case 'play': return { ch: '●', label: 'connected', style: C.green };
      case 'connecting': return { ch: this.spinner(), label: 'connecting', style: C.gold };
      case 'msa': return { ch: '◐', label: 'sign-in required', style: C.gold };
      case 'error': return { ch: '●', label: 'error', style: C.red };
      default: return { ch: '○', label: 'offline', style: C.muted };
    }
  }
  spinner() { return ['◜', '◠', '◝', '◞', '◡', '◟'][(this._spinIdx++) % 6]; }

  drawTablist(r) {
    const s = this.screen;
    const bot = this.bot;
    const players = bot && bot.players ? Object.values(bot.players) : [];
    players.sort((a, b) => (a.username || '').localeCompare(b.username || ''));
    s.box(r.x, r.y, r.w, r.h, { style: C.border, title: `Players ${players.length}`, titleStyle: C.title });
    const rows = r.h - 2;
    const meterX = r.x + 2;       // 3-cell signal meter
    const nameX = r.x + 6;        // one column gap after the meter
    let yy = r.y + 1;
    for (let i = 0; i < players.length && i < rows; i++) {
      const p = players[i];
      const ping = p.ping == null ? -1 : p.ping;
      this.drawPingMeter(s, meterX, yy, ping);
      const msStr = ping < 0 ? '' : `${ping}ms`;
      const msX = r.x + r.w - 2 - msStr.length;
      const nameMax = msX - nameX - 1;
      const self = bot && p.username === bot.username;
      const name = (p.username || '?').slice(0, Math.max(1, nameMax));
      s.text(nameX, yy, name, self ? C.grass + C.bold : C.text);
      if (msStr) s.text(msX, yy, msStr, pingColor(ping >= 0 ? ping : null));
      yy++;
    }
    if (players.length > rows) {
      s.text(r.x + 2, r.y + r.h - 1, `+${players.length - rows} more`, C.faint);
    }
  }

  // A spaced 3-bar signal meter: filled bars colored by quality, the rest faint.
  drawPingMeter(s, x, y, ping) {
    const heights = ['▁', '▄', '█'];
    let filled, col;
    if (ping == null || ping < 0) { filled = 0; col = C.faint; }
    else if (ping < 60) { filled = 3; col = C.green; }
    else if (ping < 150) { filled = 2; col = C.green; }
    else if (ping < 300) { filled = 2; col = C.gold; }
    else if (ping < 600) { filled = 1; col = C.gold; }
    else { filled = 1; col = C.red; }
    for (let i = 0; i < 3; i++) {
      s.put(x + i, y, heights[i], i < filled ? col : C.faint);
    }
  }

  drawChat(r) {
    const s = this.screen;
    s.box(r.x, r.y, r.w, r.h, { style: C.border, title: 'Chat', titleStyle: C.title });
    const innerW = r.w - 4;
    const rows = r.h - 2;
    // wrap the tail of the chat log
    const wrapped = [];
    for (const line of this.chat) {
      for (const seg of ansiWrap(line, innerW)) wrapped.push(seg);
    }
    const maxScroll = Math.max(0, wrapped.length - rows);
    if (this.chatScroll > maxScroll) this.chatScroll = maxScroll;
    const end = wrapped.length - this.chatScroll;
    const start = Math.max(0, end - rows);
    let yy = r.y + 1;
    for (let i = start; i < end; i++) {
      s.ansiText(r.x + 2, yy, wrapped[i], C.text, innerW);
      yy++;
    }
    if (this.chatScroll > 0) {
      s.text(r.x + r.w - 6, r.y, '↑more', C.gold);
    }
  }

  drawMap(r) {
    const s = this.screen;
    const px = this.bot && this.bot.entity ? Math.floor(this.bot.entity.position.x) : '?';
    const pz = this.bot && this.bot.entity ? Math.floor(this.bot.entity.position.z) : '?';
    const title = `Map  ·  loaded chunks ${this.chunkCount()}`;
    s.box(r.x, r.y, r.w, r.h, { style: C.borderHot, title, titleStyle: C.title });
    const iw = r.w - 2;
    const ih = r.h - 2;
    if (iw < 2 || ih < 2) return;
    // refresh world scan at ~1Hz into an off-screen buffer
    const now = Date.now();
    if (!this.mapBuf || this.mapBuf.w !== iw || this.mapBuf.h !== ih) {
      this.mapBuf = new Cells(iw, ih);
      this.mapDue = 0;
    }
    if (now >= this.mapDue && this.bot && this.bot.entity) {
      this.mapBuf.clear();
      renderMap(this.mapBuf, this.bot, 0, 0, iw, ih);
      this.mapDue = now + 900;
    }
    this.mapBuf.blit(s, r.x + 1, r.y + 1);
  }

  chunkCount() {
    try {
      const cols = this.bot && this.bot.world && this.bot.world.getColumns
        ? this.bot.world.getColumns() : null;
      if (Array.isArray(cols)) return cols.length;
      if (cols) return Object.keys(cols).length;
    } catch {}
    return 0;
  }

  // key/value writer: muted label, value right after, clipped to an end column.
  kv(x, y, label, val, vstyle, endX) {
    const s = this.screen;
    s.text(x, y, label, C.muted);
    const vx = x + label.length + 1;
    s.text(vx, y, String(val), vstyle || C.white, Math.max(0, endX - vx));
  }

  drawAnalytics(r) {
    const s = this.screen;
    s.box(r.x, r.y, r.w, r.h, { style: C.border, title: 'Telemetry', titleStyle: C.title });
    const bot = this.bot;
    const x = r.x + 2;
    const w = r.w - 4;
    const col2 = x + Math.floor(w / 2);
    const endL = col2 - 1;       // first column clips here
    const endR = x + w;          // second column clips here
    let y = r.y + 1;
    const bottom = r.y + r.h - 1;
    const row = () => (y < bottom ? y++ : bottom - 1);

    const hp = bot && bot.health != null ? bot.health : 0;
    const food = bot && bot.food != null ? bot.food : 0;
    const xp = bot && bot.experience ? bot.experience.level : 0;
    const pos = bot && bot.entity ? bot.entity.position : null;
    const ping = bot && bot.player ? bot.player.ping : null;
    const dim = bot && bot.game ? bot.game.dimension : '—';
    const players = bot && bot.players ? Object.keys(bot.players).length : 0;
    const posStr = pos ? `${Math.floor(pos.x)} ${Math.floor(pos.y)} ${Math.floor(pos.z)}` : '—';

    let ry = row(); this.kv(x, ry, 'HP', hearts(hp), hpColor(hp), endL); this.kv(col2, ry, 'Food', hearts(food, '◖'), hpColor(food), endR);
    ry = row(); this.kv(x, ry, 'Pos', posStr, C.gold, endR);
    ry = row(); this.kv(x, ry, 'XP', 'lvl ' + xp, C.green, endL); this.kv(col2, ry, 'Ping', ping == null ? '—' : ping + 'ms', pingColor(ping), endR);
    ry = row(); this.kv(x, ry, 'Dim', shortDim(dim), C.cyan, endL); this.kv(col2, ry, 'Clock', mcClock(bot), C.purple, endR);
    ry = row(); this.kv(x, ry, 'Plyrs', players, C.white, endL); this.kv(col2, ry, 'Up', this.uptime(), C.white, endR);
    ry = row(); this.kv(x, ry, 'AFK', this.afkOn ? 'ON' : 'off', this.afkOn ? C.green : C.faint, endL); this.kv(col2, ry, 'Moves', this.moveActions, C.white, endR);
  }

  drawPerformance(r) {
    const s = this.screen;
    s.box(r.x, r.y, r.w, r.h, { style: C.border, title: 'Client', titleStyle: C.title });
    const x = r.x + 2;
    const w = r.w - 4;
    const col2 = x + Math.floor(w / 2);
    const endL = col2 - 1, endR = x + w;
    let y = r.y + 1;
    const bottom = r.y + r.h - 1;
    const row = () => (y < bottom ? y++ : bottom - 1);
    const p = this.perf;

    let ry = row();
    this.kv(x, ry, 'RAM', fmtMB(p.rss), memColor(p.rss), endL);
    this.kv(col2, ry, 'FPS', p.fps.toFixed(1), C.white, endR);
    ry = row();
    this.kv(x, ry, 'Heap', `${p.heapUsed.toFixed(0)}/${p.heapTotal.toFixed(0)}`, C.white, endL);
    this.kv(col2, ry, 'CPU', p.cpu.toFixed(0) + '%', cpuColor(p.cpu), endR);
    ry = row();
    this.kv(x, ry, 'Net↓', fmtRate(p.netDown), C.green, endL);
    this.kv(col2, ry, 'Net↑', fmtRate(p.netUp), C.cyan, endR);
    ry = row();
    this.kv(x, ry, 'PPS', p.pps.toFixed(0), C.white, endL);
    this.kv(col2, ry, 'Loop', p.loopLag.toFixed(0) + 'ms', loopColor(p.loopLag), endR);
  }

  drawMovement(r) {
    const s = this.screen;
    s.box(r.x, r.y, r.w, r.h, { style: C.borderHot, title: 'Move', titleStyle: C.title });
    const cx = r.x + Math.floor(r.w / 2);
    const top = r.y + 1;
    const active = this.lastMove && (Date.now() - this.lastMove.at < 400) ? this.lastMove.dir : null;
    const st = (d) => (active === d ? C.grass + C.bold : C.muted);
    // 3x3 d-pad
    s.put(cx, top, '↑', st('forward'));
    s.put(cx - 2, top + 1, '←', st('left'));
    s.put(cx, top + 1, '+', active ? C.grass : C.faint);
    s.put(cx + 2, top + 1, '→', st('right'));
    s.put(cx, top + 2, '↓', st('back'));
    // labels
    const ly = r.y + r.h - 2;
    if (ly > top + 2) s.text(r.x + 2, ly, 'arrows', C.faint, r.w - 4);
    const cy = r.y + r.h - 1;
    s.text(r.x + 2, cy, `step ${this.moveActions}`, C.muted, r.w - 4);
  }

  uptime() {
    if (!this.spawnAt) return '—';
    let s = Math.floor((Date.now() - this.spawnAt) / 1000);
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    return (h ? h + 'h' : '') + String(m).padStart(h ? 2 : 1, '0') + 'm' + String(s).padStart(2, '0') + 's';
  }

  drawInput(r) {
    const s = this.screen;
    const hot = this.status === 'play';
    s.box(r.x, r.y, r.w, 3, { style: hot ? C.borderHot : C.border });
    s.text(r.x + 2, r.y + 1, '›', hot ? C.grass + C.bold : C.muted);
    const maxLen = r.w - 6;
    let shown = this.inputLine;
    let scrollOff = 0;
    if (shown.length > maxLen) { scrollOff = shown.length - maxLen; shown = shown.slice(scrollOff); }
    if (this.inputLine) {
      const style = this.inputLine.startsWith('/') ? C.cyan
        : this.inputLine.startsWith('.') ? C.purple : C.white;
      s.text(r.x + 4, r.y + 1, shown, style, maxLen);
    } else {
      const hint = hot ? 'type to chat · arrows ▸ move · /cmd ▸ server · .help'
        : 'waiting for connection…';
      s.text(r.x + 4, r.y + 1, hint, C.faint, maxLen);
    }
    return { x: r.x + 4 + (this.inputLine.length - scrollOff), y: r.y + 1 };
  }

  drawOverlay(L) {
    const s = this.screen;
    const W = L.W, H = L.H;
    const w = Math.min(58, W - 6);
    const h = this.status === 'msa' ? 11 : 9;
    const x = Math.floor((W - w) / 2);
    const y = Math.floor((H - h) / 2);
    s.fillRect(x, y, w, h, ' ', '');
    const accent = this.status === 'error' ? C.red : C.borderHot;
    s.box(x, y, w, h, { style: accent, title: this.overlayTitle(), titleStyle: accent + C.bold });

    // A shared "server: X / client: Y" line, shown once we've pinged.
    const verLine = () => {
      const sv = this.serverInfo;
      const srv = sv ? `server ${sv.version}` + (sv.protocol != null ? ` (proto ${sv.protocol})` : '') : 'server ?';
      return `${srv}  ·  client ${this.activeVersion}`;
    };

    if (this.status === 'msa' && this.msa) {
      center(s, x, w, y + 2, 'Sign in to your Microsoft account:', C.text);
      center(s, x, w, y + 4, this.msa.user_code || '', C.gold + C.bold);
      center(s, x, w, y + 6, this.msa.verification_uri || 'https://microsoft.com/link', C.cyan);
      center(s, x, w, y + 8, 'Waiting for you to authorize…  ' + this.spinner(), C.faint);
    } else if (this.status === 'connecting') {
      center(s, x, w, y + 3, this.spinner() + '  ' + this.statusMsg, C.gold);
      if (this.serverInfo) center(s, x, w, y + 5, verLine(), C.faint);
    } else if (this.status === 'error') {
      center(s, x, w, y + 2, 'Something went wrong:', C.text);
      center(s, x, w, y + 4, clip(this.statusMsg, w - 4), C.red);
      center(s, x, w, y + 6, verLine(), C.faint);
    } else { // ended
      center(s, x, w, y + 2, clip(this.statusMsg, w - 4), C.muted);
      center(s, x, w, y + 4, verLine(), C.faint);
      center(s, x, w, y + 6, '.reconnect ▸ retry now   ·   Ctrl+C ▸ quit', C.faint);
    }
  }
  overlayTitle() {
    switch (this.status) {
      case 'msa': return 'Microsoft Sign-In';
      case 'connecting': return 'Connecting';
      case 'error': return 'Error';
      default: return 'Disconnected';
    }
  }
}

// ---- formatting helpers ---------------------------------------------------

function hearts(v, glyph = '♥') {
  const n = Math.max(0, Math.round(v / 2));
  return glyph.repeat(Math.min(10, n)) || '—';
}
function hpColor(v) { return v > 14 ? C.green : v > 7 ? C.gold : C.red; }
function pingColor(p) { return p == null ? C.faint : p < 80 ? C.green : p < 200 ? C.gold : C.red; }
function shortDim(d) {
  const n = String(d).replace('minecraft:', '').replace('the_', '');
  return n === 'overworld' ? 'over' : n;
}

// client-performance formatting + thresholds
function fmtMB(mb) { return (mb >= 1024 ? (mb / 1024).toFixed(1) + 'G' : mb.toFixed(0) + 'M'); }
function fmtRate(kbs) {
  if (kbs >= 1024) return (kbs / 1024).toFixed(1) + 'M';
  if (kbs >= 10) return kbs.toFixed(0) + 'K';
  return kbs.toFixed(1) + 'K';
}
function memColor(mb) { return mb < 150 ? C.green : mb < 400 ? C.gold : C.red; }
function cpuColor(p) { return p < 30 ? C.green : p < 70 ? C.gold : C.red; }
function loopColor(ms) { return ms < 50 ? C.green : ms < 150 ? C.gold : C.red; }

function mcClock(bot) {
  if (!bot || !bot.time) return '—';
  const t = bot.time.timeOfDay;
  const hour = Math.floor((t / 1000 + 6) % 24);
  const min = Math.floor((t % 1000) / 1000 * 60);
  return String(hour).padStart(2, '0') + ':' + String(min).padStart(2, '0');
}

function center(s, x, w, y, str, style) {
  const tx = x + Math.max(0, Math.floor((w - visibleLen(str)) / 2));
  s.ansiText(tx, y, str, style, w);
}
function clip(str, n) { return str.length > n ? str.slice(0, n - 1) + '…' : str; }

function visibleLen(str) {
  return String(str).replace(/\x1b\[[0-9;]*m/g, '').length;
}

// Hard-wrap an ANSI string to a visible width, carrying the active SGR style
// across wrap boundaries so colors don't bleed or reset unexpectedly.
function ansiWrap(str, width) {
  if (width < 1) return [str];
  const out = [];
  let row = '';
  let visible = 0;
  let active = '';
  const s = String(str);
  let i = 0;
  while (i < s.length) {
    if (s[i] === '\x1b' && s[i + 1] === '[') {
      let j = i + 2;
      while (j < s.length && s[j] !== 'm') j++;
      const code = s.slice(i, j + 1);
      row += code;
      if (/\x1b\[0?m/.test(code)) active = '';
      else active += code;
      i = j + 1;
      continue;
    }
    if (s[i] === '\n') { out.push(row); row = active; visible = 0; i++; continue; }
    row += s[i];
    visible++;
    i++;
    if (visible >= width) { out.push(row); row = active; visible = 0; }
  }
  if (visible > 0 || out.length === 0) out.push(row);
  return out;
}

module.exports = { App };
