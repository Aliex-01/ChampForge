import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SYNC_KEYS, readUserKey, subscribeCloudStore, writeUserKey } from './cloudStore';

const THEME_KEY = SYNC_KEYS.THEME;
const THEME_COLORS = { dark: '#1a1a2e', light: '#dde5ef' };
const VALID_THEMES = new Set(['dark', 'light', 'system']);

function normalizeTheme(val) {
  return VALID_THEMES.has(val) ? val : 'dark';
}

function readInitialTheme() {
  const val = readUserKey(THEME_KEY, null);
  if (VALID_THEMES.has(val)) return val;
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (VALID_THEMES.has(saved)) return saved;
  } catch { /* ignore */ }
  return 'dark';
}

function getSystemResolved() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function applyThemeToDom(resolved) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (resolved === 'light') {
    root.dataset.theme = 'light';
  } else {
    delete root.dataset.theme;
  }
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved] ?? THEME_COLORS.dark);
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme);
  const [systemTheme, setSystemTheme] = useState(getSystemResolved);

  // Escucha cambios del tema del sistema operativo cuando el usuario elige "system".
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e) => setSystemTheme(e.matches ? 'light' : 'dark');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Re-hidrata si llega otro tema desde D1 (otro dispositivo).
  useEffect(() => subscribeCloudStore(() => {
    const cloudTheme = readUserKey(THEME_KEY, null);
    if (VALID_THEMES.has(cloudTheme)) {
      setThemeState(cloudTheme);
    }
  }), []);

  const resolvedTheme = theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    applyThemeToDom(resolvedTheme);
    // Espejo en localStorage para que el script anti-parpadeo de index.html lo lea antes de montar React.
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch { /* ignore */ }
  }, [theme, resolvedTheme]);

  const setTheme = useCallback((next) => {
    const clean = normalizeTheme(next);
    setThemeState(clean);
    writeUserKey(THEME_KEY, clean);
  }, []);

  // Cicla: oscuro → diurno → sistema → oscuro.
  const toggleTheme = useCallback(() => {
    setThemeState((cur) => {
      const next = cur === 'dark' ? 'light' : cur === 'light' ? 'system' : 'dark';
      writeUserKey(THEME_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme,
      isLight: resolvedTheme === 'light',
      setTheme,
      toggleTheme,
    }),
    [theme, resolvedTheme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return ctx;
}
