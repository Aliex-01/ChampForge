import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getLearnset, useLearnsets, localizeName, localizeMoveDesc, localizeAbilityDesc } from '../lib/championsData';
import { loadMetaBuilds } from '../lib/metaBuilds';
import { useTeam } from '../store/teamStore';
import { PokemonSprite, ItemSprite } from '../components/PokemonSprite';
import { MoveSearch } from '../components/MoveSearch';
import { Combobox } from '../components/Combobox';
import { Dropdown } from '../components/Dropdown';
import { SegmentedControl } from '../components/SegmentedControl';
import { Modal } from '../components/Modal';
import { Toast } from '../components/Toast';
import { useFlip } from '../lib/useFlip';
import { useLang } from '../lib/i18n';
import { TYPE_NAMES, getTypeEffectiveness } from '../lib/typeChart';

const STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const STAT_LABEL = {
  hp: 'PS', atk: 'Ata', def: 'Def', spa: 'AtaEsp', spd: 'DefEsp', spe: 'Vel',
};
const STAT_FILTER_KEYS = [...STAT_KEYS, 'bst'];

const bst = (s) => STAT_KEYS.reduce((a, k) => a + s.baseStats[k], 0);

// Tope visual de una estadística individual para la barra (200+ = llena).
const STAT_MAX = 200;
function statColor(v) {
  if (v >= 130) return 'bg-emerald-400';
  if (v >= 100) return 'bg-green-400';
  if (v >= 80) return 'bg-lime-400';
  if (v >= 60) return 'bg-yellow-400';
  if (v >= 40) return 'bg-orange-400';
  return 'bg-red-400';
}

/** Barra de estadística con etiqueta, valor y relleno coloreado por valor. */
function StatBar({ label, value, displayValue, animate, delay }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 shrink-0 text-[10px] font-medium text-gray-400">{label}</span>
      <span className="w-7 shrink-0 text-[10px] text-right tabular-nums text-gray-200">{displayValue ?? value}</span>
      <span className="flex-1 h-1.5 rounded-full bg-poke-dark/60 overflow-hidden">
        <span
          className={`block h-full rounded-full ${statColor(value)} ${animate ? 'grow-x' : ''}`}
          style={{ width: `${Math.min(100, (value / STAT_MAX) * 100)}%`, ...(animate && delay ? { animationDelay: `${delay}ms` } : {}) }}
        />
      </span>
    </div>
  );
}

