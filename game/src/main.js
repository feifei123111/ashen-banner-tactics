// Ashen Banner — game controller: campaign state, the initiative queue, player input,
// enemy activations, animation and every panel around the board. Rules live in
// engine.js, foe decisions in ai.js, painting in render.js; this file conducts.

import { CLASSES, COLS, DIFFICULTY, ENEMY_NAMES, HEROES, MAPS, ROWS, TILE } from './data.js';
import {
  canStrike, forecast, gainXp, initiativeOrder, key, makeUnit, manhattan, pathTo,
  reachableTiles, resolveBlow, strikeTiles, terrainAt, unitAt, xpForKill,
} from './engine.js';
import { chooseEnemyAction } from './ai.js';
import { drawBoard, terrainLabel } from './render.js';
import { isMuted, setMuted, sfx } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

// Deterministic dice for screenshot staging; real play uses Math.random.
let rngState = 20261214;
function rng() {
  if (!SHOT) return Math.random();
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
}
const sleep = ms => new Promise(r => setTimeout(r, SHOT ? Math.min(ms, 30) : ms));

const game = {
  chapter: 0, difficulty: 'normal', map: null, units: [], heroes: [],
  round: 1, queue: [], turnIndex: 0, active: null,
  phase: 'title', // title | move | action | target | skill-target | anim | over
  reachable: null, cursor: { x: 0, y: 0 }, hover: null, inspect: null,
  movedFrom: null, skillMode: null, busy: false,
  floaters: [], particles: [], fades: new Map(), shake: 0, showDanger: false,
  stats: { kills: 0, rounds: 0, heroesDown: 0 },
};

function log(html, cls = '') {
  const el = document.createElement('div');
  if (cls) el.className = cls;
  el.innerHTML = html;
  const box = $('log');
  box.appendChild(el);
  while (box.children.length > 60) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}

function floater(unit, text, color, size = 21) {
  game.floaters.push({
    x: (unit.px + 0.5) * TILE, y: unit.py * TILE - 6,
    text, color, size, life: 1.15,
  });
}

function burst(unit, color, n = 14, speed = 90) {
  const cx = (unit.px + 0.5) * TILE, cy = (unit.py + 0.5) * TILE;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.85);
    game.particles.push({
      x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 46,
      r: 2 + Math.random() * 3, color, life: 0.65 + Math.random() * 0.4,
    });
  }
}

async function flashBanner(text, ms = 1050) {
  $('banner-text').textContent = text;
  $('banner-flash').style.display = 'grid';
  await sleep(ms);
  $('banner-flash').style.display = 'none';
}

// ---------------------------------------------------------------- campaign setup

function buildChapter(index, keepHeroes) {
  game.chapter = index;
  game.map = MAPS[index];
  game.round = 1;
  game.fades.clear();
  game.floaters = [];
  game.particles = [];
  const diff = DIFFICULTY[game.difficulty];
  const nameUse = {};
  const enemies = game.map.enemies.map(spec => {
    const pool = ENEMY_NAMES[spec.cls];
    const n = nameUse[spec.cls] = (nameUse[spec.cls] || 0) + 1;
    return makeUnit(spec.cls, pool[(n - 1) % pool.length], 'enemy', spec.x, spec.y,
      { hpScale: diff.enemyHp, atk: diff.enemyAtk, level: index + 1 });
  });
  if (keepHeroes && game.heroes.length) {
    game.heroes.forEach((hero, i) => {
      const [x, y] = game.map.deploy[i];
      hero.x = hero.px = x; hero.y = hero.py = y;
      hero.alive = true; hero.acted = false; hero.cooldown = 0;
      hero.guard = hero.sundered = hero.slowed = hero.critBonus = 0;
      hero.hp = Math.max(hero.hp, Math.ceil(hero.maxHp * 0.6));
    });
  } else {
    game.heroes = HEROES.map((spec, i) => {
      const [x, y] = game.map.deploy[i];
      return makeUnit(spec.cls, spec.name, 'hero', x, y);
    });
  }
  game.units = [...game.heroes, ...enemies];
  $('chapter').textContent = game.map.name;
  $('objective').textContent = game.map.objective + ' · ' + diff.label;
  $('log').innerHTML = '';
  log(`<b>${game.map.name}</b>`, 'gold');
  log(game.map.objective + '.');
  startRound(true);
}

function startRound(first = false) {
  game.queue = initiativeOrder(game.units);
  game.turnIndex = 0;
  for (const unit of game.units) {
    unit.acted = false;
    if (!unit.alive) continue;
    if (!first) {
      unit.cooldown = Math.max(0, unit.cooldown - 1);
      unit.guard = Math.max(0, unit.guard - 1);
      unit.sundered = Math.max(0, unit.sundered - 1);
      unit.slowed = Math.max(0, unit.slowed - 1);
      const heal = terrainAt(game.map, unit.x, unit.y).heal;
      if (heal > 0 && unit.hp < unit.maxHp) {
        unit.hp = Math.min(unit.maxHp, unit.hp + heal);
        floater(unit, '+' + heal, '#9be15d', 17);
      }
    }
  }
  $('round').textContent = game.round;
  nextActivation();
}

