// Ashen Banner — static game data: terrain, unit classes and the three campaign maps.
// Everything the rules need to know about the world lives here; engine.js does the math.

export const TILE = 64;
export const COLS = 11;
export const ROWS = 8;

// Terrain keyed by the single letters used in the map strings below.
// cost: movement points to enter. def: damage soaked. evade: hit-chance penalty for attackers.
// heal: HP restored at the start of the round for a unit standing there.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, evade: 0, heal: 0, pass: true },
  'F': { name: 'Pinewood', cost: 2, def: 1, evade: 20, heal: 0, pass: true },
  'H': { name: 'Highland', cost: 2, def: 1, evade: 10, heal: 0, pass: true, high: true },
  '~': { name: 'River', cost: 99, def: 0, evade: 0, heal: 0, pass: false },
  '=': { name: 'Bridge', cost: 1, def: 0, evade: 0, heal: 0, pass: true },
  'K': { name: 'Keep', cost: 1, def: 2, evade: 15, heal: 3, pass: true },
  'B': { name: 'War Banner', cost: 1, def: 1, evade: 10, heal: 0, pass: true, banner: true },
  'R': { name: 'Rubble', cost: 2, def: 1, evade: 10, heal: 0, pass: true },
};

// Unit classes. range is [min, max] in Manhattan tiles. spd drives the initiative queue:
// every unit acts once per round, fastest first, so the turn order bar is the round's clock.
// skill: a cooldown ability that bends one rule per class (see engine.js / main.js).
export const CLASSES = {
  knight: {
    title: 'Knight', weapon: 'Oathblade', hp: 34, atk: 9, def: 5, mov: 4, spd: 5, range: [1, 1],
    skill: { name: 'Shield Wall', cd: 3, blurb: '+4 DEF and taunts adjacent foes until next round' },
    color: '#7fb2e5', trim: '#2c4a73', glyph: 'shield',
  },
  archer: {
    title: 'Archer', weapon: 'Yew Longbow', hp: 23, atk: 8, def: 2, mov: 5, spd: 8, range: [2, 3],
    skill: { name: 'Rain of Arrows', cd: 3, blurb: 'Strike every foe in range at 70% power' },
    color: '#8fd18b', trim: '#2f5d33', glyph: 'bow',
  },
  mage: {
    title: 'Pyromancer', weapon: 'Ember Staff', hp: 21, atk: 11, def: 1, mov: 4, spd: 6, range: [1, 2],
    skill: { name: 'Cinder Nova', cd: 4, blurb: 'Blast a 3x3 area; ignores terrain defence' },
    color: '#f0a35e', trim: '#7a3c14', glyph: 'flame',
  },
  cleric: {
    title: 'Cleric', weapon: 'Dawn Mace', hp: 25, atk: 7, def: 3, mov: 5, spd: 7, range: [1, 1],
    skill: { name: 'Mending Light', cd: 2, blurb: 'Heal an ally in range 3 for 12 HP' },
    color: '#f4e3a1', trim: '#8a6d1f', glyph: 'sun',
  },
  scout: {
    title: 'Scout', weapon: 'Twin Fangs', hp: 24, atk: 8, def: 2, mov: 7, spd: 10, range: [1, 1],
    skill: { name: 'Shadowstep', cd: 3, blurb: 'Teleport up to 4 tiles, then strike with +30 crit' },
    color: '#c39bd8', trim: '#4b2a63', glyph: 'dagger',
  },
  brute: {
    title: 'Brute', weapon: 'Maul', hp: 30, atk: 9, def: 3, mov: 4, spd: 4, range: [1, 1],
    skill: { name: 'Sunder', cd: 3, blurb: 'Heavy blow that breaks armour (-3 DEF)' },
    color: '#e08a7a', trim: '#6e2a1e', glyph: 'maul',
  },
  slinger: {
    title: 'Slinger', weapon: 'Sling', hp: 18, atk: 7, def: 1, mov: 5, spd: 9, range: [2, 3],
    skill: { name: 'Skipping Stone', cd: 3, blurb: 'Stone bounces to a second target' },
    color: '#d8b48a', trim: '#6b4a24', glyph: 'sling',
  },
  hexer: {
    title: 'Hexer', weapon: 'Gloom Rod', hp: 17, atk: 9, def: 1, mov: 4, spd: 6, range: [1, 2],
    skill: { name: 'Wither', cd: 3, blurb: 'Drains HP and slows the victim' },
    color: '#9a8fd0', trim: '#3a2f66', glyph: 'moon',
  },
  wraith: {
    title: 'Wraith', weapon: 'Soul Reaver', hp: 19, atk: 8, def: 2, mov: 6, spd: 11, range: [1, 1],
    skill: { name: 'Phase', cd: 3, blurb: 'Drifts through units and water' },
    color: '#a8c8d8', trim: '#33505e', glyph: 'ghost',
  },
  warlord: {
    title: 'Warlord', weapon: 'Ashen Greatsword', hp: 42, atk: 11, def: 5, mov: 5, spd: 7, range: [1, 1],
    skill: { name: 'Dread Aura', cd: 0, blurb: 'Nearby allies hit harder; fears the weak' },
    color: '#e5c15e', trim: '#5e430e', glyph: 'crown',
  },
};

