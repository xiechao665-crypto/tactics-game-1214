// Emberfall Tactics — game flow: selection, movement, previews, skills, enemy phase, chapters.

import { CHAPTERS, CLASSES, COLS, ROWS, TERRAIN, makeUnit } from './data.js';
import { attackRangeFrom, canHitFrom, forecast, key, livingCount, planEnemyAction, reachableTiles, resolveStrike, terrainAt, unitAt } from './rules.js';
import { CELL, drawBoard } from './render.js';
import { setSound, sfx, soundOn } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const state = {
  chapter: 0, map: [], units: [], turn: 1, score: 0, phase: 'player',
  selected: null, moveTiles: null, targets: null, threatTiles: null,
  hover: null, cursor: { x: 1, y: 4 }, floaters: [], particles: [],
  busy: false, gameOver: false, pending: null, skillMode: false,
  rng: mulberry(Number(params.get('seed') || 7)),
  kills: 0, losses: 0,
};

for (let i = 0; i < 46; i++) {
  state.particles.push({
    x: Math.random() * COLS * CELL, y: Math.random() * ROWS * CELL,
    r: 1 + Math.random() * 2.2, alpha: 0.25 + Math.random() * 0.6,
    vx: -6 - Math.random() * 12, vy: -10 - Math.random() * 18,
  });
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));

function log(text) {
  const li = document.createElement('li');
  li.textContent = text;
  const list = $('log');
  list.prepend(li);
  while (list.children.length > 7) list.lastChild.remove();
}

function floater(x, y, text, color = '#ffd166', big = false) {
  state.floaters.push({ x, y, text, color, big, age: 0 });
}

function loadChapter(index, keepScore = true) {
  const ch = CHAPTERS[index];
  state.chapter = index;
  state.map = ch.map;
  state.turn = 1;
  state.phase = 'player';
  state.gameOver = false;
  state.busy = false;
  state.selected = null; state.moveTiles = null; state.targets = null;
  state.threatTiles = null; state.pending = null; state.skillMode = false;
  if (!keepScore) { state.score = 0; state.kills = 0; state.losses = 0; }
  const veteran = index; // later chapters: wardens hardened, raiders meaner
  state.units = [
    ...ch.players.map(([cls, name, x, y]) => makeUnit('player', cls, name, x, y, { hp: veteran * 3, atk: veteran })),
    ...ch.enemies.map(([cls, name, x, y]) => makeUnit('enemy', cls, name, x, y, { hp: veteran * 2, atk: veteran })),
  ];
  $('mission-line').textContent = `${ch.title} — ${ch.objective}`;
  $('log').innerHTML = '';
  log(ch.intro);
  log('Select a warden to see move range and attackable foes.');
  hideOverlay();
  refreshHud();
}

function refreshHud() {
  $('stat-turn').textContent = state.turn;
  $('stat-score').textContent = state.score;
  $('stat-enemies').textContent = livingCount(state, 'enemy');
  const banner = $('phase-banner');
  banner.textContent = state.gameOver ? 'BATTLE OVER' : state.phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE';
  banner.className = 'phase ' + (state.phase === 'player' ? 'player' : 'enemy');
  $('btn-end').disabled = state.phase !== 'player' || state.busy || state.gameOver;
  // Turn order: initiative by speed, players first on ties.
  const order = [...state.units].filter(u => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? 0 : a.side === 'player' ? -1 : 1));
  $('turn-order').innerHTML = order.map(u =>
    `<li class="${u.side} ${u.done ? 'done' : ''} ${state.selected === u ? 'active' : ''}">` +
    `<span class="dot">${u.name[0]}</span>${u.name} · ${u.hp}hp</li>`).join('');
  renderUnitPanel();
}

function statGrid(u) {
  const terr = terrainAt(state, u.x, u.y);
  return `<div class="stat-grid">
    <div><span>ATK</span><strong>${u.atk}</strong></div>
    <div><span>DEF</span><strong>${u.def + u.guard + terr.def}</strong></div>
    <div><span>MOVE</span><strong>${u.move}</strong></div>
    <div><span>RANGE</span><strong>${u.minR}–${u.maxR + terr.rangeBonus}</strong></div>
  </div>`;
}

