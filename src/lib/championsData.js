import { useEffect, useState } from 'react';

let cache = null;
let speciesMap = null;
let speciesByNameMap = null;
let megaByStoneMap = null;
let megaStonesByBaseMap = null;
let learnsetsCache = null;
let learnsetsPromise = null;
const langPacks = {};
const langPackPromises = {};

const LANG_PACK_URLS = {
  it: '/data/i18n-it.json',
  'es-419': '/data/i18n-es419.json',
};

/** Carga bajo demanda el pack de nombres oficiales (IT o ES-419) y lo cachea. */
export function loadLangPack(lang) {
  const url = LANG_PACK_URLS[lang];
  if (!url) return Promise.resolve(null);
  if (langPacks[lang]) return Promise.resolve(langPacks[lang]);
  if (!langPackPromises[lang]) {
    langPackPromises[lang] = fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((pack) => {
        if (pack) langPacks[lang] = pack;
        return pack;
      })
      .catch(() => null);
  }
  return langPackPromises[lang];
}

const normName = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export async function loadChampionsData() {
  if (cache) return cache;
  const res = await fetch('/data/champions.json');
  if (!res.ok) throw new Error('No se pudo cargar la base de datos de Champions');
  cache = await res.json();
  if (cache.learnsets) learnsetsCache = cache.learnsets;

  speciesMap = new Map();
  speciesByNameMap = new Map();
  megaByStoneMap = new Map();
  megaStonesByBaseMap = new Map();

  for (const s of cache.species) {
    speciesMap.set(s.id, s);
    speciesByNameMap.set(normName(s.name), s);
    speciesByNameMap.set(s.id, s);
    if (s.isMega && s.megaStone) {
      megaByStoneMap.set(normName(s.megaStone), s);
      if (s.baseSpeciesId) {
        const list = megaStonesByBaseMap.get(s.baseSpeciesId) ?? [];
        list.push(s.megaStone);
        megaStonesByBaseMap.set(s.baseSpeciesId, list);
      }
    }
  }
  return cache;
}

/** Carga bajo demanda /data/learnsets.json (cacheado en memoria). */
export function loadLearnsets() {
  if (learnsetsCache) return Promise.resolve(learnsetsCache);
  if (!learnsetsPromise) {
    learnsetsPromise = fetch('/data/learnsets.json')
      .then((res) => (res.ok ? res.json() : {}))
      .then((ls) => {
        learnsetsCache = ls;
        if (cache) cache.learnsets = ls;
        return ls;
      })
      .catch(() => ({}));
  }
  return learnsetsPromise;
}

/** Hook que asegura la carga de learnsets y re-renderiza cuando llegan. */
export function useLearnsets() {
  const [ls, setLs] = useState(() => learnsetsCache);
  useEffect(() => {
    if (learnsetsCache) return;
    let active = true;
    loadLearnsets().then((loaded) => {
      if (active) setLs(loaded);
    });
    return () => { active = false; };
  }, []);
  return ls;
}

export function getSpecies(id) {
  return speciesMap?.get(id);
}

export function getCachedChampionsData() {
  return cache;
}

/**
 * Devuelve el nombre localizado de un movimiento/habilidad/objeto/naturaleza.
 * Soporta ES (España), ES-419 (Latino, con fallback a ES), IT (Italiano) y EN.
 */
export function localizeName(
  kind,
  enName,
  lang,
) {
  if (!enName) return enName ?? '';
  if (lang === 'en') return enName;
  const k = normName(enName);
  if (lang === 'es-419') {
    return langPacks['es-419']?.[kind]?.[k] ?? cache?.es?.[kind]?.[k] ?? enName;
  }
  if (lang === 'it') {
    return langPacks.it?.[kind]?.[k] ?? enName;
  }
  return cache?.es?.[kind]?.[k] ?? enName;
}

/** Descripción de efecto del movimiento en el idioma dado (id = id de movimiento). */
export function localizeMoveDesc(moveId, enDesc, lang) {
  if (!enDesc) return enDesc ?? '';
  if (lang === 'es' || lang === 'es-419') return cache?.es?.moveDesc?.[moveId] ?? enDesc;
  return enDesc;
}

/** Descripción de una habilidad en el idioma dado. */
export function localizeAbilityDesc(abilityName, lang) {
  if (!abilityName) return '';
  const k = normName(abilityName);
  const en = cache?.abilityDesc?.[k] ?? '';
  if (lang === 'en') return en;
  if (lang === 'es-419') return langPacks['es-419']?.abilityDesc?.[k] ?? cache?.es?.abilityDesc?.[k] ?? en;
  if (lang === 'it') return langPacks.it?.abilityDesc?.[k] ?? en;
  return cache?.es?.abilityDesc?.[k] ?? en;
}

