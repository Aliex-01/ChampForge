import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Dex } from '@pkmn/dex';
import * as champions from '@pkmn/mods/champions';
import { translateDesc } from './translateDesc.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '../public/data');

mkdirSync(outDir, { recursive: true });

const dex = Dex.mod('champions', champions);
dex.includeData();
dex.includeModData();

const NATURES = [
  'Adamant', 'Bold', 'Brave', 'Calm', 'Careful', 'Docile', 'Gentle',
  'Hasty', 'Impish', 'Jolly', 'Lax', 'Lonely', 'Mild', 'Modest',
  'Naive', 'Naughty', 'Quiet', 'Rash', 'Relaxed', 'Sassy', 'Timid',
];

function toSpriteSlug(name) {
  return name
    .toLowerCase()
    .replace(/-mega-([xy])$/i, '-mega$1');
}

const cosmeticIds = new Set();
for (const s of dex.species.all()) {
  for (const formeName of s.cosmeticFormes || []) {
    cosmeticIds.add(dex.species.get(formeName).id);
  }
}

function sameStats(a, b) {
  return Object.keys(a.baseStats).every((k) => a.baseStats[k] === b.baseStats[k]);
}

function sameTypes(a, b) {
  return a.types.length === b.types.length && a.types.every((t, i) => t === b.types[i]);
}

function isFunctionalForme(s) {
  if (!s.forme) return false;
  if (['Mega', 'Mega-X', 'Mega-Y', 'Mega-Z'].includes(s.forme) || /Mega/i.test(s.forme)) return true;
  if (/Alola|Hisui|Galar|Paldea|Totem|Gmax/.test(s.forme)) return true;
  if (['Shield', 'Blade', 'Attack', 'Defense', 'Speed', 'Bond'].includes(s.forme)) return true;
  return false;
}

// Roster legal de Reg M-D: números de Pokédex permitidos.
// Un Pokémon es legal si su nº (base) está aquí; eso incluye sus megas y formas
// regionales (comparten número). Regenerar scripts/allowed-nums.txt para actualizar.
const readNoBom = (p) => readFileSync(join(__dirname, p), 'utf8').replace(/^﻿/, '');

const allowedNums = new Set(
  readNoBom('allowed-nums.txt')
    .split(',')
    .map((n) => parseInt(n.trim(), 10))
    .filter((n) => !Number.isNaN(n))
);

// Especies, objetos y parches de balance introducidos en Reg M-D que @pkmn/mods
// v0.11.0 todavía no trae marcados como legales/actualizados. Se detecta
// automáticamente si @pkmn/mods ya publicó Reg M-D para ceder siempre paso a
// los datos oficiales del paquete en cuanto se actualice.
const dexHasRegMD =
  !dex.species.get('heatran').isNonstandard &&
  !dex.species.get('heatranmega').isNonstandard;
const dexHasRegMDItems =
  !dex.items.get('heatranite').isNonstandard &&
  !dex.items.get('choiceband').isNonstandard;
const dexHasRegMDMoves =
  dex.moves.get('rockslide').accuracy === 95 &&
  dex.moves.get('screech').accuracy === 100;

if (!dexHasRegMD || !dexHasRegMDItems || !dexHasRegMDMoves) {
  console.log('Reg M-D: aplicando fallbacks temporales hasta que @pkmn/mods publique el parche.');
}

