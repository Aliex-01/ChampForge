import { createEmptyPokemon } from '../types/pokemon';
import { getSpecies } from './championsData';
import { STAT_KEYS, convertInvestment } from './stats';

const SHOWDOWN_STAT_LABELS = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64) {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function toBase64Url(str) {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

function fromBase64Url(b64) {
  return new TextDecoder().decode(base64UrlToBytes(b64));
}

async function deflateBytes(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  w.write(bytes);
  w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

async function inflateBytes(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  w.write(bytes);
  w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

/** Codifica un equipo en un string compacto Base64URL (apto para URL y QR). */
export function encodeSharedTeam(team, { openSheet = false } = {}) {
  const mons = (team?.pokemon ?? [])
    .filter((p) => p?.speciesId)
    .slice(0, 6)
    .map((p) => {
      const sp = getSpecies(p.speciesId);
      const out = { s: p.speciesId };
      if (p.ability) out.a = p.ability;
      if (!openSheet && sp?.isMega && p.preMegaAbility) out.pa = p.preMegaAbility;
      const item = p.item || (sp?.isMega ? sp.megaStone : '') || '';
      if (item) out.i = item;
      if (p.nature) out.na = p.nature;
      const moves = (p.moves ?? []).filter(Boolean).slice(0, 4);
      if (moves.length) out.m = moves;
      if (!openSheet) {
        const evArr = STAT_KEYS.map((k) => Number(p.evs?.[k] ?? 0));
        if (evArr.some((v) => v > 0)) out.e = evArr;
        if (p.evMode === 'traditional') out.em = 't';
        const ivArr = STAT_KEYS.map((k) => (p.ivs?.[k] == null ? 31 : Number(p.ivs[k])));
        if (ivArr.some((v) => v !== 31)) out.iv = ivArr;
      }
      return out;
    });

  const payload = {
    v: 1,
    n: (team?.name || 'Equipo').slice(0, 60),
    ...(openSheet ? { o: 1 } : {}),
    ...(team?.tags?.length ? { t: team.tags.slice(0, 8) } : {}),
    p: mons,
  };
  return toBase64Url(JSON.stringify(payload));
}

/** Genera la URL completa para compartir el equipo (/share#<payload>). */
export function buildShareUrl(team, { openSheet = false } = {}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://champions-team-lab.pages.dev';
  return `${origin}/share#${encodeSharedTeam(team, { openSheet })}`;
}

/** Genera el payload comprimido (o plano si CompressionStream no está disponible). */
export async function encodeCompactPayload(team, { openSheet = false } = {}) {
  const plain = encodeSharedTeam(team, { openSheet });
  if (typeof CompressionStream === 'undefined') return plain;
  try {
    const jsonStr = fromBase64Url(plain);
    const compressed = await deflateBytes(new TextEncoder().encode(jsonStr));
    const zCode = `z.${bytesToBase64Url(compressed)}`;
    return zCode.length < plain.length ? zCode : plain;
  } catch {
    return plain;
  }
}

/**
 * Crea un enlace corto en D1 (/share/<id>, ~48 caracteres → QR súper limpio con pocos puntos).
 * Si /api/share no está disponible (p. ej. vite dev local u offline), cae al hash /share#<payload>.
 */
export async function createShortShareUrl(team, { openSheet = false } = {}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://champions-team-lab.pages.dev';
  const payload = await encodeCompactPayload(team, { openSheet });
  try {
    const res = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
    });
    if (res.ok) {
      const { id } = await res.json();
      if (id) return `${origin}/share/${id}`;
    }
  } catch { /* fallback local al hash */ }
  return `${origin}/share#${payload}`;
}

/** Obtiene y decodifica un equipo compartido por su ID corto de D1. */
export async function fetchSharedTeamById(id, data) {
  if (!id) return null;
  try {
    const res = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const { payload } = await res.json();
    return decodeSharedTeam(payload, data);
  } catch {
    return null;
  }
}

function hydrateSharedPayload(parsed, data) {
  if (!parsed || !Array.isArray(parsed.p) || parsed.p.length === 0) return null;
  const openSheet = Boolean(parsed.o);
  const pokemon = [];
  for (let i = 0; i < 6; i += 1) {
    const item = parsed.p[i];
    if (!item?.s) {
      pokemon.push(createEmptyPokemon(`slot-${i}`));
      continue;
    }
    const sp = getSpecies(item.s) ?? data?.species?.find((x) => x.id === item.s);
    if (!sp) {
      pokemon.push(createEmptyPokemon(`slot-${i}`));
      continue;
    }
    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    if (!openSheet && Array.isArray(item.e)) {
      STAT_KEYS.forEach((k, idx) => { evs[k] = Number(item.e[idx] ?? 0) || 0; });
    }
    const ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    if (!openSheet && Array.isArray(item.iv)) {
      STAT_KEYS.forEach((k, idx) => { ivs[k] = item.iv[idx] == null ? 31 : Number(item.iv[idx]); });
    }
    const moves = ['', '', '', ''];
    if (Array.isArray(item.m)) {
      for (let m = 0; m < 4; m += 1) moves[m] = item.m[m] || '';
    }
    pokemon.push({
      slotId: `slot-${i}`,
      speciesId: sp.id,
      speciesName: sp.name,
      level: 50,
      ability: item.a || sp.abilities?.[0] || '',
      ...(item.pa ? { preMegaAbility: item.pa } : {}),
      item: item.i || (sp.isMega ? sp.megaStone : '') || '',
      nature: item.na || 'Docile',
      evMode: item.em === 't' ? 'traditional' : 'champions',
      evs,
      ivs,
      moves,
    });
  }
  if (!pokemon.some((p) => p.speciesId)) return null;
  return {
    name: typeof parsed.n === 'string' && parsed.n.trim() ? parsed.n.trim().slice(0, 60) : 'Equipo compartido',
    tags: Array.isArray(parsed.t) ? parsed.t.filter((x) => typeof x === 'string').slice(0, 8) : [],
    openSheet,
    pokemon,
  };
}

/** Decodifica el hash de /share#<payload> (soporta plano y comprimido "z."). */
export async function decodeSharedTeam(rawHash, data) {
  if (!rawHash) return null;
  const code = String(rawHash).replace(/^#/, '').trim();
  if (!code) return null;
  try {
    let jsonStr;
    if (code.startsWith('z.') && typeof DecompressionStream !== 'undefined') {
      const inflated = await inflateBytes(base64UrlToBytes(code.slice(2)));
      jsonStr = new TextDecoder().decode(inflated);
    } else {
      jsonStr = fromBase64Url(code);
    }
    return hydrateSharedPayload(JSON.parse(jsonStr), data);
  } catch {
    return null;
  }
}

/** Formatea un equipo en texto Showdown (completo o lista abierta). */
export function formatShowdownTeam(team, data, { openSheet = false } = {}) {
  return (team?.pokemon ?? [])
    .filter((p) => p.speciesId)
    .map((p) => {
      const sp = getSpecies(p.speciesId);
      const item = p.item || (sp?.isMega ? sp.megaStone : '') || '';
      const lines = [`${p.speciesName}${item ? ` @ ${item}` : ''}`];
      if (p.ability) lines.push(`Ability: ${p.ability}`);
      if (!openSheet && sp?.isMega && p.preMegaAbility) {
        lines.push(`Ability (base): ${p.preMegaAbility}`);
      }
      if (p.level && p.level !== 100) lines.push(`Level: ${p.level}`);
      if (!openSheet) {
        const evs = p.evMode === 'champions' ? p.evs : convertInvestment(p.evs, 'traditional', 'champions');
        const evLine = STAT_KEYS
          .filter((k) => evs[k] > 0)
          .map((k) => `${evs[k]} ${SHOWDOWN_STAT_LABELS[k]}`)
          .join(' / ');
        if (evLine) lines.push(`EVs: ${evLine}`);
      }
      if (p.nature) lines.push(`${p.nature} Nature`);
      for (const move of (p.moves ?? []).filter(Boolean)) {
        lines.push(`- ${data?.moveNames?.[move] ?? move}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}
