'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');

// Remembers the last-used server / username so you don't retype them.
// (Auth tokens are NOT stored here — those live in ~/.yamc/accounts, managed
// by prismarine-auth.)
const CONFIG_PATH = path.join(os.homedir(), '.yamc', 'config.json');

function loadConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveConfig(data) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2));
  } catch {
    /* non-fatal */
  }
}

module.exports = { loadConfig, saveConfig };
