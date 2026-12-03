import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const AuthContext = createContext(null);
const TEAMS_KEY = 'champions-teams';
const REPLAYS_KEY = 'champions-replays';
const SDUSER_KEY = 'champions-sd-username';
const CALC_SHEETS_KEY = 'dmgcalc-saved-sheets';
const OPTIMIZER_GOALS_KEY = 'optimizer-goals';
const TOURNAMENT_FAVS_KEY = 'champions-tournament-favs';
const SPEEDTIER_CUSTOM_KEY = 'speedtier-custom';
const SPEEDTIER_TOP_KEY = 'speedtier-topN';
const SAVED_SETS_KEY = 'champions-saved-sets';

function safeParse(raw, fallback) {
  if (raw == null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data).error || 'error');
  return data;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/api/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (identifier, password) => {
    const d = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) });
    setUser(d.user);
  }, []);
  const register = useCallback(async (email, username, password) => {
    const d = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, username, password }) });
    setUser(d.user);
  }, []);
  const logout = useCallback(async () => {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);
  const pushTeams = useCallback(async () => {
    // Equipos (incluye sus etiquetas y regulaciones).
    const teams = safeParse(localStorage.getItem(TEAMS_KEY), []);
    const d = await api('/api/teams', { method: 'PUT', body: JSON.stringify({ teams }) });
    // Repeticiones + usuario de Showdown.
    const replays = safeParse(localStorage.getItem(REPLAYS_KEY), []);
    const sdUsername = safeParse(localStorage.getItem(SDUSER_KEY), '');
    await api('/api/replays', { method: 'PUT', body: JSON.stringify({ data: { replays, sdUsername } }) });
    // Datos extra: cálculos guardados, combinador del optimizador, favoritos de torneo y Speed Tier.
    const calcSheets = safeParse(localStorage.getItem(CALC_SHEETS_KEY), {});
    const optimizerGoals = safeParse(localStorage.getItem(OPTIMIZER_GOALS_KEY), {});
    const tournamentFavs = safeParse(localStorage.getItem(TOURNAMENT_FAVS_KEY), []);
    const speedTierCustom = safeParse(localStorage.getItem(SPEEDTIER_CUSTOM_KEY), { include: [], exclude: [] });
    const rawTopN = localStorage.getItem(SPEEDTIER_TOP_KEY);
    const parsedTopN = rawTopN != null ? parseInt(rawTopN, 10) : null;
    const speedTierTopN = Number.isFinite(parsedTopN) ? parsedTopN : null;
    const savedSets = safeParse(localStorage.getItem(SAVED_SETS_KEY), []);
    await api('/api/userdata', {
      method: 'PUT',
      body: JSON.stringify({
        data: { calcSheets, optimizerGoals, tournamentFavs, speedTierCustom, speedTierTopN, savedSets },
      }),
    });
    return d.count;
  }, []);
  const pullTeams = useCallback(async () => {
    const dt = await api('/api/teams');
    localStorage.setItem(TEAMS_KEY, JSON.stringify(dt.teams));
    const dr = await api('/api/replays');
    if (dr.data) {
      if (Array.isArray(dr.data.replays)) localStorage.setItem(REPLAYS_KEY, JSON.stringify(dr.data.replays));
      if (typeof dr.data.sdUsername === 'string') localStorage.setItem(SDUSER_KEY, JSON.stringify(dr.data.sdUsername));
    }
    const du = await api('/api/userdata');
    if (du.data && typeof du.data === 'object') {
      if (du.data.calcSheets && typeof du.data.calcSheets === 'object' && !Array.isArray(du.data.calcSheets)) {
        localStorage.setItem(CALC_SHEETS_KEY, JSON.stringify(du.data.calcSheets));
      }
      if (du.data.optimizerGoals && typeof du.data.optimizerGoals === 'object' && !Array.isArray(du.data.optimizerGoals)) {
        localStorage.setItem(OPTIMIZER_GOALS_KEY, JSON.stringify(du.data.optimizerGoals));
      }
      if (Array.isArray(du.data.tournamentFavs)) {
        localStorage.setItem(TOURNAMENT_FAVS_KEY, JSON.stringify(du.data.tournamentFavs));
      }
      if (du.data.speedTierCustom && typeof du.data.speedTierCustom === 'object') {
        const include = Array.isArray(du.data.speedTierCustom.include) ? du.data.speedTierCustom.include : [];
        const exclude = Array.isArray(du.data.speedTierCustom.exclude) ? du.data.speedTierCustom.exclude : [];
        localStorage.setItem(SPEEDTIER_CUSTOM_KEY, JSON.stringify({ include, exclude }));
      }
      if (typeof du.data.speedTierTopN === 'number' && Number.isFinite(du.data.speedTierTopN)) {
        localStorage.setItem(SPEEDTIER_TOP_KEY, String(du.data.speedTierTopN));
      }
      if (Array.isArray(du.data.savedSets)) {
        localStorage.setItem(SAVED_SETS_KEY, JSON.stringify(du.data.savedSets));
      }
    }
    location.reload();
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, pushTeams, pullTeams }),
    [user, loading, login, register, logout, pushTeams, pullTeams]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}

// Traduce los códigos de error del backend a mensajes (claves de i18n en español).
export function authErrorMessage(code) {
  switch (code) {
    case 'invalid_email': return 'Correo no válido.';
    case 'invalid_username': return 'El usuario debe tener 3-20 caracteres (letras, números, - o _).';
    case 'weak_password': return 'La contraseña debe tener al menos 8 caracteres.';
    case 'email_taken': return 'Ese correo ya está registrado.';
    case 'username_taken': return 'Ese nombre de usuario ya está cogido.';
    case 'invalid_credentials': return 'Correo o contraseña incorrectos.';
    case 'rate_limited': return 'Demasiados intentos. Espera unos minutos.';
    default: return 'Algo ha ido mal. Inténtalo de nuevo.';
  }
}