const REG_MD_NUMS = new Set([
  326, 330, 335, 336, 352, 377, 378, 379, 380, 381,
  474, 485, 486, 615, 638, 639, 640, 658, 894, 895, 945, 973, 977, 978,
]);
const REG_MD_ITEMS = new Set([
  'choiceband', 'choicespecs', 'assaultvest', 'weaknesspolicy',
  'adrenalineorb', 'mirrorherb', 'toxicorb', 'flameorb',
  'heatranite', 'latiasite', 'latiosite', 'tatsugirinite',
]);
const REG_MD_ABILITY_OVERRIDES = {
  heatranmega: ['Water Compaction'],
  tatsugiricurlymega: ['Premium Grade'],
  tatsugiridroopymega: ['Premium Grade'],
  tatsugiristretchymega: ['Premium Grade'],
};
const REG_MD_ABILITY_DESC = {
  premiumgrade: {
    en: "On switch-in, this Pokémon's Special Attack is raised by 1 stage.",
    es: 'Sube el Ataque Especial en 1 nivel al entrar en combate.',
  },
  flashfire: {
    en: 'Fire immunity; grants a Fire Power-Up state (1.5× Fire attacks) that persists even after Mega Evolution.',
    es: 'Inmune a Fuego; al activarse otorga el estado Potenciación de Fuego (×1,5 a ataques de Fuego), que se mantiene incluso después de megaevolucionar.',
  },
  stalwart: {
    en: "This Pokémon's moves cannot be redirected and also ignore the target's Substitute.",
    es: 'Ignora los efectos de habilidades y movimientos que atraen ataques y, al usar sus movimientos, también ignora los sustitutos de los objetivos.',
  },
};
const REG_MD_MOVE_PATCHES = {
  screech: { accuracy: 100 },
  rockslide: { accuracy: 95, desc: '20% chance to make the foe(s) flinch.' },
  steelwing: { accuracy: 100 },
  metalsound: { accuracy: 100 },
  frostbreath: { accuracy: 100 },
};
const REG_MD_LEARNSET_ADDS = {
  psychup: [
    'alakazam', 'starmie', 'mrmime', 'mrmimegalar', 'mawile', 'altaria', 'castform',
    'absol', 'roserade', 'weavile', 'rotom', 'rotomheat', 'rotomwash', 'rotomfrost',
    'rotomfan', 'rotommow', 'liepard', 'musharna', 'audino', 'cofagrigus', 'slurpuff',
    'drampa', 'annihilape',
  ],
  slackoff: ['emboar'],
  roost: ['beedrill', 'hydreigon'],
  tailwind: ['emolga'],
  wonderroom: ['umbreon'],
  playrough: ['vaporeon', 'jolteon', 'flareon', 'espeon', 'umbreon', 'leafeon', 'glaceon'],
};

// Tier ("nota") de championslab.xyz por nº de Pokédex base. Megas y formas
// regionales heredan el tier de su especie base (comparten número).
const tierMap = JSON.parse(readNoBom('tiers.json'));

const speciesList = [];
const seen = new Set();

for (const s of dex.species.all()) {
  if (s.forme === 'Totem' || s.forme === 'Starter' || s.forme === 'Gmax' || s.forme === 'Ash') continue;
  if (s.isNonstandard && (dexHasRegMD || !REG_MD_NUMS.has(s.num))) continue;
  if (cosmeticIds.has(s.id)) continue;
  if (!allowedNums.has(s.num)) continue;

  if (s.forme && s.baseSpecies) {
    const base = dex.species.get(s.baseSpecies);
    if (base && sameStats(s, base) && sameTypes(s, base) && !isFunctionalForme(s)) continue;
  }

  if (seen.has(s.id)) continue;
  seen.add(s.id);

  const types = [...s.types];
  const abilities = (!dexHasRegMD && REG_MD_ABILITY_OVERRIDES[s.id]) || Object.values(s.abilities || {}).filter(Boolean);
  const baseStats = { ...s.baseStats };
  const isMega = !!(s.forme && (['Mega', 'Mega-X', 'Mega-Y', 'Mega-Z'].includes(s.forme) || /Mega/i.test(s.forme)));
  let baseSpeciesId;
  let baseAbilities;
  if (isMega && s.baseSpecies) {
    const base = dex.species.get(s.baseSpecies);
    if (base) {
      baseSpeciesId = base.id;
      baseAbilities = Object.values(base.abilities || {}).filter(Boolean);
    }
  }

  speciesList.push({
    id: s.id,
    name: s.name,
    num: s.num,
    types,
    baseStats,
    abilities,
    weightkg: s.weightkg,
    gender: s.gender ?? 'N',
    spriteSlug: toSpriteSlug(s.name),
    megaStone: s.requiredItem || undefined,
    isMega: isMega || undefined,
    baseSpeciesId,
    baseAbilities,
    tier: tierMap[s.id] ?? (baseSpeciesId ? tierMap[baseSpeciesId] : null) ?? tierMap[String(s.num)] ?? null,
  });
}

