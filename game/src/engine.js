// Ashen Banner — rules engine: movement, ranges, combat forecasts and resolution.
// Pure functions over plain unit objects, so the AI and the UI share one source of truth.

import { CLASSES, COLS, ROWS, TERRAIN } from './data.js';

let nextId = 1;

export function makeUnit(cls, name, side, x, y, mods = {}) {
  const base = CLASSES[cls];
  const hp = Math.round(base.hp * (mods.hpScale || 1));
  return {
    id: nextId++, cls, name, side, x, y,
    maxHp: hp, hp,
    atk: base.atk + (mods.atk || 0), def: base.def,
    mov: base.mov, spd: base.spd, range: [...base.range],
    level: mods.level || 1, xp: mods.xp || 0,
    cooldown: 0, acted: false, alive: true,
    guard: 0, sundered: 0, slowed: 0, critBonus: 0,
    px: x, py: y, flash: 0, lungeX: 0, lungeY: 0,
  };
}

export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const key = (x, y) => x + ',' + y;

export function terrainAt(map, x, y) {
  return TERRAIN[map.rows[y][x]];
}

export function unitAt(units, x, y) {
  return units.find(u => u.alive && u.x === x && u.y === y) || null;
}

// Dijkstra over terrain costs. Enemies block passage; allies may be passed through but
// not stopped on. Wraiths phase: water and units cost them nothing extra.
// Returns a Map key -> {x, y, cost, from} covering every tile the unit can end on.
export function reachableTiles(map, units, unit) {
  const budget = unit.mov - (unit.slowed > 0 ? 2 : 0);
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, from: null };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const terr = terrainAt(map, nx, ny);
      const occupant = unitAt(units, nx, ny);
      const phased = unit.cls === 'wraith';
      if (!terr.pass && !phased) continue;
      if (occupant && occupant.side !== unit.side && !phased) continue;
      const step = phased ? 1 : terr.cost;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x: nx, y: ny, cost, from: cur };
      best.set(k, node);
      frontier.push(node);
    }
  }
  // Cannot end the move on an occupied tile (other than where the unit already stands).
  for (const [k, node] of best) {
    const occupant = unitAt(units, node.x, node.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

export function pathTo(reachable, x, y) {
  const node = reachable.get(key(x, y));
  if (!node) return null;
  const path = [];
  for (let n = node; n; n = n.from) path.unshift({ x: n.x, y: n.y });
  return path;
}

// Every tile a unit could strike from a given tile (its weapon's range band).
export function strikeTiles(unit, fromX, fromY) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - fromX) + Math.abs(y - fromY);
    if (d >= unit.range[0] && d <= unit.range[1]) tiles.push({ x, y });
  }
  return tiles;
}

export function canStrike(unit, target, fromX = unit.x, fromY = unit.y) {
  const d = Math.abs(target.x - fromX) + Math.abs(target.y - fromY);
  return d >= unit.range[0] && d <= unit.range[1];
}

// Standing on highland steadies the aim: +10 to hit, explained in the forecast.
export function highlandBonus(map, unit) {
  return terrainAt(map, unit.x, unit.y).high ? 10 : 0;
}

export function auraBonus(units, unit) {
  if (unit.side !== 'enemy' || unit.cls === 'warlord') return 0;
  const lord = units.find(u => u.alive && u.cls === 'warlord');
  return lord && manhattan(lord, unit) <= 2 ? 2 : 0;
}

// The full combat forecast the UI shows before you commit: hit, damage, crit, counter.
export function forecast(map, units, attacker, defender, opts = {}) {
  const terr = terrainAt(map, defender.x, defender.y);
  const power = opts.power ?? 1;
  const atk = attacker.atk + auraBonus(units, attacker);
  const armour = defender.def + (opts.ignoreTerrain ? 0 : terr.def)
    + (defender.guard > 0 ? 4 : 0) - (defender.sundered > 0 ? 3 : 0);
  const dmg = Math.max(1, Math.round((atk - armour) * power));
  const hit = Math.max(35, Math.min(100,
    88 + (attacker.spd - defender.spd) * 2 - (opts.ignoreTerrain ? 0 : terr.evade)
    + highlandBonus(map, attacker) + (opts.hitBonus || 0)));
  const crit = Math.min(60, 8 + Math.max(0, attacker.spd - defender.spd) + (attacker.critBonus || 0));
  let counter = null;
  if (!opts.noCounter && defender.alive && canStrike(defender, attacker)) {
    const back = forecast(map, units, defender, attacker, { noCounter: true, power: 0.8 });
    counter = { dmg: back.dmg, hit: back.hit, crit: back.crit };
  }
  return { dmg, hit, crit, counter, terrainName: terr.name, evade: terr.evade, def: terr.def };
}

// Resolve one blow. Returns an event the UI animates and logs; rng is injectable for tests.
export function resolveBlow(map, units, attacker, defender, opts = {}, rng = Math.random) {
  const f = forecast(map, units, attacker, defender, opts);
  const roll = Math.floor(rng() * 100);
  if (roll >= f.hit) {
    return { type: 'miss', attacker, defender, forecast: f, roll,
      why: f.evade > 0 ? `the ${f.terrainName.toLowerCase()} swallowed the blow` : 'it whistled past' };
  }
  const crit = Math.floor(rng() * 100) < f.crit;
  const dmg = crit ? Math.round(f.dmg * 1.6) : f.dmg;
  defender.hp = Math.max(0, defender.hp - dmg);
  defender.flash = 1;
  const killed = defender.hp <= 0;
  if (killed) defender.alive = false;
  return { type: crit ? 'crit' : 'hit', attacker, defender, forecast: f, roll, dmg, killed };
}

export function xpForKill(victim) {
  return 34 + victim.level * 8 + (victim.cls === 'warlord' ? 60 : 0);
}

// Level-ups are deterministic growths so a campaign run can be planned, not gambled.
export function gainXp(unit, amount) {
  if (unit.side !== 'hero' || !unit.alive) return null;
  unit.xp += amount;
  const need = 100;
  if (unit.xp < need) return null;
  unit.xp -= need;
  unit.level += 1;
  const gains = { hp: 3, atk: unit.level % 2 ? 1 : 0, def: unit.level % 3 ? 0 : 1, spd: unit.level % 4 ? 0 : 1 };
  unit.maxHp += gains.hp;
  unit.hp = Math.min(unit.maxHp, unit.hp + gains.hp + 4);
  unit.atk += gains.atk; unit.def += gains.def; unit.spd += gains.spd;
  return gains;
}

// Initiative: fastest first; ties break hero-before-enemy, then by name, so the bar is stable.
export function initiativeOrder(units) {
  return units.filter(u => u.alive).sort((a, b) =>
    b.spd - a.spd
    || (a.side === b.side ? 0 : a.side === 'hero' ? -1 : 1)
    || a.name.localeCompare(b.name));
}
