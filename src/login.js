'use strict';

const { C } = require('./terminal');
const { supportedVersions } = require('minecraft-protocol');

/*
 * login.js — an interactive, rounded-border login wizard.
 *
 * Collects: server address, auth mode (Microsoft / offline), username, and an
 * optional protocol version. Resolves with a config object consumed by the bot
 * factory.
 */

const LOGO = [
  '╦ ╦╔═╗╔╦╗╔═╗',
  '╚╦╝╠═╣║║║║  ',
  ' ╩ ╩ ╩╩ ╩╚═╝',
];

// Highest Minecraft version mineflayer / minecraft-protocol can actually speak.
const MAX_VERSION = supportedVersions[supportedVersions.length - 1];

const STEPS = { SERVER: 0, MODE: 1, USER: 2, VERSION: 3, DONE: 4 };
const STEP_COUNT = 4; // SERVER..VERSION are tab-cyclable

function login(screen, input, defaults = {}) {
  return new Promise((resolve) => {
    const state = {
      step: STEPS.SERVER,
      server: defaults.server || '',
      mode: defaults.mode || 'microsoft', // 'microsoft' | 'offline'
      username: defaults.username || '',
      version: defaults.version || '',
      error: '',
    };

    function currentBuffer() {
      if (state.step === STEPS.SERVER) return 'server';
      if (state.step === STEPS.USER) return 'username';
      if (state.step === STEPS.VERSION) return 'version';
      return null;
    }

    function draw() {
      screen.clear();
      let caret = null; // {x, y} of the active text field
      const W = screen.width;
      const H = screen.height;
      // background dot grid for a bit of texture
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if ((x % 4 === 0) && (y % 2 === 0)) screen.put(x, y, '·', C.faint);
        }
      }

      const pw = Math.min(60, W - 4);
      const ph = 22;
      const px = Math.floor((W - pw) / 2);
      const py = Math.max(0, Math.floor((H - ph) / 2));
      screen.fillRect(px, py, pw, ph, ' ', '');
      screen.box(px, py, pw, ph, { style: C.borderHot, title: 'Yet Another Minecraft Client', titleStyle: C.title + C.bold });

      // logo
      LOGO.forEach((line, i) => {
        const lx = px + Math.floor((pw - 12) / 2);
        screen.text(lx, py + 1 + i, line, C.grass + C.bold);
      });

      const fx = px + 4;
      const serverY = py + 5;    // 4 rows: label + 3-row box
      const modeY = py + 9;      // 3 rows: label + options + hint
      const userY = py + 12;     // 4 rows: label + 3-row box
      const versionY = py + 16;  // 4 rows: label + 3-row box

      // Server field
      const serverActive = state.step === STEPS.SERVER;
      const sc = field(screen, fx, serverY, pw - 8, 'Server', state.server,
        serverActive, 'host or host:port  (e.g. play.hypixel.net)');
      if (sc) caret = sc;

      // Mode field
      const modeActive = state.step === STEPS.MODE;
      screen.text(fx, modeY, 'Sign-in', modeActive ? C.borderHot + C.bold : C.muted);
      const msa = state.mode === 'microsoft';
      const opt = (label, on) =>
        (on ? (modeActive ? C.green + C.bold : C.green) : C.faint);
      screen.text(fx, modeY + 1, ` ${msa ? '◉' : '○'} Microsoft account `, opt('m', msa));
      screen.text(fx + 24, modeY + 1, ` ${!msa ? '◉' : '○'} Offline (username) `, opt('o', !msa));
      if (modeActive) screen.text(fx, modeY + 2, '← → to switch · Enter to continue', C.faint);

      // Username field
      const userActive = state.step === STEPS.USER;
      const userLabel = state.mode === 'microsoft' ? 'Microsoft email' : 'Username';
      const userHint = state.mode === 'microsoft'
        ? 'used to cache your login token'
        : 'the in-game name to join with';
      if (state.step >= STEPS.MODE) {
        const uc = field(screen, fx, userY, pw - 8, userLabel, state.username, userActive, userHint);
        if (uc) caret = uc;
      }

      // Version field (optional)
      const verActive = state.step === STEPS.VERSION;
      if (state.step >= STEPS.USER) {
        const vc = field(screen, fx, versionY, pw - 8, 'Version', state.version,
          verActive, `blank = auto-detect · max ${MAX_VERSION} · e.g. 1.21.8`);
        if (vc) caret = vc;
      }

      // footer / error
      const footerY = py + ph - 2;
      if (state.error) {
        screen.text(px + 2, footerY, ' ' + state.error + ' ', C.red);
      } else {
        screen.text(px + 2, footerY, ' Enter ▸ next   Tab ▸ field   Ctrl+C ▸ quit ', C.faint);
      }

      // caret
      if (caret) {
        screen.showCursor();
        screen.render();
        screen.placeCursor(caret.x, caret.y);
      } else {
        screen.hideCursor();
        screen.render();
      }
    }

    function validateServer() {
      if (!state.server.trim()) { state.error = 'Enter a server address'; return false; }
      return true;
    }

    function validateVersion() {
      const v = state.version.trim();
      if (!v) return true; // blank = auto-detect
      if (!supportedVersions.includes(v)) {
        state.error = `Unsupported version. Supported up to ${MAX_VERSION}.`;
        return false;
      }
      return true;
    }

    function advance() {
      state.error = '';
      if (state.step === STEPS.SERVER) {
        if (!validateServer()) return;
        state.step = STEPS.MODE;
      } else if (state.step === STEPS.MODE) {
        state.step = STEPS.USER;
      } else if (state.step === STEPS.USER) {
        if (!state.username.trim()) {
          state.error = state.mode === 'microsoft' ? 'Enter your Microsoft email' : 'Enter a username';
          return;
        }
        state.step = STEPS.VERSION;
      } else if (state.step === STEPS.VERSION) {
        if (!validateVersion()) return;
        finish();
        return;
      }
      draw();
    }

    function finish() {
      input.removeListener('key', onKey);
      screen.hideCursor();
      const { host, port } = parseServer(state.server);
      resolve({
        host, port,
        auth: state.mode,
        username: state.username.trim(),
        version: state.version.trim() || undefined,
      });
    }

    function onKey(key) {
      const buf = currentBuffer();
      if (key.name === 'C-c') { input.removeListener('key', onKey); resolve(null); return; }
      if (key.name === 'enter') return advance();
      if (key.name === 'tab') {
        state.step = (state.step + 1) % STEP_COUNT;
        return draw();
      }
      if (state.step === STEPS.MODE && (key.name === 'left' || key.name === 'right')) {
        state.mode = state.mode === 'microsoft' ? 'offline' : 'microsoft';
        return draw();
      }
      if (buf) {
        if (key.name === 'backspace') state[buf] = state[buf].slice(0, -1);
        else if (key.name === 'C-u') state[buf] = '';
        else if (key.name === 'char') state[buf] += key.ch;
        return draw();
      }
    }

    input.on('key', onKey);
    draw();
  });
}

function field(screen, x, y, w, label, value, active, hint) {
  const labelStyle = active ? C.borderHot + C.bold : C.muted;
  screen.text(x, y, label, labelStyle);
  const boxStyle = active ? C.borderHot : C.border;
  screen.box(x, y + 1, w, 3, { style: boxStyle });
  if (value) screen.text(x + 2, y + 2, value, C.white, w - 4);
  else if (hint) screen.text(x + 2, y + 2, hint, C.faint, w - 4);
  // caret position (inside the box, after the current value)
  return active ? { x: x + 2 + value.length, y: y + 2 } : null;
}

function parseServer(s) {
  s = s.trim().replace(/^\w+:\/\//, '');
  let host = s;
  let port = 25565;
  const m = s.match(/^([^:]+):(\d+)$/);
  if (m) { host = m[1]; port = parseInt(m[2], 10); }
  return { host, port };
}

module.exports = { login };