function aliveCount(side) {
  return game.units.filter(u => u.alive && u.side === side).length;
}

function checkEnd() {
  if (game.phase === 'over') return true;
  if (aliveCount('enemy') === 0) { endChapter(true, 'Every foe is routed.'); return true; }
  if (aliveCount('hero') === 0) { endChapter(false, 'The banner falls with its bearers.'); return true; }
  return false;
}

async function nextActivation() {
  if (checkEnd()) return;
  while (game.turnIndex < game.queue.length && !game.queue[game.turnIndex].alive) game.turnIndex++;
  if (game.turnIndex >= game.queue.length) {
    // Round end: holding the War Banner through a full round seizes the field.
    const holder = game.units.find(u => u.alive && u.side === 'hero'
      && terrainAt(game.map, u.x, u.y).banner);
    if (holder) { endChapter(true, `${holder.name} holds the War Banner — the field is yours.`); return; }
    game.round++;
    game.stats.rounds++;
    await flashBanner('ROUND ' + game.round, 800);
    startRound();
    return;
  }
  game.active = game.queue[game.turnIndex];
  game.movedFrom = null;
  game.skillMode = null;
  game.inspect = game.active;
  game.cursor = { x: game.active.x, y: game.active.y };
  refreshPanels();
  if (game.active.side === 'enemy') {
    game.phase = 'anim';
    game.reachable = null;
    await sleep(420);
    await runEnemyActivation(game.active);
    finishActivation();
  } else {
    game.phase = 'move';
    game.reachable = reachableTiles(game.map, game.units, game.active);
    sfx('turn');
    setHint(`<b>${game.active.name}</b> to act — click a blue tile to move, `
      + `a red-ringed foe in range to strike, or Wait.`);
    refreshPanels();
  }
}

function finishActivation() {
  if (game.active) { game.active.acted = true; game.active.critBonus = 0; }
  game.turnIndex++;
  game.reachable = null;
  refreshPanels();
  if (!checkEnd()) nextActivation();
}

// ---------------------------------------------------------------- combat plumbing

