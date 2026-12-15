import { useEffect, useRef, useState } from 'react';
import { readUserKey, subscribeCloudStore, writeUserKey } from './cloudStore';

/**
 * useState sincronizado con cloudStore (localStorage en modo invitado; memoria + D1 si hay sesión).
 * Si se pasa `override !== undefined`, toma ese valor inicial en lugar del guardado.
 */
export function usePersistedState(key, initial, override) {
  const initialRef = useRef(initial);
  const [state, setState] = useState(() => {
    if (override !== undefined) return override;
    return readUserKey(key, initial);
  });

  // Cuando llega una sincronización de D1 (o se cambia entre invitado ↔ cuenta),
  // rehidrata este estado sin recargar la página.
  const skipNextWrite = useRef(false);
  useEffect(() => {
    return subscribeCloudStore(() => {
      skipNextWrite.current = true;
      setState(readUserKey(key, initialRef.current));
    });
  }, [key]);

  useEffect(() => {
    if (skipNextWrite.current) {
      skipNextWrite.current = false;
      return;
    }
    writeUserKey(key, state);
  }, [key, state]);

  return [state, setState];
}
