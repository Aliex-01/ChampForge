import { useState, useRef, useLayoutEffect, useEffect, Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from './Logo';
import { useTeam } from '../store/teamStore';
import { useLang } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { useAuth } from '../lib/auth';
import { canSeeDevPages } from '../lib/devPages';
import { useRouteSeo } from '../lib/seo';
import { AccountMenu } from './AccountMenu';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { CommandPalette } from './CommandPalette';
import { Icon } from './Icons';

// Banderas en SVG (los emojis de bandera no se renderizan en Chrome/Edge sobre Windows).
// Misma caja para ambas (w-6 h-4); preserveAspectRatio="none" las estira para
// llenarla sin huecos, ya que España (3:2) y Reino Unido (2:1) no comparten proporción.
const flagClass = 'w-6 h-4 rounded-[2px] shrink-0 ring-1 ring-black/30';

function FlagES() {
  return (
    <svg viewBox="0 0 3 2" preserveAspectRatio="none" className={flagClass} aria-label="Español">
      <rect width="3" height="2" fill="#c60b1e" />
      <rect width="3" height="1" y="0.5" fill="#ffc400" />
    </svg>
  );
}

function FlagGB() {
  return (
    <svg viewBox="0 0 60 30" preserveAspectRatio="none" className={flagClass} aria-label="English">
      <clipPath id="flag-gb-s"><path d="M0,0 v30 h60 v-30 z" /></clipPath>
      {/* Contracambio: limita las diagonales rojas a cuadrantes alternos. */}
      <clipPath id="flag-gb-t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
      <g clipPath="url(#flag-gb-s)">
        <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#flag-gb-t)" stroke="#C8102E" strokeWidth="4" />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}

function FlagMX() {
  return (
    <svg viewBox="0 0 3 2" preserveAspectRatio="none" className={flagClass} aria-label="Español Latino">
      <rect width="1" height="2" x="0" fill="#006847" />
      <rect width="1" height="2" x="1" fill="#ffffff" />
      <rect width="1" height="2" x="2" fill="#ce1126" />
      <circle cx="1.5" cy="1" r="0.28" fill="#8b5a2b" />
    </svg>
  );
}

function FlagIT() {
  return (
    <svg viewBox="0 0 3 2" preserveAspectRatio="none" className={flagClass} aria-label="Italiano">
      <rect width="1" height="2" x="0" fill="#009246" />
      <rect width="1" height="2" x="1" fill="#ffffff" />
      <rect width="1" height="2" x="2" fill="#ce2b37" />
    </svg>
  );
}

const LANG_OPTIONS = [
  { code: 'es', short: 'ES', label: 'Español (ES)', Flag: FlagES },
  { code: 'es-419', short: 'LATAM', label: 'Español (LATAM)', Flag: FlagMX },
  { code: 'en', short: 'EN', label: 'English', Flag: FlagGB },
  { code: 'it', short: 'IT', label: 'Italiano', Flag: FlagIT },
];

function ThemeToggle({ theme, toggleTheme, t, compact = false }) {
  const label = theme === 'dark'
    ? t('Tema: Oscuro (clic para diurno)')
    : theme === 'light'
      ? t('Tema: Diurno (clic para automático)')
      : t('Tema: Automático (clic para oscuro)');
  const iconName = theme === 'light' ? 'sun' : theme === 'system' ? 'monitor' : 'moon';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className={`${compact ? 'p-1.5' : 'p-2'} rounded-lg border border-poke-accent text-gray-200 hover:bg-poke-accent/40 hover:border-poke-pink/60 transition-all duration-150 active:scale-95 inline-flex items-center justify-center shrink-0 cursor-pointer`}
    >
      <Icon name={iconName} className="w-4 h-4" />
    </button>
  );
}

function LanguagePicker({ lang, setLang, compact = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = LANG_OPTIONS.find((o) => o.code === lang) ?? LANG_OPTIONS[0];
  const CurrentFlag = current.Flag;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={current.label}
        className={`${compact ? 'px-2.5 py-1.5 text-xs sm:text-sm gap-1.5' : 'px-3 py-2 text-sm gap-2'} rounded-lg font-medium border border-poke-accent text-gray-200 hover:bg-poke-accent/40 hover:border-poke-pink/60 transition-all duration-150 active:scale-95 inline-flex items-center`}
      >
        <CurrentFlag />
        <span>{current.short}</span>
        <svg className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className="dropdown-unfold absolute right-0 mt-1.5 w-44 rounded-xl bg-poke-panel border border-poke-accent shadow-2xl p-1 z-50"
        >
          {LANG_OPTIONS.map(({ code, label, Flag }) => {
            const active = code === lang;
            return (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => { setLang(code); setOpen(false); }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                  active
                    ? 'bg-poke-pink/20 text-white'
                    : 'text-gray-200 hover:bg-poke-accent/50 hover:text-white'
                }`}
              >
                <Flag />
                <span className="flex-1 truncate">{label}</span>
                {active && <span className="text-poke-pink text-xs font-bold">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NavIcon({ name }) {
  const cls = 'w-4 h-4 shrink-0 opacity-80';
  const props = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.75', strokeLinecap: 'round', strokeLinejoin: 'round', className: cls, 'aria-hidden': true };
  switch (name) {
    case 'team':
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case 'speed':
      return <svg {...props}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>;
    case 'builds':
      return <svg {...props}><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 12 12 17 22 12" /><polyline points="2 17 12 22 22 17" /></svg>;
    case 'sets':
      return <svg {...props}><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>;
    case 'dex':
      return <svg {...props}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>;
    case 'coverage':
      return <svg {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>;
    case 'damage':
      return <svg {...props}><rect x="4" y="2" width="16" height="20" rx="2" /><line x1="8" y1="6" x2="16" y2="6" /><line x1="8" y1="11" x2="10" y2="11" /><line x1="14" y1="11" x2="16" y2="11" /><line x1="8" y1="15" x2="10" y2="15" /><line x1="14" y1="15" x2="16" y2="15" /><line x1="8" y1="19" x2="16" y2="19" /></svg>;
    case 'optimizer':
      return <svg {...props}><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></svg>;
    case 'analysis':
      return <svg {...props}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>;
    case 'replays':
      return <svg {...props}><circle cx="12" cy="12" r="10" /><polygon points="10 8 16 12 10 16 10 8" /></svg>;
    case 'preview':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15.5 14" /></svg>;
    case 'tournament':
      return <svg {...props}><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" /><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" /><path d="M4 22h16" /><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" /><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" /><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" /></svg>;
    default:
      return null;
  }
}

const NAV_ITEMS = [
  { to: '/', label: 'Equipo', icon: 'team', end: true },
  { to: '/speed', label: 'Speed Tier', icon: 'speed' },
  { to: '/builds', label: 'Builds Meta', icon: 'builds' },
  { to: '/sets', label: 'Mis Sets', icon: 'sets' },
  { to: '/dex', label: 'Pokédex', icon: 'dex' },
  { to: '/coverage', label: 'Cobertura', icon: 'coverage' },
  { to: '/damage', label: 'Calculadora', icon: 'damage' },
  { to: '/optimizer', label: 'Optimizador', icon: 'optimizer' },
  { to: '/analysis', label: 'Análisis', icon: 'analysis' },
  { to: '/replays', label: 'Repeticiones', icon: 'replays' },
  { to: '/preview', label: 'Team Preview', icon: 'preview' },
  { to: '/tournament', label: 'Equipos de torneo', icon: 'tournament' },
];

const visibleNavItems = (isAdmin) => NAV_ITEMS.filter((i) => !i.dev || canSeeDevPages(isAdmin));

// Enlaces de navegación, reutilizados en la barra de escritorio y en el menú móvil.
function NavLinks({ t, onNavigate }) {
  const { user } = useAuth();
  const location = useLocation();
  const ref = useRef(null);
  // Indicador deslizante: se mide sobre el enlace activo y se anima a su posición.
  const [ind, setInd] = useState({ top: 0, height: 0, show: false });

  useLayoutEffect(() => {
    const c = ref.current;
    const el = c?.querySelector('[aria-current="page"]');
    if (c && el) setInd({ top: el.offsetTop, height: el.offsetHeight, show: true });
    else setInd((s) => ({ ...s, show: false }));
  }, [location.pathname, user?.isAdmin]);

  return (
    <div ref={ref} className="relative flex flex-col gap-1">
      <span
        aria-hidden
        className={`absolute left-0 right-0 z-0 rounded-lg bg-poke-pink/20 border border-poke-pink/30 transition-all duration-300 ease-out ${ind.show ? 'opacity-100' : 'opacity-0'}`}
        style={{ top: ind.top, height: ind.height }}
      />
      {visibleNavItems(!!user?.isAdmin).map(({ to, label, icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `nav-link relative z-10 w-full justify-start inline-flex items-center gap-2.5 whitespace-nowrap ${isActive ? 'nav-link-active' : ''}`
          }
        >
          <NavIcon name={icon} />
          <span>{t(label)}</span>
        </NavLink>
      ))}
    </div>
  );
}

// Contenido del menú lateral: marca arriba, navegación, y abajo la cuenta.
function SidebarContent({ t, onNavigate, onClose }) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-4 h-16 border-b border-poke-accent/40">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 min-w-0 hover:opacity-90 transition-opacity">
          <Logo className="w-11 h-9 shrink-0" />
          <span className="text-base font-extrabold text-white leading-tight truncate tracking-tight">
            Champ<span className="text-poke-pink">Forge</span>
            <span className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Pokémon Champions</span>
          </span>
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Cerrar')}
            className="lg:hidden p-2 rounded-lg text-gray-300 hover:text-white hover:bg-poke-accent/40 transition-colors shrink-0"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-1">
        <NavLinks t={t} onNavigate={onNavigate} />
      </nav>
      <div className="border-t border-poke-accent/40 p-3">
        <AccountMenu />
      </div>
    </div>
  );
}

const REG_TEAM_TAGS = ['Reg M-D', 'Reg M-C', 'Reg M-B', 'Reg M-A'];
const CURRENT_REG_TAG = 'Reg M-D';
const PRESET_TEAM_TAGS = ['Rain', 'Sun', 'Trick Room', 'Tailwind', 'Balance', 'Torneo', 'Pruebas'];
const TAG_FILTER_KEY = 'champions-team-tag-filter';

export function Layout() {
  const { teams, activeTeamId, setActiveTeamId, createTeam, deleteTeam, renameTeam, setTeamTags, duplicateTeam } = useTeam();
  const { t, lang, setLang } = useLang();
  const { theme, toggleTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Atajo global Ctrl+K / ⌘+K para abrir la paleta rápida.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const activeTeam = teams.find((t) => t.id === activeTeamId);
  // Actualiza title/description/canonical/OG según la ruta y el idioma.
  useRouteSeo();

  // Diálogo activo y valor del input.
  const [dialog, setDialog] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [createReg, setCreateReg] = useState(CURRENT_REG_TAG);
  const [tagInput, setTagInput] = useState('');
  const [tagFilter, setTagFilter] = useState(() => {
    try { return localStorage.getItem(TAG_FILTER_KEY) || ''; } catch { return ''; }
  });
  // Menú de navegación colapsable en móvil/tablet y barra de acciones en móvil.
  const [navOpen, setNavOpen] = useState(false);
  const [teamActionsOpen, setTeamActionsOpen] = useState(false);
  const location = useLocation();

  // Bloquea scroll del fondo y permite cerrar el drawer con Escape.
  useEffect(() => {
    if (!navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') setNavOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [navOpen]);

  const updateTagFilter = (tg) => {
    setTagFilter(tg);
    try {
      if (tg) localStorage.setItem(TAG_FILTER_KEY, tg);
      else localStorage.removeItem(TAG_FILTER_KEY);
    } catch { /* ignore */ }
  };

  // Todas las etiquetas usadas: regulaciones primero (más reciente → antigua), luego el resto.
  const usedTagSet = new Set(teams.flatMap((tm) => tm.tags ?? []));
  const usedRegs = REG_TEAM_TAGS.filter((r) => usedTagSet.has(r));
  const usedOtherTags = [...usedTagSet].filter((tg) => !REG_TEAM_TAGS.includes(tg)).sort();
  const allUsedTags = [...usedRegs, ...usedOtherTags];
  const effectiveTagFilter = tagFilter && allUsedTags.includes(tagFilter) ? tagFilter : '';
  const visibleTeams = effectiveTagFilter
    ? teams.filter((tm) => (tm.tags ?? []).includes(effectiveTagFilter))
    : teams;

  const openCreate = () => {
    setNameInput(`Equipo ${teams.length + 1}`);
    setCreateReg(REG_TEAM_TAGS.includes(effectiveTagFilter) ? effectiveTagFilter : CURRENT_REG_TAG);
    setDialog('create');
  };
  const openRename = () => { if (activeTeam) { setNameInput(activeTeam.name); setDialog('rename'); } };
  const openTags = () => { if (activeTeam) { setTagInput(''); setDialog('tags'); } };
  const closeDialog = () => setDialog(null);

  const toggleTeamTag = (tag) => {
    if (!activeTeam) return;
    const cur = activeTeam.tags ?? [];
    const next = cur.includes(tag) ? cur.filter((x) => x !== tag) : [...cur, tag];
    setTeamTags(activeTeam.id, next);
  };

  const addCustomTag = () => {
    const clean = tagInput.trim();
    if (!clean || !activeTeam) return;
    const cur = activeTeam.tags ?? [];
    if (!cur.includes(clean)) setTeamTags(activeTeam.id, [...cur, clean]);
    setTagInput('');
  };

  const confirmDialog = () => {
    if (dialog === 'create') {
      const n = nameInput.trim();
      if (n) createTeam(n, createReg ? [createReg] : []);
    }
    else if (dialog === 'rename') { const n = nameInput.trim(); if (n && activeTeam) renameTeam(activeTeam.id, n); }
    else if (dialog === 'delete') { if (activeTeamId) deleteTeam(activeTeamId); }
    closeDialog();
  };

  return (
    <div className="min-h-screen flex">
      {/* Menú lateral (escritorio) */}
      <aside className="hidden lg:flex flex-col w-56 shrink-0 bg-poke-panel border-r border-poke-accent/50 sticky top-0 h-screen">
        <SidebarContent t={t} />
      </aside>

      {/* Drawer lateral (móvil y tablet) */}
      {navOpen && (
        <>
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] lg:hidden" onClick={() => setNavOpen(false)} />
          <aside className="fixed left-0 top-0 z-50 h-full w-72 max-w-[85vw] bg-poke-panel border-r border-poke-accent/50 shadow-2xl lg:hidden">
            <SidebarContent t={t} onNavigate={() => setNavOpen(false)} onClose={() => setNavOpen(false)} />
          </aside>
        </>
      )}

      {/* Columna principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Barra superior móvil/tablet (< lg): siempre limpia en 1 fila */}
        <div className="lg:hidden sticky top-0 z-40 h-14 px-3 sm:px-4 bg-poke-panel/95 backdrop-blur border-b border-poke-accent/50 flex items-center gap-2.5">
          <button
            type="button"
            aria-label={t('Menú')}
            onClick={() => setNavOpen(true)}
            className="p-2 -ml-1 rounded-lg border border-poke-accent text-gray-200 hover:bg-poke-accent/40 transition-colors active:scale-95"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <Link to="/" className="flex items-center gap-2 min-w-0">
            <Logo className="w-9 h-7 shrink-0" />
            <span className="font-extrabold text-white text-base tracking-tight truncate">Champ<span className="text-poke-pink">Forge</span></span>
          </Link>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t('Buscador rápido')}
              title={`${t('Buscador rápido')} (Ctrl+K)`}
              className="p-1.5 rounded-lg border border-poke-accent text-gray-200 hover:bg-poke-accent/40 hover:border-poke-pink/60 transition-all duration-150 active:scale-95 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Icon name="search" className="w-4 h-4" />
            </button>
            <ThemeToggle theme={theme} toggleTheme={toggleTheme} t={t} compact />
            <LanguagePicker lang={lang} setLang={setLang} compact />
          </div>
        </div>

        {/* Barra de equipo (en escritorio es la cabecera sticky única; en móvil/tablet va debajo sin ocupar pantalla fija) */}
        <header className="lg:sticky lg:top-0 z-30 bg-poke-panel/90 lg:bg-poke-panel/95 backdrop-blur border-b border-poke-accent/50">
          <div className="px-3 sm:px-4 py-2.5 lg:py-0 lg:min-h-16 flex items-center gap-2 lg:gap-3 flex-wrap">
            {/* Selector de equipo + filtro de etiquetas */}
            <div className="flex items-center gap-2 flex-1 sm:flex-none min-w-0 flex-wrap sm:flex-nowrap">
              <label className="hidden md:inline text-sm text-gray-400 shrink-0">{t('Equipo activo:')}</label>
              <Dropdown
                className="flex-1 sm:flex-none sm:w-auto min-w-[140px] sm:min-w-[180px]"
                value={activeTeamId ?? ''}
                options={visibleTeams.map((tm) => tm.id)}
                onChange={(id) => setActiveTeamId(id)}
                render={(id) => teams.find((tm) => tm.id === id)?.name ?? id}
              />
              {allUsedTags.length > 0 && (
                <Dropdown
                  className="w-auto min-w-[104px] sm:min-w-[130px]"
                  value={effectiveTagFilter}
                  options={['', ...allUsedTags]}
                  placeholder={t('Todas')}
                  onChange={(tg) => {
                    updateTagFilter(tg);
                    if (tg) {
                      const match = teams.find((tm) => (tm.tags ?? []).includes(tg));
                      if (match && !(activeTeam?.tags ?? []).includes(tg)) setActiveTeamId(match.id);
                    }
                  }}
                  render={(tg) => (tg ? (REG_TEAM_TAGS.includes(tg) ? tg : `#${tg}`) : t('Todas'))}
                />
              )}
              <button
                type="button"
                onClick={() => setTeamActionsOpen((v) => !v)}
                aria-expanded={teamActionsOpen}
                aria-label={t('Opciones del equipo')}
                className={`sm:hidden px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors shrink-0 ${
                  teamActionsOpen
                    ? 'border-poke-pink bg-poke-pink/15 text-poke-pink'
                    : 'border-poke-accent bg-poke-dark text-gray-200'
                }`}
              >
                {teamActionsOpen ? '×' : '⋯'}
              </button>
            </div>

            {/* Acciones de equipo (siempre visibles en tablet/escritorio; desplegables en móvil) */}
            <div className={`${teamActionsOpen ? 'flex' : 'hidden'} sm:flex items-center gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto`}>
              <button type="button" className="btn-secondary text-xs sm:text-sm px-2.5 sm:px-3 py-1.5 sm:py-1 border border-transparent active:scale-95" onClick={openCreate}>
                {t('+ Nuevo')}
              </button>
              <button type="button" className="btn-secondary text-xs sm:text-sm px-2.5 sm:px-3 py-1.5 sm:py-1 border border-transparent active:scale-95" onClick={openRename}>
                {t('Renombrar')}
              </button>
              <button
                type="button"
                className="btn-secondary text-xs sm:text-sm px-2.5 sm:px-3 py-1.5 sm:py-1 border border-transparent active:scale-95"
                onClick={() => { if (activeTeamId) duplicateTeam(activeTeamId); }}
              >
                {t('Duplicar')}
              </button>
              <button
                type="button"
                className={`btn-secondary text-xs sm:text-sm px-2.5 sm:px-3 py-1.5 sm:py-1 border active:scale-95 ${
                  (activeTeam?.tags?.length ?? 0) > 0
                    ? 'border-poke-pink/50 text-poke-pink'
                    : 'border-transparent'
                }`}
                onClick={openTags}
              >
                {t('Etiquetas')}
                {(activeTeam?.tags?.length ?? 0) > 0 ? ` (${activeTeam.tags.length})` : ''}
              </button>
              {teams.length > 1 && (
                <button type="button" className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border border-red-700/50 text-red-400 text-xs sm:text-sm hover:bg-red-900/30 transition-colors active:scale-95" onClick={() => setDialog('delete')}>
                  {t('Eliminar')}
                </button>
              )}
            </div>

            {/* Buscador rápido, tema e idioma en escritorio */}
            <div className="hidden lg:flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                title={`${t('Buscador rápido')} (Ctrl+K)`}
                className="px-2.5 py-2 rounded-lg border border-poke-accent text-gray-300 hover:bg-poke-accent/40 hover:border-poke-pink/60 transition-all duration-150 active:scale-95 inline-flex items-center gap-2 text-xs cursor-pointer"
              >
                <Icon name="search" className="w-3.5 h-3.5" />
                <kbd className="font-mono text-[10px] opacity-80">Ctrl+K</kbd>
              </button>
              <ThemeToggle theme={theme} toggleTheme={toggleTheme} t={t} />
              <LanguagePicker lang={lang} setLang={setLang} />
            </div>
          </div>
        </header>

      <main className="flex-1 min-h-screen max-w-7xl mx-auto w-full px-3 sm:px-4 py-4 sm:py-6">
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center py-24">
              <Logo className="w-12 h-10 animate-bounce" />
            </div>
          }
        >
          <div key={location.pathname} className="route-enter">
            <Outlet />
          </div>
        </Suspense>
      </main>

      <footer className="mt-auto border-t border-poke-accent/30 bg-poke-panel/40">
        <div className="max-w-7xl mx-auto px-4 py-6 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-start">
          <div className="flex items-center gap-3">
            <Logo className="w-11 h-9 shrink-0" />
            <div>
              <p className="text-sm font-bold text-white">
                Champ<span className="text-poke-pink">Forge</span>
              </p>
              <p className="text-xs text-gray-300 mt-0.5">
                {t('Constructor y análisis de equipos para VGC Champions.')}
              </p>
            </div>
          </div>
          <div className="text-xs sm:text-right">
            <span className="text-gray-400 uppercase tracking-wide text-[10px]">{t('Datos y código')}</span>
            <div className="flex flex-wrap gap-x-2 gap-y-1.5 mt-1.5 sm:justify-end">
              {[
                { href: 'https://pokeapi.co', label: 'PokéAPI' },
                { href: 'https://pokemonshowdown.com', label: 'Pokémon Showdown' },
                { href: 'https://www.smogon.com/stats/', label: 'Smogon Stats' },
                { href: 'https://github.com/pkmn', label: '@pkmn' },
                { href: 'https://pokepast.es', label: 'Poképaste' },
                { href: 'https://twitter.com/VGCPastes', label: 'VGCPastes' },
                { href: 'https://www.championslab.xyz', label: 'ChampionsLab' },
                { href: 'https://github.com/Aliex-01/ChampForge', label: 'GitHub' },
              ].map(({ href, label }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center py-1.5 px-1.5 rounded text-gray-300 hover:text-poke-pink transition-colors"
                >
                  {label}
                </a>
              ))}
            </div>
          </div>
        </div>
        <div className="border-t border-poke-accent/20 px-4 py-3 text-center text-[11px] text-gray-400">
          {t('Proyecto fan sin ánimo de lucro. Pokémon © Nintendo · Game Freak · The Pokémon Company.')}
        </div>
      </footer>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {/* Crear / Renombrar equipo */}
      <Modal open={dialog === 'create' || dialog === 'rename'} onClose={closeDialog} title={dialog === 'rename' ? t('Renombrar equipo') : t('Nuevo equipo')}>
        <form onSubmit={(e) => { e.preventDefault(); confirmDialog(); }}>
          <label className="block text-sm text-gray-400 mb-1">{t('Nombre del equipo')}</label>
          <input
            autoFocus
            className="input-field mb-4"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onFocus={(e) => e.target.select()}
            placeholder={t('Mi equipo')}
          />
          {dialog === 'create' && (
            <div className="mb-4">
              <div className="text-xs text-gray-400 uppercase mb-1.5">{t('Regulación')}</div>
              <div className="flex flex-wrap gap-1.5">
                {REG_TEAM_TAGS.map((reg) => {
                  const active = createReg === reg;
                  return (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setCreateReg(active ? '' : reg)}
                      className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-semibold'
                          : 'bg-poke-dark/60 border-poke-accent text-gray-300 hover:border-sky-400/50'
                      }`}
                    >
                      {active ? '✓ ' : ''}{reg}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary text-sm border border-transparent" onClick={closeDialog}>{t('Cancelar')}</button>
            <button type="submit" className="btn-primary text-sm" disabled={!nameInput.trim()}>
              {dialog === 'rename' ? t('Guardar') : t('Crear')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Etiquetas del equipo */}
      <Modal open={dialog === 'tags'} onClose={closeDialog} title={`${t('Etiquetas')} — ${activeTeam?.name ?? ''}`}>
        <div className="space-y-4">
          <div>
            <div className="text-xs text-gray-400 uppercase mb-2">{t('Regulación')}</div>
            <div className="flex flex-wrap gap-1.5">
              {REG_TEAM_TAGS.map((reg) => {
                const active = (activeTeam?.tags ?? []).includes(reg);
                return (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => toggleTeamTag(reg)}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                      active
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300 font-semibold'
                        : 'bg-poke-dark/60 border-poke-accent text-gray-300 hover:border-sky-400/50'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}{reg}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs text-gray-400 uppercase mb-2">{t('Etiquetas rápidas')}</div>
            <div className="flex flex-wrap gap-1.5">
              {[...new Set([...PRESET_TEAM_TAGS, ...(activeTeam?.tags ?? []).filter((x) => !REG_TEAM_TAGS.includes(x))])].map((tg) => {
                const active = (activeTeam?.tags ?? []).includes(tg);
                return (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => toggleTeamTag(tg)}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                      active
                        ? 'bg-poke-pink/20 border-poke-pink text-poke-pink font-medium'
                        : 'bg-poke-dark/60 border-poke-accent text-gray-300 hover:border-poke-pink/50'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}{tg}
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); addCustomTag(); }}
            className="flex gap-2"
          >
            <input
              className="input-field flex-1 text-sm"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder={t('Añadir etiqueta personalizada…')}
              maxLength={24}
            />
            <button type="submit" className="btn-primary text-sm" disabled={!tagInput.trim()}>
              {t('Añadir')}
            </button>
          </form>

          <div className="flex justify-end">
            <button type="button" className="btn-secondary text-sm border border-transparent" onClick={closeDialog}>
              {t('Cerrar')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Eliminar equipo */}
      <Modal open={dialog === 'delete'} onClose={closeDialog} title={t('Eliminar equipo')}>
        <p className="text-sm text-gray-300 mb-4">
          {t('¿Seguro que quieres eliminar')} <span className="font-semibold text-white">{activeTeam?.name}</span>{t('? Esta acción no se puede deshacer.')}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary text-sm border border-transparent" onClick={closeDialog}>{t('Cancelar')}</button>
          <button type="button" className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition-colors" onClick={confirmDialog}>
            {t('Eliminar')}
          </button>
        </div>
      </Modal>
    </div>
  );
}