async function animateWalk(unit, path) {
  for (let i = 1; i < path.length; i++) {
    const from = { x: unit.px, y: unit.py };
    const to = path[i];
    const t0 = performance.now(), dur = SHOT ? 1 : 130;
    await new Promise(resolve => {
      const step = now => {
        const t = Math.min(1, (now - t0) / dur);
        unit.px = from.x + (to.x - from.x) * t;
        unit.py = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 0.12;
        if (t < 1) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    });
    unit.x = to.x; unit.y = to.y; unit.px = to.x; unit.py = to.y;
    sfx('step');
  }
}

function weaponSound(unit) {
  if (unit.cls === 'archer' || unit.cls === 'slinger') return 'bow';
  if (unit.cls === 'mage' || unit.cls === 'hexer') return 'magic';
  return 'sword';
}

async function strike(attacker, defender, opts = {}) {
  const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
  attacker.lungeX = dx * 13; attacker.lungeY = dy * 13;
  sfx(weaponSound(attacker));
  await sleep(150);
  attacker.lungeX = attacker.lungeY = 0;
  const ev = resolveBlow(game.map, game.units, attacker, defender, opts, rng);
  if (ev.type === 'miss') {
    floater(defender, 'MISS', '#cfd8e3', 18);
    sfx('miss');
    log(`${attacker.name} misses ${defender.name} — ${ev.why}.`);
  } else {
    floater(defender, (ev.type === 'crit' ? 'CRIT ' : '') + '-' + ev.dmg,
      ev.type === 'crit' ? '#ffd678' : '#ff8a7a', ev.type === 'crit' ? 26 : 21);
    burst(defender, ev.type === 'crit' ? '#ffd678' : '#e05252', ev.type === 'crit' ? 22 : 13);
    game.shake = ev.type === 'crit' ? 7 : 3.5;
    sfx(ev.type === 'crit' ? 'crit' : 'hurt');
    log(`${attacker.name} hits ${defender.name} for <b>${ev.dmg}</b>`
      + `${ev.type === 'crit' ? ' (critical!)' : ''}.`,
      defender.side === 'enemy' ? 'good' : 'bad');
    if (ev.killed) await onDeath(attacker, defender);
  }
  await sleep(430);
  return ev;
}

async function onDeath(killer, victim) {
  game.fades.set(victim.id, 1);
  burst(victim, CLASSES[victim.cls].color, 26, 120);
  sfx('death');
  log(`<b>${victim.name}</b> falls.`, victim.side === 'enemy' ? 'good' : 'bad');
  if (victim.side === 'enemy') game.stats.kills++;
  else game.stats.heroesDown++;
  if (killer && killer.side === 'hero') {
    const xp = Math.round(xpForKill(victim) * DIFFICULTY[game.difficulty].xp);
    floater(killer, '+' + xp + ' XP', '#8fc3ff', 16);
    const gains = gainXp(killer, xp);
    if (gains) {
      sfx('levelup');
      burst(killer, '#ffd678', 30, 110);
      floater(killer, 'LEVEL ' + killer.level + '!', '#ffd678', 24);
      log(`<b>${killer.name}</b> reaches level ${killer.level} (+3 HP`
        + `${gains.atk ? ', +1 ATK' : ''}${gains.def ? ', +1 DEF' : ''}${gains.spd ? ', +1 SPD' : ''}).`, 'gold');
    }
  }
  await sleep(360);
}

// Attack, then the defender's counter if it survived and can reach back.
async function exchange(attacker, defender, opts = {}) {
  const ev = await strike(attacker, defender, opts);
  if (defender.alive && attacker.alive && canStrike(defender, attacker)) {
    log(`${defender.name} counters!`);
    await strike(defender, attacker, { power: 0.8 });
  }
  return ev;
}

// ---------------------------------------------------------------- hero skills

async function useSkill(unit, targetTile) {
  const skill = CLASSES[unit.cls].skill;
  unit.cooldown = skill.cd;
  log(`<b>${unit.name}</b> — ${skill.name}!`, 'gold');
  if (unit.cls === 'knight') {
    unit.guard = 2;
    burst(unit, '#8fc3ff', 18, 70);
    floater(unit, 'SHIELD WALL', '#8fc3ff', 18);
    sfx('banner');
    await sleep(500);
  } else if (unit.cls === 'archer') {
    const foes = game.units.filter(u => u.alive && u.side === 'enemy' && canStrike(unit, u));
    for (const foe of foes) await strike(unit, foe, { power: 0.7, noCounter: true });
    if (!foes.length) log('No foes in range — the arrows fall on empty ground.');
  } else if (unit.cls === 'mage') {
    sfx('magic');
    game.shake = 8;
    const foes = game.units.filter(u => u.alive && u.side === 'enemy'
      && Math.abs(u.x - targetTile.x) <= 1 && Math.abs(u.y - targetTile.y) <= 1);
    for (const foe of foes) {
      burst(foe, '#f0a35e', 20, 130);
      await strike(unit, foe, { power: 0.9, ignoreTerrain: true, noCounter: true });
    }
    if (!foes.length) log('The nova scorches empty earth.');
  } else if (unit.cls === 'cleric') {
    const ally = unitAt(game.units, targetTile.x, targetTile.y);
    if (ally && ally.side === 'hero') {
      const healed = Math.min(12, ally.maxHp - ally.hp);
      ally.hp += healed;
      floater(ally, '+' + healed, '#9be15d', 22);
      burst(ally, '#f4e3a1', 20, 60);
      sfx('heal');
      log(`${unit.name} mends ${ally.name} for ${healed} HP.`, 'good');
      await sleep(520);
    }
  } else if (unit.cls === 'scout') {
    burst(unit, '#c39bd8', 16, 60);
    unit.x = unit.px = targetTile.x;
    unit.y = unit.py = targetTile.y;
    unit.critBonus = 30;
    burst(unit, '#c39bd8', 16, 60);
    floater(unit, 'SHADOWSTEP', '#c39bd8', 17);
    sfx('magic');
    await sleep(420);
    return 'strike'; // Wren may still attack after the step
  }
  return 'done';
}

// ---------------------------------------------------------------- enemy activation

async function runEnemyActivation(unit) {
  const plan = chooseEnemyAction(game.map, game.units, unit);
  if (plan.dest.x !== unit.x || plan.dest.y !== unit.y) {
    const reach = reachableTiles(game.map, game.units, unit);
    const path = pathTo(reach, plan.dest.x, plan.dest.y);
    if (path) await animateWalk(unit, path);
  }
  if (plan.retreat) log(`${unit.name} falls back to the keep to recover.`);
  if (!plan.target || !plan.target.alive) { await sleep(240); return; }
  if (plan.skill) {
    unit.cooldown = CLASSES[unit.cls].skill.cd;
    log(`<b>${unit.name}</b> — ${CLASSES[unit.cls].skill.name}!`, 'bad');
    if (unit.cls === 'brute') {
      plan.target.sundered = 2;
      floater(plan.target, 'SUNDERED', '#ffb199', 17);
    }
    if (unit.cls === 'hexer') plan.target.slowed = 2;
  }
  const ev = await exchange(unit, plan.target);
  if (plan.skill && unit.cls === 'hexer' && ev.dmg) {
    const drained = Math.min(Math.ceil(ev.dmg / 2), unit.maxHp - unit.hp);
    unit.hp += drained;
    floater(unit, '+' + drained, '#9a8fd0', 16);
    floater(plan.target, 'SLOWED', '#9a8fd0', 15);
  }
  if (plan.skill && unit.cls === 'slinger') {
    const others = game.units.filter(u => u.alive && u.side === 'hero' && u !== plan.target);
    if (others.length) {
      const second = others.sort((a, b) => manhattan(a, plan.target) - manhattan(b, plan.target))[0];
      log(`The stone skips on to ${second.name}!`, 'bad');
      await strike(unit, second, { power: 0.6, noCounter: true });
    }
  }
}

// ---------------------------------------------------------------- panels & hint

function setHint(html) { $('hint').innerHTML = html; }

function refreshPanels() {
  $('heroes-left').textContent = aliveCount('hero');
  $('foes-left').textContent = aliveCount('enemy');
  // Turn order bar: the whole round's initiative, spent units dimmed, active lit.
  const chips = $('turn-chips');
  chips.innerHTML = '';
  game.queue.forEach((unit, i) => {
    if (!unit.alive) return;
    const chip = document.createElement('div');
    chip.className = 'turn-chip ' + unit.side
      + (unit === game.active ? ' now' : i < game.turnIndex ? ' done' : '');
    const cls = CLASSES[unit.cls];
    chip.innerHTML = `<span class="dot" style="background:${cls.color}">${cls.title[0]}</span>`
      + `${unit.name.split(' ').pop()} <span class="hp">${unit.hp}♥</span>`;
    chip.title = `${unit.name} · ${cls.title} · SPD ${unit.spd}`;
    chips.appendChild(chip);
  });
  const unit = game.inspect || game.active;
  if (unit) {
    const cls = CLASSES[unit.cls];
    $('unit-side').textContent = unit === game.active ? 'ACTIVE UNIT'
      : unit.side === 'hero' ? 'HERO' : 'ENEMY';
    $('unit-name').textContent = unit.name;
    $('unit-name').style.color = cls.color;
    $('unit-class').textContent = `${cls.title} · ${cls.weapon} · `
      + terrainLabel(game.map, unit.x, unit.y);
    $('st-hp').textContent = `${unit.hp}/${unit.maxHp}`;
    $('st-atk').textContent = unit.atk;
    $('st-def').textContent = unit.def + terrainAt(game.map, unit.x, unit.y).def
      + (unit.guard > 0 ? 4 : 0) - (unit.sundered > 0 ? 3 : 0);
    $('st-spd').textContent = unit.spd;
    $('st-mov').textContent = unit.mov;
    $('st-range').textContent = unit.range[0] === unit.range[1]
      ? unit.range[0] : unit.range[0] + '–' + unit.range[1];
    $('st-level').textContent = unit.level;
    $('st-xp').textContent = unit.side === 'hero' ? unit.xp + '/100' : '—';
    $('unit-skill').innerHTML = `<b>✦ ${cls.skill.name}</b>`
      + (unit.cooldown > 0 ? ` (ready in ${unit.cooldown})` : ' (ready)')
      + ` — ${cls.skill.blurb}.`;
  }
  const heroTurn = game.active && game.active.side === 'hero'
    && ['move', 'action', 'target', 'skill-target'].includes(game.phase);
  $('act-attack').disabled = !heroTurn;
  $('act-skill').disabled = !heroTurn || game.active.cooldown > 0;
  $('act-skill').innerHTML = heroTurn && game.active.cooldown > 0
    ? `✦ Skill (${game.active.cooldown})` : '✦ Skill <small>(2)</small>';
  $('act-undo').disabled = !(heroTurn && game.movedFrom && game.phase === 'action');
  $('act-wait').disabled = !heroTurn;
}

function showForecast(attacker, defender) {
  const f = forecast(game.map, game.units, attacker, defender);
  $('forecast').style.display = 'block';
  $('fc-attacker').textContent = `${attacker.name} → ${defender.name} (${defender.hp} HP)`;
  $('fc-dmg').textContent = f.dmg + ' dmg';
  $('fc-hit').textContent = f.hit + '%';
  $('fc-crit').textContent = f.crit + '% ×1.6';
  $('fc-counter').textContent = f.counter
    ? `${f.counter.dmg} dmg · ${f.counter.hit}%` : 'none';
  const notes = [];
  if (f.def) notes.push(`${f.terrainName} soaks ${f.def} damage`);
  if (f.evade) notes.push(`${f.terrainName} grants ${f.evade}% evade`);
  if (f.dmg >= defender.hp) notes.push('this blow would finish them');
  if (!notes.length) notes.push('open ground — no terrain modifiers');
  $('fc-note').textContent = notes.join(' · ') + '. Click to strike.';
}

function hideForecast() { $('forecast').style.display = 'none'; }

// ---------------------------------------------------------------- player input

function targetsInRange(unit) {
  return game.units.filter(u => u.alive && u.side !== unit.side && canStrike(unit, u));
}

async function heroAttack(target) {
  game.phase = 'anim';
  game.reachable = null;
  hideForecast();
  await exchange(game.active, target);
  finishActivation();
}

async function heroSkillAt(tile) {
  game.phase = 'anim';
  hideForecast();
  const result = await useSkill(game.active, tile);
  if (result === 'strike' && !checkEnd()) {
    game.phase = 'action';
    game.movedFrom = null;
    setHint(`<b>${game.active.name}</b> slips from shadow — strike a foe (+30 crit) or Wait.`);
    refreshPanels();
  } else {
    finishActivation();
  }
}

function beginSkillTargeting() {
  const unit = game.active;
  if (!unit || unit.cooldown > 0) return;
  const skill = CLASSES[unit.cls].skill;
  if (unit.cls === 'knight' || unit.cls === 'archer') { heroSkillAt({ x: unit.x, y: unit.y }); return; }
  game.phase = 'skill-target';
  game.skillMode = unit.cls;
  game.reachable = null;
  const hints = {
    mage: `<b>${skill.name}</b> — click a tile within 2 to blast its 3×3 area (heroes are warded). Esc cancels.`,
    cleric: `<b>${skill.name}</b> — click a wounded ally within 3 tiles to heal 12 HP. Esc cancels.`,
    scout: `<b>${skill.name}</b> — click any open tile within 4 to teleport there. Esc cancels.`,
  };
  setHint(hints[unit.cls]);
  sfx('select');
  refreshPanels();
}

function skillTiles() {
  const unit = game.active;
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (game.skillMode === 'mage' && d <= 2) tiles.push({ x, y });
    if (game.skillMode === 'cleric' && d <= 3) tiles.push({ x, y });
    if (game.skillMode === 'scout' && d >= 1 && d <= 4
      && terrainAt(game.map, x, y).pass && !unitAt(game.units, x, y)) tiles.push({ x, y });
  }
  return tiles;
}

