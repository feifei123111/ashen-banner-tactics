// Ashen Banner — canvas renderer. Terrain is painted tile by tile with seeded detail,
// units are vector figures whose silhouette names their class, and every overlay the
// rules produce (move range, strike range, path, forecast target) is drawn here.

import { CLASSES, COLS, ROWS, TILE } from './data.js';
import { key, terrainAt } from './engine.js';

// Deterministic per-tile jitter so the meadow has texture but never flickers.
function seeded(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

const GROUND = {
  '.': ['#7fae5a', '#76a653'], 'F': ['#5d8f4c', '#557f45'], 'H': ['#a8a06b', '#9c945f'],
  '~': ['#3e7fa8', '#38769c'], '=': ['#9a7a52', '#8f6f49'], 'K': ['#8d8fa3', '#81839a'],
  'B': ['#8a7f5c', '#7e7354'], 'R': ['#8f8672', '#847b66'],
};

function drawTerrainTile(ctx, map, x, y, time) {
  const ch = map.rows[y][x];
  const px = x * TILE, py = y * TILE;
  const [a, b] = GROUND[ch] || GROUND['.'];
  ctx.fillStyle = (x + y) % 2 ? a : b;
  ctx.fillRect(px, py, TILE, TILE);
  if (ch === '.') {
    ctx.strokeStyle = 'rgba(46,84,32,0.5)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const gx = px + 8 + seeded(x, y, i) * (TILE - 16);
      const gy = py + 12 + seeded(x, y, i + 9) * (TILE - 18);
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
    }
  } else if (ch === 'F') {
    for (let i = 0; i < 3; i++) {
      const tx = px + 14 + i * 18 + seeded(x, y, i) * 6;
      const ty = py + 20 + (i % 2) * 22;
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(tx - 2, ty + 10, 4, 8);
      ctx.fillStyle = i % 2 ? '#2e5d33' : '#356b3a';
      ctx.beginPath();
      ctx.moveTo(tx, ty - 16); ctx.lineTo(tx - 11, ty + 4); ctx.lineTo(tx + 11, ty + 4);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(tx, ty - 22); ctx.lineTo(tx - 8, ty - 6); ctx.lineTo(tx + 8, ty - 6);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'H') {
    ctx.fillStyle = 'rgba(90,80,50,0.55)';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 10); ctx.lineTo(px + TILE / 2, py + 14);
    ctx.lineTo(px + TILE - 6, py + TILE - 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(240,238,220,0.85)';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2 - 7, py + 26); ctx.lineTo(px + TILE / 2, py + 14);
    ctx.lineTo(px + TILE / 2 + 7, py + 26); ctx.lineTo(px + TILE / 2 + 2, py + 30);
    ctx.lineTo(px + TILE / 2 - 3, py + 29); ctx.closePath(); ctx.fill();
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(210,240,255,0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18;
      const wob = Math.sin(time / 480 + x * 1.3 + i * 2.1) * 4;
      ctx.beginPath();
      ctx.moveTo(px + 6 + wob, wy);
      ctx.quadraticCurveTo(px + TILE / 2, wy - 5, px + TILE - 6 + wob, wy);
      ctx.stroke();
    }
  } else if (ch === '=') {
    ctx.fillStyle = 'rgba(62,44,26,0.8)';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 3, py + 6 + i * 15, TILE - 6, 3);
    ctx.fillRect(px + 5, py + 2, 4, TILE - 4);
    ctx.fillRect(px + TILE - 9, py + 2, 4, TILE - 4);
  } else if (ch === 'K') {
    ctx.strokeStyle = 'rgba(52,54,72,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      ctx.moveTo(px + 5, py + 5 + i * 13); ctx.lineTo(px + TILE - 5, py + 5 + i * 13);
    }
    ctx.stroke();
    ctx.fillStyle = '#c9ccd8';
    for (const [cx, cy] of [[5, 5], [TILE - 13, 5], [5, TILE - 13], [TILE - 13, TILE - 13]]) {
      ctx.fillRect(px + cx, py + cy, 8, 8);
    }
  } else if (ch === 'R') {
    ctx.fillStyle = 'rgba(70,64,52,0.7)';
    for (let i = 0; i < 6; i++) {
      const rx = px + 8 + seeded(x, y, i + 3) * (TILE - 20);
      const ry = py + 10 + seeded(x, y, i + 14) * (TILE - 22);
      const s = 5 + seeded(x, y, i + 30) * 8;
      ctx.beginPath();
      ctx.moveTo(rx, ry + s); ctx.lineTo(rx + s / 2, ry); ctx.lineTo(rx + s, ry + s);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'B') {
    ctx.strokeStyle = 'rgba(255,214,120,0.9)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
    ctx.setLineDash([]);
    const sway = Math.sin(time / 520) * 3;
    ctx.fillStyle = '#4a3620';
    ctx.fillRect(px + TILE / 2 - 2, py + 8, 4, TILE - 14);
    ctx.fillStyle = '#b03a2e';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2 + 2, py + 9);
    ctx.quadraticCurveTo(px + TILE / 2 + 20, py + 13 + sway, px + TILE / 2 + 24, py + 20 + sway);
    ctx.quadraticCurveTo(px + TILE / 2 + 12, py + 24, px + TILE / 2 + 2, py + 27);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd678';
    ctx.beginPath();
    ctx.arc(px + TILE / 2 + 12, py + 18 + sway / 2, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(30,40,24,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// Class silhouettes: shield, bow, flame, sun, dagger, maul, sling, moon, ghost, crown.
function drawGlyph(ctx, glyph, cx, cy, s, ink) {
  ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  if (glyph === 'shield') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.8, cy - s * 0.6);
    ctx.lineTo(cx + s * 0.8, cy + s * 0.2);
    ctx.quadraticCurveTo(cx + s * 0.8, cy + s * 0.8, cx, cy + s);
    ctx.quadraticCurveTo(cx - s * 0.8, cy + s * 0.8, cx - s * 0.8, cy + s * 0.2);
    ctx.lineTo(cx - s * 0.8, cy - s * 0.6); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s); ctx.stroke();
  } else if (glyph === 'bow') {
    ctx.beginPath(); ctx.arc(cx - s * 0.3, cy, s, -1.15, 1.15); ctx.stroke();
    const x1 = cx - s * 0.3 + Math.cos(-1.15) * s, y1 = cy + Math.sin(-1.15) * s;
    const x2 = cx - s * 0.3 + Math.cos(1.15) * s, y2 = cy + Math.sin(1.15) * s;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + s, cy); ctx.lineTo(cx + s * 0.55, cy - s * 0.3);
    ctx.lineTo(cx + s * 0.55, cy + s * 0.3); ctx.closePath(); ctx.fill();
  } else if (glyph === 'flame') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.quadraticCurveTo(cx + s * 0.9, cy - s * 0.1, cx + s * 0.55, cy + s * 0.55);
    ctx.quadraticCurveTo(cx + s * 0.3, cy + s, cx, cy + s);
    ctx.quadraticCurveTo(cx - s * 0.3, cy + s, cx - s * 0.55, cy + s * 0.55);
    ctx.quadraticCurveTo(cx - s * 0.9, cy - s * 0.1, cx, cy - s);
    ctx.fill();
  } else if (glyph === 'sun') {
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.5, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * s * 0.68, cy + Math.sin(a) * s * 0.68);
      ctx.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
      ctx.stroke();
    }
  } else if (glyph === 'dagger') {
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.8, cy - s); ctx.lineTo(cx - s * 0.35, cy + s * 0.45);
    ctx.lineTo(cx - s * 0.65, cy + s * 0.15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - s * 0.75, cy + s * 0.05); ctx.lineTo(cx - s * 0.05, cy + s * 0.75); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - s * 0.4, cy + s * 0.4); ctx.lineTo(cx - s * 0.85, cy + s * 0.85); ctx.stroke();
  } else if (glyph === 'maul') {
    ctx.beginPath(); ctx.moveTo(cx - s * 0.7, cy + s); ctx.lineTo(cx + s * 0.35, cy - s * 0.35); ctx.stroke();
    ctx.save(); ctx.translate(cx + s * 0.45, cy - s * 0.55); ctx.rotate(0.7);
    ctx.fillRect(-s * 0.75, -s * 0.42, s * 1.5, s * 0.84); ctx.restore();
  } else if (glyph === 'sling') {
    ctx.beginPath(); ctx.arc(cx, cy - s * 0.15, s * 0.75, 0.4, Math.PI * 1.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * 0.62, cy - s * 0.72, s * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - s * 0.55, cy + s * 0.35); ctx.lineTo(cx - s * 0.9, cy + s); ctx.stroke();
  } else if (glyph === 'moon') {
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.85, Math.PI * 0.35, Math.PI * 1.65); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * 0.42, cy, s * 0.66, Math.PI * 1.6, Math.PI * 0.4, true); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * 0.55, cy - s * 0.55, s * 0.16, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'ghost') {
    ctx.beginPath();
    ctx.arc(cx, cy - s * 0.15, s * 0.72, Math.PI, 0);
    ctx.lineTo(cx + s * 0.72, cy + s * 0.85);
    ctx.lineTo(cx + s * 0.36, cy + s * 0.5); ctx.lineTo(cx, cy + s * 0.85);
    ctx.lineTo(cx - s * 0.36, cy + s * 0.5); ctx.lineTo(cx - s * 0.72, cy + s * 0.85);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - s * 0.26, cy - s * 0.25, s * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + s * 0.26, cy - s * 0.25, s * 0.13, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'crown') {
    ctx.beginPath();
    ctx.moveTo(cx - s, cy + s * 0.7); ctx.lineTo(cx - s, cy - s * 0.4);
    ctx.lineTo(cx - s * 0.45, cy + s * 0.1); ctx.lineTo(cx, cy - s * 0.85);
    ctx.lineTo(cx + s * 0.45, cy + s * 0.1); ctx.lineTo(cx + s, cy - s * 0.4);
    ctx.lineTo(cx + s, cy + s * 0.7); ctx.closePath(); ctx.fill();
  }
}

