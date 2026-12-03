import { getSpriteUrls, localizeName } from './championsData';
import { convertInvestment } from './stats';

const STAT_ORDER = [
  ['hp', 'HP'],
  ['atk', 'Atk'],
  ['def', 'Def'],
  ['spa', 'SpA'],
  ['spd', 'SpD'],
  ['spe', 'Spe'],
];

const BOOST_ORDER = [
  ['atk', 'Atk'],
  ['def', 'Def'],
  ['spa', 'SpA'],
  ['spd', 'SpD'],
  ['spe', 'Spe'],
];

const STATUS_LABELS = {
  brn: { es: 'Quemado', en: 'Burned' },
  par: { es: 'Paralizado', en: 'Paralyzed' },
  psn: { es: 'Envenenado', en: 'Poisoned' },
  tox: { es: 'Toxicado', en: 'Badly Poisoned' },
  slp: { es: 'Dormido', en: 'Asleep' },
  frz: { es: 'Congelado', en: 'Frozen' },
};

const STATUS_PNG_COLORS = {
  brn: { bg: 'rgba(249, 115, 22, 0.22)', fg: '#fdba74', border: 'rgba(249, 115, 22, 0.5)' },
  par: { bg: 'rgba(234, 179, 8, 0.22)', fg: '#fde047', border: 'rgba(234, 179, 8, 0.5)' },
  psn: { bg: 'rgba(168, 85, 247, 0.22)', fg: '#d8b4fe', border: 'rgba(168, 85, 247, 0.5)' },
  tox: { bg: 'rgba(217, 70, 239, 0.22)', fg: '#f0abfc', border: 'rgba(217, 70, 239, 0.5)' },
  slp: { bg: 'rgba(99, 102, 241, 0.22)', fg: '#a5b4fc', border: 'rgba(99, 102, 241, 0.5)' },
  frz: { bg: 'rgba(6, 182, 212, 0.22)', fg: '#67e8f9', border: 'rgba(6, 182, 212, 0.5)' },
};

export function formatSpCompact(evs, evMode = 'champions') {
  if (!evs || typeof evs !== 'object') return '';
  const sp = evMode === 'traditional' ? convertInvestment(evs, 'traditional', 'champions') : evs;
  const parts = STAT_ORDER
    .filter(([k]) => (sp[k] ?? 0) > 0)
    .map(([k, label]) => `${sp[k]} ${label}`);
  return parts.length ? parts.join(' / ') : '0 SP';
}

export function formatBoosts(boosts) {
  if (!boosts || typeof boosts !== 'object') return [];
  return BOOST_ORDER
    .map(([k, label]) => ({ stat: k, value: Number(boosts[k]) || 0, label }))
    .filter((b) => b.value !== 0)
    .map((b) => ({ ...b, text: `${b.value > 0 ? '+' : ''}${b.value} ${b.label}` }));
}

export function formatStatusLabel(status, lang = 'es') {
  if (!status) return '';
  const entry = STATUS_LABELS[status];
  if (!entry) return String(status).toUpperCase();
  return lang === 'en' ? entry.en : entry.es;
}

const WEATHER_LABELS = {
  Sun: { es: 'Sol', en: 'Sun' },
  Rain: { es: 'Lluvia', en: 'Rain' },
  Sand: { es: 'Arena', en: 'Sand' },
  Snow: { es: 'Nieve', en: 'Snow' },
};

const TERRAIN_LABELS = {
  Electric: { es: 'C. Eléctrico', en: 'Electric Terrain' },
  Grassy: { es: 'C. Hierba', en: 'Grassy Terrain' },
  Psychic: { es: 'C. Psíquico', en: 'Psychic Terrain' },
  Misty: { es: 'C. Niebla', en: 'Misty Terrain' },
};

function summarizeSideTags(side, lang = 'es') {
  if (!side) return [];
  const tags = [];
  if (side.helpingHand) tags.push(lang === 'en' ? 'Helping Hand' : 'Refuerzo');
  if (side.reflect) tags.push(lang === 'en' ? 'Reflect' : 'Reflejo');
  if (side.lightScreen) tags.push(lang === 'en' ? 'Light Screen' : 'Pant. Luz');
  if (side.auroraVeil) tags.push(lang === 'en' ? 'Aurora Veil' : 'Velo Aurora');
  if (side.friendGuard) tags.push(lang === 'en' ? 'Friend Guard' : 'Compiescolta');
  return tags;
}