// Algunas megas referencian una forma base que no está en el formato (p. ej.
// Floette-Mega → "Floette", pero aquí solo existe Floette-Eternal). Reapuntamos
// la base a la forma presente con el mismo nº de Pokédex (arregla learnset, badge
// de mega y stats del detalle).
const presentIds = new Set(speciesList.map((s) => s.id));
for (const s of speciesList) {
  if (s.isMega && s.baseSpeciesId && !presentIds.has(s.baseSpeciesId)) {
    const base = speciesList.find((x) => x.num === s.num && !x.isMega);
    if (base) { s.baseSpeciesId = base.id; s.baseAbilities = base.abilities; }
  }
}

speciesList.sort((a, b) => a.num - b.num || a.name.localeCompare(b.name));

console.log(`Processing ${speciesList.length} species learnsets...`);

const learnsets = {};
const moveTypes = {};
const moveNames = {};
const moveData = {};
const items = new Set();
const allMoves = new Set();
const allAbilities = new Set();

for (const move of dex.moves.all()) {
  if (move.id && move.type) {
    moveTypes[move.id] = move.type;
    moveNames[move.id] = move.name;
    moveData[move.id] = {
      type: move.type,
      category: move.category,
      power: move.basePower || 0,
      accuracy: move.accuracy === true ? null : move.accuracy,
      pp: move.pp,
      desc: move.shortDesc || move.desc || '',
      ...(!dexHasRegMDMoves ? REG_MD_MOVE_PATCHES[move.id] : null),
    };
  }
}

for (const sp of speciesList) {
  for (const a of sp.abilities) allAbilities.add(a);
  try {
    const ls = await dex.learnsets.get(sp.id);
    if (!ls?.learnset) continue;
    const moves = Object.keys(ls.learnset).sort();
    learnsets[sp.id] = moves;
    for (const m of moves) allMoves.add(m);
  } catch {
    learnsets[sp.id] = [];
  }
}

// Nuevos movimientos por especie del parche Reg M-D (solo si @pkmn/mods aún no los trae).
if (!dexHasRegMD) {
  for (const [moveId, speciesIds] of Object.entries(REG_MD_LEARNSET_ADDS)) {
    for (const spId of speciesIds) {
      if (!learnsets[spId]) continue;
      if (!learnsets[spId].includes(moveId)) {
        learnsets[spId] = [...learnsets[spId], moveId].sort();
        allMoves.add(moveId);
      }
    }
  }
}

for (const sp of speciesList) {
  if (sp.isMega && sp.baseSpeciesId) {
    if (!learnsets[sp.id] || learnsets[sp.id].length === 0) {
      learnsets[sp.id] = [...(learnsets[sp.baseSpeciesId] ?? [])];
    } else if (!dexHasRegMD && learnsets[sp.baseSpeciesId]) {
      // Asegura que las Megas también hereden los movimientos añadidos en Reg M-D.
      const merged = new Set([...learnsets[sp.id], ...learnsets[sp.baseSpeciesId]]);
      learnsets[sp.id] = [...merged].sort();
    }
  }
}

const abilityDesc = {};
for (const ab of dex.abilities.all()) {
  if (allAbilities.has(ab.name)) {
    const d = ab.shortDesc || ab.desc || '';
    if (d) abilityDesc[ab.name.toLowerCase().replace(/[^a-z0-9]/g, '')] = d;
  }
}
for (const [k, v] of Object.entries(REG_MD_ABILITY_DESC)) {
  if (!dexHasRegMD || !abilityDesc[k]) abilityDesc[k] = v.en;
}

const itemDesc = {};
for (const item of dex.items.all()) {
  if (!item.isNonstandard || (!dexHasRegMDItems && REG_MD_ITEMS.has(item.id))) {
    items.add(item.name);
    const d = item.shortDesc || item.desc || '';
    if (d) itemDesc[item.name.toLowerCase().replace(/[^a-z0-9]/g, '')] = d;
  }
}