async function handleTile(x, y) {
  if (game.busy || game.phase === 'anim' || game.phase === 'over' || game.phase === 'title') return;
  const unit = game.active;
  if (!unit || unit.side !== 'hero') {
    const clicked = unitAt(game.units, x, y);
    if (clicked) { game.inspect = clicked; refreshPanels(); }
    return;
  }
  const clicked = unitAt(game.units, x, y);
  if (game.phase === 'skill-target') {
    const valid = skillTiles().some(t => t.x === x && t.y === y);
    if (!valid) { setHint('That tile is out of the skill\u2019s reach.'); return; }
    if (game.skillMode === 'cleric' && !(clicked && clicked.side === 'hero')) {
      setHint('Choose an ally to mend.'); return;
    }
    game.busy = true;
    await heroSkillAt({ x, y });
    game.busy = false;
    return;
  }
  // Strike a foe in range, whether or not the hero has moved yet.
  if (clicked && clicked.side === 'enemy' && canStrike(unit, clicked)
    && (game.phase === 'move' || game.phase === 'action' || game.phase === 'target')) {
    game.busy = true;
    await heroAttack(clicked);
    game.busy = false;
    return;
  }
  if (game.phase === 'move' && game.reachable && game.reachable.has(key(x, y))) {
    if (x === unit.x && y === unit.y) {
      game.phase = 'action';
      game.reachable = null;
      setHint(`<b>${unit.name}</b> holds position — strike, use a skill, or Wait.`);
      refreshPanels();
      return;
    }
    const path = pathTo(game.reachable, x, y);
    game.movedFrom = { x: unit.x, y: unit.y };
    game.phase = 'anim';
    game.reachable = null;
    game.busy = true;
    await animateWalk(unit, path);
    game.busy = false;
    game.phase = 'action';
    const foes = targetsInRange(unit);
    setHint(foes.length
      ? `<b>${unit.name}</b> — ${foes.length} foe${foes.length > 1 ? 's' : ''} in range. Hover for the forecast, click to strike. Undo (U) takes the move back.`
      : `<b>${unit.name}</b> — no foe in range. Use a skill, Wait, or Undo (U) to reposition.`);
    sfx('move');
    refreshPanels();
    return;
  }
  if (clicked) { game.inspect = clicked; refreshPanels(); }
}

