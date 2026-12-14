// Emberfall Tactics — unit classes, terrain and the three chapters.
// Everything here is original: names, maps and numbers were made for this game.

export const COLS = 12;
export const ROWS = 9;

export const TERRAIN = {
  '.': { name: 'Plain', cost: 1, def: 0, evade: 0, rangeBonus: 0, heal: 0 },
  R: { name: 'Old road', cost: 1, def: 0, evade: 0, rangeBonus: 0, heal: 0 },
  F: { name: 'Emberwood', cost: 2, def: 2, evade: 15, rangeBonus: 0, heal: 0 },
  H: { name: 'Hill', cost: 2, def: 1, evade: 5, rangeBonus: 1, heal: 0 },
  T: { name: 'Watchfort', cost: 1, def: 3, evade: 10, rangeBonus: 0, heal: 4 },
  W: { name: 'River', cost: 99, def: 0, evade: 0, rangeBonus: 0, heal: 0 },
};

// cls: silhouette key used by the renderer. skill: id resolved in rules.js.
export const CLASSES = {
  knight: { label: 'Knight', hp: 30, atk: 11, def: 6, move: 4, minR: 1, maxR: 1, speed: 5, skill: 'shieldwall', skillName: 'Shieldwall', skillText: '+4 DEF until next turn; adjacent allies +2 DEF.' },
  archer: { label: 'Archer', hp: 20, atk: 10, def: 3, move: 5, minR: 2, maxR: 3, speed: 8, skill: 'piercing', skillName: 'Piercing shot', skillText: 'Ignores DEF, +3 damage, never misses.' },
  mage: { label: 'Pyromancer', hp: 18, atk: 12, def: 2, move: 4, minR: 1, maxR: 2, speed: 6, skill: 'nova', skillName: 'Ember nova', skillText: 'Hits the target and every enemy beside it.' },
  cleric: { label: 'Cleric', hp: 21, atk: 7, def: 3, move: 5, minR: 1, maxR: 2, speed: 7, skill: 'mend', skillName: 'Mend', skillText: 'Restore 12 HP to an ally in range 3.' },
  rider: { label: 'Rider', hp: 24, atk: 10, def: 4, move: 7, minR: 1, maxR: 1, speed: 9, skill: 'charge', skillName: 'Ember charge', skillText: '+1 damage per tile moved this turn (max +6).' },
  raider: { label: 'Raider', hp: 20, atk: 9, def: 3, move: 5, minR: 1, maxR: 1, speed: 7 },
  brute: { label: 'Brute', hp: 34, atk: 12, def: 5, move: 3, minR: 1, maxR: 1, speed: 3 },
  slinger: { label: 'Slinger', hp: 16, atk: 9, def: 2, move: 5, minR: 2, maxR: 3, speed: 8 },
  shaman: { label: 'Ash shaman', hp: 19, atk: 11, def: 2, move: 4, minR: 1, maxR: 2, speed: 6 },
  warlord: { label: 'Warlord Vex', hp: 44, atk: 14, def: 6, move: 4, minR: 1, maxR: 1, speed: 6 },
};

let nextId = 1;
export function makeUnit(side, cls, name, x, y, bonus = {}) {
  const c = CLASSES[cls];
  return {
    id: nextId++, side, cls, name, x, y,
    hp: c.hp + (bonus.hp || 0), maxHp: c.hp + (bonus.hp || 0),
    atk: c.atk + (bonus.atk || 0), def: c.def + (bonus.def || 0),
    move: c.move, minR: c.minR, maxR: c.maxR, speed: c.speed,
    skill: c.skill || null, skillName: c.skillName || null, skillText: c.skillText || '',
    cd: 0, movedTiles: 0, hasMoved: false, done: false, guard: 0, alive: true,
    px: x, py: y, flash: 0, bobSeed: Math.random() * Math.PI * 2,
  };
}

export const CHAPTERS = [
  {
    title: 'Chapter 1 · The Ashen Ford',
    objective: 'Rout the raiders holding the ford',
    intro: 'Raiders burned the toll-house at dawn. Take the ford back — the river splits their line, and the hills are yours to claim.',
    map: [
      '....FF......',
      '..F....HH...',
      '.....WW..F..',
      '.FF..WW.....',
      '.....WW..T..',
      '..H..WW.....',
      '.....WW.FF..',
      '.F......HH..',
      '....RRRR....',
    ],
    players: [
      ['knight', 'Bram', 1, 4], ['archer', 'Sella', 1, 2], ['mage', 'Ivo', 0, 5],
      ['cleric', 'Maren', 0, 3], ['rider', 'Tova', 2, 7],
    ],
    enemies: [
      ['raider', 'Raider', 8, 3], ['raider', 'Raider', 9, 5], ['slinger', 'Slinger', 10, 2],
      ['brute', 'Brute', 8, 6], ['raider', 'Raider', 7, 4], ['shaman', 'Ash shaman', 10, 6],
    ],
  },
  {
    title: 'Chapter 2 · Emberwood Ambush',
    objective: 'Survive the ambush — defeat every attacker',
    intro: 'The emberwood is too quiet. Slingers hold the hills and something heavy is moving between the trees.',
    map: [
      '.FF....FF...',
      '.F..HH....F.',
      '....HH..FF..',
      '..F......T..',
      '.....FF.....',
      '.T...FF..F..',
      '....HH......',
      '..F.HH...FF.',
      '......F.....',
    ],
    players: [
      ['knight', 'Bram', 5, 4], ['archer', 'Sella', 4, 5], ['mage', 'Ivo', 6, 5],
      ['cleric', 'Maren', 5, 6], ['rider', 'Tova', 3, 4],
    ],
    enemies: [
      ['slinger', 'Slinger', 5, 1], ['slinger', 'Slinger', 6, 2], ['raider', 'Raider', 1, 3],
      ['raider', 'Raider', 10, 4], ['brute', 'Brute', 9, 7], ['shaman', 'Ash shaman', 2, 7],
      ['raider', 'Raider', 8, 0],
    ],
  },
  {
    title: 'Chapter 3 · The Warlord\'s Pyre',
    objective: 'Defeat Warlord Vex and his guard',
    intro: 'Vex has stacked a pyre of stolen banners. Break his guard, hold the watchfort, and end the raiding season.',
    map: [
      '....F..F....',
      '..HH....HH..',
      '.....TT.....',
      '.F...TT...F.',
      '....FFFF....',
      '..F......F..',
      '.HH..RR..HH.',
      '.....RR.....',
      '..F..RR..F..',
    ],
    players: [
      ['knight', 'Bram', 5, 8], ['archer', 'Sella', 4, 7], ['mage', 'Ivo', 7, 8],
      ['cleric', 'Maren', 6, 8], ['rider', 'Tova', 3, 8],
    ],
    enemies: [
      ['warlord', 'Warlord Vex', 5, 1], ['brute', 'Pyre guard', 4, 2], ['brute', 'Pyre guard', 7, 2],
      ['shaman', 'Ash shaman', 6, 0], ['slinger', 'Slinger', 2, 1], ['slinger', 'Slinger', 9, 1],
      ['raider', 'Raider', 3, 4], ['raider', 'Raider', 8, 4],
    ],
  },
];