/** Cuenta un número de 0 a `target` cuando se activa (respeta reduce-motion). */
function useCountUp(target, active, duration = 650) {
  const [val, setVal] = useState(() => (active ? 0 : target));
  useEffect(() => {
    if (!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const id = requestAnimationFrame(() => setVal(target));
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
      setVal(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration]);
  return val;
}

/** Barra de estadística cuyo número cuenta de 0 a su valor al aparecer. */
function CountUpStatBar({ label, value, delay }) {
  const shown = useCountUp(value, true);
  return <StatBar label={label} value={value} displayValue={shown} animate delay={delay} />;
}

/** Número suelto que cuenta de 0 a su valor al aparecer. */
function CountUp({ value }) {
  return <>{useCountUp(value, true)}</>;
}

const CATEGORY_STYLE = {
  Physical: 'bg-red-600 text-white',
  Special: 'bg-blue-600 text-white',
  Status: 'bg-gray-500 text-white',
};
const CATEGORY_LABEL = {
  Physical: 'Físico', Special: 'Especial', Status: 'Estado',
};

/** Debilidades, resistencias e inmunidades defensivas de un conjunto de tipos. */
function TypeMatchups({ types, typeChart }) {
  const { t } = useLang();
  const groups = useMemo(() => {
    const x4 = [], x2 = [], xHalf = [], xQuarter = [], x0 = [];
    for (const atk of TYPE_NAMES) {
      const m = getTypeEffectiveness(atk, types, typeChart);
      if (m === 4) x4.push(atk);
      else if (m === 2) x2.push(atk);
      else if (m === 0.5) xHalf.push(atk);
      else if (m === 0.25) xQuarter.push(atk);
      else if (m === 0) x0.push(atk);
    }
    return [
      { label: '×4', cls: 'text-red-400', list: x4 },
      { label: '×2', cls: 'text-orange-400', list: x2 },
      { label: '×½', cls: 'text-green-400', list: xHalf },
      { label: '×¼', cls: 'text-emerald-400', list: xQuarter },
      { label: '×0', cls: 'text-sky-400', list: x0 },
    ].filter((g) => g.list.length > 0);
  }, [types, typeChart]);

  if (groups.length === 0) return null;
  return (
    <div className="space-y-1.5">
      {groups.map((g) => (
        <div key={g.label} className="flex items-start gap-2">
          <span className={`w-7 shrink-0 text-xs font-mono font-bold pt-0.5 ${g.cls}`}>{g.label}</span>
          <div className="flex flex-wrap gap-1">
            {g.list.map((tp) => (
              <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>
                {t(tp)}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Card del grid, memoizada: no se re-renderiza al teclear en el buscador.
 *  `cv-card` salta su render cuando está fuera de pantalla. */
const PokedexCard = memo(function PokedexCard({ s, isMega, usage, onSelect }) {
  const { t, lang } = useLang();
  const abilityLabel = (a) => localizeName('abilities', a, lang);
  return (
    <div
      data-flip-id={s.id}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(s)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(s); } }}
      className="cv-card poke-hover-card card-lift panel p-3 flex items-center gap-3 group cursor-pointer hover:border-poke-pink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-poke-pink/60"
    >
      <div className="relative shrink-0 flex items-center justify-center">
        {s.types?.[0] && (
          <div className={`poke-glow-boost absolute inset-1 rounded-full blur-md pointer-events-none opacity-80 type-glow-${s.types[0].toLowerCase()}`} />
        )}
        <PokemonSprite speciesId={s.id} className="poke-sprite-hop relative w-14 h-14 object-contain" alt={s.name} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-white truncate">{s.name}</span>
          <span className="text-[10px] text-gray-400">#{s.num}</span>
          {isMega && (
            <span className="mega-badge ml-auto shrink-0 text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded bg-gradient-to-r from-poke-pink to-purple-500 text-white">
              MEGA
            </span>
          )}
        </div>
        <div className="flex gap-1 mt-0.5">
          {s.types.map((tp) => (
            <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>{t(tp)}</span>
          ))}
        </div>
        <div className="text-[10px] text-gray-400 mt-0.5 truncate">
          {s.abilities.map(abilityLabel).join(' · ')}
        </div>
        <div className="mt-1.5 flex flex-col gap-0.5">
          {STAT_KEYS.map((k) => <StatBar key={k} label={t(STAT_LABEL[k])} value={s.baseStats[k]} />)}
        </div>
        <div className="text-[10px] mt-1 flex items-center justify-between">
          {usage > 0 ? (
            <span className="text-gray-400 font-mono">
              {t('Uso')} <span className="text-poke-pink font-semibold">{usage.toFixed(1)}%</span>
            </span>
          ) : <span />}
          <span>
            <span className="text-gray-400">BST</span> <span className="text-poke-pink font-semibold">{bst(s)}</span>
          </span>
        </div>
      </div>
    </div>
  );
});

export function PokedexView({ data }) {
  const { t } = useLang();
  const [showCompare, setShowCompare] = useState(false);
  const [resultCount, setResultCount] = useState(null);

  return (
    <div className="page-enter">
      <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            {t('Pokédex del formato')}
          </h2>
          {resultCount != null && (
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-poke-pink/15 border border-poke-pink/35 text-poke-pink">
              {resultCount} Pokémon
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowCompare((v) => !v)}
          disabled={!data}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
            showCompare
              ? 'bg-[#d63653] text-white border-[#d63653]'
              : 'bg-poke-dark border-poke-accent text-gray-200 hover:border-poke-pink/60'
          }`}
        >
          {t('Comparar')} A vs B
        </button>
      </div>

      {data ? (
        <PokedexViewInner
          data={data}
          showCompare={showCompare}
          setShowCompare={setShowCompare}
          onCountChange={setResultCount}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr] items-start min-h-screen">
          {/* Skeleton: panel lateral de filtros en escritorio */}
          <div className="hidden lg:flex panel p-4 flex-col gap-4">
            <div className="space-y-1.5"><div className="skeleton h-3 w-20" /><div className="skeleton h-9 w-full rounded-lg" /></div>
            <div className="space-y-1.5"><div className="skeleton h-3 w-36" /><div className="skeleton h-9 w-full rounded-lg" /></div>
            <div className="space-y-1.5">
              <div className="skeleton h-3 w-16" />
              <div className="flex flex-wrap gap-1">
                {Array.from({ length: 12 }).map((_, i) => <div key={i} className="skeleton h-6 w-14 rounded" />)}
              </div>
            </div>
            <div className="space-y-2">
              <div className="skeleton h-3 w-32" />
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-6 w-full rounded" />)}
            </div>
          </div>
          {/* Skeleton: cuadrícula de tarjetas Pokédex */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="panel p-3 flex items-center gap-3">
                <div className="skeleton w-14 h-14 rounded-full shrink-0" />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="skeleton h-4 w-28" />
                  <div className="flex gap-1"><div className="skeleton h-4 w-12 rounded" /><div className="skeleton h-4 w-12 rounded" /></div>
                  <div className="skeleton h-2 w-full rounded" />
                  <div className="skeleton h-2 w-4/5 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PokedexViewInner({ data, showCompare, setShowCompare, onCountChange }) {
  const { t, lang } = useLang();
  const { activeTeam, updatePokemon } = useTeam();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') || '';

  const [query, setQuery] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery);
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    if (urlQuery) {
      setQuery(urlQuery);
      setDebouncedQuery(urlQuery);
    }
  }
  const [selTypes, setSelTypes] = useState([]);
  const [selMoves, setSelMoves] = useState([]);
  const [movePick, setMovePick] = useState('');
  const [moveType, setMoveType] = useState('');
  const [moveCats, setMoveCats] = useState(['Physical', 'Special']);
  const [ability, setAbility] = useState('');
  const [megaFilter, setMegaFilter] = useState('any');
  const [statMins, setStatMins] = useState({});
  const [sort, setSort] = useState('num');
  const [asc, setAsc] = useState(true);
  const [selected, setSelected] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cmpA, setCmpA] = useState('');
  const [cmpB, setCmpB] = useState('');
  const [builds, setBuilds] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const [toastTone, setToastTone] = useState('success');

  useEffect(() => {
    loadMetaBuilds().then((b) => { if (b) setBuilds(b); });
  }, []);

  // Debounce de la búsqueda: evita recalcular y re-medir el FLIP en cada tecla.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query), 150);
    return () => clearTimeout(id);
  }, [query]);

  // % de uso en Smogon por especie base (máximo entre forma base y sus megas).
  const usageByBaseId = useMemo(() => {
    const m = new Map();
    if (!builds?.pokemon) return m;
    for (const s of data.species) {
      const u = builds.pokemon[s.id]?.usage ?? 0;
      if (u <= 0) continue;
      const key = s.isMega && s.baseSpeciesId ? s.baseSpeciesId : s.id;
      m.set(key, Math.max(m.get(key) ?? 0, u));
    }
    return m;
  }, [builds, data.species]);

  const addSpeciesToTeam = (sp) => {
    if (!activeTeam) return;
    const emptyIdx = activeTeam.pokemon.findIndex((p) => !p.speciesId);
    if (emptyIdx < 0) {
      setToastTone('error');
      setToastMsg(t('Tu equipo activo está lleno (6/6).'));
      return;
    }
    const updates = {
      speciesId: sp.id,
      speciesName: sp.name,
      ability: sp.abilities?.[0] ?? '',
      item: sp.isMega ? (sp.megaStone ?? '') : '',
      preMegaAbility: sp.isMega ? (sp.baseAbilities?.[0] ?? '') : undefined,
      moves: ['', '', '', ''],
      level: 50,
    };
    updatePokemon(emptyIdx, updates);
    setToastTone('success');
    setToastMsg(`${sp.name} → Slot ${emptyIdx + 1}`);
  };

  // Ids de especie base que tienen al menos una megaevolución en el formato.
  const megaBaseIds = useMemo(() => {
    const toId = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
    const set = new Set();
    for (const s of data.species) {
      if (!s.isMega && !/-Mega/.test(s.name)) continue;
      const base = s.baseSpeciesId ?? toId(s.name.replace(/-Mega.*$/, '').replace(/-[FM]$/, ''));
      if (base) set.add(base);
    }
    return set;
  }, [data]);

  // Dex de especies base (sin megas, que comparten learnset y duplicarían filas).
  const baseSpecies = useMemo(
    () => data.species.filter((s) => !s.isMega && !/-Mega/.test(s.name)).sort((a, b) => a.num - b.num),
    [data]
  );

  const learnsets = useLearnsets();

  // Learnset por especie en un Set. Solo se construye cuando hay filtro de
  // movimientos o de tipo de ataque activo (evita crear ~240 Sets al montar sin necesidad).
  const filteringMoves = selMoves.length > 0 || Boolean(moveType);
  const learnsetSets = useMemo(() => {
    if (!filteringMoves || !learnsets) return null;
    const m = new Map();
    for (const s of baseSpecies) m.set(s.id, new Set(getLearnset(s.id, data)));
    return m;
  }, [baseSpecies, data, filteringMoves, learnsets]);

  const moveIdsOfType = useMemo(() => {
    if (!moveType || !data.moveData) return null;
    const allowed = moveCats.length ? new Set(moveCats) : null;
    const ids = new Set();
    for (const [id, md] of Object.entries(data.moveData)) {
      if (md.type !== moveType) continue;
      if (allowed && !allowed.has(md.category)) continue;
      ids.add(id);
    }
    return ids;
  }, [moveType, moveCats, data.moveData]);

  const results = useMemo(() => {
    const q = debouncedQuery.toLowerCase().trim().replace(/\s/g, '');
    const list = baseSpecies.filter((s) => {
      if (q && !s.name.toLowerCase().replace(/\s/g, '').includes(q) && !s.id.includes(q)) return false;
      if (selTypes.length && !selTypes.every((tp) => s.types.includes(tp))) return false;
      if (ability && !s.abilities.includes(ability)) return false;
      if (megaFilter !== 'any') {
        const has = megaBaseIds.has(s.id);
        if (megaFilter === 'yes' && !has) return false;
        if (megaFilter === 'no' && has) return false;
      }
      for (const k of STAT_FILTER_KEYS) {
        const min = statMins[k] ?? 0;
        if (min > 0 && (k === 'bst' ? bst(s) : s.baseStats[k]) < min) return false;
      }
      if (selMoves.length) {
        const ls = learnsetSets?.get(s.id);
        if (!ls || !selMoves.every((mid) => ls.has(mid))) return false;
      }
      if (moveType) {
        const ls = learnsetSets?.get(s.id);
        if (!ls || !moveIdsOfType) return false;
        let learns = false;
        for (const mid of ls) {
          if (moveIdsOfType.has(mid)) { learns = true; break; }
        }
        if (!learns) return false;
      }
      return true;
    });
    const cmp = (a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'num') return a.num - b.num;
      if (sort === 'usage') return (usageByBaseId.get(a.id) ?? 0) - (usageByBaseId.get(b.id) ?? 0);
      const va = sort === 'bst' ? bst(a) : a.baseStats[sort];
      const vb = sort === 'bst' ? bst(b) : b.baseStats[sort];
      return va - vb;
    };
    list.sort((a, b) => (asc ? cmp(a, b) : -cmp(a, b)));
    return list;
  }, [baseSpecies, debouncedQuery, selTypes, ability, selMoves, moveType, moveIdsOfType, learnsetSets, megaFilter, megaBaseIds, statMins, sort, asc, usageByBaseId]);

  const setStatMin = (k, v) =>
    setStatMins((m) => ({ ...m, [k]: Math.max(0, v) }));
  const anyStatMin = STAT_FILTER_KEYS.some((k) => (statMins[k] ?? 0) > 0);

  const toggleType = (tp) =>
    setSelTypes((cur) => (cur.includes(tp) ? cur.filter((x) => x !== tp) : cur.length >= 2 ? cur : [...cur, tp]));

  const addMove = (id) => {
    if (id && !selMoves.includes(id)) setSelMoves((m) => [...m, id]);
    setMovePick('');
  };
  const removeMove = (id) => setSelMoves((m) => m.filter((x) => x !== id));

  const toggleMoveCat = (cat) =>
    setMoveCats((cur) => (cur.includes(cat) ? cur.filter((c) => c !== cat) : [...cur, cat]));

  const clearAll = () => {
    setQuery(''); setSelTypes([]); setSelMoves([]); setMoveType(''); setMoveCats(['Physical', 'Special']); setAbility(''); setMegaFilter('any');
    setStatMins({});
  };
  const anyFilter = query || selTypes.length || selMoves.length || moveType || ability || megaFilter !== 'any' || anyStatMin;

  const moveLabel = (id) => localizeName('moves', data.moveNames[id] ?? id, lang);
  const abilityLabel = (a) => localizeName('abilities', a, lang);

  // Renderizado progresivo: monta 12 tarjetas iniciales y carga +24 al hacer scroll.
  const DEX_PAGE = 12;
  const DEX_STEP = 24;
  const resultsKey = `${debouncedQuery}|${selTypes.join(',')}|${ability}|${selMoves.join(',')}|${moveType}|${moveCats.join(',')}|${megaFilter}|${sort}|${asc}|${JSON.stringify(statMins)}`;
  const [visibleState, setVisibleState] = useState({ key: '', count: DEX_PAGE });
  const visibleCount = visibleState.key === resultsKey ? visibleState.count : DEX_PAGE;
  const visibleResults = useMemo(() => results.slice(0, visibleCount), [results, visibleCount]);
  const sentinelRef = useRef(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= results.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleState((prev) => ({
            key: resultsKey,
            count: (prev.key === resultsKey ? prev.count : DEX_PAGE) + DEX_STEP,
          }));
        }
      },
      { rootMargin: '320px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, results.length, resultsKey]);

  // Los Pokémon que permanecen tras filtrar se deslizan a su nueva posición.
  // Solo con listas pequeñas: medir cientos de cards en cada cambio sería caro.
  const gridRef = useFlip(visibleResults, results.length <= 60);

  // Megas y learnset del Pokémon abierto en el detalle.
  const detailMegas = useMemo(
    () => (selected ? data.species.filter((m) => m.isMega && m.baseSpeciesId === selected.id) : []),
    [selected, data]
  );

  const detailMoves = useMemo(
    () => (selected && learnsets ? getLearnset(selected.id, data) : []),
    [selected, data, learnsets]
  );

  const openDetail = (sp) => setSelected(sp);

  const cmpSpeciesA = useMemo(() => {
    if (cmpA) return data.species.find((s) => s.id === cmpA) ?? data.species[0] ?? null;
    return results[0] ?? data.species[0] ?? null;
  }, [cmpA, data.species, results]);

  const cmpSpeciesB = useMemo(() => {
    if (cmpB) return data.species.find((s) => s.id === cmpB) ?? data.species[1] ?? null;
    return results[1] ?? data.species[1] ?? null;
  }, [cmpB, data.species, results]);

  const speciesIds = useMemo(() => data.species.map((s) => s.id), [data.species]);
  const speciesLabel = (id) => data.species.find((s) => s.id === id)?.name ?? id;

  useEffect(() => {
    onCountChange(results.length);
  }, [results.length, onCountChange]);

  return (
    <>
      {/* Comparador A vs B */}
      {showCompare && cmpSpeciesA && cmpSpeciesB && (
        <div className="panel p-4 mb-4 animate-fade-in-up">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400">{t('Comparador A vs B')}</h3>
            <button type="button" onClick={() => setShowCompare(false)} className="text-xs text-gray-400 hover:text-white">×</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center mb-4">
            <div className="bg-poke-dark/60 border border-poke-accent/50 rounded-xl p-3 space-y-2">
              <Combobox
                items={speciesIds}
                value={cmpSpeciesA.id}
                getLabel={speciesLabel}
                onPick={setCmpA}
                placeholder={t('Buscar Pokémon...')}
              />
              <div className="flex items-center gap-3">
                <div className="relative shrink-0 flex items-center justify-center">
                  {cmpSpeciesA.types?.[0] && <div className={`absolute inset-1 rounded-full blur-md pointer-events-none type-glow-${cmpSpeciesA.types[0].toLowerCase()}`} />}
                  <PokemonSprite speciesId={cmpSpeciesA.id} className="relative w-14 h-14 object-contain" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-bold text-white truncate">{cmpSpeciesA.name}</div>
                  <div className="flex gap-1 mt-0.5">
                    {cmpSpeciesA.types.map((tp) => <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>{t(tp)}</span>)}
                  </div>
                  <div className="font-mono text-[11px] text-poke-pink mt-1">
                    BST {bst(cmpSpeciesA)}
                    {(builds?.pokemon?.[cmpSpeciesA.id]?.usage ?? 0) > 0 && ` · ${t('Uso')} ${builds.pokemon[cmpSpeciesA.id].usage.toFixed(1)}%`}
                  </div>
                </div>
              </div>
            </div>

            <div className="w-9 h-9 mx-auto rounded-full bg-poke-dark border border-poke-accent flex items-center justify-center text-[11px] font-extrabold text-gray-400">
              VS
            </div>

            <div className="bg-poke-dark/60 border border-poke-accent/50 rounded-xl p-3 space-y-2">
              <Combobox
                items={speciesIds}
                value={cmpSpeciesB.id}
                getLabel={speciesLabel}
                onPick={setCmpB}
                placeholder={t('Buscar Pokémon...')}
              />
              <div className="flex items-center md:flex-row-reverse gap-3">
                <div className="relative shrink-0 flex items-center justify-center">
                  {cmpSpeciesB.types?.[0] && <div className={`absolute inset-1 rounded-full blur-md pointer-events-none type-glow-${cmpSpeciesB.types[0].toLowerCase()}`} />}
                  <PokemonSprite speciesId={cmpSpeciesB.id} className="relative w-14 h-14 object-contain" />
                </div>
                <div className="min-w-0 flex-1 md:text-right">
                  <div className="text-base font-bold text-white truncate">{cmpSpeciesB.name}</div>
                  <div className="flex md:justify-end gap-1 mt-0.5">
                    {cmpSpeciesB.types.map((tp) => <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>{t(tp)}</span>)}
                  </div>
                  <div className="font-mono text-[11px] text-sky-400 mt-1">
                    BST {bst(cmpSpeciesB)}
                    {(builds?.pokemon?.[cmpSpeciesB.id]?.usage ?? 0) > 0 && ` · ${t('Uso')} ${builds.pokemon[cmpSpeciesB.id].usage.toFixed(1)}%`}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-poke-dark/60 border border-poke-accent/40 rounded-xl p-3 space-y-2">
            {STAT_KEYS.map((k) => {
              const va = cmpSpeciesA.baseStats[k];
              const vb = cmpSpeciesB.baseStats[k];
              return (
                <div key={k} className="grid grid-cols-[1fr_44px_1fr] gap-2.5 items-center">
                  <div className="flex items-center justify-end gap-2">
                    <div className="flex-1 h-2 rounded-full bg-black/40 overflow-hidden flex justify-end">
                      <div className={`h-full rounded-full transition-[width,background-color] duration-500 ease-out ${va >= vb ? 'bg-poke-pink' : 'bg-gray-600'}`} style={{ width: `${Math.min(100, (va / 200) * 100)}%` }} />
                    </div>
                    <span className={`font-mono text-xs w-7 text-right font-bold ${va >= vb ? 'text-white' : 'text-gray-500'}`}>{va}</span>
                  </div>
                  <div className="font-mono text-[11px] text-center text-gray-400 font-semibold">{t(STAT_LABEL[k])}</div>
                  <div className="flex items-center gap-2">
                    <span className={`font-mono text-xs w-7 font-bold ${vb >= va ? 'text-white' : 'text-gray-500'}`}>{vb}</span>
                    <div className="flex-1 h-2 rounded-full bg-black/40 overflow-hidden">
                      <div className={`h-full rounded-full transition-[width,background-color] duration-500 ease-out ${vb >= va ? 'bg-sky-400' : 'bg-gray-600'}`} style={{ width: `${Math.min(100, (vb / 200) * 100)}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* En móvil/tablet (< lg), botón para desplegar filtros sin tapar la lista */}
      <div className="lg:hidden mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          className={`btn-secondary text-xs px-3 py-2 inline-flex items-center gap-2 border ${
            filtersOpen || anyFilter ? 'border-poke-pink/60 text-poke-pink' : 'border-transparent'
          }`}
        >
          <span>{filtersOpen ? t('Ocultar filtros') : t('Mostrar filtros')}</span>
          {anyFilter ? (
            <span className="px-1.5 py-0.5 rounded-full bg-poke-pink/20 text-poke-pink text-[10px] font-bold leading-none">
              •
            </span>
          ) : null}
        </button>
        {anyFilter ? (
          <button type="button" onClick={clearAll} className="text-xs text-gray-300 hover:text-white px-2 py-1.5">
            {t('Limpiar filtros')}
          </button>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr] items-start">
        {/* Panel de filtros */}
        <div className={`${filtersOpen ? 'flex' : 'hidden'} lg:flex panel p-4 flex-col gap-4 lg:sticky lg:top-20`}>
          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
              {t('Nombre')}
            </label>
            <input className="input-field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Buscar Pokémon...')} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              {t('Movimientos que aprende')}
            </label>
            <MoveSearch
              moves={data.moves}
              names={data.moveNames}
              value={movePick}
              onPick={addMove}
              lang={lang}
              placeholder={t('Añadir movimiento...')}
            />
            {selMoves.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {selMoves.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => removeMove(id)}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-poke-pink/20 border border-poke-pink/50 text-poke-pink hover:bg-poke-pink/30 transition-colors"
                  >
                    {moveLabel(id)} <span aria-hidden>×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              {t('Aprende ataque de tipo')}
            </label>
            <Dropdown
              value={moveType}
              options={['', ...TYPE_NAMES]}
              onChange={setMoveType}
              render={(tp) => (tp ? t(tp) : t('Cualquiera'))}
            />
            {moveType && (
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {[
                  { id: 'Physical', label: 'Físico', activeCls: 'bg-red-600/20 border-red-500/60 text-red-300' },
                  { id: 'Special', label: 'Especial', activeCls: 'bg-blue-600/20 border-blue-500/60 text-blue-300' },
                  { id: 'Status', label: 'Estado', activeCls: 'bg-gray-500/20 border-gray-400/60 text-gray-200' },
                ].map((cat) => {
                  const active = moveCats.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleMoveCat(cat.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? cat.activeCls
                          : 'bg-poke-dark border-poke-accent text-gray-400 hover:border-poke-pink/60 hover:text-gray-200'
                      }`}
                    >
                      {t(cat.label)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              {t('Tipos')}
            </label>
            <div className="flex flex-wrap gap-1">
              {TYPE_NAMES.map((tp) => {
                const on = selTypes.includes(tp);
                return (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => toggleType(tp)}
                    aria-pressed={on}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium transition-all ${
                      on
                        ? `type-${tp.toLowerCase()} ring-2 ring-white`
                        : 'bg-poke-dark text-gray-200 border border-poke-accent/70 hover:border-poke-pink/60'
                    }`}
                  >
                    {!on && <span aria-hidden className={`w-2 h-2 rounded-full shrink-0 type-${tp.toLowerCase()}`} />}
                    {t(tp)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
              {t('Habilidad')}
            </label>
            <Combobox
              items={data.abilities}
              value={ability}
              getLabel={abilityLabel}
              onPick={setAbility}
              placeholder={t('Cualquiera')}
              clearable
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              {t('Megaevolución')}
            </label>
            <SegmentedControl
              fluid
              value={megaFilter}
              onChange={setMegaFilter}
              options={[
                { value: 'any', label: t('Cualquiera') },
                { value: 'yes', label: t('Con mega') },
                { value: 'no', label: t('Sin mega') },
              ]}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              {t('Estadística mínima')}
            </label>
            <div className="flex flex-col gap-1.5">
              {STAT_FILTER_KEYS.map((k) => {
                const max = k === 'bst' ? 720 : STAT_MAX;
                const label = k === 'bst' ? 'BST' : t(STAT_LABEL[k]);
                const val = statMins[k] ?? 0;
                return (
                  <div key={k} className="flex items-center gap-2">
                    <span className={`w-12 shrink-0 text-[11px] ${val > 0 ? 'text-poke-pink font-semibold' : 'text-gray-300'}`}>{label}</span>
                    <input
                      type="range"
                      aria-label={`${label} ${t('mínimo')}`}
                      min={0}
                      max={max}
                      step={5}
                      value={val}
                      onChange={(e) => setStatMin(k, Number(e.target.value))}
                      className="range-poke flex-1 min-w-0"
                      style={{ '--range-pct': `${(val / max) * 100}%` }}
                    />
                    <input
                      type="number"
                      min={0}
                      max={max}
                      value={val || ''}
                      placeholder="0"
                      onChange={(e) => setStatMin(k, Math.min(max, Number(e.target.value) || 0))}
                      className="no-spinner w-14 shrink-0 px-2 py-1 bg-poke-dark border border-poke-accent rounded-lg text-white text-xs text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-poke-pink/50"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {anyFilter ? (
            <button type="button" onClick={clearAll} className="btn-secondary text-sm border border-transparent">
              {t('Limpiar filtros')}
            </button>
          ) : null}
        </div>

        {/* Resultados */}
        <div>
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            <span className="text-sm text-gray-400">{results.length} {t('Pokémon')}</span>
            <div className="ml-auto flex items-center gap-1.5">
              <label className="text-xs text-gray-400">{t('Ordenar por')}</label>
              <Dropdown
                value={sort}
                options={['num', 'usage', 'name', ...STAT_KEYS, 'bst']}
                render={(v) => (v === 'num' ? t('Número') : v === 'usage' ? t('Uso (Smogon)') : v === 'bst' ? t('Total (BST)') : v === 'name' ? t('Nombre') : t(STAT_LABEL[v]))}
                onChange={(v) => {
                  setSort(v);
                  if (v === 'usage' || v === 'bst' || STAT_KEYS.includes(v)) setAsc(false);
                  else setAsc(true);
                }}
                className="w-40"
                expand
              />
              <button
                type="button"
                onClick={() => setAsc((v) => !v)}
                className="shrink-0 p-2 rounded-lg border border-poke-accent text-poke-pink hover:bg-poke-accent/40 transition-colors"
                title={asc ? t('Ascendente') : t('Descendente')}
                aria-label={asc ? t('Ascendente') : t('Descendente')}
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {asc ? (
                    <>
                      <path d="M4 6h7" />
                      <path d="M4 12h7" />
                      <path d="M4 18h9" />
                      <path d="M15 9l3 -3l3 3" />
                      <path d="M18 6v12" />
                    </>
                  ) : (
                    <>
                      <path d="M4 6h9" />
                      <path d="M4 12h7" />
                      <path d="M4 18h7" />
                      <path d="M15 15l3 3l3 -3" />
                      <path d="M18 6v12" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          </div>

          {results.length === 0 ? (
            <div className="panel p-10 text-center text-gray-400">{t('Ningún Pokémon coincide con los filtros.')}</div>
          ) : (
            <>
              <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                {visibleResults.map((s) => (
                  <PokedexCard
                    key={s.id}
                    s={s}
                    isMega={megaBaseIds.has(s.id)}
                    usage={usageByBaseId.get(s.id) ?? 0}
                    onSelect={openDetail}
                  />
                ))}
              </div>
              {visibleCount < results.length && <div ref={sentinelRef} className="h-8" aria-hidden />}
            </>
          )}
        </div>
      </div>

      {/* Detalle del Pokémon */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.name ?? ''} widthClass="max-w-2xl">
        {selected && (
          <div className="space-y-4">
            <div className="flex items-start gap-4 animate-fade-in-up">
              <PokemonSprite speciesId={selected.id} skeleton glow="lg" className="w-24 h-24 object-contain shrink-0" alt={selected.name} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-gray-500">#{selected.num}</span>
                  {selected.types.map((tp) => (
                    <span key={tp} className={`type-${tp.toLowerCase()} px-2 py-0.5 rounded text-xs font-medium`}>{t(tp)}</span>
                  ))}
                  {megaBaseIds.has(selected.id) && (
                    <span className="mega-badge text-[10px] font-bold tracking-wide px-1.5 py-0.5 rounded bg-gradient-to-r from-poke-pink to-purple-500 text-white">MEGA</span>
                  )}
                  {(builds?.pokemon?.[selected.id]?.usage ?? 0) > 0 && (
                    <span className="text-xs font-mono text-poke-pink">
                      {builds.pokemon[selected.id].usage.toFixed(1)}% {t('de uso')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => addSpeciesToTeam(selected)}
                    className="ml-auto btn-primary text-xs px-3 py-1.5"
                  >
                    + {t('Añadir al equipo')}
                  </button>
                </div>
                <div className="mt-2.5">
                  <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1">{t('Habilidades')}</div>
                  <div className="space-y-1.5">
                    {selected.abilities.map((a) => {
                      const desc = localizeAbilityDesc(a, lang);
                      return (
                        <div key={a} className="text-xs">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-poke-accent/40 border border-poke-accent text-gray-100 font-medium mr-1.5">
                            {abilityLabel(a)}
                          </span>
                          {desc && <span className="text-gray-400">{desc}</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 animate-fade-in-up" style={{ animationDelay: '70ms' }}>
              <div>
                <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">{t('Estadísticas')}</div>
                <div className="flex flex-col gap-1">
                  {STAT_KEYS.map((k, i) => <CountUpStatBar key={k} label={t(STAT_LABEL[k])} value={selected.baseStats[k]} delay={i * 50} />)}
                  <div className="flex items-center gap-2 mt-0.5 pt-1 border-t border-poke-accent/30">
                    <span className="w-10 shrink-0 text-[10px] font-semibold text-gray-300">BST</span>
                    <span className="w-7 shrink-0 text-[10px] text-right tabular-nums text-poke-pink font-semibold"><CountUp value={bst(selected)} /></span>
                  </div>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">{t('Debilidades y resistencias')}</div>
                <TypeMatchups types={selected.types} typeChart={data.typeChart} />
              </div>
            </div>

            {detailMegas.length > 0 && (
              <div className="animate-fade-in-up" style={{ animationDelay: '120ms' }}>
                <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">{t('Megaevolución')}</div>
                <div className="space-y-2.5">
                  {detailMegas.map((m) => {
                    const megaUsage = builds?.pokemon?.[m.id]?.usage ?? 0;
                    const typesChanged = m.types.join('/') !== selected.types.join('/');
                    return (
                      <div key={m.id} className="rounded-lg border border-poke-accent/40 bg-poke-dark/25 p-3 space-y-2.5">
                        <div className="flex items-start gap-3">
                          <PokemonSprite speciesId={m.id} skeleton glow className="w-16 h-16 object-contain shrink-0" alt={m.name} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-white text-sm">{m.name}</span>
                              {m.types.map((tp) => (
                                <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>{t(tp)}</span>
                              ))}
                              {megaUsage > 0 && (
                                <span className="text-[11px] font-mono text-poke-pink">{megaUsage.toFixed(1)}%</span>
                              )}
                              <span className="text-[10px] text-gray-400">
                                <span className="text-gray-500">BST</span> <span className="text-poke-pink font-semibold"><CountUp value={bst(m)} /></span>
                              </span>
                              <button
                                type="button"
                                onClick={() => addSpeciesToTeam(m)}
                                className="ml-auto btn-secondary text-xs px-2.5 py-1 border border-poke-pink/40 text-poke-pink hover:bg-poke-pink/15"
                              >
                                + {t('Añadir')}
                              </button>
                            </div>
                            {m.megaStone && (
                              <div className="flex items-center gap-1.5 text-xs text-gray-300 mt-1">
                                <ItemSprite item={m.megaStone} size={18} />
                                <span>{localizeName('items', m.megaStone, lang)}</span>
                              </div>
                            )}
                            {m.abilities.length > 0 && (
                              <div className="mt-1.5 space-y-1">
                                {m.abilities.map((a) => {
                                  const desc = localizeAbilityDesc(a, lang);
                                  return (
                                    <div key={a} className="text-xs">
                                      <span className="inline-block px-2 py-0.5 rounded-full bg-poke-pink/15 border border-poke-pink/40 text-poke-pink font-medium mr-1.5">
                                        {abilityLabel(a)}
                                      </span>
                                      {desc && <span className="text-gray-400">{desc}</span>}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className={typesChanged ? 'grid sm:grid-cols-2 gap-3' : ''}>
                          <div className="flex flex-col gap-1">
                            {STAT_KEYS.map((k, i) => <CountUpStatBar key={k} label={t(STAT_LABEL[k])} value={m.baseStats[k]} delay={i * 50} />)}
                          </div>
                          {typesChanged && (
                            <div>
                              <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">{t('Debilidades y resistencias')}</div>
                              <TypeMatchups types={m.types} typeChart={data.typeChart} />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Learnset */}
            <div className="animate-fade-in-up" style={{ animationDelay: '160ms' }}>
              <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
                {t('Movimientos')} ({detailMoves.length})
              </div>
              <div className="max-h-56 overflow-auto rounded-lg border border-poke-accent/40">
                <table className="w-full text-xs border-collapse">
                  <thead className="text-gray-400 uppercase text-[10px] text-left sticky top-0 bg-poke-panel z-10">
                    <tr>
                      <th className="px-2 py-1.5 font-semibold">{t('Nombre')}</th>
                      <th className="px-2 py-1.5 font-semibold">{t('Tipo')}</th>
                      <th className="px-2 py-1.5 font-semibold">{t('Cat.')}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">{t('Pot.')}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">{t('Prec.')}</th>
                      <th className="px-2 py-1.5 font-semibold">{t('Efecto')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailMoves.length === 0 ? (
                      <tr><td colSpan={6} className="px-2 py-4 text-center text-gray-500">{t('Sin movimientos')}</td></tr>
                    ) : (
                      detailMoves.map((id, i) => {
                        const md = data.moveData?.[id];
                        return (
                          <tr key={id} className={`border-t border-poke-accent/20 ${i % 2 ? 'bg-white/[0.02]' : ''}`}>
                            <td className="px-2 py-1.5 font-medium whitespace-nowrap text-gray-100">{moveLabel(id)}</td>
                            <td className="px-2 py-1.5">
                              {md && <span className={`type-${md.type.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>{t(md.type)}</span>}
                            </td>
                            <td className="px-2 py-1.5">
                              {md && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${CATEGORY_STYLE[md.category] ?? ''}`}>
                                  {t(CATEGORY_LABEL[md.category] ?? md.category)}
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono">{md && md.power > 0 ? md.power : '—'}</td>
                            <td className="px-2 py-1.5 text-right font-mono">{md && md.accuracy != null ? `${md.accuracy}%` : '—'}</td>
                            <td className="px-2 py-1.5 text-gray-400 min-w-[10rem]">{localizeMoveDesc(id, md?.desc, lang)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} tone={toastTone} />
    </>
  );
}