function cancelOrUndo() {
  const unit = game.active;
  if (game.phase === 'skill-target') {
    game.phase = game.movedFrom ? 'action' : 'move';
    if (game.phase === 'move') game.reachable = reachableTiles(game.map, game.units, unit);
    setHint('Skill cancelled.');
    refreshPanels();
  } else if (game.phase === 'action' && game.movedFrom) {
    unit.x = unit.px = game.movedFrom.x;
    unit.y = unit.py = game.movedFrom.y;
    game.movedFrom = null;
    game.phase = 'move';
    game.reachable = reachableTiles(game.map, game.units, unit);
    setHint(`<b>${unit.name}</b> steps back — choose again.`);
    sfx('select');
    refreshPanels();
  }
}

function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - rect.left) / rect.width * COLS);
  const y = Math.floor((ev.clientY - rect.top) / rect.height * ROWS);
  return { x: Math.max(0, Math.min(COLS - 1, x)), y: Math.max(0, Math.min(ROWS - 1, y)) };
}

canvas.addEventListener('mousemove', ev => {
  const t = tileFromEvent(ev);
  game.cursor = t;
  game.hover = t;
  const unit = game.active;
  const hovered = unitAt(game.units, t.x, t.y);
  if (unit && unit.side === 'hero' && hovered && hovered.side === 'enemy'
    && canStrike(unit, hovered) && game.phase !== 'anim') {
    showForecast(unit, hovered);
    game.inspect = hovered;
  } else {
    hideForecast();
    if (hovered) game.inspect = hovered;
    else if (unit) game.inspect = unit;
  }
  refreshPanels();
});

canvas.addEventListener('click', ev => {
  const t = tileFromEvent(ev);
  game.cursor = t;
  handleTile(t.x, t.y);
});