// Spritenums de Showdown para los iconos de objeto (incluye piedras nuevas de Z-A
// que no están en PokeAPI). Se renderizan desde itemicons-sheet.png.
const itemSprites = {};
try {
  const res = await fetch('https://play.pokemonshowdown.com/data/items.js');
  const txt = await res.text();
  const re = /(\w+):\{(?:[^{}]|\{[^{}]*\})*?spritenum:(\d+)/g;
  const all = {};
  let m;
  while ((m = re.exec(txt))) all[m[1]] = parseInt(m[2], 10);
  for (const name of items) {
    const id = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (all[id] != null) itemSprites[id] = all[id];
  }
  console.log(`Item spritenums: ${Object.keys(itemSprites).length}/${items.size}`);
} catch (e) {
  console.warn('No se pudieron obtener spritenums de items:', e.message);
}

const typeChart = {};
for (const type of dex.types.all()) {
  if (type.name === '???') continue;
  typeChart[type.name] = {
    damageTaken: { ...type.damageTaken },
  };
}

// --- Nombres oficiales en español (España) desde los CSV de PokeAPI ---
// Mapeamos por el nombre EN normalizado → nombre ES, así en runtime localizamos
// movimientos, habilidades, objetos y naturalezas sin tocar la lógica (que usa EN).
function splitCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === ',') { out.push(cur); cur = ''; }
    else if (c === '"') q = true;
    else cur += c;
  }
  out.push(cur);
  return out;
}

async function fetchCsvRows(file) {
  const res = await fetch(`https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/${file}`);
  if (!res.ok) throw new Error(`${file} → ${res.status}`);
  const txt = await res.text();
  const lines = txt.split(/\r?\n/).filter(Boolean);
  const header = splitCsvLine(lines[0]);
  return lines.slice(1).map((l) => {
    const f = splitCsvLine(l);
    const o = {};
    header.forEach((h, i) => (o[h] = f[i]));
    return o;
  });
}