function renderUnitPanel() {
  const u = state.selected;
  const attackBtn = $('btn-attack'), skillBtn = $('btn-skill'), waitBtn = $('btn-wait');
  if (!u) {
    $('unit-name').textContent = state.phase === 'player' ? 'Select a unit' : 'Enemy phase';
    $('unit-body').textContent = state.phase === 'player'
      ? 'Your five ember-wardens wait for orders. Forest cover and hill range win battles — check the forecast before you strike.'
      : 'The raiders are moving. Watch who they hunt: clerics and pyromancers first.';
    attackBtn.disabled = skillBtn.disabled = waitBtn.disabled = true;
    return;
  }
  const terr = terrainAt(state, u.x, u.y);
  $('unit-name').textContent = `${u.name} — ${CLASSES[u.cls].label}${u.side === 'enemy' ? ' (enemy)' : ''}`;
  $('unit-body').innerHTML =
    `HP ${u.hp}/${u.maxHp} · standing on <b>${terr.name}</b>` +
    (terr.def ? ` (+${terr.def} DEF${terr.evade ? `, +${terr.evade} evade` : ''})` : '') +
    (u.guard ? ` · ⛨ guard +${u.guard}` : '') +
    `<div class="hpbar"><i class="${u.hp / u.maxHp <= 0.35 ? 'low' : ''}" style="width:${u.hp / u.maxHp * 100}%"></i></div>` +
    statGrid(u) +
    (u.skill ? `<p style="margin-top:8px"><b style="color:var(--ember2)">${u.skillName}</b>${u.cd ? ` (ready in ${u.cd})` : ''} — ${u.skillText}</p>` : '');
  const mine = u.side === 'player' && state.phase === 'player' && !u.done && !state.busy && !state.gameOver;
  attackBtn.disabled = !mine;
  waitBtn.disabled = !mine;
  skillBtn.disabled = !mine || !u.skill || u.cd > 0;
  skillBtn.textContent = u.skill ? `Skill: ${u.skillName}${u.cd ? ` (${u.cd})` : ''}` : 'Skill';
  attackBtn.textContent = state.skillMode ? 'Choose target…' : 'Attack';
}

function clearSelection() {
  state.selected = null; state.moveTiles = null; state.targets = null;
  state.threatTiles = null; state.pending = null; state.skillMode = false;
  $('preview').classList.add('hidden');
  $('preview-row').classList.add('hidden');
}

function selectUnit(u) {
  clearSelection();
  state.selected = u;
  state.cursor = { x: u.x, y: u.y };
  if (u.side === 'player' && !u.done && state.phase === 'player') {
    state.moveTiles = u.hasMoved ? new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [] }]])
      : reachableTiles(state, u);
    refreshTargets();
  } else if (u.side === 'enemy') {
    // Inspecting an enemy shows where it threatens.
    const reach = reachableTiles(state, u);
    const threat = new Map();
    for (const node of reach.values()) {
      for (const t of attackRangeFrom(state, u, node.x, node.y)) threat.set(key(t.x, t.y), t);
    }
    state.threatTiles = [...threat.values()];
  }
  sfx.select();
  refreshHud();
}

function refreshTargets() {
  const u = state.selected;
  if (!u) { state.targets = null; return; }
  const foes = state.units.filter(e => e.alive && e.side === 'enemy' && canHitFrom(state, u, u.x, u.y, e));
  state.targets = new Set(foes.map(e => e.id));
}

async function animateMove(u, path) {
  state.busy = true;
  for (const step of path) {
    const fromX = u.px, fromY = u.py;
    const t0 = performance.now();
    await new Promise(resolve => {
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / 130);
        u.px = fromX + (step.x - fromX) * k;
        u.py = fromY + (step.y - fromY) * k;
        if (k < 1) requestAnimationFrame(tick); else resolve();
      };
      requestAnimationFrame(tick);
    });
    u.x = step.x; u.y = step.y;
  }
  u.px = u.x; u.py = u.y;
  state.busy = false;
}

async function moveSelectedTo(node) {
  const u = state.selected;
  if (!u || u.hasMoved || node.path.length === 0) return;
  state.moveTiles = null; state.targets = null;
  sfx.move();
  await animateMove(u, node.path);
  u.hasMoved = true;
  u.movedTiles = node.path.length;
  log(`${u.name} moves to ${terrainAt(state, u.x, u.y).name.toLowerCase()}. Now attack, use a skill, or wait.`);
  state.moveTiles = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [] }]]);
  refreshTargets();
  refreshHud();
}

