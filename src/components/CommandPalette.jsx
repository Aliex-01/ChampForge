import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTeam } from '../store/teamStore';
import { useLang } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { getCachedChampionsData, searchSpecies } from '../lib/championsData';
import { PokemonSprite } from './PokemonSprite';
import { Icon } from './Icons';

const ROUTE_ITEMS = [
  { to: '/', label: 'Equipo', keywords: 'constructor team builder' },
  { to: '/speed', label: 'Speed Tier', keywords: 'velocidad' },
  { to: '/builds', label: 'Builds Meta', keywords: 'smogon sets meta' },
  { to: '/sets', label: 'Mis Sets', keywords: 'guardados saved sets' },
  { to: '/dex', label: 'Pokédex', keywords: 'pokedex especies formato' },
  { to: '/coverage', label: 'Cobertura', keywords: 'tipos debilidades coverage' },
  { to: '/damage', label: 'Calculadora', keywords: 'daño damage calc' },
  { to: '/optimizer', label: 'Optimizador', keywords: 'evs stat points' },
  { to: '/analysis', label: 'Análisis', keywords: 'sinergias roles radar' },
  { to: '/replays', label: 'Repeticiones', keywords: 'replays showdown' },
  { to: '/preview', label: 'Team Preview', keywords: 'practica leads entrenador' },
  { to: '/tournament', label: 'Equipos de torneo', keywords: 'torneos vgcpastes' },
];

export function CommandPalette({ open, onClose }) {
  if (!open) return null;
  return <CommandPaletteInner onClose={onClose} />;
}

function CommandPaletteInner({ onClose }) {
  const navigate = useNavigate();
  const { teams, activeTeamId, setActiveTeamId } = useTeam();
  const { t } = useLang();
  const { theme, setTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(id);
  }, []);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = [];

    // 1. Secciones
    for (const r of ROUTE_ITEMS) {
      const label = t(r.label);
      if (!q || `${label} ${r.label} ${r.keywords}`.toLowerCase().includes(q)) {
        result.push({
          id: `route-${r.to}`,
          group: t('Navegación'),
          label,
          hint: r.to,
          action: () => navigate(r.to),
        });
      }
    }

    // 2. Equipos guardados
    for (const tm of teams) {
      if (!q || tm.name.toLowerCase().includes(q)) {
        const count = (tm.pokemon ?? []).filter((p) => p?.speciesId).length;
        result.push({
          id: `team-${tm.id}`,
          group: t('Equipos'),
          label: tm.name,
          hint: tm.id === activeTeamId ? `${count}/6 · ${t('Activo')}` : `${count}/6`,
          action: () => { setActiveTeamId(tm.id); navigate('/'); },
        });
      }
    }

    // 3. Acciones rápidas de tema
    const themeActions = [
      { mode: 'dark', label: t('Tema: Modo oscuro'), keywords: 'tema oscuro dark noche' },
      { mode: 'light', label: t('Tema: Modo diurno'), keywords: 'tema diurno claro light' },
      { mode: 'system', label: t('Tema: Automático (Sistema)'), keywords: 'tema sistema auto' },
    ];
    for (const ta of themeActions) {
      if (!q || `${ta.label} ${ta.keywords}`.toLowerCase().includes(q)) {
        result.push({
          id: `theme-${ta.mode}`,
          group: t('Acciones'),
          label: ta.label,
          hint: theme === ta.mode ? '✓' : '',
          action: () => setTheme(ta.mode),
        });
      }
    }

    // 4. Pokémon del formato (si el usuario escribió al menos 2 letras)
    const data = getCachedChampionsData();
    if (q.length >= 2 && data) {
      const mons = searchSpecies(q, data, 6);
      for (const sp of mons) {
        result.push({
          id: `mon-${sp.id}`,
          group: 'Pokédex',
          label: sp.name,
          speciesId: sp.id,
          hint: (sp.types ?? []).join(' / '),
          action: () => navigate(`/dex?q=${encodeURIComponent(sp.name)}`),
        });
      }
    }

    return result.slice(0, 14);
  }, [query, teams, activeTeamId, theme, t, navigate, setActiveTeamId, setTheme]);

  const safeCursor = items.length ? Math.min(cursor, items.length - 1) : 0;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor((c) => (items.length ? (c + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor((c) => (items.length ? (c - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[safeCursor]) {
        e.preventDefault();
        items[safeCursor].action();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, safeCursor, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('Buscador rápido')}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-poke-panel border border-poke-accent shadow-2xl overflow-hidden modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-poke-accent/50">
          <Icon name="search" className="w-4 h-4 text-gray-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCursor(0); }}
            placeholder={t('Ir a una sección, cambiar equipo o buscar Pokémon…')}
            className="flex-1 bg-transparent text-sm text-white placeholder:text-gray-400 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded border border-poke-accent text-gray-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">{t('Sin resultados.')}</p>
          ) : (
            items.map((item, idx) => {
              const active = idx === safeCursor;
              const prevGroup = idx > 0 ? items[idx - 1].group : null;
              return (
                <div key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setCursor(idx)}
                    onClick={() => { item.action(); onClose(); }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-left transition-colors cursor-pointer ${
                      active ? 'bg-poke-pink/20 text-white' : 'text-gray-200 hover:bg-poke-accent/40'
                    }`}
                  >
                    {item.speciesId && (
                      <PokemonSprite speciesId={item.speciesId} className="w-6 h-6 object-contain shrink-0" />
                    )}
                    <span className="flex-1 truncate font-medium">{item.label}</span>
                    {item.hint && <span className="text-xs text-gray-400 font-mono shrink-0">{item.hint}</span>}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-poke-accent/40 flex items-center justify-between text-[11px] text-gray-400">
          <span>↑↓ {t('Navegar')} · Enter {t('Abrir')}</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