// Parser CSV que soporta saltos de línea dentro de comillas (p. ej. flavor_text).
function parseCsvWithQuotes(txt) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) {
      if (c === '"' && txt[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') {
      q = true;
    } else if (c === ',') {
      row.push(cur); cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && txt[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      cur += c;
    }
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const header = rows[0] ?? [];
  return rows.slice(1).map((f) => {
    const o = {};
    header.forEach((h, i) => (o[h] = f[i] ?? ''));
    return o;
  });
}

async function fetchCsvRowsMultiline(file) {
  const res = await fetch(`https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/${file}`);
  if (!res.ok) throw new Error(`${file} → ${res.status}`);
  return parseCsvWithQuotes(await res.text());
}

const nrm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// Construye { [langId]: { normalize(nombreEN): nombreLocal } } y { id: nombreEN }
// de un *_names.csv en una sola lectura (9 = EN, 7 = ES, 8 = IT, 14 = ES-419).
const LANG_IDS = { es: '7', it: '8', 'es-419': '14' };

async function langMapsFrom(namesCsv, idField) {
  const rows = await fetchCsvRows(namesCsv);
  const en = {};
  const byLang = { es: {}, it: {}, 'es-419': {} };
  for (const r of rows) {
    const lid = r.local_language_id;
    if (lid === '9') en[r[idField]] = r.name;
    else if (lid === LANG_IDS.es) byLang.es[r[idField]] = r.name;
    else if (lid === LANG_IDS.it) byLang.it[r[idField]] = r.name;
    else if (lid === LANG_IDS['es-419']) byLang['es-419'][r[idField]] = r.name;
  }
  const out = { es: {}, it: {}, 'es-419': {} };
  for (const code of Object.keys(out)) {
    for (const id in byLang[code]) {
      if (en[id]) out[code][nrm(en[id])] = byLang[code][id];
    }
  }
  return { out, en };
}

// Construye { [lang]: { normalize(nombreEN): flavor_text } } tomando la versión más reciente.
async function langFlavorsFrom(flavorCsv, idField, enById) {
  const rows = await fetchCsvRowsMultiline(flavorCsv);
  const best = { es: {}, it: {}, 'es-419': {} };
  const idToCode = { [LANG_IDS.es]: 'es', [LANG_IDS.it]: 'it', [LANG_IDS['es-419']]: 'es-419' };
  for (const r of rows) {
    const code = idToCode[r.language_id];
    if (!code) continue;
    const id = r[idField];
    const enName = enById[id];
    if (!enName || !r.flavor_text) continue;
    const vg = parseInt(r.version_group_id, 10) || 0;
    const key = nrm(enName);
    if (!best[code][key] || vg >= best[code][key].vg) {
      best[code][key] = { vg, text: r.flavor_text.replace(/[\r\n\f]+/g, ' ').replace(/\s{2,}/g, ' ').trim() };
    }
  }
  const out = { es: {}, it: {}, 'es-419': {} };
  for (const code of Object.keys(out)) {
    for (const [k, v] of Object.entries(best[code])) out[code][k] = v.text;
  }
  return out;
}

// Nombres oficiales en español (juegos Esp.) de movimientos de Gen 9 que PokeAPI
// aún NO tiene traducidos. Clave = nombre EN normalizado. Si PokeAPI los añade,
// se sobrescriben con su valor. Corrige aquí cualquiera que veas mal.
const MOVE_ES_OVERRIDES = {
  aquacutter: 'Tajo Acuático', aquastep: 'Danza Acuática', armorcannon: 'Cañón Armadura',
  axekick: 'Patada Hacha', barbbarrage: 'Mil Púas Tóxicas', bitterblade: 'Espada Lamento',
  bittermalice: 'Rencor Reprimido', ceaselessedge: 'Tajo Metralla', chillingwater: 'Agua Fría',
  chillyreception: 'Fría acogida', comeuppance: 'Resarcimiento', direclaw: 'Garra Nociva',
  flowertrick: 'Truco Floral', gigatonhammer: 'Martillo Colosal', headlongrush: 'Arremetida',
  icespinner: 'Pirueta Helada', infernalparade: 'Marcha Espectral', jetpunch: 'Puño Jet',
  kowtowcleave: 'Genufendiente', lastrespects: 'Homenaje Póstumo', luminacrash: 'Fotocolisión',
  makeitrain: 'Fiebre Dorada', matchagotcha: 'Cañón Batidor', mortalspin: 'Giro Mortífero',
  mountaingale: 'Viento Carámbano', populationbomb: 'Proliferación', pounce: 'Brinco',
  psyshieldbash: 'Asalto Barrera', ragefist: 'Puño Furia', ragingbull: 'Furia taurina',
  ragingfury: 'Erupción de ira', saltcure: 'Salazón', shedtail: 'Autotomía',
  shelter: 'Retracción', snowscape: 'Paisaje nevado', spicyextract: 'Extracto picante',
  stoneaxe: 'Hachazo Pétreo', syrupbomb: 'Bomba Caramelo', tidyup: 'Limpieza general',
  torchsong: 'Canto ardiente', trailblaze: 'Abrecaminos', triplearrows: 'Triple flecha',
  twinbeam: 'Láser Doble', wavecrash: 'Envite Acuatico',
};

let esNames = { moves: {}, abilities: {}, items: {}, natures: {}, abilityDesc: {}, itemDesc: {} };
let itNames = { moves: {}, abilities: {}, items: {}, natures: {}, abilityDesc: {}, itemDesc: {} };
let es419Names = { moves: {}, abilities: {}, items: {}, natures: {}, abilityDesc: {}, itemDesc: {} };
try {
  const [mMaps, aMaps, iMaps, nMaps] = await Promise.all([
    langMapsFrom('move_names.csv', 'move_id'),
    langMapsFrom('ability_names.csv', 'ability_id'),
    langMapsFrom('item_names.csv', 'item_id'),
    langMapsFrom('nature_names.csv', 'nature_id'),
  ]);
  const [aFlavors, iFlavors] = await Promise.all([
    langFlavorsFrom('ability_flavor_text.csv', 'ability_id', aMaps.en),
    langFlavorsFrom('item_flavor_text.csv', 'item_id', iMaps.en),
  ]);
  // Filtramos a lo que usa el formato para no inflar el JSON.
  const pick = (full, names) => {
    const o = {};
    for (const n of names) { const k = nrm(n); if (full[k]) o[k] = full[k]; }
    return o;
  };
  const buildPack = (code) => ({
    moves: pick(mMaps.out[code], Object.values(moveNames)),
    abilities: pick(aMaps.out[code], [...allAbilities]),
    items: pick(iMaps.out[code], [...items]),
    natures: pick(nMaps.out[code], NATURES),
    abilityDesc: pick(aFlavors[code], [...allAbilities]),
    itemDesc: pick(iFlavors[code], [...items]),
  });
  esNames = buildPack('es');
  itNames = buildPack('it');
  es419Names = buildPack('es-419');

  // Rellena megapiedras nuevas sin descripción en PokeAPI a partir de shortDesc.
  for (const [k, desc] of Object.entries(itemDesc)) {
    const m = desc.match(/^If held by an? (.+?), this item allows it to Mega Evolve in battle\.$/i);
    if (!m) continue;
    if (!esNames.itemDesc[k]) esNames.itemDesc[k] = `Si lo lleva ${m[1]}, le permite megaevolucionar en combate.`;
    if (!itNames.itemDesc[k]) itNames.itemDesc[k] = `Se assegnato a ${m[1]}, gli permette di megaevolversi nella lotta.`;
  }
  console.log(`Nombres ES: ${Object.keys(esNames.moves).length} mov · ${Object.keys(esNames.abilities).length} hab · ${Object.keys(esNames.items).length} obj · ${Object.keys(esNames.natures).length} nat`);
  console.log(`Nombres ES-419: ${Object.keys(es419Names.moves).length} mov · ${Object.keys(es419Names.abilities).length} hab · ${Object.keys(es419Names.items).length} obj · ${Object.keys(es419Names.natures).length} nat`);
  console.log(`Nombres IT: ${Object.keys(itNames.moves).length} mov · ${Object.keys(itNames.abilities).length} hab · ${Object.keys(itNames.items).length} obj · ${Object.keys(itNames.natures).length} nat`);
  console.log(`Desc ES: ${Object.keys(esNames.abilityDesc).length}/${Object.keys(abilityDesc).length} hab · ${Object.keys(esNames.itemDesc).length}/${Object.keys(itemDesc).length} obj`);
} catch (e) {
  console.warn('No se pudieron obtener nombres de PokeAPI (se usará inglés):', e.message);
}

// Rellena los que PokeAPI no trae en español (movimientos nuevos de Gen 9).
let overridden = 0;
for (const [k, v] of Object.entries(MOVE_ES_OVERRIDES)) {
  if (!esNames.moves[k]) { esNames.moves[k] = v; overridden++; }
}
if (overridden) console.log(`Nombres ES (override manual): ${overridden} movimientos`);

// Traducción (por reglas) de las descripciones de efecto de cada movimiento.
esNames.moveDesc = {};
for (const [id, md] of Object.entries(moveData)) {
  if (md?.desc) esNames.moveDesc[id] = translateDesc(md.desc);
}
console.log(`Descripciones ES: ${Object.keys(esNames.moveDesc).length}`);

for (const [k, v] of Object.entries(REG_MD_ABILITY_DESC)) {
  if (!dexHasRegMD || !esNames.abilityDesc[k]) esNames.abilityDesc[k] = v.es;
}

const output = {
  generatedAt: new Date().toISOString(),
  format: 'gen9championsvgc2026regmd',
  species: speciesList,
  items: [...items].sort(),
  itemSprites,
  itemDesc,
  moves: [...allMoves].sort(),
  moveTypes,
  moveNames,
  moveData,
  abilities: [...allAbilities].sort(),
  abilityDesc,
  natures: NATURES,
  typeChart,
  es: esNames,
};

writeFileSync(join(outDir, 'champions.json'), JSON.stringify(output));
writeFileSync(join(outDir, 'learnsets.json'), JSON.stringify(learnsets));
writeFileSync(join(outDir, 'i18n-it.json'), JSON.stringify(itNames));
writeFileSync(join(outDir, 'i18n-es419.json'), JSON.stringify(es419Names));
console.log(`Wrote ${speciesList.length} species to public/data/champions.json, learnsets.json, i18n-it.json and i18n-es419.json`);

// --- Builds Meta: estadísticas de uso de Smogon (chaos JSON, sin CORS desde Node) ---
const STATS_RATING = '1760';
const STATS_FORMATS = [
  'gen9championsvgc2026regmd',
  'gen9championsvgc2026regmdbo3',
  'gen9championsvgc2026regmc',
  'gen9championsvgc2026regmcbo3',
  'gen9championsvgc2026regmb',
  'gen9championsvgc2026regmbbo3',
  'gen9championsvgc2026regmabo3',
  'gen9championsvgc2026regma',
];

async function fetchChaos() {
  const now = new Date();
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    for (const fmt of STATS_FORMATS) {
      try {
        const res = await fetch(`https://www.smogon.com/stats/${month}/chaos/${fmt}-${STATS_RATING}.json`);
        if (res.ok) return { data: (await res.json()).data, month, format: fmt };
      } catch { /* siguiente */ }
    }
  }
  return null;
}

try {
  const chaos = await fetchChaos();
  if (!chaos) {
    console.warn('No se encontraron stats de Smogon para Champions (builds.json no generado).');
  } else {
    const itemNameById = {};
    for (const it of dex.items.all()) itemNameById[it.id] = it.name;
    const abilityNameById = {};
    for (const ab of dex.abilities.all()) abilityNameById[ab.id] = ab.name;
    const idByName = new Map(
      speciesList.map((s) => [s.name.toLowerCase().replace(/[^a-z0-9]/g, ''), s.id])
    );

    const top = (obj, total, n, nameFn = (x) => x) =>
      Object.entries(obj || {})
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([name, v]) => ({ name: nameFn(name), pct: Math.round((v / total) * 1000) / 10 }));

    const pokemon = {};
    for (const [name, g] of Object.entries(chaos.data)) {
      const id = idByName.get(name.toLowerCase().replace(/[^a-z0-9]/g, ''));
      if (!id) continue; // no está en el roster Reg M-B
      const total = Object.values(g.Abilities || {}).reduce((a, b) => a + b, 0) || g['Raw count'] || 1;

      const natureTotals = {};
      for (const [k, v] of Object.entries(g.Spreads || {})) {
        const nat = k.split(':')[0];
        natureTotals[nat] = (natureTotals[nat] || 0) + v;
      }

      pokemon[id] = {
        name,
        usage: Math.round((g.usage ?? 0) * 1000) / 10,
        rawCount: g['Raw count'] ?? 0,
        abilities: top(g.Abilities, total, 6, (x) => abilityNameById[x] ?? x),
        items: top(g.Items, total, 10, (x) => (x ? itemNameById[x] ?? x : 'Sin objeto')),
        moves: top(g.Moves, total, 14, (x) => (x ? moveNames[x] ?? x : 'Sin movimiento')),
        teraTypes: top(g['Tera Types'], total, 6),
        teammates: top(g.Teammates, total, 10),
        natures: top(natureTotals, total, 6),
        spreads: Object.entries(g.Spreads || {})
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([k, v]) => {
            const [nature, evs] = k.split(':');
            return { nature, evs, pct: Math.round((v / total) * 1000) / 10 };
          }),
      };
    }

    const builds = {
      generatedAt: new Date().toISOString(),
      month: chaos.month,
      format: chaos.format,
      rating: STATS_RATING,
      pokemon,
    };
    writeFileSync(join(outDir, 'builds.json'), JSON.stringify(builds));
    console.log(`Wrote builds.json: ${Object.keys(pokemon).length} Pokémon (${chaos.format} · ${chaos.month})`);
  }
} catch (e) {
  console.warn('No se pudo generar builds.json:', e.message);
}