/** Descripción de un objeto en el idioma dado. */
export function localizeItemDesc(itemName, lang) {
  if (!itemName) return '';
  const k = normName(itemName);
  const en = cache?.itemDesc?.[k] ?? '';
  if (lang === 'en') return en;
  if (lang === 'es-419') return langPacks['es-419']?.itemDesc?.[k] ?? cache?.es?.itemDesc?.[k] ?? en;
  if (lang === 'it') return langPacks.it?.itemDesc?.[k] ?? en;
  return cache?.es?.itemDesc?.[k] ?? en;
}

/** Busca la especie mega cuya megapiedra coincide con `stone` (O(1) vía Map). */
export function getMegaByStone(stone) {
  if (!megaByStoneMap || !stone) return undefined;
  return megaByStoneMap.get(normName(stone));
}

// Alias de nombres usados en Showdown / VGCPastes que difieren del nombre canónico en Champions.
const SPECIES_NAME_ALIASES = {
  floetteeternalmega: 'floettemega',
  tatsugirimega: 'tatsugiricurlymega',
  meowsticmega: 'meowsticmmega',
  meowsticf: 'meowstic',
  meowsticm: 'meowstic',
};

export function getSpeciesByName(name) {
  if (!speciesByNameMap || !name) return undefined;
  const trimmed = name.trim();
  if (!trimmed || trimmed === '-') return undefined;

  const direct = speciesByNameMap.get(normName(trimmed))
    ?? speciesByNameMap.get(trimmed.toLowerCase().replace(/[^a-z0-9-]/g, ''));
  if (direct) return direct;

  const aliasId = SPECIES_NAME_ALIASES[normName(trimmed)];
  if (aliasId) return speciesMap?.get(aliasId);

  // Formas cosméticas con Mega (ej. "Foo-Bar-Mega" → "Foo-Mega").
  if (/-mega$/i.test(trimmed)) {
    const base = trimmed.slice(0, -5);
    const cut = base.indexOf('-');
    if (cut > 0) {
      const megaSp = speciesByNameMap.get(normName(`${base.slice(0, cut)}-Mega`));
      if (megaSp) return megaSp;
    }
  }

  // Fallback para formas cosméticas (ej. Maushold-Four, Sinistcha-Masterpiece, Vivillon-Fancy, Tatsugiri-Stretchy).
  let cur = trimmed;
  while (cur.includes('-')) {
    cur = cur.slice(0, cur.lastIndexOf('-'));
    const sp = speciesByNameMap.get(normName(cur));
    if (sp) return sp;
  }
  return undefined;
}

export function searchSpecies(query, data, limit = 30) {
  const q = query.toLowerCase().trim();
  if (!q) return data.species.slice(0, limit);
  return data.species
    .filter((s) => s.name.toLowerCase().includes(q) || s.id.includes(q.replace(/\s/g, '')))
    .slice(0, limit);
}

export function getLearnset(speciesId, data) {
  const ls = learnsetsCache ?? data?.learnsets;
  if (!ls) return [];
  const own = ls[speciesId];
  if (own?.length) return own;
  const sp = speciesMap?.get(speciesId);
  if (sp?.baseSpeciesId) return ls[sp.baseSpeciesId] ?? [];
  return [];
}

export function getSpriteUrls(speciesId) {
  const sp = speciesMap?.get(speciesId);
  const slug = sp?.spriteSlug ?? speciesId;
  const id = sp?.id ?? speciesId;
  const urls = [
    `https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`,
    `https://play.pokemonshowdown.com/sprites/dex/${slug}.png`,
    `https://play.pokemonshowdown.com/sprites/gen5/${id}.png`,
  ];
  // Fallback para megas/formas sin sprite propio: usa el de la especie base
  // (así nunca queda un hueco en blanco aunque falte el sprite de la mega).
  const base = sp?.baseSpeciesId ? speciesMap?.get(sp.baseSpeciesId) : undefined;
  if (base?.spriteSlug) {
    urls.push(`https://play.pokemonshowdown.com/sprites/gen5/${base.spriteSlug}.png`);
  }
  if (sp?.num) {
    urls.push(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${sp.num}.png`);
  }
  return urls.filter(Boolean);
}

export function getShowdownSprite(speciesId) {
  return getSpriteUrls(speciesId)[0];
}

/** Spritenum del objeto en la hoja de iconos de Showdown (itemicons-sheet.png). */
export function getItemSpritenum(itemName) {
  const id = itemName.toLowerCase().replace(/[^a-z0-9]/g, '');
  return cache?.itemSprites?.[id];
}

let megaStoneSet = null;
/** Nombres de todas las megapiedras del formato. */
export function getMegaStoneNames() {
  if (!megaStoneSet && cache) {
    megaStoneSet = new Set(
      cache.species.filter((s) => s.isMega && s.megaStone).map((s) => s.megaStone)
    );
  }
  return megaStoneSet ?? new Set();
}

/** Megapiedras que corresponden a una especie base (O(1) vía Map). */
export function getMegaStonesForSpecies(speciesId) {
  return megaStonesByBaseMap?.get(speciesId) ?? [];
}
