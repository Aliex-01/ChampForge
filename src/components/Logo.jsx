/** Logo de ChampForge: yunque de forja estilizado con motivo Poké Ball (SVG vectorial puro). */
export function Logo({ className = 'w-8 h-8' }) {
  return (
    <svg viewBox="9 28 82 46" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="ChampForge">
      {/* Parte superior del yunque (coral) */}
      <path
        d="M31.2 31.3H89.5V35.1L78.5 38.2V41.6L70.8 45.7H56.1A6.7 6.7 0 0 0 43.9 45.7H25C16.2 43.2 11.8 38.2 10.4 33.8H31.2V31.3Z"
        fill="#ea4158"
      />
      {/* Base del yunque (acero claro en oscuro, acero forjado en diurno) */}
      <path
        d="M31.6 50.4H43.8A6.7 6.7 0 0 0 56.2 50.4H67.8C64.8 57.5 67.5 62.5 77.1 65.5V70.8H61A12.2 12.2 0 0 0 39 70.8H22.9V65.5C32.5 62.5 35.2 57.5 31.6 50.4Z"
        fill="var(--logo-base, #f1f3fb)"
      />
      {/* Núcleo central estilo Poké Ball */}
      <circle cx="50" cy="48.2" r="4.2" fill="var(--logo-base, #f1f3fb)" />
    </svg>
  );
}
