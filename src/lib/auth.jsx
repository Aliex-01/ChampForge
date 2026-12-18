import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  flushCloudSync,
  getGuestLocalSummary,
  getLastSyncedAt,
  getSyncStatus,
  hydrateFromCloud,
  mergeGuestIntoCloud,
  subscribeSyncStatus,
  switchToGuestMode,
} from './cloudStore';

const AuthContext = createContext(null);
const FOCUS_SYNC_COOLDOWN_MS = 20_000;
const SESSION_HINT_KEY = 'champions-has-session';

function readSessionHint() {
  try { return localStorage.getItem(SESSION_HINT_KEY) === '1'; } catch { return false; }
}

function writeSessionHint(hasSession) {
  try {
    if (hasSession) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch { /* ignore */ }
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
  const [hasSessionHint, setHasSessionHint] = useState(readSessionHint);
  const [syncStatus, setSyncStatus] = useState(getSyncStatus);
  const [pendingGuestMerge, setPendingGuestMerge] = useState(null);
  const lastCheckRef = useRef(0);

  useEffect(() => subscribeSyncStatus(setSyncStatus), []);

  const pullFromCloud = useCallback(async ({ incremental = false } = {}) => {
    const since = incremental ? getLastSyncedAt() : 0;
    const qs = since > 0 ? `?since=${since}` : '';
    const d = await api(`/api/sync${qs}`);
    lastCheckRef.current = Date.now();
    if (!d.unchanged) hydrateFromCloud(d);
    return d;
  }, []);

  // Al arrancar la app: si la cookie HttpOnly sigue activa, carga la cuenta y sus datos desde D1.
  useEffect(() => {
    let active = true;
    api('/api/auth/me')
      .then(async (d) => {
        if (!active) return;
        if (d.user) {
          writeSessionHint(true);
          setHasSessionHint(true);
          setUser(d.user);
          try { await pullFromCloud({ incremental: false }); } catch { /* ignore */ }
        } else {
          writeSessionHint(false);
          setHasSessionHint(false);
          setUser(null);
        }
      })
      .catch(() => {
        if (active) {
          writeSessionHint(false);
          setHasSessionHint(false);
          setUser(null);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [pullFromCloud]);

  // Sincronización automática entre dispositivos (PC ↔ móvil) y guardado seguro al cerrar pestaña.
  useEffect(() => {
    if (!user) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushCloudSync({ keepalive: true });
      } else if (document.visibilityState === 'visible') {
        if (Date.now() - lastCheckRef.current >= FOCUS_SYNC_COOLDOWN_MS) {
          pullFromCloud({ incremental: true }).catch(() => {});
        }
      }
    };
    const onPageHide = () => { flushCloudSync({ keepalive: true }); };
    const onOnline = () => { flushCloudSync(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', onOnline);
    };
  }, [user, pullFromCloud]);

  const afterAuthSuccess = useCallback(async (loggedUser) => {
    const guestSummary = getGuestLocalSummary();
    writeSessionHint(true);
    setHasSessionHint(true);
    setUser(loggedUser);
    await pullFromCloud({ incremental: false });
    if (guestSummary.hasData) {
      setPendingGuestMerge(guestSummary);
    }
  }, [pullFromCloud]);

  const login = useCallback(async (identifier, password) => {
    const d = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) });
    await afterAuthSuccess(d.user);
  }, [afterAuthSuccess]);

  const register = useCallback(async (email, username, password) => {
    const d = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, username, password }) });
    await afterAuthSuccess(d.user);
  }, [afterAuthSuccess]);

  const logout = useCallback(async () => {
    await flushCloudSync();
    await api('/api/auth/logout', { method: 'POST' });
    writeSessionHint(false);
    setHasSessionHint(false);
    setPendingGuestMerge(null);
    switchToGuestMode();
    setUser(null);
  }, []);

  const acceptGuestMerge = useCallback(async () => {
    await mergeGuestIntoCloud();
    setPendingGuestMerge(null);
  }, []);

  const declineGuestMerge = useCallback(() => {
    // Deja el localStorage de invitado intacto para cuando cierre sesión.
    setPendingGuestMerge(null);
  }, []);

  const pushTeams = useCallback(async () => {
    const ok = await flushCloudSync({ forceAll: true });
    if (!ok) throw new Error('sync_failed');
  }, []);

  const pullTeams = useCallback(async () => {
    await pullFromCloud({ incremental: false });
  }, [pullFromCloud]);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    await api('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }, []);

  const hydrating = loading && hasSessionHint;

  const value = useMemo(
    () => ({
      user,
      loading,
      hydrating,
      syncStatus,
      pendingGuestMerge,
      login,
      register,
      logout,
      pushTeams,
      pullTeams,
      changePassword,
      acceptGuestMerge,
      declineGuestMerge,
    }),
    [
      user,
      loading,
      hydrating,
      syncStatus,
      pendingGuestMerge,
      login,
      register,
      logout,
      pushTeams,
      pullTeams,
      changePassword,
      acceptGuestMerge,
      declineGuestMerge,
    ],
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
    case 'wrong_password': return 'La contraseña actual no es correcta.';
    case 'rate_limited': return 'Demasiados intentos. Espera unos minutos.';
    default: return 'Algo ha ido mal. Inténtalo de nuevo.';
  }
}
