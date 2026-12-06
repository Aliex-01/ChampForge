import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/** Modal centrado con fondo oscurecido, cierre con Escape y clic fuera. */
export function Modal({ open, onClose, title, children, widthClass = 'max-w-sm' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);

    // Bloquea el scroll del fondo mientras el modal está abierto (sin salto horizontal).
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const sbw = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (sbw > 0) document.body.style.paddingRight = `${sbw}px`;

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [open, onClose]);

  if (!open) return null;

  // Portal a <body>: evita que un ancestro con contexto de apilado (p. ej. el
  // sidebar sticky) deje el modal por debajo de otros elementos.
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up"
      onMouseDown={onClose}
    >
      <div
        className={`panel modal-pop w-full ${widthClass} p-4 sm:p-5 shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <h3 className="text-base sm:text-lg font-bold text-poke-pink leading-snug">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 -mr-1 -mt-1 rounded-lg text-gray-400 hover:text-white hover:bg-poke-accent/40 transition-colors shrink-0"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