function showPreview(attacker, defender, opts = {}, label = 'Attack') {
  const f = forecast(state, attacker, attacker.x, attacker.y, defender, opts);
  state.pending = { attacker, defender, opts, label };
  const terr = terrainAt(state, defender.x, defender.y);
  $('preview').innerHTML =
    `<b>${attacker.name}</b> ${label.toLowerCase()}s <b>${defender.name}</b> (${defender.hp} HP, ${terr.name})<br>` +
    `Damage <b>${f.dmg}</b>${f.lethal ? ' — <b>lethal!</b>' : ''} · Hit <b>${f.hit}%</b> · Crit ${f.crit}%` +
    (f.hit < 100 && terr.evade ? `<br><i>${terr.name} cover may turn the blow aside.</i>` : '') +
    (f.counter
      ? `<div class="vs">— counter —</div>${defender.name} strikes back for <b>${f.counterDmg}</b> at ${f.counterHit}%`
      : `<div class="vs">— no counter —</div>${defender.name} cannot reach ${attacker.name} to answer.`);
  $('preview').classList.remove('hidden');
  $('preview-row').classList.remove('hidden');
  $('btn-confirm').textContent = label + '!';
}

async function applyStrikeReport(report, verb = 'hits') {
  const { attacker, defender } = report;
  if (!report.hit) {
    const terr = terrainAt(state, defender.x, defender.y);
    floater(defender.x, defender.y, 'MISS', '#bfe6ff');
    log(`${attacker.name} misses ${defender.name}${terr.evade ? ` — ${terr.name.toLowerCase()} cover!` : '.'}`);
    sfx.miss();
  } else {
    floater(defender.x, defender.y, (report.crit ? 'CRIT ' : '') + '-' + report.dmg, report.crit ? '#ff5d5d' : '#ffd166', report.crit);
    log(`${attacker.name} ${verb} ${defender.name} for ${report.dmg}${report.crit ? ' (critical!)' : ''}.`);
    if (report.crit) sfx.crit(); else sfx.hit();
    if (attacker.side === 'player') state.score += report.dmg * 2;
  }
  await wait(520);
  if (report.killed) {
    floater(defender.x, defender.y, 'FALLEN', '#ff8a3d', true);
    log(`${defender.name} falls!`);
    sfx.death();
    if (defender.side === 'enemy') { state.kills++; state.score += 60; }
    else state.losses++;
    await wait(420);
  } else if (report.counter) {
    const c = report.counter;
    if (c.hit) {
      floater(attacker.x, attacker.y, '-' + c.dmg, '#ffb03d');
      log(`${defender.name} counters for ${c.dmg}.`);
      sfx.hit();
      if (c.killed) { log(`${attacker.name} falls to the counter!`); sfx.death(); if (attacker.side === 'player') state.losses++; else { state.kills++; state.score += 60; } }
    } else {
      floater(attacker.x, attacker.y, 'MISS', '#bfe6ff');
      log(`${defender.name}'s counter misses.`);
      sfx.miss();
    }
    await wait(460);
  }
  refreshHud();
}

async function confirmPending() {
  const p = state.pending;
  if (!p || state.busy) return;
  state.busy = true;
  $('preview').classList.add('hidden');
  $('preview-row').classList.add('hidden');
  const u = p.attacker;
  if (p.opts.skill) u.cd = 3;
  if (p.opts.skill === 'nova') {
    sfx.skill();
    const splash = state.units.filter(e => e.alive && e.side === 'enemy' && e !== p.defender &&
      Math.abs(e.x - p.defender.x) + Math.abs(e.y - p.defender.y) === 1);
    const report = resolveStrike(state, u, p.defender, { ...p.opts, noCounter: true });
    await applyStrikeReport(report, 'blasts');
    for (const e of splash) {
      e.hp = Math.max(0, e.hp - 6); e.flash = 1;
      floater(e.x, e.y, '-6 splash', '#ff9a4d');
      log(`Ember splash burns ${e.name} for 6.`);
      if (e.hp === 0 && e.alive) { e.alive = false; state.kills++; state.score += 60; log(`${e.name} falls!`); }
      await wait(300);
    }
  } else {
    const report = resolveStrike(state, u, p.defender, p.opts);
    await applyStrikeReport(report, p.opts.skill ? 'uses ' + u.skillName + ' on' : 'hits');
  }
  u.done = true;
  state.pending = null;
  state.skillMode = false;
  state.busy = false;
  clearSelection();
  refreshHud();
  checkEnd();
}

