import { useRef, useState } from 'react';
import { getSpecies, getSpriteUrls, getItemSpritenum } from '../lib/championsData';

const ITEM_SHEET = 'https://play.pokemonshowdown.com/sprites/itemicons-sheet.png';

const GLOW_CLASS = {
  sm: 'inset-0.5 blur-sm opacity-80',
  md: 'inset-1 blur-md opacity-85',
  lg: 'inset-2 blur-xl opacity-90',
};

export function PokemonSprite({ speciesId, className = 'w-12 h-12 object-contain', alt = '', skeleton = false, glow = false }) {
  const urls = getSpriteUrls(speciesId);
  const [urlIndex, setUrlIndex] = useState(0);
  const [prevId, setPrevId] = useState(speciesId);
  const [loaded, setLoaded] = useState(false);
  // URL que ya cargó bien: para ignorar errores espurios que el navegador
  // dispara al re-renderizar/relayout (p. ej. al cambiar el objeto del rival).
  const loadedSrc = useRef(null);

  // Reinicia el fallback al cambiar de especie, durante el render (sin parpadeo),
  // porque al cambiar de equipo React reutiliza la instancia (mismo slotId).
  if (prevId !== speciesId) {
    setPrevId(speciesId);
    setUrlIndex(0);
    setLoaded(false);
    loadedSrc.current = null;
  }

  if (!speciesId || urlIndex >= urls.length) {
    return <div className={`${className} bg-poke-dark/30 rounded`} />;
  }

  const src = urls[urlIndex];
  const onLoad = () => { loadedSrc.current = src; setLoaded(true); };
  const onError = () => { if (loadedSrc.current !== src) setUrlIndex((i) => i + 1); };

  const primaryType = glow ? getSpecies(speciesId)?.types?.[0]?.toLowerCase() : null;
  const glowSize = glow === 'sm' || glow === 'lg' ? glow : 'md';
  const glowEl = primaryType ? (
    <span
      aria-hidden
      className={`absolute rounded-full pointer-events-none ${GLOW_CLASS[glowSize]} type-glow-${primaryType}`}
    />
  ) : null;

  if (!skeleton) {
    if (!glow) {
      return (
        <img src={src} alt={alt} className={className} loading="lazy" decoding="async" onLoad={onLoad} onError={onError} />
      );
    }
    return (
      <span className="relative inline-flex items-center justify-center shrink-0">
        {glowEl}
        <img src={src} alt={alt} className={`relative drop-shadow ${className}`} loading="lazy" decoding="async" onLoad={onLoad} onError={onError} />
      </span>
    );
  }

  // Variante con placeholder: contenedor con el tamaño, shimmer detrás y la
  // imagen encima (oculta hasta que carga).
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {glowEl}
      {!loaded && <span className="skeleton absolute inset-0 rounded-lg" />}
      <img
        src={src}
        alt={alt}
        className={`relative w-full h-full object-contain transition-opacity duration-200 ${glow ? 'drop-shadow' : ''} ${loaded ? 'opacity-100' : 'opacity-0'}`}
        loading="lazy"
        decoding="async"
        onLoad={onLoad}
        onError={onError}
      />
    </span>
  );
}

/** Icono del objeto recortado de la hoja de sprites de Showdown (24×24, 16 por fila). */
export function ItemSprite({ item, size = 24, className = '' }) {
  const num = item ? getItemSpritenum(item) : undefined;
  if (num == null) return null;

  const scale = size / 24;
  const left = (num % 16) * 24 * scale;
  const top = Math.floor(num / 16) * 24 * scale;

  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        background: `transparent url("${ITEM_SHEET}") no-repeat -${left}px -${top}px`,
        backgroundSize: `${16 * 24 * scale}px auto`,
        imageRendering: 'pixelated',
      }}
    />
  );
}
