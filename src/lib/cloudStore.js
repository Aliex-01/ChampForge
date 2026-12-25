/**
 * Capa de almacenamiento dual:
 *  - Invitado (sin sesión): lee y escribe en localStorage.
 *  - Con cuenta (sesión activa): lee y escribe en memoria sincronizada con D1 (/api/sync),
 *    SIN tocar ni sobrescribir los datos de invitado en localStorage.
 */

export const SYNC_KEYS = {
  TEAMS: 'champions-teams',
  REPLAYS: 'champions-replays',
  SDUSER: 'champions-sd-username',
  CALC_SHEETS: 'dmgcalc-saved-sheets',
  OPTIMIZER_GOALS: 'optimizer-goals',
  TOURNAMENT_FAVS: 'champions-tournament-favs',
  SPEEDTIER_CUSTOM: 'speedtier-custom',
  SPEEDTIER_TOP: 'speedtier-topN',
  SAVED_SETS: 'champions-saved-sets',
  LANG: 'champions-lang',
  THEME: 'champions-theme',
  MATCHUPS: 'champions-matchups',
  TEAM_SNAPSHOTS: 'champions-team-snapshots',
};

const KEY_TO_SECTION = {
  [SYNC_KEYS.TEAMS]: 'teams',
  [SYNC_KEYS.REPLAYS]: 'replays',
  [SYNC_KEYS.SDUSER]: 'replays',
  [SYNC_KEYS.CALC_SHEETS]: 'userdata',
  [SYNC_KEYS.OPTIMIZER_GOALS]: 'userdata',
  [SYNC_KEYS.TOURNAMENT_FAVS]: 'userdata',
  [SYNC_KEYS.SPEEDTIER_CUSTOM]: 'userdata',
  [SYNC_KEYS.SPEEDTIER_TOP]: 'userdata',
  [SYNC_KEYS.SAVED_SETS]: 'userdata',
  [SYNC_KEYS.LANG]: 'userdata',
  [SYNC_KEYS.THEME]: 'userdata',
  [SYNC_KEYS.MATCHUPS]: 'userdata',
  [SYNC_KEYS.TEAM_SNAPSHOTS]: 'userdata',
};

const DEBOUNCE_MS = 2200;

let mode = 'guest'; // 'guest' | 'cloud'
let cloudData = {};
let lastSyncedAt = 0;
let syncStatus = 'idle'; // 'idle' | 'saving' | 'saved' | 'error'
const dirtySections = new Set();
let flushTimer = null;

const dataListeners = new Set();
const statusListeners = new Set();

function safeParse(raw, fallback) {
  if (raw == null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function setStatus(next) {
  if (syncStatus === next) return;
  syncStatus = next;
  for (const fn of statusListeners) fn(syncStatus);
}

function emitDataChange() {
  for (const fn of dataListeners) fn();
}

export function isCloudMode() {
  return mode === 'cloud';
}

export function getSyncStatus() {
  return syncStatus;
}

export function getLastSyncedAt() {
  return lastSyncedAt;
}

export function subscribeCloudStore(fn) {
  dataListeners.add(fn);
  return () => { dataListeners.delete(fn); };
}

export function subscribeSyncStatus(fn) {
  statusListeners.add(fn);
  return () => { statusListeners.delete(fn); };
}

/** Lee una clave sincronizable: de memoria nube si hay sesión, o de localStorage si es invitado. */
export function readUserKey(key, fallback) {
  if (mode === 'cloud') {
    const val = cloudData[key];
    return val !== undefined ? val : (typeof fallback === 'function' ? fallback() : fallback);
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw != null) return JSON.parse(raw);
  } catch { /* ignore */ }
  return typeof fallback === 'function' ? fallback() : fallback;
}

/** Escribe una clave sincronizable: en memoria + auto-guardado D1 si hay sesión, o en localStorage si es invitado. */
export function writeUserKey(key, value) {
  if (mode === 'cloud') {
    const prev = cloudData[key];
    // Evita marcar sucio ni disparar PUT si el valor no cambió realmente.
    if (prev === value) return;
    try {
      if (prev !== undefined && JSON.stringify(prev) === JSON.stringify(value)) return;
    } catch { /* continue */ }
    cloudData[key] = value;
    const sec = KEY_TO_SECTION[key];
    if (sec) {
      dirtySections.add(sec);
      scheduleFlush();
    }
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* ignore */ }
}

function buildSyncBody(sections) {
  const body = {};
  if (sections.has('teams')) {
    body.teams = Array.isArray(cloudData[SYNC_KEYS.TEAMS]) ? cloudData[SYNC_KEYS.TEAMS] : [];
  }
  if (sections.has('replays')) {
    body.replays = {
      replays: Array.isArray(cloudData[SYNC_KEYS.REPLAYS]) ? cloudData[SYNC_KEYS.REPLAYS] : [],
      sdUsername: typeof cloudData[SYNC_KEYS.SDUSER] === 'string' ? cloudData[SYNC_KEYS.SDUSER] : '',
    };
  }
  if (sections.has('userdata')) {
    const topN = cloudData[SYNC_KEYS.SPEEDTIER_TOP];
    body.userdata = {
      calcSheets: cloudData[SYNC_KEYS.CALC_SHEETS] ?? {},
      optimizerGoals: cloudData[SYNC_KEYS.OPTIMIZER_GOALS] ?? {},
      tournamentFavs: Array.isArray(cloudData[SYNC_KEYS.TOURNAMENT_FAVS]) ? cloudData[SYNC_KEYS.TOURNAMENT_FAVS] : [],
      speedTierCustom: cloudData[SYNC_KEYS.SPEEDTIER_CUSTOM] ?? { include: [], exclude: [] },
      speedTierTopN: typeof topN === 'number' && Number.isFinite(topN) ? topN : null,
      savedSets: Array.isArray(cloudData[SYNC_KEYS.SAVED_SETS]) ? cloudData[SYNC_KEYS.SAVED_SETS] : [],
      ...(typeof cloudData[SYNC_KEYS.LANG] === 'string' ? { lang: cloudData[SYNC_KEYS.LANG] } : {}),
      ...(typeof cloudData[SYNC_KEYS.THEME] === 'string' ? { theme: cloudData[SYNC_KEYS.THEME] } : {}),
      ...(cloudData[SYNC_KEYS.MATCHUPS] && typeof cloudData[SYNC_KEYS.MATCHUPS] === 'object' ? { matchups: cloudData[SYNC_KEYS.MATCHUPS] } : {}),
      ...(cloudData[SYNC_KEYS.TEAM_SNAPSHOTS] && typeof cloudData[SYNC_KEYS.TEAM_SNAPSHOTS] === 'object' ? { teamSnapshots: cloudData[SYNC_KEYS.TEAM_SNAPSHOTS] } : {}),
    };
  }
  return body;
}

function scheduleFlush() {
  if (flushTimer) clearTimeout(flushTimer);
  setStatus('saving');
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushCloudSync();
  }, DEBOUNCE_MS);
}

