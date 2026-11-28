import { useState } from 'react';

/**
 * Muestra el valor de una estadística manteniendo su animación de cambio
 * original (`animate-fade-in-up`) y añadiendo un breve destello de color
 * verde si sube o rojo si baja.
 */
export function StatValue({ value, className = '', animateFade = true }) {
  const [prev, setPrev] = useState(value);
  const [dir, setDir] = useState(null);

  if (value !== prev) {
    setDir(value > prev ? 'up' : 'down');
    setPrev(value);
  }

  const flashCls = dir === 'up' ? 'stat-flash-up' : dir === 'down' ? 'stat-flash-down' : '';
  return (
    <div key={value} className={`${animateFade ? 'animate-fade-in-up' : ''} ${className}`}>
      <span className={flashCls}>{value}</span>
    </div>
  );
}
