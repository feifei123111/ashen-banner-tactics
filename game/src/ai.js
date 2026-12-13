// Ashen Banner — enemy AI. Each foe scores every (destination, target) pair it can reach
// this activation and takes the best: kills first, then expected damage, then position —
// cover, highland and staying inside the Warlord's aura all count, exposure is taxed.

import { canStrike, forecast, manhattan, reachableTiles, terrainAt, unitAt } from './engine.js';

function exposureAt(map, units, unit, x, y) {
  // How much pain the heroes could deal to a unit ending its move on (x, y).
  let danger = 0;
  for (const hero of units) {
    if (!hero.alive || hero.side !== 'hero') continue;
    const reach = hero.mov + hero.range[1];
    const dist = Math.abs(hero.x - x) + Math.abs(hero.y - y);
    if (dist <= reach) danger += Math.max(0, hero.atk - unit.def) * 0.55;
  }
  return danger;
}

function scoreAttack(map, units, unit, dest, target) {
  const ghost = { ...unit, x: dest.x, y: dest.y };
  const f = forecast(map, units, ghost, target);
  const expected = (f.hit / 100) * f.dmg * (1 + f.crit / 100 * 0.6);
  let score = expected * 10;
  if (f.dmg >= target.hp) score += 260;                    // secure the kill
  if (target.cls === 'cleric') score += 26;                // cut the healer first
  if (target.cls === 'mage') score += 18;
  score += (1 - target.hp / target.maxHp) * 34;            // focus the wounded
  if (target.guard > 0) score -= 30;                       // the knight's taunt, respected
  if (f.counter) score -= (f.counter.hit / 100) * f.counter.dmg * 6;
  const terr = terrainAt(map, dest.x, dest.y);
  score += terr.def * 9 + terr.evade * 0.35;               // end in cover
  if (unit.range[1] > 1 && terr.high) score += 14;         // archers love highland
  score -= exposureAt(map, units, unit, dest.x, dest.y) * (unit.hp < unit.maxHp * 0.35 ? 2.4 : 1.1);
  return score;
}

function scoreAdvance(map, units, unit, dest, heroes) {
  const nearest = Math.min(...heroes.map(h => Math.abs(h.x - dest.x) + Math.abs(h.y - dest.y)));
  const terr = terrainAt(map, dest.x, dest.y);
  let score = -nearest * 16 + terr.def * 10 + terr.evade * 0.4;
  // Ranged units keep a standoff; melee units close in. Nobody camps out of the fight.
  if (unit.range[1] > 1 && nearest < 2) score -= 60;
  if (unit.cls === 'warlord') score -= Math.abs(nearest - 2) * 6;
  score -= exposureAt(map, units, unit, dest.x, dest.y) * 0.7;
  return score;
}

// Returns { dest, target|null, skill } — the activation main.js then animates.
export function chooseEnemyAction(map, units, unit) {
  const heroes = units.filter(u => u.alive && u.side === 'hero');
  if (!heroes.length) return { dest: { x: unit.x, y: unit.y }, target: null, skill: false };
  const reachable = reachableTiles(map, units, unit);
  let best = null;
  for (const dest of reachable.values()) {
    for (const hero of heroes) {
      if (!canStrike(unit, hero, dest.x, dest.y)) continue;
      const score = scoreAttack(map, units, unit, dest, hero);
      if (!best || score > best.score) best = { dest, target: hero, score, skill: false };
    }
    const advance = scoreAdvance(map, units, unit, dest, heroes);
    if (!best || advance > best.score) best = { dest, target: null, score: advance, skill: false };
  }
  // Skills fire when they clearly pay: sunder a healthy armoured hero, wither the fast
  // ones, and the hexer/slinger specials ride along with a normal attack.
  if (best && best.target && unit.cooldown <= 0) {
    if (unit.cls === 'brute' && best.target.def >= 3 && best.target.hp > 12) best.skill = true;
    if (unit.cls === 'hexer' && best.target.spd >= 8) best.skill = true;
    if (unit.cls === 'slinger' && heroes.length > 1) best.skill = true;
  }
  // A wounded foe with a keep in reach falls back to heal instead of feeding a kill.
  if (unit.hp <= unit.maxHp * 0.3 && (!best || !best.target)) {
    for (const dest of reachable.values()) {
      if (terrainAt(map, dest.x, dest.y).heal > 0 && !unitAt(units, dest.x, dest.y)) {
        return { dest, target: null, skill: false, retreat: true };
      }
    }
  }
  return best || { dest: { x: unit.x, y: unit.y }, target: null, skill: false };
}