function finishUnit(u) {
  u.done = true;
  clearSelection();
  refreshHud();
  checkEnd();
}

async function useSkill() {
  const u = state.selected;
  if (!u || !u.skill || u.cd > 0 || state.busy) return;
  if (u.skill === 'shieldwall') {
    u.guard = 4; u.cd = 3;
    for (const ally of state.units) {
      if (ally.alive && ally.side === 'player' && ally !== u &&
        Math.abs(ally.x - u.x) + Math.abs(ally.y - u.y) === 1) ally.guard = Math.max(ally.guard, 2);
    }
    floater(u.x, u.y, '⛨ SHIELDWALL', '#ffd166', true);
    log(`${u.name} raises a shieldwall — adjacent allies gain cover.`);
    sfx.skill();
    finishUnit(u);
    return;
  }
  state.skillMode = true;
  log(`${u.name}: choose a target for ${u.skillName}.`);
  if (u.skill === 'mend') {
    state.targets = new Set(state.units
      .filter(a => a.alive && a.side === 'player' && Math.abs(a.x - u.x) + Math.abs(a.y - u.y) <= 3)
      .map(a => a.id));
  } else {
    refreshTargets();
  }
  refreshHud();
}

async function skillOnTarget(target) {
  const u = state.selected;
  if (u.skill === 'mend') {
    const healed = Math.min(12, target.maxHp - target.hp);
    target.hp += healed; u.cd = 3;
    floater(target.x, target.y, '+' + healed + ' HP', '#7ed957', true);
    log(`${u.name} mends ${target.name} for ${healed}.`);
    sfx.heal();
    state.score += healed;
    state.skillMode = false;
    finishUnit(u);
    return;
  }
  const opts = { skill: u.skill };
  if (u.skill === 'piercing') { opts.ignoreDef = true; opts.bonusDmg = 3; opts.sureHit = true; }
  if (u.skill === 'charge') opts.bonusDmg = Math.min(6, u.movedTiles);
  showPreview(u, target, opts, u.skillName);
}

function checkEnd() {
  if (state.gameOver) return true;
  if (livingCount(state, 'enemy') === 0) { chapterWon(); return true; }
  if (livingCount(state, 'player') === 0) { battleLost(); return true; }
  return false;
}

function showOverlay(title, text, btnText, onClick) {
  $('overlay-title').textContent = title;
  $('overlay-text').textContent = text;
  $('overlay-stats').innerHTML =
    `<div><span>Score</span><strong>${state.score}</strong></div>` +
    `<div><span>Turns</span><strong>${state.turn}</strong></div>` +
    `<div><span>Foes felled</span><strong>${state.kills}</strong></div>` +
    `<div><span>Wardens lost</span><strong>${state.losses}</strong></div>`;
  const btn = $('overlay-btn');
  btn.textContent = btnText;
  btn.onclick = onClick;
  $('overlay').classList.remove('hidden');
}
function hideOverlay() { $('overlay').classList.add('hidden'); }

function chapterWon() {
  state.gameOver = true;
  const bonus = Math.max(0, 300 - state.turn * 25) + livingCount(state, 'player') * 40;
  state.score += bonus;
  sfx.victory();
  refreshHud();
  if (state.chapter < CHAPTERS.length - 1) {
    showOverlay('CHAPTER WON',
      `The field is yours. Speed and survivors earn +${bonus} bonus. The wardens bind their wounds and march on — ` +
      `${CHAPTERS[state.chapter + 1].title} awaits.`,
      'Next chapter', () => loadChapter(state.chapter + 1));
  } else {
    showOverlay('EMBERFALL SAVED',
      `Warlord Vex's pyre gutters out. The ford, the wood and the watchfort are free again. Final bonus +${bonus}.`,
      'Play again', () => loadChapter(0, false));
  }
}

function battleLost() {
  state.gameOver = true;
  sfx.defeat();
  refreshHud();
  showOverlay('THE EMBER DIES',
    'Your wardens have fallen. Hold the forest, bait counters with Bram, and let Sella shoot from the hills.',
    'Retry chapter', () => loadChapter(state.chapter));
}

