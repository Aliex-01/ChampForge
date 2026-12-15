import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS } from './translations';
import { TRANSLATIONS_IT } from './translationsIt';
import { loadLangPack } from './championsData';
import { isCloudMode, readUserKey, subscribeCloudStore, writeUserKey } from './cloudStore';

const LangContext = createContext(null);
const STORAGE_KEY = 'champions-lang';
const SUPPORTED_LANGS = ['es', 'es-419', 'en', 'it'];
const TITLE_CACHE = { es: new Map(), 'es-419': new Map(), en: new Map(), it: new Map() };

// Palabras menores (preposiciones, artículos y conjunciones) que NO se ponen en
// mayúscula cuando van en medio de un texto. La primera palabra siempre va en mayúscula.
const MINOR_WORDS = new Set([
  // Español (ES y LATAM)
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'e', 'o', 'u',
  'a', 'al', 'ante', 'con', 'en', 'para', 'por', 'sin', 'sobre', 'tras', 'entre', 'hacia',
  'hasta', 'desde', 'según', 'lo',
  // Inglés
  'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'at', 'from', 'as', 'vs',
  // Italiano
  'di', 'della', 'dello', 'dei', 'degli', 'delle', 'il', 'i', 'gli', 'le', 'uno', 'alla', 'allo',
  'per', 'su', 'tra', 'fra', 'da', 'dal', 'dalla', 'nel', 'nella', 'nei', 'nelle',
]);

/** Cambia la primera letra de una palabra a mayúscula (respeta prefijos como «(» o «+»). */
function upperFirstLetter(token) {
  if (token.includes('@')) return token; // no tocar emails/handles
  const i = token.search(/\p{L}/u);
  return i === -1 ? token : token.slice(0, i) + token[i].toUpperCase() + token.slice(i + 1);
}

/** Cambia la primera letra de una palabra a minúscula (para preposiciones en medio). */
function lowerFirstLetter(token) {
  const i = token.search(/\p{L}/u);
  return i === -1 ? token : token.slice(0, i) + token[i].toLowerCase() + token.slice(i + 1);
}

/** Pone la inicial de cada palabra en mayúscula, salvo preposiciones/artículos en medio. */
function titleCase(text) {
  return text
    .split(' ')
    .map((token, idx) => {
      if (token === '') return token;
      const plain = token.toLowerCase().replace(/[^\p{L}]/gu, '');
      if (idx > 0 && MINOR_WORDS.has(plain)) return lowerFirstLetter(token);
      return upperFirstLetter(token);
    })
    .join(' ');
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return SUPPORTED_LANGS.includes(saved) ? saved : 'es';
  });
  // Se incrementa cuando llega el pack de nombres oficiales (IT / ES-419) para re-renderizar vistas.
  const [packVersion, setPackVersion] = useState(0);

  // Cuando llega el idioma guardado de la cuenta en D1, lo aplica automáticamente.
  useEffect(() => subscribeCloudStore(() => {
    if (!isCloudMode()) return;
    const cloudLang = readUserKey(STORAGE_KEY, null);
    if (cloudLang && SUPPORTED_LANGS.includes(cloudLang)) {
      setLangState(cloudLang);
    }
  }), []);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
    document.documentElement.lang = lang;
    if (lang === 'it' || lang === 'es-419') {
      let active = true;
      loadLangPack(lang).then((pack) => {
        if (active && pack) setPackVersion((v) => v + 1);
      });
      return () => { active = false; };
    }
  }, [lang]);

  const setLang = useCallback((l) => {
    if (!SUPPORTED_LANGS.includes(l)) return;
    setLangState(l);
    if (isCloudMode()) writeUserKey(STORAGE_KEY, l);
  }, []);

  const toggle = useCallback(() => {
    setLangState((l) => {
      const idx = SUPPORTED_LANGS.indexOf(l);
      const next = SUPPORTED_LANGS[(idx + 1) % SUPPORTED_LANGS.length];
      if (isCloudMode()) writeUserKey(STORAGE_KEY, next);
      return next;
    });
  }, []);

  // El propio texto español es la clave: si no hay traducción, se muestra en español.
  // Cacheado en Map por idioma para evitar recalcular titleCase + regex en cada render.
  const t = useCallback((es) => {
    const bucket = TITLE_CACHE[lang] ?? TITLE_CACHE.es;
    const hit = bucket.get(es);
    if (hit !== undefined) return hit;
    let raw = es;
    if (lang === 'en') raw = TRANSLATIONS[es] ?? es;
    else if (lang === 'it') raw = TRANSLATIONS_IT[es] ?? TRANSLATIONS[es] ?? es;
    const out = titleCase(raw);
    bucket.set(es, out);
    return out;
  }, [lang]);

  const value = useMemo(
    () => ({ lang, setLang, toggle, t, packVersion }),
    [lang, setLang, toggle, t, packVersion],
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang debe usarse dentro de LanguageProvider');
  return ctx;
}