/**
 * Extrae stat points, naturaleza, estado, subidas/bajadas y modificadores de lado ('your' | 'rival')
 * para un cálculo guardado (compatible con cálculos antiguos sin yourSp/yourNature).
 */
export function getCalcSideDetails(entry, side, { fallbackTeam = null, lang = 'es' } = {}) {
  const snap = entry?.snapshot;
  if (side === 'your') {
    const slotMon = fallbackTeam?.pokemon?.[entry?.attackerSlot];
    const sameSpecies = slotMon && slotMon.speciesId === entry?.yourSpeciesId ? slotMon : null;
    const rawEvs = snap?.yourSp ?? snap?.tempSp ?? sameSpecies?.evs ?? null;
    const evMode = snap?.yourSp || snap?.tempSp ? 'champions' : (sameSpecies?.evMode ?? 'champions');
    const nature = snap?.yourNature ?? snap?.tempNature ?? sameSpecies?.nature ?? '';
    return {
      spText: rawEvs ? formatSpCompact(rawEvs, evMode) : '',
      natureText: nature ? localizeName('natures', nature, lang) : '',
      statusCode: snap?.yourStatus || '',
      statusLabel: formatStatusLabel(snap?.yourStatus, lang),
      boosts: formatBoosts(snap?.yourBoosts),
      sideTags: summarizeSideTags(snap?.yourSide, lang),
    };
  }
  const rival = snap?.rival;
  return {
    spText: rival?.evs ? formatSpCompact(rival.evs, rival.evMode ?? 'champions') : '',
    natureText: rival?.nature ? localizeName('natures', rival.nature, lang) : '',
    statusCode: rival?.status || '',
    statusLabel: formatStatusLabel(rival?.status, lang),
    boosts: formatBoosts(rival?.boosts),
    sideTags: summarizeSideTags(snap?.rivalSide, lang),
  };
}

export function summarizeFieldConditions(snap, lang = 'es') {
  if (!snap?.field) return [];
  const f = snap.field;
  const tags = [];
  if (f.weather) tags.push(WEATHER_LABELS[f.weather]?.[lang] ?? f.weather);
  if (f.terrain) tags.push(TERRAIN_LABELS[f.terrain]?.[lang] ?? `${f.terrain} Terrain`);
  if (f.crit) tags.push(lang === 'en' ? 'Crit' : 'Crítico');
  if (f.singleTarget) tags.push(lang === 'en' ? 'Single target' : 'Obj. único');
  if (f.gravity) tags.push(lang === 'en' ? 'Gravity' : 'Gravedad');
  if (f.magicRoom) tags.push(lang === 'en' ? 'Magic Room' : 'Zona Mágica');
  if (f.wonderRoom) tags.push(lang === 'en' ? 'Wonder Room' : 'Zona Extraña');
  return tags;
}

function formatSideLineText(details) {
  const parts = [];
  if (details.natureText) parts.push(details.natureText);
  if (details.spText) parts.push(`${details.spText} SP`);
  if (details.statusLabel) parts.push(details.statusLabel);
  for (const b of details.boosts) parts.push(b.text);
  for (const t of details.sideTags ?? []) parts.push(t);
  return parts.join(' · ');
}

function moveLabel(moveId, data, lang) {
  if (!moveId) return '—';
  return localizeName('moves', data.moveNames?.[moveId] ?? moveId, lang);
}