async function endTurn() {
  if (state.phase !== 'player' || state.busy || state.gameOver) return;
  clearSelection();
  state.phase = 'enemy';
  sfx.enemyTurn();
  log(`— Enemy phase, turn ${state.turn} —`);
  refreshHud();
  await wait(650);
  const foes = state.units.filter(u => u.alive && u.side === 'enemy')
    .sort((a, b) => b.speed - a.speed);
  for (const foe of foes) {
    if (!foe.alive || state.gameOver) continue;
    state.selected = foe;
    refreshHud();
    const plan = planEnemyAction(state, foe);
    if (!plan) continue;
    if (plan.moveTo.path.length) {
      sfx.move();
      await animateMove(foe, plan.moveTo.path);
      foe.hasMoved = true; foe.movedTiles = plan.moveTo.path.length;
    }
    if (plan.kind === 'attack' && plan.target.alive) {
      state.busy = true;
      const report = resolveStrike(state, foe, plan.target);
      await applyStrikeReport(report, 'hits');
      state.busy = false;
    } else if (plan.kind === 'heal' && plan.target.alive) {
      const healed = Math.min(10, plan.target.maxHp - plan.target.hp);
      plan.target.hp += healed;
      floater(plan.target.x, plan.target.y, '+' + healed + ' HP', '#7ed957');
      log(`${foe.name} mends ${plan.target.name} for ${healed}.`);
      sfx.heal();
      await wait(480);
    } else {
      await wait(220);
    }
    foe.done = true;
    refreshHud();
    if (checkEnd()) return;
  }
  // New player turn: cooldowns tick, guards fade, forts heal.
  state.turn++;
  state.phase = 'player';
  for (const u of state.units) {
    u.done = false; u.hasMoved = false; u.movedTiles = 0; u.guard = 0;
    if (u.cd > 0) u.cd--;
    if (u.alive) {
      const heal = terrainAt(state, u.x, u.y).heal;
      if (heal && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + heal);
        floater(u.x, u.y, '+' + heal + ' fort', '#7ed957');
      }
    }
  }
  state.selected = null;
  sfx.turn();
  log(`— Player phase, turn ${state.turn} —`);
  refreshHud();
}

function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - rect.left) / rect.width * COLS);
  const y = Math.floor((ev.clientY - rect.top) / rect.height * ROWS);
  return { x: Math.max(0, Math.min(COLS - 1, x)), y: Math.max(0, Math.min(ROWS - 1, y)) };
}

async function onTileClick(x, y) {
  if (state.busy || state.gameOver || state.phase !== 'player') return;
  state.cursor = { x, y };
  const clicked = unitAt(state, x, y);
  const sel = state.selected;
  if (sel && !sel.done && sel.side === 'player') {
    if (clicked && state.skillMode && state.targets && state.targets.has(clicked.id)) {
      await skillOnTarget(clicked);
      return;
    }
    if (clicked && clicked.side === 'enemy' && canHitFrom(state, sel, sel.x, sel.y, clicked)) {
      showPreview(sel, clicked);
      refreshHud();
      return;
    }
    if (!sel.hasMoved && state.moveTiles && state.moveTiles.has(key(x, y))) {
      await moveSelectedTo(state.moveTiles.get(key(x, y)));
      return;
    }
  }
  if (clicked) selectUnit(clicked);
  else { clearSelection(); refreshHud(); }
}

canvas.addEventListener('click', (ev) => { const t = tileFromEvent(ev); onTileClick(t.x, t.y); });
canvas.addEventListener('mousemove', (ev) => { state.hover = tileFromEvent(ev); });
canvas.addEventListener('mouseleave', () => { state.hover = null; });

$('btn-end').addEventListener('click', endTurn);
$('btn-restart').addEventListener('click', () => loadChapter(state.chapter));
$('btn-confirm').addEventListener('click', confirmPending);
$('btn-cancel').addEventListener('click', () => {
  state.pending = null; state.skillMode = false;
  $('preview').classList.add('hidden'); $('preview-row').classList.add('hidden');
  refreshHud();
});
$('btn-attack').addEventListener('click', () => {
  const u = state.selected;
  if (!u) return;
  refreshTargets();
  log(state.targets.size ? `${u.name}: click a red-ringed foe to preview the strike.` : `${u.name} has no foe in range — move first.`);
  refreshHud();
});
$('btn-skill').addEventListener('click', useSkill);
$('btn-wait').addEventListener('click', () => { if (state.selected) { log(`${state.selected.name} waits.`); finishUnit(state.selected); } });
$('btn-sound').addEventListener('click', () => {
  setSound(!soundOn());
  $('btn-sound').textContent = 'Sound: ' + (soundOn() ? 'on' : 'off');
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'e' || ev.key === 'E' || ev.key === 'Enter' && ev.shiftKey) { endTurn(); return; }
  if (ev.key === 'Escape') { clearSelection(); refreshHud(); return; }
  if (ev.key === 'Tab') {
    ev.preventDefault();
    const ready = state.units.filter(u => u.alive && u.side === 'player' && !u.done);
    if (!ready.length) return;
    const i = ready.indexOf(state.selected);
    selectUnit(ready[(i + 1) % ready.length]);
    return;
  }
  const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (dirs[ev.key]) {
    ev.preventDefault();
    state.cursor = {
      x: Math.max(0, Math.min(COLS - 1, state.cursor.x + dirs[ev.key][0])),
      y: Math.max(0, Math.min(ROWS - 1, state.cursor.y + dirs[ev.key][1])),
    };
  }
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    onTileClick(state.cursor.x, state.cursor.y);
  }
});

