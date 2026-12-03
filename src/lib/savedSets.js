import { STAT_KEYS, STAT_LABELS, toChampionsSp } from './stats';
import { getSpecies } from './championsData';
import { DEFAULT_EVS, DEFAULT_IVS } from '../types/pokemon';

export const SAVED_SETS_KEY = 'champions-saved-sets';

export function normalizeTags(tags, legacyTag = '') {
  const list = Array.isArray(tags) ? tags : [];
  const merged = legacyTag ? [...list, legacyTag] : list;
  return [...new Set(merged.map((x) => String(x ?? '').trim()).filter(Boolean))];
}

export function loadSavedSets() {
  try {
    const raw = localStorage.getItem(SAVED_SETS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return arr.map((entry) => ({
          ...entry,
          tags: normalizeTags(entry.tags, entry.tag),
          favorite: Boolean(entry.favorite),
        }));
      }
    }
  } catch { /* ignore */ }
  return [];
}

export function saveSavedSets(sets) {
  localStorage.setItem(SAVED_SETS_KEY, JSON.stringify(sets));
}

/** Clona y normaliza un Pokémon para guardarlo como set reutilizable (en Stat Points de Champions). */
export function normalizeSetPokemon(p) {
  const sp = { ...DEFAULT_EVS, ...toChampionsSp(p.evs, p.evMode ?? 'champions') };
  const moves = Array.isArray(p.moves) ? [...p.moves.slice(0, 4)] : ['', '', '', ''];
  while (moves.length < 4) moves.push('');
  return {
    speciesId: p.speciesId,
    speciesName: p.speciesName,
    level: 50,
    ability: p.ability ?? '',
    ...(p.preMegaAbility ? { preMegaAbility: p.preMegaAbility } : {}),
    item: p.item ?? '',
    nature: p.nature ?? 'Docile',
    evMode: 'champions',
    evs: sp,
    ivs: { ...DEFAULT_IVS, ...(p.ivs ?? {}) },
    moves,
  };
}

export function createSavedSet({ pokemon, label = '', notes = '', tag = '', tags = [], favorite = false }) {
  return {
    id: crypto.randomUUID(),
    label: label.trim(),
    notes: notes.trim(),
    tags: normalizeTags(tags, tag),
    favorite: Boolean(favorite),
    createdAt: new Date().toISOString(),
    pokemon: normalizeSetPokemon(pokemon),
  };
}

export function addSavedSetToStorage(payload) {
  const entry = createSavedSet(payload);
  const current = loadSavedSets();
  const next = [entry, ...current];
  saveSavedSets(next);
  return { entry, sets: next };
}

export function pokemonToShowdown(p, data) {
  const sp = getSpecies(p.speciesId);
  const item = p.item || (sp?.isMega ? sp.megaStone : '') || '';
  const lines = [`${p.speciesName}${item ? ` @ ${item}` : ''}`];
  if (p.ability) lines.push(`Ability: ${p.ability}`);
  if (sp?.isMega && p.preMegaAbility) lines.push(`Ability (base): ${p.preMegaAbility}`);
  lines.push('Level: 50');
  const evs = toChampionsSp(p.evs, p.evMode ?? 'champions');
  const evLine = STAT_KEYS
    .filter((k) => (evs?.[k] ?? 0) > 0)
    .map((k) => `${evs[k]} ${STAT_LABELS[k]}`)
    .join(' / ');
  if (evLine) lines.push(`EVs: ${evLine}`);
  if (p.nature) lines.push(`${p.nature} Nature`);
  for (const mv of (p.moves ?? []).filter(Boolean)) {
    lines.push(`- ${data?.moveNames?.[mv] ?? mv}`);
  }
  return lines.join('\n');
}