$('act-attack').addEventListener('click', () => {
  const foes = targetsInRange(game.active);
  if (!foes.length) { setHint('No foe in weapon range — move closer first.'); return; }
  game.phase = 'target';
  game.reachable = null;
  setHint('Choose a target — hover shows the forecast, click strikes.');
  refreshPanels();
});
$('act-skill').addEventListener('click', beginSkillTargeting);
$('act-undo').addEventListener('click', cancelOrUndo);
$('act-wait').addEventListener('click', () => {
  if (game.active && game.active.side === 'hero' && game.phase !== 'anim') {
    log(`${game.active.name} waits.`);
    finishActivation();
  }
});
$('btn-sound').addEventListener('click', () => {
  setMuted(!isMuted());
  $('btn-sound').textContent = isMuted() ? 'Sound off' : 'Sound on';
});
$('btn-restart').addEventListener('click', () => {
  if (game.phase === 'title') return;
  buildChapter(game.chapter, false);
  closeOverlay();
});
$('btn-help').addEventListener('click', () => showHelp());
$('act-danger').addEventListener('click', () => {
  game.showDanger = !game.showDanger;
  $('act-danger').textContent = game.showDanger ? '⚠ Danger zone shown (T)' : '⚠ Enemy danger zone (T)';
  if (game.showDanger) setHint('Orange tiles are inside some foe\u2019s move + weapon reach next activation. End moves outside them when you can.');
});

document.addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (k === 'm') { $('btn-sound').click(); return; }
  if (k === 'h') { showHelp(); return; }
  if (game.phase === 'title' || game.phase === 'over') return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    ev.preventDefault();
    game.cursor.x = Math.max(0, Math.min(COLS - 1, game.cursor.x + moves[k][0]));
    game.cursor.y = Math.max(0, Math.min(ROWS - 1, game.cursor.y + moves[k][1]));
    const hovered = unitAt(game.units, game.cursor.x, game.cursor.y);
    if (hovered) game.inspect = hovered;
    if (game.active && game.active.side === 'hero' && hovered
      && hovered.side === 'enemy' && canStrike(game.active, hovered)) {
      showForecast(game.active, hovered);
    } else hideForecast();
    refreshPanels();
  } else if (k === 'enter') {
    handleTile(game.cursor.x, game.cursor.y);
  } else if (k === 'escape') {
    cancelOrUndo();
  } else if (k === 'u') {
    cancelOrUndo();
  } else if (k === '1') {
    $('act-attack').click();
  } else if (k === '2') {
    beginSkillTargeting();
  } else if (k === ' ' || k === 'e') {
    ev.preventDefault();
    $('act-wait').click();
  } else if (k === 'tab') {
    ev.preventDefault();
    const living = game.units.filter(u => u.alive);
    const i = living.indexOf(game.inspect);
    game.inspect = living[(i + 1) % living.length];
    game.cursor = { x: game.inspect.x, y: game.inspect.y };
    refreshPanels();
  } else if (k === 't') {
    $('act-danger').click();
  } else if (k === 'r') {
    $('btn-restart').click();
  }
});

// ---------------------------------------------------------------- overlays

function openOverlay(title, tag, bodyHtml, buttons) {
  $('ov-title').textContent = title;
  $('ov-tag').textContent = tag;
  $('ov-body').innerHTML = bodyHtml;
  const row = $('ov-buttons');
  row.innerHTML = '';
  for (const [label, fn, primary] of buttons) {
    const b = document.createElement('button');
    b.textContent = label;
    if (primary) b.className = 'primary';
    b.addEventListener('click', fn);
    row.appendChild(b);
  }
  $('overlay').classList.add('open');
}
function closeOverlay() { $('overlay').classList.remove('open'); }

function showTitle() {
  game.phase = 'title';
  openOverlay('ASHEN BANNER', 'Five heroes. Three maps. One banner to take back.',
    `<p>Warlord Vesskar burned the Larkmere valley and planted his <b>War Banner</b> in every
     stronghold he took. Lead Ser Branna's company across three finite battle maps: rout every
     foe, or seize the banner and hold it to the round's end.</p>
     <p>Units act in <b>initiative order</b> (fastest first — watch the turn bar). Forest and keeps
     grant cover, highland steadies aim, rivers block all but wraiths. Every strike shows its
     forecast first: damage, hit chance, crit and the counter you would eat.</p>
     <p class="keys"><b>Mouse</b> hover for path &amp; forecast, click to move and strike ·
     <b>WASD/arrows + Enter</b> play by keyboard · <b>1</b> attack · <b>2</b> skill ·
     <b>U</b> undo move · <b>Space</b> wait · <b>Tab</b> inspect · <b>M</b> mute</p>`,
    Object.entries(DIFFICULTY).map(([keyName, d]) => [
      '▶ ' + d.label, () => {
        game.difficulty = keyName;
        game.stats = { kills: 0, rounds: 0, heroesDown: 0 };
        closeOverlay();
        buildChapter(0, false);
      }, keyName === 'normal',
    ]));
}