// --- Screenshot staging (?shot=cover|battle|enemy|victory): real game states, posed. ---
function stageShot(name) {
  if (name === 'cover') {
    loadChapter(0);
    const sella = state.units.find(u => u.name === 'Sella');
    const bram = state.units.find(u => u.name === 'Bram');
    const tova = state.units.find(u => u.name === 'Tova');
    bram.x = 7; bram.px = 7; bram.y = 5; bram.py = 5;
    tova.x = 4; tova.px = 4; tova.y = 7; tova.py = 7;
    sella.x = 7; sella.px = 7; sella.y = 1; sella.py = 1;
    state.turn = 2; state.score = 340;
    selectUnit(sella);
    const foe = state.units.find(u => u.alive && u.side === 'enemy' && canHitFrom(state, sella, sella.x, sella.y, u));
    if (foe) showPreview(sella, foe);
    log('Sella holds the hill — range 4 with the height bonus.');
    refreshHud();
  } else if (name === 'battle') {
    loadChapter(1);
    state.turn = 3; state.score = 890;
    const ivo = state.units.find(u => u.name === 'Ivo');
    ivo.x = 5; ivo.px = 5; ivo.y = 3; ivo.py = 3;
    for (const u of state.units) if (u.side === 'enemy') u.hp = Math.max(4, u.hp - 9);
    const bram = state.units.find(u => u.name === 'Bram');
    bram.x = 4; bram.px = 4; bram.y = 4; bram.py = 4;
    bram.hp = 17;
    selectUnit(ivo);
    state.skillMode = true;
    refreshTargets();
    floater(6, 2, '-9', '#ffd166');
    floater(5, 1, 'MISS — cover!', '#bfe6ff');
    log('Ivo readies Ember nova — splash hits every foe beside the target.');
    log('Bram counters the raider for 6.');
    refreshHud();
  } else if (name === 'enemy') {
    loadChapter(2);
    state.turn = 4; state.score = 1640;
    state.phase = 'enemy';
    const vex = state.units.find(u => u.cls === 'warlord');
    vex.x = 5; vex.px = 5; vex.y = 3; vex.py = 3;
    const bram = state.units.find(u => u.name === 'Bram');
    bram.x = 5; bram.px = 5; bram.y = 5; bram.py = 5; bram.hp = 21; bram.guard = 4;
    selectUnit(vex);
    state.selected = vex;
    log('Warlord Vex advances on the watchfort…');
    log('Bram holds the gate under Shieldwall.');
    refreshHud();
  } else if (name === 'victory') {
    loadChapter(2);
    state.turn = 7; state.score = 2380; state.kills = 20; state.losses = 1;
    for (const u of state.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    const bram = state.units.find(u => u.name === 'Bram');
    bram.x = 5; bram.px = 5; bram.y = 3; bram.py = 3;
    chapterWon();
  }
}

loadChapter(0, false);
if (params.get('shot')) stageShot(params.get('shot'));

// Exposed for automated play-testing in a real browser.
window.__emberfall = { state, selectUnit, onTileClick, endTurn, loadChapter, confirmPending, useSkill };

let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last);
  last = now;
  for (const u of state.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 380);
  for (const f of state.floaters) f.age += dt;
  state.floaters = state.floaters.filter(f => f.age < 1350);
  for (const p of state.particles) {
    p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000;
    if (p.y < -4 || p.x < -4) { p.x = COLS * CELL + 4; p.y = Math.random() * ROWS * CELL; }
  }
  drawBoard(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