/** Genera un resumen en texto plano / Markdown de todos los cálculos guardados. */
export function formatCalcSheetText({ teamName, team = null, calcs, data, lang = 'es' }) {
  const header = `=== ${teamName || 'Equipo'} — ${lang === 'en' ? 'Saved Calcs' : 'Cálculos guardados'} (VGC Reg M-D) ===`;
  const blocks = calcs.map((c, idx) => {
    const conds = summarizeFieldConditions(c.snapshot, lang);
    const yourInfo = formatSideLineText(getCalcSideDetails(c, 'your', { fallbackTeam: team, lang }));
    const rivalInfo = formatSideLineText(getCalcSideDetails(c, 'rival', { fallbackTeam: team, lang }));
    const lines = [
      `${idx + 1}. ${c.yourSpeciesName} vs ${c.rivalSpeciesName}${conds.length ? ` [${conds.join(' · ')}]` : ''}`,
    ];
    if (yourInfo) lines.push(`   ${c.yourSpeciesName}: ${yourInfo}`);
    if (rivalInfo) lines.push(`   ${c.rivalSpeciesName}: ${rivalInfo}`);
    if (c.yourBest) {
      lines.push(
        `   → ${moveLabel(c.yourBest.moveId, data, lang)}: ${c.yourBest.pctMin}–${c.yourBest.pctMax}% (${c.yourBest.koChance})`
      );
    }
    if (c.rivalBest) {
      lines.push(
        `   ← ${moveLabel(c.rivalBest.moveId, data, lang)}: ${c.rivalBest.pctMin}–${c.rivalBest.pctMax}% (${c.rivalBest.koChance})`
      );
    }
    return lines.join('\n');
  });
  return `${header}\n\n${blocks.join('\n\n')}`;
}

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function loadSprite(speciesId) {
  for (const url of getSpriteUrls(speciesId)) {
    const img = await loadImage(url);
    if (img) return img;
  }
  return null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

function wrapLines(ctx, text, maxW, maxLines = 2) {
  if (ctx.measureText(text).width <= maxW) return [text];
  const tokens = text.split(' / ');
  const lines = [];
  let current = '';
  for (const tok of tokens) {
    const candidate = current ? `${current} / ${tok}` : tok;
    if (ctx.measureText(candidate).width <= maxW || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = tok;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    const restIdx = tokens.indexOf(current);
    const remaining = restIdx >= 0 && lines.length === maxLines - 1
      ? tokens.slice(restIdx).join(' / ')
      : current;
    lines.push(fitText(ctx, remaining, maxW));
  }
  return lines.slice(0, maxLines);
}

function pctHex(pct) {
  if (pct >= 100) return '#60a5fa';
  if (pct >= 50) return '#4ade80';
  if (pct >= 33.4) return '#facc15';
  if (pct >= 25) return '#fb923c';
  return '#f87171';
}

function koPillStyle(pct) {
  if (pct >= 100) return { bg: 'rgba(96, 165, 250, 0.18)', fg: '#93c5fd', border: 'rgba(96, 165, 250, 0.4)' };
  if (pct >= 50) return { bg: 'rgba(74, 222, 128, 0.16)', fg: '#86efac', border: 'rgba(74, 222, 128, 0.36)' };
  if (pct >= 33.4) return { bg: 'rgba(250, 204, 21, 0.16)', fg: '#fde047', border: 'rgba(250, 204, 21, 0.36)' };
  return { bg: 'rgba(248, 113, 113, 0.15)', fg: '#fca5a5', border: 'rgba(248, 113, 113, 0.36)' };
}

function drawPill(ctx, text, x, y, { bg, fg, border }, font = '600 10px ui-monospace, SFMono-Regular, monospace') {
  ctx.font = font;
  const padX = 6;
  const h = 17;
  const w = ctx.measureText(text).width + padX * 2;
  roundRect(ctx, x, y, w, h, 4);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.fillText(text, x + padX, y + 12);
  return w;
}

function measurePillWidth(ctx, text, font) {
  ctx.font = font;
  return ctx.measureText(text).width + 12;
}

function layoutWrappedItems(ctx, items, maxW, { gapX = 5, rowH = 22 } = {}) {
  const placed = [];
  let x = 0;
  let row = 0;
  for (const item of items) {
    const w = item.plain
      ? (() => { ctx.font = item.font; return ctx.measureText(item.text).width; })()
      : measurePillWidth(ctx, item.text, item.font);
    if (x > 0 && x + w > maxW) {
      x = 0;
      row += 1;
    }
    placed.push({ ...item, x, y: row * rowH, w });
    x += w + (item.plain ? 7 : gapX);
  }
  const rows = placed.length ? row + 1 : 0;
  return { placed, rows, height: rows ? (rows - 1) * rowH + 17 : 0 };
}

function buildSidePillItems(details, natColor) {
  const items = [];
  if (details.natureText) {
    items.push({
      plain: true,
      text: details.natureText,
      color: natColor,
      font: '600 11.5px Inter, "Segoe UI", system-ui, sans-serif',
    });
  }
  if (details.statusLabel) {
    const colStyle = STATUS_PNG_COLORS[details.statusCode] ?? {
      bg: 'rgba(100, 116, 139, 0.25)',
      fg: '#e2e8f0',
      border: 'rgba(148, 163, 184, 0.4)',
    };
    items.push({
      text: details.statusLabel,
      style: colStyle,
      font: '600 10px Inter, "Segoe UI", system-ui, sans-serif',
    });
  }
  for (const b of details.boosts) {
    const style = b.value > 0
      ? { bg: 'rgba(16, 185, 129, 0.18)', fg: '#6ee7b7', border: 'rgba(16, 185, 129, 0.45)' }
      : { bg: 'rgba(244, 63, 94, 0.18)', fg: '#fda4af', border: 'rgba(244, 63, 94, 0.45)' };
    items.push({
      text: b.text,
      style,
      font: '600 10px ui-monospace, SFMono-Regular, monospace',
    });
  }
  for (const tag of details.sideTags ?? []) {
    items.push({
      text: tag,
      style: {
        bg: 'rgba(51, 65, 85, 0.7)',
        fg: '#cbd5e1',
        border: 'rgba(100, 116, 139, 0.45)',
      },
      font: '600 10px Inter, "Segoe UI", system-ui, sans-serif',
    });
  }
  return items;
}

/** Genera y descarga una imagen PNG en alta resolución con diseño Fichas Gemelas. */
export async function exportCalcSheetPng({ teamName, team = null, calcs, data, lang = 'es' }) {
  if (!calcs.length) return false;

  const cols = calcs.length === 1 ? 1 : 2;
  const rows = Math.ceil(calcs.length / cols);
  const padX = 36;
  const gap = 18;
  const startY = 92;
  const W = cols === 1 ? 660 : 1280;
  const cardW = (W - padX * 2 - gap * (cols - 1)) / cols;
  const innerW = cardW - 28;
  const boxGap = 10;
  const boxW = (innerW - boxGap) / 2;
  const boxContentW = boxW - 22;
  const footH = 60;
  const DPR = 2;

  // Medir layout dinámico de cada tarjeta para que ningún modificador se corte.
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return false;

  const cardLayouts = calcs.map((c) => {
    const yourDetails = getCalcSideDetails(c, 'your', { fallbackTeam: team, lang });
    const rivalDetails = getCalcSideDetails(c, 'rival', { fallbackTeam: team, lang });
    const conds = summarizeFieldConditions(c.snapshot, lang);

    const yourPills = layoutWrappedItems(mctx, buildSidePillItems(yourDetails, '#fda4af'), boxContentW);
    const rivalPills = layoutWrappedItems(mctx, buildSidePillItems(rivalDetails, '#7dd3fc'), boxContentW);

    mctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
    const yourSpLines = yourDetails.spText ? wrapLines(mctx, yourDetails.spText, boxContentW, 2) : [];
    const rivalSpLines = rivalDetails.spText ? wrapLines(mctx, rivalDetails.spText, boxContentW, 2) : [];

    const calcBoxH = (pills, spLines) => {
      const pillsH = pills.rows ? pills.height + 10 : 0;
      const spH = spLines.length ? spLines.length * 15 : 0;
      return Math.max(96, 44 + pillsH + spH + 12);
    };
    const boxH = Math.max(calcBoxH(yourPills, yourSpLines), calcBoxH(rivalPills, rivalSpLines));

    const fieldItems = conds.map((tag) => ({
      text: tag,
      style: {
        bg: 'rgba(51, 65, 85, 0.65)',
        fg: '#e2e8f0',
        border: 'rgba(100, 116, 139, 0.45)',
      },
      font: '600 10px Inter, "Segoe UI", system-ui, sans-serif',
    }));
    const fieldLayout = layoutWrappedItems(mctx, fieldItems, innerW, { gapX: 6, rowH: 22 });
    const fieldGap = fieldLayout.rows ? fieldLayout.height + 10 : 0;
    const cardH = 14 + boxH + fieldGap + 10 + footH + 14;

    return { yourDetails, rivalDetails, yourPills, rivalPills, yourSpLines, rivalSpLines, fieldLayout, boxH, cardH };
  });

  const rowHeights = Array.from({ length: rows }, (_, r) => {
    const rowCards = cardLayouts.slice(r * cols, r * cols + cols);
    return Math.max(...rowCards.map((m) => m.cardH));
  });
  const rowOffsets = [];
  let accY = startY;
  for (const rh of rowHeights) {
    rowOffsets.push(accY);
    accY += rh + gap;
  }
  const H = accY - gap + 44;

  const canvas = document.createElement('canvas');
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.scale(DPR, DPR);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#121526');
  bg.addColorStop(1, '#1a1a2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Cabecera
  ctx.fillStyle = '#e94560';
  roundRect(ctx, padX, 26, 6, 40, 3);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    fitText(ctx, `${teamName || 'Equipo'} — ${lang === 'en' ? 'Calc Sheet' : 'Hoja de Cálculos'}`, W - padX * 2 - 20),
    padX + 18,
    51
  );
  ctx.fillStyle = '#9ca3af';
  ctx.font = '500 12px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`Pokémon Champions Team Lab · VGC Reg M-D · ${calcs.length} ${lang === 'en' ? 'calcs' : 'cálculos'}`, padX + 18, 70);

  // Precargar sprites únicos
  const uniqueIds = [...new Set(calcs.flatMap((c) => [c.yourSpeciesId, c.rivalSpeciesId]).filter(Boolean))];
  const spriteEntries = await Promise.all(uniqueIds.map(async (id) => [id, await loadSprite(id)]));
  const spriteMap = new Map(spriteEntries);

  calcs.forEach((c, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (cardW + gap);
    const y = rowOffsets[row];
    const cardH = rowHeights[row];
    const layout = cardLayouts[i];

    // Card shell
    roundRect(ctx, x, y, cardW, cardH, 14);
    ctx.fillStyle = '#151e36';
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 76, 130, 0.55)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const innerX = x + 14;
    const boxY = y + 14;
    const fieldBlockH = layout.fieldLayout.rows ? layout.fieldLayout.height + 10 : 0;
    const boxH = cardH - 14 - fieldBlockH - 10 - footH - 14;

    const drawTwinBox = (bx, speciesId, speciesName, accent, pillsLayout, spLines) => {
      roundRect(ctx, bx, boxY, boxW, boxH, 10);
      ctx.fillStyle = '#0e1528';
      ctx.fill();
      ctx.strokeStyle = 'rgba(45, 76, 130, 0.42)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Top colored accent bar
      roundRect(ctx, bx + 1, boxY, boxW - 2, 3, 1.5);
      ctx.fillStyle = accent;
      ctx.fill();

      // Sprite + Species Name
      const img = spriteMap.get(speciesId);
      if (img) {
        const size = 32;
        const sc = Math.min(size / img.width, size / img.height);
        const sw = img.width * sc;
        const sh = img.height * sc;
        ctx.drawImage(img, bx + 10 + (size - sw) / 2, boxY + 9 + (size - sh) / 2, sw, sh);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13.5px Inter, "Segoe UI", system-ui, sans-serif';
      ctx.fillText(fitText(ctx, speciesName, boxW - 56), bx + 48, boxY + 30);

      // Wrapped Nature + Status + Boosts + Side-specific tags
      const pillsStartY = boxY + 44;
      for (const item of pillsLayout.placed) {
        if (item.plain) {
          ctx.fillStyle = item.color;
          ctx.font = item.font;
          ctx.fillText(item.text, bx + 11 + item.x, pillsStartY + item.y + 13);
        } else {
          drawPill(ctx, item.text, bx + 11 + item.x, pillsStartY + item.y, item.style, item.font);
        }
      }

      // Stat Points below wrapped pills
      if (spLines.length) {
        const spStartY = pillsStartY + (pillsLayout.rows ? pillsLayout.height + 19 : 13);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
        spLines.forEach((line, lIdx) => {
          ctx.fillText(line, bx + 11, spStartY + lIdx * 15);
        });
      }
    };

    drawTwinBox(innerX, c.yourSpeciesId, c.yourSpeciesName, '#e94560', layout.yourPills, layout.yourSpLines);
    drawTwinBox(innerX + boxW + boxGap, c.rivalSpeciesId, c.rivalSpeciesName, '#38bdf8', layout.rivalPills, layout.rivalSpLines);

    // Global field conditions strip (multi-line wrapped if needed)
    if (layout.fieldLayout.rows) {
      const fy = boxY + boxH + 10;
      for (const item of layout.fieldLayout.placed) {
        drawPill(ctx, item.text, innerX + item.x, fy + item.y, item.style, item.font);
      }
    }

    // Unified dark footer for damage results
    const footY = y + cardH - footH - 14;
    roundRect(ctx, innerX, footY, innerW, footH, 9);
    ctx.fillStyle = 'rgba(10, 15, 29, 0.72)';
    ctx.fill();

    const drawCalcLine = (arrow, arrowColor, best, ly) => {
      if (!best) return;
      ctx.fillStyle = arrowColor;
      ctx.font = '700 13.5px Inter, "Segoe UI", system-ui, sans-serif';
      ctx.fillText(arrow, innerX + 12, ly);

      const mv = moveLabel(best.moveId, data, lang);
      const pctText = `${best.pctMin}–${best.pctMax}%`;
      const koText = best.koChance || '';

      let rightEdge = innerX + innerW - 12;
      if (koText) {
        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        const pillW = ctx.measureText(koText).width + 12;
        rightEdge -= pillW;
        drawPill(ctx, koText, rightEdge, ly - 12, koPillStyle(best.pctMax), '700 10px ui-monospace, SFMono-Regular, monospace');
        rightEdge -= 8;
      }

      ctx.font = '700 12.5px ui-monospace, SFMono-Regular, monospace';
      const pctW = ctx.measureText(pctText).width;
      rightEdge -= pctW;
      ctx.fillStyle = pctHex(best.pctMax);
      ctx.fillText(pctText, rightEdge, ly);

      ctx.fillStyle = '#e5e7eb';
      ctx.font = '500 12.5px Inter, "Segoe UI", system-ui, sans-serif';
      const moveMaxW = Math.max(80, rightEdge - (innerX + 30) - 10);
      ctx.fillText(fitText(ctx, mv, moveMaxW), innerX + 30, ly);
    };

    drawCalcLine('→', '#e94560', c.yourBest, footY + 23);
    drawCalcLine('←', '#38bdf8', c.rivalBest, footY + 47);
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '500 11px Inter, "Segoe UI", system-ui, sans-serif';
  ctx.fillText('champions-team-lab.pages.dev', padX, H - 14);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (teamName || 'equipo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'equipo';
  a.href = url;
  a.download = `${slug}-calcs.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderTwinBoxHtml({ spriteUrl, name, details, cls }) {
  const pills = [];
  if (details.statusLabel) pills.push(`<span class="pill st">${escHtml(details.statusLabel)}</span>`);
  for (const b of details.boosts) {
    pills.push(`<span class="pill ${b.value > 0 ? 'up' : 'dn'}">${escHtml(b.text)}</span>`);
  }
  for (const tag of details.sideTags ?? []) {
    pills.push(`<span class="pill fld">${escHtml(tag)}</span>`);
  }
  return `
    <div class="box ${cls}">
      <div class="box-head">
        <img src="${escHtml(spriteUrl)}" alt="" />
        <div class="box-name">${escHtml(name)}</div>
      </div>
      <div class="box-sub">
        ${details.natureText ? `<span class="nat">${escHtml(details.natureText)}</span>` : ''}
        ${pills.join('')}
      </div>
      ${details.spText ? `<div class="sp">${escHtml(details.spText)}</div>` : ''}
    </div>`;
}

/** Abre una vista limpia lista para imprimir o guardar como PDF (diseño Fichas Gemelas). */
export function printCalcSheetPdf({ teamName, team = null, calcs, data, lang = 'es' }) {
  if (!calcs.length) return false;
  const win = window.open('', '_blank', 'width=960,height=720');
  if (!win) return false;

  const cardsHtml = calcs.map((c) => {
    const conds = summarizeFieldConditions(c.snapshot, lang);
    const yourDetails = getCalcSideDetails(c, 'your', { fallbackTeam: team, lang });
    const rivalDetails = getCalcSideDetails(c, 'rival', { fallbackTeam: team, lang });
    const ySpr = getSpriteUrls(c.yourSpeciesId)[0] ?? '';
    const rSpr = getSpriteUrls(c.rivalSpeciesId)[0] ?? '';
    const yLine = c.yourBest
      ? `<div class="line"><span><span class="arr-y">→</span> <b>${escHtml(moveLabel(c.yourBest.moveId, data, lang))}</b></span><span><span class="pct">${c.yourBest.pctMin}–${c.yourBest.pctMax}%</span> ${c.yourBest.koChance ? `<span class="ko">${escHtml(c.yourBest.koChance)}</span>` : ''}</span></div>`
      : '';
    const rLine = c.rivalBest
      ? `<div class="line"><span><span class="arr-r">←</span> <b>${escHtml(moveLabel(c.rivalBest.moveId, data, lang))}</b></span><span><span class="pct">${c.rivalBest.pctMin}–${c.rivalBest.pctMax}%</span> ${c.rivalBest.koChance ? `<span class="ko">${escHtml(c.rivalBest.koChance)}</span>` : ''}</span></div>`
      : '';
    const fieldBar = conds.length
      ? `<div class="field-bar">${conds.map((t) => `<span class="pill fld">${escHtml(t)}</span>`).join('')}</div>`
      : '';
    return `
      <div class="card">
        <div class="pair">
          ${renderTwinBoxHtml({ spriteUrl: ySpr, name: c.yourSpeciesName, details: yourDetails, cls: 'mine' })}
          ${renderTwinBoxHtml({ spriteUrl: rSpr, name: c.rivalSpeciesName, details: rivalDetails, cls: 'rival' })}
        </div>
        ${fieldBar}
        <div class="lines">${yLine}${rLine}</div>
      </div>`;
  }).join('');

  win.document.write(`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<title>${escHtml(teamName || 'Equipo')} — Calc Sheet</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Inter, "Segoe UI", system-ui, sans-serif; margin: 24px; color: #111827; background: #fff; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .sub { font-size: 12px; color: #6b7280; margin-bottom: 16px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .card { border: 1px solid #d1d5db; border-radius: 12px; padding: 10px; break-inside: avoid; display: flex; flex-direction: column; gap: 8px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 7px 9px; }
  .box.mine { border-top: 3px solid #e11d48; }
  .box.rival { border-top: 3px solid #0284c7; }
  .box-head { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
  .box-head img { width: 28px; height: 28px; object-fit: contain; flex-shrink: 0; }
  .box-name { font-weight: 700; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .box-sub { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-bottom: 3px; }
  .box.mine .nat { font-weight: 600; font-size: 11px; color: #be123c; }
  .box.rival .nat { font-weight: 600; font-size: 11px; color: #0369a1; }
  .sp { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 10px; color: #4b5563; line-height: 1.35; }
  .pill { font-size: 9.5px; font-weight: 600; padding: 0 5px; border-radius: 3px; }
  .pill.st { background: #ffedd5; color: #c2410c; }
  .pill.up { background: #d1fae5; color: #047857; font-family: ui-monospace, SFMono-Regular, monospace; }
  .pill.dn { background: #ffe4e6; color: #be123c; font-family: ui-monospace, SFMono-Regular, monospace; }
  .pill.fld { background: #e5e7eb; color: #374151; }
  .field-bar { display: flex; flex-wrap: wrap; gap: 4px; }
  .lines { background: #f3f4f6; border-radius: 8px; padding: 7px 10px; display: flex; flex-direction: column; gap: 4px; }
  .line { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; }
  .arr-y { color: #e11d48; font-weight: 700; }
  .arr-r { color: #0284c7; font-weight: 700; }
  .pct { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 700; }
  .ko { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 10px; font-weight: 700; background: #e5e7eb; color: #374151; padding: 1px 5px; border-radius: 4px; margin-left: 4px; }
  @media print { body { margin: 10mm; } }
</style>
</head>
<body>
  <h1>${escHtml(teamName || 'Equipo')} — ${lang === 'en' ? 'Calc Sheet' : 'Hoja de Cálculos'}</h1>
  <div class="sub">Pokémon Champions Team Lab · VGC Reg M-D · ${calcs.length} ${lang === 'en' ? 'calcs' : 'cálculos'}</div>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = () => { setTimeout(() => window.print(), 250); };</script>
</body>
</html>`);
  win.document.close();
  return true;
}
