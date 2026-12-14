// Emberfall Tactics — movement, combat maths and the enemy brain.
// Pure functions over the game state; no DOM, so they are easy to reason about.

import { COLS, ROWS, TERRAIN } from './data.js';

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const terrainAt = (state, x, y) => TERRAIN[state.map[y][x]] || TERRAIN['.'];
export const unitAt = (state, x, y) => state.units.find(u => u.alive && u.x === x && u.y === y) || null;

// Dijkstra over terrain costs. Enemies block; allies can be passed but not stopped on.
export function reachableTiles(state, unit) {
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const queue = [best.get(key(unit.x, unit.y))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(state, nx, ny);
      if (t.cost >= 99) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      if (!best.has(k) || best.get(k).cost > cost) {
        const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
        best.set(k, node);
        queue.push(node);
      }
    }
  }
  for (const [k, node] of best) {
    const occ = unitAt(state, node.x, node.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

// Tiles a unit could attack from a given square (hill extends max range).
export function attackRangeFrom(state, unit, x, y) {
  const maxR = unit.maxR + terrainAt(state, x, y).rangeBonus;
  const tiles = [];
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    const d = Math.abs(tx - x) + Math.abs(ty - y);
    if (d >= unit.minR && d <= maxR) tiles.push({ x: tx, y: ty });
  }
  return tiles;
}

export function canHitFrom(state, attacker, ax, ay, target) {
  const d = Math.abs(target.x - ax) + Math.abs(target.y - ay);
  const maxR = attacker.maxR + terrainAt(state, ax, ay).rangeBonus;
  return d >= attacker.minR && d <= maxR;
}

// Full combat forecast, shown to the player before committing.
export function forecast(state, attacker, ax, ay, defender, opts = {}) {
  const dTerr = terrainAt(state, defender.x, defender.y);
  const aTerr = terrainAt(state, ax, ay);
  let dmg = attacker.atk + (opts.bonusDmg || 0);
  if (!opts.ignoreDef) dmg -= defender.def + defender.guard + dTerr.def;
  dmg = Math.max(1, dmg);
  let hit = 88 - dTerr.evade + (aTerr.rangeBonus ? 5 : 0);
  if (opts.sureHit) hit = 100;
  hit = Math.max(35, Math.min(100, hit));
  const crit = 10;
  const counter = !opts.noCounter && defender.alive &&
    canHitFrom(state, defender, defender.x, defender.y, { x: ax, y: ay });
  let counterDmg = 0, counterHit = 0;
  if (counter) {
    counterDmg = Math.max(1, defender.atk - attacker.def - attacker.guard - aTerr.def);
    counterHit = Math.max(35, Math.min(100, 88 - aTerr.evade));
  }
  return { dmg, hit, crit, counter, counterDmg, counterHit, lethal: dmg >= defender.hp };
}

// Resolve one strike. Returns a report the UI turns into animation + log lines.
export function resolveStrike(state, attacker, defender, opts = {}) {
  const f = forecast(state, attacker, attacker.x, attacker.y, defender, opts);
  const roll = state.rng() * 100;
  const report = { attacker, defender, forecast: f, hit: roll < f.hit, crit: false, dmg: 0, killed: false, counter: null };
  if (report.hit) {
    report.crit = state.rng() * 100 < f.crit;
    report.dmg = report.crit ? Math.ceil(f.dmg * 1.5) : f.dmg;
    defender.hp -= report.dmg;
    defender.flash = 1;
    if (defender.hp <= 0) { defender.hp = 0; defender.alive = false; report.killed = true; }
  }
  if (!report.killed && f.counter && attacker.alive) {
    const cRoll = state.rng() * 100;
    const c = { hit: cRoll < f.counterHit, dmg: 0, killed: false };
    if (c.hit) {
      c.dmg = f.counterDmg;
      attacker.hp -= c.dmg;
      attacker.flash = 1;
      if (attacker.hp <= 0) { attacker.hp = 0; attacker.alive = false; c.killed = true; }
    }
    report.counter = c;
  }
  return report;
}

// Enemy brain: score every reachable square against every target, take the best.
// Values kills, expected damage, terrain safety, and not standing in archer range.
export function planEnemyAction(state, unit) {
  const reach = reachableTiles(state, unit);
  const foes = state.units.filter(u => u.alive && u.side !== unit.side);
  const allies = state.units.filter(u => u.alive && u.side === unit.side);
  let best = null;

  const consider = (plan) => { if (!best || plan.score > best.score) best = plan; };

  for (const node of reach.values()) {
    const terr = terrainAt(state, node.x, node.y);
    const safety = terr.def * 1.6 + terr.evade * 0.05;
    // Shamans mend the most wounded ally they can reach.
    if (unit.cls === 'shaman') {
      for (const ally of allies) {
        if (ally === unit || ally.hp >= ally.maxHp - 3) continue;
        const d = Math.abs(ally.x - node.x) + Math.abs(ally.y - node.y);
        if (d <= 3) consider({ kind: 'heal', moveTo: node, target: ally, score: 26 + (ally.maxHp - ally.hp) + safety });
      }
    }
    for (const foe of foes) {
      if (!canHitFrom(state, unit, node.x, node.y, foe)) continue;
      const f = forecast(state, unit, node.x, node.y, foe);
      const expected = f.dmg * f.hit / 100;
      let score = expected * 2.2 + safety;
      if (f.lethal) score += 40;
      if (foe.cls === 'cleric' || foe.cls === 'mage') score += 5; // hunt the fragile
      if (f.counter) score -= f.counterDmg * f.counterHit / 100 * 1.1;
      if (unit.hp <= 8 && f.counter && f.counterDmg >= unit.hp) score -= 30;
      consider({ kind: 'attack', moveTo: node, target: foe, score });
    }
    // No target: advance toward the nearest foe, preferring cover.
    const nearest = Math.min(...foes.map(f => Math.abs(f.x - node.x) + Math.abs(f.y - node.y)));
    consider({ kind: 'advance', moveTo: node, target: null, score: -nearest * 1.4 + safety });
  }
  return best;
}

export function livingCount(state, side) {
  return state.units.filter(u => u.alive && u.side === side).length;
}