/** Envía inmediatamente a D1 las secciones pendientes (se usa en debounce, logout y pagehide). */
export async function flushCloudSync({ keepalive = false, forceAll = false } = {}) {
  if (mode !== 'cloud') return true;
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  const sections = forceAll ? new Set(['teams', 'replays', 'userdata']) : new Set(dirtySections);
  if (sections.size === 0) return true;

  const body = buildSyncBody(sections);
  dirtySections.clear();
  setStatus('saving');
  try {
    const res = await fetch('/api/sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      keepalive,
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error('sync_failed');
    const d = await res.json().catch(() => ({}));
    if (typeof d.updatedAt === 'number' && d.updatedAt > lastSyncedAt) {
      lastSyncedAt = d.updatedAt;
    }
    setStatus('saved');
    return true;
  } catch {
    // Re-añade las secciones para reintentar en el siguiente cambio o sincronización.
    for (const s of sections) dirtySections.add(s);
    setStatus('error');
    return false;
  }
}

/** Carga en memoria el estado recibido de GET /api/sync y activa el modo nube. */
export function hydrateFromCloud(payload) {
  const next = {};
  if (Array.isArray(payload?.teams)) next[SYNC_KEYS.TEAMS] = payload.teams;
  if (payload?.replays && typeof payload.replays === 'object') {
    if (Array.isArray(payload.replays.replays)) next[SYNC_KEYS.REPLAYS] = payload.replays.replays;
    if (typeof payload.replays.sdUsername === 'string') next[SYNC_KEYS.SDUSER] = payload.replays.sdUsername;
  }
  if (payload?.userdata && typeof payload.userdata === 'object') {
    const u = payload.userdata;
    if (u.calcSheets && typeof u.calcSheets === 'object' && !Array.isArray(u.calcSheets)) {
      next[SYNC_KEYS.CALC_SHEETS] = u.calcSheets;
    }
    if (u.optimizerGoals && typeof u.optimizerGoals === 'object' && !Array.isArray(u.optimizerGoals)) {
      next[SYNC_KEYS.OPTIMIZER_GOALS] = u.optimizerGoals;
    }
    if (Array.isArray(u.tournamentFavs)) next[SYNC_KEYS.TOURNAMENT_FAVS] = u.tournamentFavs;
    if (u.speedTierCustom && typeof u.speedTierCustom === 'object') {
      next[SYNC_KEYS.SPEEDTIER_CUSTOM] = {
        include: Array.isArray(u.speedTierCustom.include) ? u.speedTierCustom.include : [],
        exclude: Array.isArray(u.speedTierCustom.exclude) ? u.speedTierCustom.exclude : [],
      };
    }
    if (typeof u.speedTierTopN === 'number' && Number.isFinite(u.speedTierTopN)) {
      next[SYNC_KEYS.SPEEDTIER_TOP] = u.speedTierTopN;
    }
    if (Array.isArray(u.savedSets)) next[SYNC_KEYS.SAVED_SETS] = u.savedSets;
    if (typeof u.lang === 'string') next[SYNC_KEYS.LANG] = u.lang;
    if (typeof u.theme === 'string') next[SYNC_KEYS.THEME] = u.theme;
    if (u.matchups && typeof u.matchups === 'object' && !Array.isArray(u.matchups)) {
      next[SYNC_KEYS.MATCHUPS] = u.matchups;
    }
    if (u.teamSnapshots && typeof u.teamSnapshots === 'object' && !Array.isArray(u.teamSnapshots)) {
      next[SYNC_KEYS.TEAM_SNAPSHOTS] = u.teamSnapshots;
    }
  }

  mode = 'cloud';
  cloudData = next;
  dirtySections.clear();
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (typeof payload?.updatedAt === 'number') lastSyncedAt = payload.updatedAt;
  setStatus('saved');
  emitDataChange();
}

/** Vuelve al modo invitado (localStorage intacto) sin perder lo que hubiera en invitado. */
export function switchToGuestMode() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  dirtySections.clear();
  cloudData = {};
  lastSyncedAt = 0;
  mode = 'guest';
  setStatus('idle');
  emitDataChange();
}

