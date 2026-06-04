'use strict';

const { Vec3 } = require('vec3');
const { C, fg } = require('./terminal');

/*
 * map.js — renders a top-down "radar" of the loaded world around the bot.
 *
 * For every column in view we scan downward from a window above the player's
 * feet and take the first solid block, then map it to a glyph + color. The bot
 * sits dead-center; entities are overlaid on top.
 */

// Match block names (substring) to a glyph/style. Order matters: first hit wins.
const BLOCK_STYLES = [
  [['water'], '≈', fg(70, 120, 220)],
  [['lava'], '≈', fg(235, 120, 40)],
  [['magma'], '▓', fg(200, 90, 40)],
  [['leaves', 'grass_block', 'moss', 'fern', 'azalea', 'vine'], '♣', fg(70, 160, 60)],
  [['grass', 'flower', 'tulip', 'dandelion', 'poppy', 'wheat', 'crop', 'sapling'], '“', fg(110, 190, 80)],
  [['log', 'wood', 'stem', 'bamboo'], '‖', fg(150, 110, 60)],
  [['plank', 'brick', 'wool', 'terracotta', 'concrete', 'glass', 'wall', 'fence', 'door', 'slab', 'stairs'], '#', fg(200, 170, 120)],
  [['snow', 'ice', 'powder_snow'], '*', fg(225, 235, 245)],
  [['sand', 'sandstone'], '░', fg(220, 205, 150)],
  [['gravel'], '░', fg(150, 145, 140)],
  [['dirt', 'podzol', 'mud', 'path', 'farmland', 'clay', 'mycelium'], '·', fg(140, 100, 70)],
  [['ore', 'diamond', 'gold', 'iron', 'copper', 'emerald', 'redstone', 'coal', 'lapis'], '◆', fg(120, 210, 200)],
  [['deepslate', 'tuff', 'basalt', 'blackstone', 'obsidian'], '▒', fg(90, 92, 100)],
  [['netherrack', 'crimson', 'warped', 'soul'], '▒', fg(150, 70, 80)],
  [['end_stone', 'purpur', 'chorus'], '▒', fg(210, 200, 160)],
  [['stone', 'cobble', 'andesite', 'granite', 'diorite', 'gravel', 'bedrock', 'ore'], '▒', fg(120, 122, 128)],
];

function styleForBlock(name) {
  for (const [keys, ch, style] of BLOCK_STYLES) {
    for (const k of keys) {
      if (name.includes(k)) return { ch, style };
    }
  }
  return { ch: '▓', style: fg(110, 120, 110) }; // generic solid
}

const TRANSPARENT = new Set([
  'air', 'cave_air', 'void_air', 'short_grass', 'tall_grass',
]);

// Pick a marker for a non-player entity. (Avoid deprecated fields like
// `objectType` — they emit a warning trace on every access.)
function entityMarker(e) {
  if (e.type === 'player') return { ch: '☺', style: C.cyan + C.bold };
  if (e.name === 'item') return { ch: '∘', style: C.gold };
  const kind = e.kind || '';
  if (kind === 'Hostile mobs') return { ch: '✖', style: C.red + C.bold };
  if (kind === 'Passive mobs') return { ch: '•', style: fg(220, 180, 200) };
  return { ch: '•', style: C.muted };
}

function renderMap(screen, bot, x, y, w, h) {
  if (!bot || !bot.entity) {
    centerText(screen, x, y, w, h, 'waiting for world…', C.faint);
    return;
  }
  const p = bot.entity.position;
  const px = Math.floor(p.x);
  const py = Math.floor(p.y);
  const pz = Math.floor(p.z);
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);

  const scanTop = 24;   // blocks above feet to start scanning
  const scanBot = 28;   // blocks below feet to give up
  const pos = new Vec3(0, 0, 0);

  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const wx = px + (col - cx);
      const wz = pz + (row - cy);
      let drawn = false;
      for (let dy = scanTop; dy >= -scanBot; dy--) {
        pos.x = wx; pos.y = py + dy; pos.z = wz;
        const block = bot.blockAt(pos, false);
        if (!block) continue;
        const name = block.name;
        if (TRANSPARENT.has(name)) continue;
        if (block.boundingBox === 'empty' && !name.includes('water') && !name.includes('lava')) continue;
        const { ch, style } = styleForBlock(name);
        // Dim blocks well below the player so elevation reads visually.
        const rel = (py + dy) - py;
        const s = rel < -3 ? C.dim + style : style;
        screen.put(x + col, y + row, ch, s);
        drawn = true;
        break;
      }
      if (!drawn) screen.put(x + col, y + row, '·', C.faint);
    }
  }

  // Overlay entities.
  for (const id in bot.entities) {
    const e = bot.entities[id];
    if (!e || !e.position || e === bot.entity) continue;
    const ex = Math.floor(e.position.x);
    const ez = Math.floor(e.position.z);
    const col = cx + (ex - px);
    const row = cy + (ez - pz);
    if (col < 0 || row < 0 || col >= w || row >= h) continue;
    const m = entityMarker(e);
    screen.put(x + col, y + row, m.ch, m.style);
  }

  // The bot, dead-center, with a facing arrow.
  const yaw = bot.entity.yaw;
  const arrow = facingArrow(yaw);
  screen.put(x + cx, y + cy, arrow, C.white + C.bold);

  // Coordinate + facing readout, bottom-left of the plate.
  const facing = facingName(yaw);
  const label = ` ${px} ${py} ${pz}  ${facing} `;
  screen.text(x + 1, y + h - 1, label, C.gold);
  // Tiny compass, top-right.
  screen.text(x + w - 4, y, ' N ', C.muted);
}

function facingArrow(yaw) {
  // yaw: 0=south(+z), increases clockwise in mineflayer's convention.
  const a = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const deg = (a * 180) / Math.PI;
  const dirs = ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'];
  const idx = Math.round(deg / 45) % 8;
  return dirs[idx];
}

function facingName(yaw) {
  const a = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const deg = (a * 180) / Math.PI;
  const names = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
  return names[Math.round(deg / 45) % 8];
}

function centerText(screen, x, y, w, h, str, style) {
  const tx = x + Math.max(0, Math.floor((w - str.length) / 2));
  const ty = y + Math.floor(h / 2);
  screen.text(tx, ty, str, style, w);
}

module.exports = { renderMap };
