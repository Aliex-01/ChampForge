import { useEffect, useState } from 'react';

/**
 * useState sincronizado con localStorage bajo `key` (persiste entre vistas y recargas).
 * Si se pasa `override !== undefined`, toma ese valor inicial en lugar del guardado.
 */
export function usePersistedState(key, initial, override) {
  const [state, setState] = useState(() => {
    if (override !== undefined) return override;
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) return JSON.parse(raw);
    } catch { /* ignore */ }
    return typeof initial === 'function' ? initial() : initial;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch { /* ignore */ }
  }, [key, state]);

  return [state, setState];
}
