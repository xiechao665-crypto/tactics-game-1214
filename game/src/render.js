// Emberfall Tactics — canvas renderer: terrain, overlays, unit silhouettes, juice.

import { COLS, ROWS } from './data.js';
import { key } from './rules.js';

export const CELL = 72;

function tileRand(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

const TILE_FILL = {
  '.': ['#5d7038', '#556a34'], R: ['#8a7148', '#7f683f'], F: ['#3d5a2e', '#37522a'],
  H: ['#8f7a4e', '#847044'], T: ['#6d6a58', '#625f4e'], W: ['#2e6f9e', '#2a6694'],
};

function drawTerrain(ctx, state, time) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = state.map[y][x];
    const px = x * CELL, py = y * CELL;
    ctx.fillStyle = TILE_FILL[t][(x + y) % 2];
    ctx.fillRect(px, py, CELL, CELL);
    // speckles
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(px + 6 + tileRand(x, y, i) * 58, py + 6 + tileRand(x, y, i + 9) * 58, 3, 3);
    }
    if (t === 'F') drawTrees(ctx, px, py, x, y);
    if (t === 'H') drawHill(ctx, px, py);
    if (t === 'W') drawWater(ctx, px, py, x, y, time);
    if (t === 'T') drawFort(ctx, px, py);
    if (t === 'R') { ctx.fillStyle = 'rgba(60,42,20,0.35)'; ctx.fillRect(px, py + 30, CELL, 12); }
    ctx.strokeStyle = 'rgba(20,14,6,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
  }
}

function drawTrees(ctx, px, py, x, y) {
  for (let i = 0; i < 3; i++) {
    const tx = px + 16 + tileRand(x, y, i + 20) * 40;
    const ty = py + 20 + tileRand(x, y, i + 30) * 34;
    ctx.fillStyle = '#4a2f18';
    ctx.fillRect(tx - 2, ty + 8, 4, 9);
    ctx.fillStyle = i % 2 ? '#2f5d33' : '#38693a';
    ctx.beginPath();
    ctx.moveTo(tx, ty - 18); ctx.lineTo(tx + 13, ty + 10); ctx.lineTo(tx - 13, ty + 10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,170,80,0.5)';
    ctx.beginPath(); ctx.arc(tx + 4, ty - 4, 2.2, 0, 7); ctx.fill();
  }
}

function drawHill(ctx, px, py) {
  ctx.fillStyle = '#a68a58';
  ctx.beginPath();
  ctx.moveTo(px + 6, py + 58); ctx.lineTo(px + 36, py + 18); ctx.lineTo(px + 66, py + 58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9b183';
  ctx.beginPath();
  ctx.moveTo(px + 27, py + 31); ctx.lineTo(px + 36, py + 18); ctx.lineTo(px + 45, py + 31);
  ctx.lineTo(px + 38, py + 36); ctx.lineTo(px + 32, py + 33);
  ctx.closePath(); ctx.fill();
}

function drawWater(ctx, px, py, x, y, time) {
  ctx.strokeStyle = 'rgba(190,230,255,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const wy = py + 16 + i * 20 + Math.sin(time / 500 + x + i) * 2;
    ctx.beginPath();
    ctx.moveTo(px + 8 + tileRand(x, y, i + 40) * 14, wy);
    ctx.quadraticCurveTo(px + 36, wy - 5, px + 56, wy);
    ctx.stroke();
  }
}

function drawFort(ctx, px, py) {
  ctx.fillStyle = '#8d8fa3';
  ctx.fillRect(px + 10, py + 22, 52, 40);
  ctx.fillStyle = '#767a8f';
  for (let i = 0; i < 4; i++) ctx.fillRect(px + 10 + i * 14, py + 12, 9, 12);
  ctx.fillStyle = '#3a2c1a';
  ctx.fillRect(px + 30, py + 40, 12, 22);
  ctx.fillStyle = '#ffb03d';
  ctx.beginPath();
  ctx.moveTo(px + 36, py + 2); ctx.lineTo(px + 50, py + 7); ctx.lineTo(px + 36, py + 12);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3a2c1a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px + 36, py + 2); ctx.lineTo(px + 36, py + 22); ctx.stroke();
}

