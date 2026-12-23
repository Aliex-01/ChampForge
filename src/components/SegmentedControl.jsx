import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Control segmentado con la estética de la app: contenedor acolchado oscuro y
 * una pastilla rosa que se desliza hasta la opción activa. La pastilla se mide
 * sobre el botón activo, así encaja con cualquier ancho de etiqueta o idioma.
 */
export function SegmentedControl({ value, options, onChange, className = '', fluid = false }) {
  const ref = useRef(null);
  const [pill, setPill] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const c = ref.current;
    const el = c?.querySelector(`[data-seg="${CSS.escape(value)}"]`);
    if (!c || !el) return;
    const measure = () => setPill({ left: el.offsetLeft - c.clientLeft, width: el.offsetWidth });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, [value, options]);

  return (
    <div className={`max-w-full overflow-x-auto no-scrollbar ${fluid ? 'w-full' : 'inline-block'}`}>
      <div ref={ref} className={`relative ${fluid ? 'flex w-full' : 'inline-flex'} p-1 rounded-xl bg-poke-dark/50 border border-poke-accent/40 ${className}`}>
        <span
          aria-hidden
          className="absolute top-1 bottom-1 rounded-lg bg-[#d63653] transition-all duration-300 ease-out"
          style={{ left: pill.left, width: pill.width }}
        />
        {options.map((o) => (
          <button
            key={o.value}
            data-seg={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`relative z-10 ${fluid ? 'flex-1' : ''} px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm whitespace-nowrap transition-colors duration-200 ${o.value === value ? 'seg-active text-white font-semibold' : 'text-gray-200 hover:text-white'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
