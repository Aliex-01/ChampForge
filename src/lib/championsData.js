import { useEffect, useState } from 'react';

let cache = null;
let speciesMap = null;
let speciesByNameMap = null;
let megaByStoneMap = null;
let megaStonesByBaseMap = null;
let learnsetsCache = null;
let learnsetsPromise = null;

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

/**
 * Devuelve el nombre localizado de un movimiento/habilidad/objeto/naturaleza.
 * En inglés (o si falta la traducción) devuelve el nombre EN tal cual.
 */
export function localizeName(
  kind,
  enName,
  lang,
) {
  if (!enName) return enName ?? '';
  if (lang !== 'es') return enName;
  return cache?.es?.[kind]?.[normName(enName)] ?? enName;
}

/** Descripción de efecto del movimiento en el idioma dado (id = id de movimiento). */
export function localizeMoveDesc(moveId, enDesc, lang) {
  if (!enDesc) return enDesc ?? '';
  if (lang !== 'es') return enDesc;
  return cache?.es?.moveDesc?.[moveId] ?? enDesc;
}

/** Descripción de una habilidad en el idioma dado. */
export function localizeAbilityDesc(abilityName, lang) {
  if (!abilityName) return '';
  const k = normName(abilityName);
  const en = cache?.abilityDesc?.[k] ?? '';
  if (lang !== 'es') return en;
  return cache?.es?.abilityDesc?.[k] ?? en;
}

/** Descripción de un objeto en el idioma dado. */
export function localizeItemDesc(itemName, lang) {
  if (!itemName) return '';
  const k = normName(itemName);
  const en = cache?.itemDesc?.[k] ?? '';
  if (lang !== 'es') return en;
  return cache?.es?.itemDesc?.[k] ?? en;
}

/** Busca la especie mega cuya megapiedra coincide con `stone` (O(1) vía Map). */
export function getMegaByStone(stone) {
  if (!megaByStoneMap || !stone) return undefined;
  return megaByStoneMap.get(normName(stone));
}

export function getSpeciesByName(name) {
  if (!speciesByNameMap || !name) return undefined;
  return speciesByNameMap.get(normName(name))
    ?? speciesByNameMap.get(name.toLowerCase().replace(/[^a-z0-9-]/g, ''));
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