/**
 * Inspecciona el localStorage de invitado SIN modificarlo para saber si hay
 * equipos con Pokémon, sets guardados o repeticiones que ofrecer fusionar al iniciar sesión.
 */
export function getGuestLocalSummary() {
  const allTeams = safeParse(localStorage.getItem(SYNC_KEYS.TEAMS), []);
  const filledTeams = Array.isArray(allTeams)
    ? allTeams.filter((tm) => Array.isArray(tm?.pokemon) && tm.pokemon.some((p) => p?.speciesId))
    : [];
  const savedSets = safeParse(localStorage.getItem(SYNC_KEYS.SAVED_SETS), []);
  const validSets = Array.isArray(savedSets) ? savedSets.filter((s) => s?.pokemon?.speciesId) : [];
  const replays = safeParse(localStorage.getItem(SYNC_KEYS.REPLAYS), []);
  const validReplays = Array.isArray(replays) ? replays : [];

  return {
    hasData: filledTeams.length > 0 || validSets.length > 0 || validReplays.length > 0,
    teamCount: filledTeams.length,
    setCount: validSets.length,
    replayCount: validReplays.length,
    filledTeams,
    validSets,
    validReplays,
  };
}

/**
 * Fusiona los datos locales de invitado dentro de la cuenta en la nube (D1),
 * limpia el localStorage de invitado para no volver a preguntar y guarda en D1.
 */
export async function mergeGuestIntoCloud() {
  if (mode !== 'cloud') return false;
  const guest = getGuestLocalSummary();
  if (!guest.hasData) return false;

  // 1. Equipos: añade los equipos no vacíos del invitado a los de la cuenta.
  if (guest.filledTeams.length > 0) {
    const curTeams = Array.isArray(cloudData[SYNC_KEYS.TEAMS]) ? cloudData[SYNC_KEYS.TEAMS] : [];
    const curFilled = curTeams.filter((tm) => Array.isArray(tm?.pokemon) && tm.pokemon.some((p) => p?.speciesId));
    const existingIds = new Set(curFilled.map((t) => t.id));
    const toAdd = guest.filledTeams.map((tm) => (
      existingIds.has(tm.id) ? { ...tm, id: crypto.randomUUID() } : tm
    ));
    cloudData[SYNC_KEYS.TEAMS] = [...curFilled, ...toAdd];
    dirtySections.add('teams');
  }

  // 2. Mis Sets: añade los que no existan por ID.
  if (guest.validSets.length > 0) {
    const curSets = Array.isArray(cloudData[SYNC_KEYS.SAVED_SETS]) ? cloudData[SYNC_KEYS.SAVED_SETS] : [];
    const ids = new Set(curSets.map((s) => s.id));
    const toAdd = guest.validSets.filter((s) => !ids.has(s.id));
    if (toAdd.length > 0) {
      cloudData[SYNC_KEYS.SAVED_SETS] = [...toAdd, ...curSets];
      dirtySections.add('userdata');
    }
  }

  // 3. Repeticiones: añade las que no existan por ID.
  if (guest.validReplays.length > 0) {
    const curReplays = Array.isArray(cloudData[SYNC_KEYS.REPLAYS]) ? cloudData[SYNC_KEYS.REPLAYS] : [];
    const ids = new Set(curReplays.map((r) => r.id));
    const toAdd = guest.validReplays.filter((r) => !ids.has(r.id));
    if (toAdd.length > 0) {
      cloudData[SYNC_KEYS.REPLAYS] = [...toAdd, ...curReplays];
      dirtySections.add('replays');
    }
  }

  // Limpia los datos de invitado ya importados para no volver a preguntar en futuros logins.
  try {
    localStorage.removeItem(SYNC_KEYS.TEAMS);
    localStorage.removeItem(SYNC_KEYS.SAVED_SETS);
    localStorage.removeItem(SYNC_KEYS.REPLAYS);
  } catch { /* ignore */ }

  emitDataChange();
  return flushCloudSync();
}
