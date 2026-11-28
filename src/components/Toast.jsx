import { useEffect, useRef, useState } from 'react';

/** Aviso flotante abajo a la derecha: entra deslizando y se auto-oculta con fade. */
export function Toast({ message, onClose, tone = 'info' }) {
  const [leaving, setLeaving] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!message) return;
    setLeaving(false);
    const t1 = setTimeout(() => setLeaving(true), 2500);
    const t2 = setTimeout(() => onCloseRef.current(), 2800);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [message]);

  if (!message) return null;

  const toneCls =
    tone === 'success' ? 'border-emerald-500/50 text-emerald-300'
    : tone === 'error' ? 'border-red-500/50 text-red-300'
    : 'border-poke-accent text-gray-100';

  const barCls =
    tone === 'success' ? 'bg-emerald-400'
    : tone === 'error' ? 'bg-red-400'
    : 'bg-poke-pink';

  return (
    <div className={`fixed bottom-4 right-4 z-[120] panel relative overflow-hidden px-4 py-3 text-sm shadow-2xl max-w-xs flex items-center gap-2 ${toneCls} ${leaving ? 'toast-out' : 'toast-in'}`}>
      {tone === 'success' && (
        <span className="check-pop font-bold text-emerald-400 shrink-0" aria-hidden>✓</span>
      )}
      <span className="min-w-0">{message}</span>
      <span key={message} className={`toast-progress absolute bottom-0 left-0 right-0 h-[3px] ${barCls}`} aria-hidden />
    </div>
  );
}
