#!/usr/bin/env node
'use strict';

const os = require('os');
const { Screen, Input, C } = require('./terminal');
const { login } = require('./login');
const { App } = require('./app');
const { loadConfig, saveConfig } = require('./config');
const log = require('./logger');

function maskAccount(cfg) {
  // Don't write a full Microsoft email to the log; in-game names are fine.
  if (cfg.auth === 'microsoft') {
    const u = String(cfg.username || '');
    return u.replace(/^(.).*(@.*)$/, '$1***$2') || '***';
  }
  return cfg.username;
}

function logEnvHeader() {
  const ver = (n) => { try { return require(n + '/package.json').version; } catch { return '?'; } };
  log.info('=== yamc session start ===');
  log.info('runtime', {
    node: process.version,
    platform: `${os.platform()} ${os.release()}`,
    mineflayer: ver('mineflayer'),
    'minecraft-protocol': ver('minecraft-protocol'),
    'minecraft-data': ver('minecraft-data'),
  });
}

async function main() {
  const logPath = log.init();
  logEnvHeader();
  const stopCapture = log.captureConsole();

  if (!process.stdout.isTTY) {
    stopCapture();
    console.error('yamc needs an interactive terminal (TTY).');
    process.exit(1);
  }

  const screen = new Screen();
  const input = new Input();

  screen.enterAlt();
  screen.hideCursor();
  input.start();

  // Restore the terminal + console no matter how we exit.
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    try { input.stop(); } catch {}
    try { screen.showCursor(); } catch {}
    try { screen.leaveAlt(); } catch {}
    try { stopCapture(); } catch {}
  };
  process.on('exit', () => { log.info('=== yamc session end ==='); restore(); });
  process.on('uncaughtException', (e) => {
    log.error('uncaughtException', e);
    restore();
    console.error('\n' + C.red + 'yamc crashed:' + C.reset + ' ' + (e && e.message));
    console.error(C.faint + 'A full log was written to:' + C.reset + ' ' + logPath);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    log.error('unhandledRejection', reason instanceof Error ? reason : String(reason));
  });

  const saved = loadConfig();
  const config = await login(screen, input, saved);
  if (!config) { restore(); process.exit(0); }

  log.event('login submitted', {
    host: config.host, port: config.port, auth: config.auth,
    version: config.version || 'auto', account: maskAccount(config),
  });

  saveConfig({
    server: `${config.host}:${config.port}`,
    mode: config.auth,
    username: config.username,
    version: config.version || '',
  });

  const app = new App(screen, input, config);
  app.start();
}

main();
