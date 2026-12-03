import { useState } from 'react';

const SPARK_OFFSETS = [
  ['0px', '-18px'],
  ['16px', '-10px'],
  ['16px', '10px'],
  ['0px', '18px'],
  ['-16px', '10px'],
  ['-16px', '-10px'],
];

/** Icono SVG de estrella (rellena o contorno). */
export function StarIcon({ filled, className = 'w-4 h-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

/**
 * Botón de favorito con animación de estallido dorado (`fav-burst` + chispas)
 * al activar. Reutilizado en Equipos de torneo y Mis Sets.
 */
export function FavoriteButton({
  active,
  onToggle,
  ariaLabel,
  title,
  iconClassName = 'w-4 h-4',
  className = '',
  stopPropagation = false,
}) {
  const [bursting, setBursting] = useState(false);

  const handleClick = (e) => {
    if (stopPropagation) e.stopPropagation();
    const adding = !active;
    onToggle(e);
    if (adding) {
      setBursting(true);
      setTimeout(() => setBursting(false), 480);
    }
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={title}
      onClick={handleClick}
      className={`relative p-1.5 rounded-lg transition-all active:scale-90 shrink-0 cursor-pointer ${
        bursting ? 'fav-burst' : ''
      } ${
        active
          ? 'text-amber-400 hover:bg-amber-400/10'
          : 'text-gray-500 hover:text-amber-300 hover:bg-white/5'
      } ${className}`}
    >
      <StarIcon filled={active} className={iconClassName} />
      {bursting && SPARK_OFFSETS.map(([tx, ty], i) => (
        <span
          key={i}
          className="fav-spark"
          style={{ top: '50%', left: '50%', '--tx': tx, '--ty': ty }}
          aria-hidden
        />
      ))}
    </button>
  );
}