function drawOverlays(ctx, state, time) {
  const pulse = 0.55 + Math.sin(time / 240) * 0.18;
  if (state.moveTiles) {
    for (const node of state.moveTiles.values()) {
      ctx.fillStyle = `rgba(87,183,255,${pulse * 0.5})`;
      ctx.fillRect(node.x * CELL + 3, node.y * CELL + 3, CELL - 6, CELL - 6);
      ctx.strokeStyle = 'rgba(160,220,255,0.9)'; ctx.lineWidth = 2;
      ctx.strokeRect(node.x * CELL + 3, node.y * CELL + 3, CELL - 6, CELL - 6);
    }
  }
  if (state.threatTiles) {
    for (const t of state.threatTiles) {
      ctx.fillStyle = 'rgba(255,80,50,0.30)';
      ctx.fillRect(t.x * CELL + 1, t.y * CELL + 1, CELL - 2, CELL - 2);
    }
  }
  if (state.hover && state.phase === 'player') {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(state.hover.x * CELL + 2, state.hover.y * CELL + 2, CELL - 4, CELL - 4);
  }
  if (state.cursor) {
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    const cx = state.cursor.x * CELL, cy = state.cursor.y * CELL;
    for (const [ox, oy, dx, dy] of [[4, 4, 1, 1], [CELL - 4, 4, -1, 1], [4, CELL - 4, 1, -1], [CELL - 4, CELL - 4, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox + dx * 13, cy + oy); ctx.lineTo(cx + ox, cy + oy); ctx.lineTo(cx + ox, cy + oy + dy * 13);
      ctx.stroke();
    }
  }
}

const SIDE_COLORS = {
  player: { main: '#3f8fd2', dark: '#25608f', trim: '#ffd166', skin: '#f2c79b' },
  enemy: { main: '#c24a3a', dark: '#8a2f22', trim: '#2b2b33', skin: '#d9a06b' },
};

// One silhouette per class so units read at a glance when shrunk.
function drawUnitBody(ctx, u, cx, cy, s, time) {
  const c = SIDE_COLORS[u.side];
  const bob = Math.sin(time / 420 + u.bobSeed) * 1.6;
  cy += bob;
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24 * s, 17 * s, 6 * s, 0, 0, 7); ctx.fill();
  const body = (w, h, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(cx - w * s, cy + 24 * s); ctx.lineTo(cx - w * 0.72 * s, cy - h * s);
    ctx.lineTo(cx + w * 0.72 * s, cy - h * s); ctx.lineTo(cx + w * s, cy + 24 * s);
    ctx.closePath(); ctx.fill();
  };
  const head = (r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx, cy - 17 * s, r * s, 0, 7); ctx.fill(); };

  switch (u.cls) {
    case 'knight': case 'brute': case 'warlord': {
      body(u.cls === 'knight' ? 15 : 18, 8, c.main);
      head(9, c.skin);
      ctx.fillStyle = c.dark; // helm
      ctx.beginPath(); ctx.arc(cx, cy - 19 * s, 10 * s, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - 10 * s, cy - 20 * s, 20 * s, 4 * s);
      if (u.cls === 'warlord') { // horned crown
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4 * s;
        ctx.beginPath(); ctx.moveTo(cx - 9 * s, cy - 26 * s); ctx.quadraticCurveTo(cx - 18 * s, cy - 34 * s, cx - 13 * s, cy - 40 * s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + 9 * s, cy - 26 * s); ctx.quadraticCurveTo(cx + 18 * s, cy - 34 * s, cx + 13 * s, cy - 40 * s); ctx.stroke();
      }
      ctx.fillStyle = c.trim; // shield
      ctx.beginPath();
      ctx.moveTo(cx - 20 * s, cy - 4 * s); ctx.lineTo(cx - 7 * s, cy - 4 * s);
      ctx.lineTo(cx - 7 * s, cy + 14 * s); ctx.lineTo(cx - 13.5 * s, cy + 21 * s); ctx.lineTo(cx - 20 * s, cy + 14 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 3.4 * s; // sword
      ctx.beginPath(); ctx.moveTo(cx + 14 * s, cy + 8 * s); ctx.lineTo(cx + 24 * s, cy - 16 * s); ctx.stroke();
      break;
    }
    case 'archer': case 'slinger': {
      body(12, 8, c.main); head(8.5, c.skin);
      ctx.fillStyle = c.dark; // hood
      ctx.beginPath(); ctx.arc(cx, cy - 18 * s, 10 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 3.2 * s; // bow
      ctx.beginPath(); ctx.arc(cx + 15 * s, cy + 2 * s, 17 * s, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2 * s;
      const bx = cx + 15 * s + Math.cos(1.25) * 17 * s, by = cy + 2 * s + Math.sin(1.25) * 17 * s;
      ctx.beginPath(); ctx.moveTo(bx, by - 2 * Math.sin(1.25) * 17 * s); ctx.lineTo(bx, by); ctx.stroke();
      break;
    }
    case 'mage': case 'shaman': {
      body(14, 9, u.cls === 'mage' ? '#6a4fd0' : '#5d4a2e'); head(8.5, c.skin);
      ctx.fillStyle = u.cls === 'mage' ? '#4a34a0' : '#3a2c1a'; // pointed hat / mask crest
      ctx.beginPath();
      ctx.moveTo(cx - 12 * s, cy - 21 * s); ctx.lineTo(cx + 3 * s, cy - 44 * s); ctx.lineTo(cx + 12 * s, cy - 21 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 3.4 * s; // staff
      ctx.beginPath(); ctx.moveTo(cx + 17 * s, cy + 24 * s); ctx.lineTo(cx + 17 * s, cy - 22 * s); ctx.stroke();
      const glow = 0.65 + Math.sin(time / 200 + u.bobSeed) * 0.35;
      ctx.fillStyle = `rgba(255,150,60,${glow})`;
      ctx.beginPath(); ctx.arc(cx + 17 * s, cy - 27 * s, 6.5 * s, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffe3a3';
      ctx.beginPath(); ctx.arc(cx + 17 * s, cy - 27 * s, 3 * s, 0, 7); ctx.fill();
      break;
    }
    case 'cleric': {
      body(13, 9, '#e8e2d2'); head(8.5, c.skin);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(cx, cy - 20 * s, 11 * s, Math.PI, 0); ctx.fill(); // circlet hood
      ctx.fillStyle = '#e8e2d2'; ctx.fillRect(cx - 11 * s, cy - 21 * s, 22 * s, 5 * s);
      ctx.fillStyle = '#ffb03d'; // sun emblem
      ctx.fillRect(cx - 2 * s, cy - 6 * s, 4 * s, 16 * s);
      ctx.fillRect(cx - 7 * s, cy - 1 * s, 14 * s, 4 * s);
      ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 3.2 * s;
      ctx.beginPath(); ctx.moveTo(cx + 16 * s, cy + 24 * s); ctx.lineTo(cx + 16 * s, cy - 16 * s); ctx.stroke();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(cx + 16 * s, cy - 20 * s, 5 * s, 0, 7); ctx.fill();
      break;
    }
    case 'rider': {
      ctx.fillStyle = '#7a4a21'; // horse
      ctx.beginPath(); ctx.ellipse(cx, cy + 12 * s, 21 * s, 10 * s, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 19 * s, cy + 1 * s, 8 * s, 6 * s, -0.6, 0, 7); ctx.fill();
      ctx.strokeStyle = '#5d3715'; ctx.lineWidth = 4 * s;
      for (const lx of [-14, -6, 9, 16]) { ctx.beginPath(); ctx.moveTo(cx + lx * s, cy + 18 * s); ctx.lineTo(cx + lx * s, cy + 27 * s); ctx.stroke(); }
      body(11, 16, c.main); head(8, c.skin);
      ctx.fillStyle = '#ff8a3d'; // ember plume
      ctx.beginPath(); ctx.ellipse(cx - 3 * s, cy - 27 * s, 9 * s, 4.5 * s, -0.5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 3.2 * s; // lance
      ctx.beginPath(); ctx.moveTo(cx + 8 * s, cy + 4 * s); ctx.lineTo(cx + 30 * s, cy - 12 * s); ctx.stroke();
      break;
    }
    default: { // raider
      body(13, 8, c.main); head(8.5, c.skin);
      ctx.fillStyle = '#2b2b33';
      ctx.fillRect(cx - 10 * s, cy - 25 * s, 20 * s, 6 * s); // headband
      ctx.strokeStyle = '#c9ced6'; ctx.lineWidth = 3.4 * s; // axe
      ctx.beginPath(); ctx.moveTo(cx + 13 * s, cy + 12 * s); ctx.lineTo(cx + 20 * s, cy - 12 * s); ctx.stroke();
      ctx.fillStyle = '#9aa2ae';
      ctx.beginPath(); ctx.arc(cx + 21 * s, cy - 13 * s, 7 * s, -1.4, 1.2); ctx.fill();
    }
  }
  if (u.flash > 0) {
    ctx.fillStyle = `rgba(255,70,50,${u.flash * 0.45})`;
    ctx.beginPath(); ctx.arc(cx, cy, 26 * s, 0, 7); ctx.fill();
  }
}

function drawUnit(ctx, state, u, time) {
  const cx = (u.px + 0.5) * CELL, cy = (u.py + 0.5) * CELL + 4;
  const selected = state.selected === u;
  const targetable = state.targets && state.targets.has(u.id);
  if (selected) {
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(cx, cy + 25, 26, 10, 0, 0, 7); ctx.stroke();
  }
  if (targetable) {
    const pulse = 24 + Math.sin(time / 180) * 3;
    ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, cy - 4, pulse, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ff5d5d';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 48); ctx.lineTo(cx + 8, cy - 48); ctx.lineTo(cx, cy - 36);
    ctx.closePath(); ctx.fill();
  }
  ctx.save();
  if (u.done && u.side === 'player') ctx.globalAlpha = 0.55;
  drawUnitBody(ctx, u, cx, cy, 1, time);
  ctx.restore();
  // name + HP bar
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const label = u.name;
  const w = ctx.measureText(label).width + 10;
  ctx.fillRect(cx - w / 2, cy - 52, w, 16);
  ctx.fillStyle = u.side === 'player' ? '#bfe6ff' : '#ffd2c2';
  ctx.fillText(label, cx, cy - 40);
  const bw = 46, frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(cx - bw / 2 - 1, cy + 29, bw + 2, 8);
  ctx.fillStyle = frac > 0.35 ? '#7ed957' : '#ff5d5d';
  ctx.fillRect(cx - bw / 2, cy + 30, bw * frac, 6);
  ctx.font = 'bold 10.5px Georgia, serif'; ctx.fillStyle = '#fff';
  ctx.fillText(u.hp + '/' + u.maxHp, cx, cy + 36.5);
  if (u.guard > 0) {
    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText('⛨', cx + 24, cy - 24);
  }
}

export function drawBoard(ctx, state, time) {
  ctx.clearRect(0, 0, COLS * CELL, ROWS * CELL);
  drawTerrain(ctx, state, time);
  drawOverlays(ctx, state, time);
  const sorted = [...state.units].filter(u => u.alive).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(ctx, state, u, time);
  // floating combat text
  for (const f of state.floaters) {
    ctx.font = `bold ${f.big ? 30 : 21}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.max(0, 1 - f.age / 1300);
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const fx = (f.x + 0.5) * CELL, fy = f.y * CELL + 18 - f.age * 0.035;
    ctx.strokeText(f.text, fx, fy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, fx, fy);
    ctx.globalAlpha = 1;
  }
  // ember particles drifting over the field
  ctx.fillStyle = 'rgba(255,170,80,0.75)';
  for (const p of state.particles) {
    ctx.globalAlpha = p.alpha;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (state.phase === 'enemy' && !state.gameOver) {
    ctx.fillStyle = 'rgba(40,8,4,0.18)';
    ctx.fillRect(0, 0, COLS * CELL, ROWS * CELL);
  }
}

export { key };