export function drawUnit(ctx, unit, time, opts = {}) {
  const cls = CLASSES[unit.cls];
  const cx = (unit.px + 0.5) * TILE + (unit.lungeX || 0);
  const bob = unit.alive ? Math.sin(time / 420 + unit.id * 1.7) * 1.6 : 0;
  const cy = (unit.py + 0.5) * TILE + bob + (unit.lungeY || 0);
  const hero = unit.side === 'hero';
  ctx.save();
  if (!unit.alive) ctx.globalAlpha = Math.max(0, opts.fade ?? 0);
  // Ground shadow and team ring: heroes gold, enemies crimson, active unit pulses white.
  ctx.fillStyle = 'rgba(20,26,16,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 21, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = opts.active ? '#ffffff' : hero ? '#ffd678' : '#e05252';
  ctx.lineWidth = opts.active ? 3.4 : 2.6;
  ctx.beginPath(); ctx.ellipse(cx, cy + 20, 19, 7.5, 0, 0, Math.PI * 2); ctx.stroke();
  if (opts.active) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    const r = 24 + Math.sin(time / 190) * 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 20, r, r * 0.4, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // Body: a cloaked figure in class colours with a pale face and the class glyph on the chest.
  const flash = unit.flash > 0;
  ctx.fillStyle = flash ? '#ffffff' : cls.trim;
  ctx.beginPath();
  ctx.moveTo(cx - 15, cy + 19);
  ctx.quadraticCurveTo(cx - 16, cy - 6, cx - 8, cy - 13);
  ctx.lineTo(cx + 8, cy - 13);
  ctx.quadraticCurveTo(cx + 16, cy - 6, cx + 15, cy + 19);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = flash ? '#ffe9e9' : cls.color;
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy + 18);
  ctx.quadraticCurveTo(cx - 12, cy - 4, cx - 6, cy - 10);
  ctx.lineTo(cx + 6, cy - 10);
  ctx.quadraticCurveTo(cx + 12, cy - 4, cx + 11, cy + 18);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = unit.cls === 'wraith' ? '#dfeef4' : '#f2d5b8';
  ctx.beginPath(); ctx.arc(cx, cy - 17, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = cls.trim;
  ctx.beginPath(); ctx.arc(cx, cy - 20, 8.5, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillRect(cx - 8.5, cy - 21, 17, 3.5);
  drawGlyph(ctx, cls.glyph, cx, cy + 4, 9.5, flash ? '#b03a2e' : cls.trim);
  if (unit.guard > 0) {
    ctx.strokeStyle = 'rgba(150,200,255,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(cx, cy - 2, 23, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();
  }
  // HP bar with numbers: readable at screenshot size, green to red as it drains.
  const w = 40, ratio = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(16,20,14,0.78)';
  ctx.fillRect(cx - w / 2 - 1, cy - 36, w + 2, 9);
  ctx.fillStyle = ratio > 0.55 ? '#69c24a' : ratio > 0.28 ? '#e8b93e' : '#d84a3a';
  ctx.fillRect(cx - w / 2, cy - 35, w * ratio, 7);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${unit.hp}`, cx, cy - 28.5);
  if (unit.level > 1) {
    ctx.fillStyle = '#ffd678';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.fillText('Lv' + unit.level, cx + 24, cy - 27);
  }
  ctx.restore();
}

function drawOverlayTile(ctx, x, y, fill, stroke) {
  ctx.fillStyle = fill;
  ctx.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x * TILE + 1.5, y * TILE + 1.5, TILE - 3, TILE - 3);
  }
}

// view: { map, units, activeId, moveTiles:Set, strikeTiles:Set, path:[], cursor, hover,
//         targetId, floaters:[], particles:[], shake, time }
export function drawBoard(ctx, view) {
  const { map, units, time } = view;
  ctx.save();
  if (view.shake > 0) {
    ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, map, x, y, time);
  if (view.moveTiles) {
    for (const k of view.moveTiles) {
      const [x, y] = k.split(',').map(Number);
      drawOverlayTile(ctx, x, y, 'rgba(70,150,255,0.20)', 'rgba(140,195,255,0.55)');
    }
  }
  if (view.strikeTiles) {
    for (const t of view.strikeTiles) {
      drawOverlayTile(ctx, t.x, t.y, 'rgba(232,64,52,0.17)', 'rgba(255,130,110,0.65)');
    }
  }
  if (view.dangerTiles) {
    for (const t of view.dangerTiles) {
      ctx.fillStyle = 'rgba(255,140,40,0.20)';
      ctx.fillRect(t.x * TILE + 1, t.y * TILE + 1, TILE - 2, TILE - 2);
      ctx.strokeStyle = 'rgba(255,160,60,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(t.x * TILE + 4, t.y * TILE + TILE - 4);
      ctx.lineTo(t.x * TILE + TILE - 4, t.y * TILE + 4);
      ctx.stroke();
    }
  }
  if (view.path && view.path.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.setLineDash([2, 7]);
    ctx.beginPath();
    view.path.forEach((p, i) => {
      const cx = (p.x + 0.5) * TILE, cy = (p.y + 0.5) * TILE;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const last = view.path[view.path.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc((last.x + 0.5) * TILE, (last.y + 0.5) * TILE, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (view.cursor) {
    const { x, y } = view.cursor;
    ctx.strokeStyle = '#ffe27a';
    ctx.lineWidth = 3;
    const px = x * TILE, py = y * TILE, c = 13;
    ctx.beginPath();
    for (const [ox, oy, dx, dy] of [[0, 0, 1, 1], [TILE, 0, -1, 1], [0, TILE, 1, -1], [TILE, TILE, -1, -1]]) {
      ctx.moveTo(px + ox + dx * c, py + oy);
      ctx.lineTo(px + ox, py + oy);
      ctx.lineTo(px + ox, py + oy + dy * c);
    }
    ctx.stroke();
  }
  const sorted = [...units].sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    if (!unit.alive && (view.fades?.get(unit.id) ?? 0) <= 0) continue;
    drawUnit(ctx, unit, time, {
      active: unit.id === view.activeId,
      fade: view.fades?.get(unit.id),
    });
    if (unit.id === view.targetId) {
      const cx = (unit.px + 0.5) * TILE, cy = (unit.py + 0.5) * TILE - 4;
      ctx.strokeStyle = '#ff5347';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 27 + Math.sin(time / 160) * 2.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 36); ctx.lineTo(cx - 6, cy - 46); ctx.lineTo(cx + 6, cy - 46);
      ctx.closePath();
      ctx.fillStyle = '#ff5347'; ctx.fill();
    }
  }
  for (const p of view.particles || []) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of view.floaters || []) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.font = `900 ${f.size || 21}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20,16,10,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

export function terrainLabel(map, x, y) {
  const t = terrainAt(map, x, y);
  const bits = [t.name];
  if (t.def) bits.push(`+${t.def} DEF`);
  if (t.evade) bits.push(`${t.evade}% evade`);
  if (t.heal) bits.push(`heals ${t.heal}/round`);
  if (!t.pass) bits.push('impassable');
  if (t.banner) bits.push('seize & hold to win');
  return bits.join(' · ');
}

export { key };