function showHelp() {
  const wasTitle = game.phase === 'title';
  openOverlay('HOW TO PLAY', 'The short field manual',
    `<p><b>The round.</b> Every living unit acts once per round in initiative (SPD) order,
     heroes and foes interleaved. The bar at the top is the clock: lit chip acts now, dimmed
     chips are spent.</p>
     <p><b>Your activation.</b> Click a blue tile to move (hover draws the path), then click a
     red-ringed foe in weapon range to strike — hover it first for the full forecast. Or strike
     without moving, fire your class skill, undo the move, or wait.</p>
     <p><b>Terrain.</b> Pinewood: +1 DEF, 20% evade, costs 2 to enter. Highland: +1 DEF, 10%
     evade, +10 hit for whoever stands on it. Keep: +2 DEF, 15% evade, heals 3 a round.
     River: impassable (wraiths phase over it). War Banner: end a round standing on it to win.</p>
     <p><b>The company.</b> Knight tanks and taunts, Archer rains arrows, Pyromancer blasts 3×3,
     Cleric mends, Scout teleports and crits. Kills earn XP; levels, wounds and all, carry
     through the three chapters. Foes focus the wounded, cut down your healer, take cover and
     fall back to keeps — expect a fight.</p>`,
    [[wasTitle ? 'Back' : 'Back to battle', () => { if (wasTitle) showTitle(); else closeOverlay(); }, true]]);
}

async function endChapter(won, reason) {
  game.phase = 'over';
  game.reachable = null;
  hideForecast();
  refreshPanels();
  await flashBanner(won ? 'VICTORY' : 'DEFEAT', 1300);
  sfx(won ? 'victory' : 'defeat');
  const last = game.chapter >= MAPS.length - 1;
  if (won && !last) {
    openOverlay('CHAPTER WON', game.map.name,
      `<p>${reason}</p><p>The company catches its breath: wounds close to at least 60%,
       the fallen are carried back to their feet, and levels and XP carry on.
       Next: <b>${MAPS[game.chapter + 1].name}</b>.</p>`,
      [['▶ March on', () => { closeOverlay(); buildChapter(game.chapter + 1, true); }, true],
       ['Replay chapter', () => { closeOverlay(); buildChapter(game.chapter, false); }]]);
  } else if (won) {
    openOverlay('THE BANNER IS YOURS', 'Campaign complete — ' + DIFFICULTY[game.difficulty].label,
      `<p>${reason} Vesskar's standard comes down, and Larkmere breathes again.</p>
       <p>Final tally: <b>${game.stats.kills}</b> foes routed · <b>${game.stats.rounds}</b>
       extra rounds fought · <b>${game.stats.heroesDown}</b> heroes felled along the way.
       Company levels: ${game.heroes.map(h => `${h.name.split(' ').pop()} ${h.level}`).join(' · ')}.</p>`,
      [['▶ Play again', () => showTitle(), true]]);
  } else {
    openOverlay('THE COMPANY FALLS', game.map.name,
      `<p>${reason}</p><p>Use the ground: forest and keeps blunt both damage and aim,
       the knight's Shield Wall draws blows, and a seized banner ends a map early.
       The chapter restarts with the company whole.</p>`,
      [['↻ Retry chapter', () => { closeOverlay(); buildChapter(game.chapter, false); }, true],
       ['Title', () => showTitle()]]);
  }
}

// ---------------------------------------------------------------- render loop

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  for (const f of game.floaters) { f.y -= 34 * dt; f.life -= dt * 0.85; }
  game.floaters = game.floaters.filter(f => f.life > 0);
  for (const p of game.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt; p.life -= dt;
  }
  game.particles = game.particles.filter(p => p.life > 0);
  for (const [id, v] of game.fades) {
    const next = v - dt * 0.9;
    if (next <= 0) game.fades.delete(id); else game.fades.set(id, next);
  }
  for (const u of game.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 5);
  game.shake = Math.max(0, game.shake - dt * 26);

  const unit = game.active;
  let moveTiles = null, strikeSet = null, path = null, targetId = null;
  if (unit && unit.side === 'hero' && game.phase === 'move' && game.reachable) {
    moveTiles = new Set(game.reachable.keys());
    if (game.hover && game.reachable.has(key(game.hover.x, game.hover.y))) {
      path = pathTo(game.reachable, game.hover.x, game.hover.y);
    }
    strikeSet = strikeTiles(unit, unit.x, unit.y)
      .filter(t => { const u = unitAt(game.units, t.x, t.y); return u && u.side === 'enemy'; });
  } else if (unit && unit.side === 'hero' && (game.phase === 'action' || game.phase === 'target')) {
    strikeSet = strikeTiles(unit, unit.x, unit.y);
    if (game.hover) {
      const u = unitAt(game.units, game.hover.x, game.hover.y);
      if (u && u.side === 'enemy' && canStrike(unit, u)) targetId = u.id;
    }
  } else if (unit && game.phase === 'skill-target') {
    strikeSet = skillTiles();
  }
  let dangerTiles = null;
  if (game.showDanger) {
    const seen = new Set();
    dangerTiles = [];
    for (const foe of game.units) {
      if (!foe.alive || foe.side !== 'enemy') continue;
      for (const dest of reachableTiles(game.map, game.units, foe).values()) {
        for (const t of strikeTiles(foe, dest.x, dest.y)) {
          const k = key(t.x, t.y);
          if (!seen.has(k)) { seen.add(k); dangerTiles.push(t); }
        }
      }
    }
  }
  drawBoard(ctx, {
    map: game.map, units: game.units, time: now, dangerTiles,
    activeId: unit ? unit.id : null,
    moveTiles, strikeTiles: strikeSet, path,
    cursor: game.cursor, targetId,
    floaters: game.floaters, particles: game.particles,
    fades: game.fades, shake: game.shake,
  });
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- screenshot staging
// ?shot=1|2|3|4 arranges a real mid-battle state through the game's own code paths so
// screenshots show genuine renders: move range, combat forecast, the boss, victory.

