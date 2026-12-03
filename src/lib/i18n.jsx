import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS } from './translations';

const LangContext = createContext(null);
const STORAGE_KEY = 'champions-lang';
const TITLE_CACHE = { es: new Map(), en: new Map() };

// Palabras menores (preposiciones, artículos y conjunciones) que NO se ponen en
// mayúscula cuando van en medio de un texto. La primera palabra siempre va en mayúscula.
const MINOR_WORDS = new Set([
  // Español
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'e', 'o', 'u',
  'a', 'al', 'ante', 'con', 'en', 'para', 'por', 'sin', 'sobre', 'tras', 'entre', 'hacia',
  'hasta', 'desde', 'según', 'lo',
  // Inglés
  'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'at', 'from', 'as', 'vs',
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
    return saved === 'en' || saved === 'es' ? saved : 'es';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l) => setLangState(l), []);
  const toggle = useCallback(() => setLangState((l) => (l === 'es' ? 'en' : 'es')), []);
  // El propio texto español es la clave: si no hay traducción, se muestra en español.
  // Cacheado en Map por idioma para evitar recalcular titleCase + regex en cada render.
  const t = useCallback((es) => {
    const bucket = TITLE_CACHE[lang];
    const hit = bucket.get(es);
    if (hit !== undefined) return hit;
    const out = titleCase(lang === 'en' ? TRANSLATIONS[es] ?? es : es);
    bucket.set(es, out);
    return out;
  }, [lang]);

  const value = useMemo(() => ({ lang, setLang, toggle, t }), [lang, setLang, toggle, t]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang debe usarse dentro de LanguageProvider');
  return ctx;
}