// The five heroes who march through the whole campaign; XP and levels persist between maps.
export const HEROES = [
  { cls: 'knight', name: 'Ser Branna' },
  { cls: 'archer', name: 'Tilo' },
  { cls: 'mage', name: 'Maev' },
  { cls: 'cleric', name: 'Brother Ansel' },
  { cls: 'scout', name: 'Wren' },
];

// Three hand-built maps. Rows are terrain letters; heroes deploy on `deploy` tiles in order,
// enemies list class + tile. Win by routing every enemy or seizing the War Banner (B) and
// holding it to the end of the round. The map is finite: every edge is a wall of the world.
export const MAPS = [
  {
    name: 'Chapter I — The Ford at Larkmere',
    objective: 'Rout the raiders, or seize their War Banner',
    rows: [
      '..F....F...',
      '.FF..~~..F.',
      '....H~~.K..',
      '..F..==....',
      '.H...~~..FB',
      '....F~~....',
      '.F....~~.H.',
      '...H...F...',
    ],
    deploy: [[0, 3], [0, 2], [0, 4], [1, 3], [1, 5]],
    enemies: [
      { cls: 'brute', x: 8, y: 3 }, { cls: 'slinger', x: 9, y: 2 },
      { cls: 'brute', x: 7, y: 5 }, { cls: 'hexer', x: 9, y: 5 },
      { cls: 'slinger', x: 10, y: 6 }, { cls: 'brute', x: 10, y: 3 },
    ],
  },
  {
    name: 'Chapter II — Ashes of the Old Keep',
    objective: 'Break the garrison holding the ruined keep',
    rows: [
      'F...R..K..F',
      '..FF.R...H.',
      '.H..RRR.F..',
      '...R.K.R...',
      '.F.RR.RR.B.',
      '....R...F..',
      '.H..R.FF.H.',
      'F...R....F.',
    ],
    deploy: [[0, 3], [0, 4], [1, 6], [0, 5], [2, 4]],
    enemies: [
      { cls: 'brute', x: 7, y: 3 }, { cls: 'wraith', x: 8, y: 5 },
      { cls: 'hexer', x: 9, y: 2 }, { cls: 'slinger', x: 10, y: 1 },
      { cls: 'brute', x: 8, y: 6 }, { cls: 'wraith', x: 6, y: 1 },
      { cls: 'hexer', x: 10, y: 6 },
    ],
  },
  {
    name: 'Chapter III — The Ashen Banner',
    objective: 'Defeat Warlord Vesskar beneath his own banner',
    rows: [
      '.F..H.K.H.F',
      '...F...F...',
      'H..~~=~~..H',
      '..F~~.~~F..',
      '.H..F.F..H.',
      '...F.B.F...',
      '.F..H.H..F.',
      '..H.....H..',
    ],
    deploy: [[4, 7], [3, 7], [6, 7], [5, 7], [7, 6]],
    enemies: [
      { cls: 'warlord', x: 5, y: 4 }, { cls: 'brute', x: 4, y: 3 },
      { cls: 'brute', x: 6, y: 3 }, { cls: 'hexer', x: 3, y: 1 },
      { cls: 'hexer', x: 7, y: 1 }, { cls: 'wraith', x: 2, y: 4 },
      { cls: 'wraith', x: 8, y: 4 }, { cls: 'slinger', x: 5, y: 0 },
    ],
  },
];

// Difficulty bends enemy numbers and rewards, never the rules themselves.
export const DIFFICULTY = {
  story: { label: 'Story', enemyHp: 0.8, enemyAtk: -1, xp: 1.0 },
  normal: { label: 'Normal', enemyHp: 1.0, enemyAtk: 0, xp: 1.25 },
  hard: { label: 'Hard', enemyHp: 1.25, enemyAtk: 2, xp: 1.6 },
};

export const ENEMY_NAMES = {
  brute: ['Ghor', 'Mudjaw', 'Karg', 'Bessa'],
  slinger: ['Pip', 'Sallow', 'Fen', 'Rook'],
  hexer: ['Vex', 'Ilsa', 'Corvane', 'Nyx'],
  wraith: ['Hush', 'Vesper', 'Gloam', 'Pale'],
  warlord: ['Warlord Vesskar'],
};