function place(unit, x, y, hp) {
  unit.x = unit.px = x; unit.y = unit.py = y;
  if (hp !== undefined) unit.hp = hp;
}

function stageShot(n) {
  game.difficulty = 'normal';
  closeOverlay();
  if (n === '4') {
    buildChapter(0, false);
    game.units.filter(u => u.side === 'enemy').forEach(u => { u.alive = false; u.hp = 0; });
    log('<b>Ser Branna</b> holds the War Banner — the field is yours.', 'gold');
    endChapter(true, 'Ser Branna holds the War Banner — the field is yours.');
    return;
  }
  buildChapter(n === '3' ? 2 : 0, false);
  const byCls = (side, cls) => game.units.filter(u => u.side === side && u.cls === cls);
  if (n === '1') {
    // Opening clash at the ford: Wren (fastest) is up, move range lit, path previewed.
    place(byCls('hero', 'knight')[0], 4, 3, 27);
    place(byCls('hero', 'archer')[0], 3, 2);
    place(byCls('hero', 'mage')[0], 2, 4);
    place(byCls('hero', 'cleric')[0], 3, 4);
    place(byCls('hero', 'scout')[0], 4, 5);
    game.round = 2; $('round').textContent = '2';
    log('Wren darts ahead across the ford.', 'gold');
    log('Ser Branna holds the bridge against Ghor.');
    game.queue = initiativeOrder(game.units);
    game.turnIndex = 0;
    game.active = byCls('hero', 'scout')[0];
    game.inspect = game.active;
    game.phase = 'move';
    game.reachable = reachableTiles(game.map, game.units, game.active);
    game.cursor = game.hover = { x: 5, y: 6 };
    setHint('<b>Wren</b> to act — click a blue tile to move, a red-ringed foe in range to strike, or Wait.');
  } else if (n === '2') {
    // Tilo lines up a shot on the slinger across the river: forecast panel open.
    place(byCls('hero', 'knight')[0], 5, 3, 22);
    place(byCls('hero', 'archer')[0], 6, 2, 17);
    place(byCls('hero', 'mage')[0], 4, 4);
    place(byCls('hero', 'cleric')[0], 4, 3, 19);
    place(byCls('hero', 'scout')[0], 6, 4, 15);
    place(byCls('enemy', 'brute')[0], 7, 3, 19);
    place(byCls('enemy', 'slinger')[0], 9, 2, 12);
    game.round = 3; $('round').textContent = '3';
    log('Maev\u2019s Cinder Nova scorches Ghor for <b>8</b>.', 'good');
    log('Pip the slinger wounds Wren for <b>6</b>.', 'bad');
    game.queue = initiativeOrder(game.units);
    game.active = byCls('hero', 'archer')[0];
    game.turnIndex = game.queue.indexOf(game.active);
    game.inspect = byCls('enemy', 'slinger')[0];
    game.phase = 'action';
    game.cursor = game.hover = { x: 9, y: 2 };
    showForecast(game.active, game.inspect);
    game.showDanger = true;
    $('act-danger').textContent = '⚠ Danger zone shown (T)';
    setHint('<b>Tilo</b> — 1 foe in range. Hover for the forecast, click to strike. Undo (U) takes the move back.');
  } else if (n === '3') {
    // The warlord beneath his banner, company closing in, Maev to act.
    place(byCls('hero', 'knight')[0], 5, 6, 24);
    place(byCls('hero', 'archer')[0], 3, 6, 16);
    place(byCls('hero', 'mage')[0], 6, 6, 18);
    place(byCls('hero', 'cleric')[0], 4, 7, 20);
    place(byCls('hero', 'scout')[0], 7, 5, 13);
    game.heroes.forEach(h => { h.level = 3; });
    place(byCls('enemy', 'warlord')[0], 5, 4, 31);
    game.round = 4; $('round').textContent = '4';
    log('<b>Warlord Vesskar</b> — Dread Aura! Nearby foes hit harder.', 'bad');
    log('Wren reaches level 3 (+3 HP, +1 DEF).', 'gold');
    game.queue = initiativeOrder(game.units);
    game.active = byCls('hero', 'mage')[0];
    game.turnIndex = game.queue.indexOf(game.active);
    game.inspect = byCls('enemy', 'warlord')[0];
    game.phase = 'action';
    game.cursor = game.hover = { x: 5, y: 4 };
    showForecast(game.active, game.inspect);
    setHint('<b>Maev</b> — the Warlord is in range. Hover for the forecast, click to strike, or blast with Cinder Nova (2).');
  }
  refreshPanels();
}

// ---------------------------------------------------------------- boot

buildChapter(0, false);
if (SHOT) stageShot(SHOT);
else showTitle();
requestAnimationFrame(frame);
