import { useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTeam } from '../store/teamStore';
import { calcAllStats } from '../lib/stats';
import { getSpecies, localizeName } from '../lib/championsData';
import { loadMetaBuilds } from '../lib/metaBuilds';
import { PokemonSprite } from '../components/PokemonSprite';
import { Dropdown } from '../components/Dropdown';
import { useFlip } from '../lib/useFlip';
import { useLang } from '../lib/i18n';
import { usePersistedState } from '../lib/usePersistedState';
import { TYPE_NAMES } from '../lib/typeChart';

const CUSTOM_KEY = 'speedtier-custom';
const TOP_KEY = 'speedtier-topN';
const TOP_OPTIONS = [25, 50, 75, 100, 150, 0]; // 0 = todos los de Smogon

// Color por benchmark para distinguir las variantes de un vistazo.
const BENCHMARK_COLOR = {
  'Máx +Nat': 'text-green-400',
  'Máx neutra': 'text-blue-400',
  '0 neutra': 'text-amber-400',
  '0 −Nat': 'text-red-400',
};

// Habilidades que multiplican la Velocidad bajo una condición (no Speed Boost).
const SPEED_ABILITIES = {
  Chlorophyll: 2, 'Swift Swim': 2, 'Sand Rush': 2, 'Slush Rush': 2,
  'Surge Surfer': 2, Unburden: 2, 'Quick Feet': 1.5,
};

// Fallback de tiers solo mientras carga builds.json (si Smogon no está disponible).
const KEPT_TIERS = new Set(['S', 'A', 'B']);

const MAX_IVS = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };

// Habilidad que duplica la Velocidad bajo cada clima.
const WEATHER_SPEED_ABILITY = {
  sun: 'Chlorophyll',
  rain: 'Swift Swim',
  snow: 'Slush Rush',
  sand: 'Sand Rush',
};

const WEATHER_LABEL = {
  sun: 'Sol',
  rain: 'Lluvia',
  snow: 'Nieve',
  sand: 'Arena',
};

/** Velocidad a nivel 50 con la inversión y naturaleza dadas (modo champions = stat points). */
function speedOf(base, spe, nature) {
  return calcAllStats(base, { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe }, MAX_IVS, nature, 50, 'champions').spe;
}

const BENCHMARKS = [
  { spe: 32, nature: 'Jolly', label: 'Máx +Nat', neutral: false },
  { spe: 32, nature: 'Docile', label: 'Máx neutra', neutral: true },
  { spe: 0, nature: 'Docile', label: '0 neutra', neutral: true },
  { spe: 0, nature: 'Brave', label: '0 −Nat', neutral: false },
];

/** Representante preferido al colapsar formas: forma base (no mega, nombre más corto). */
function preferRep(a, b) {
  if (!!a.isMega !== !!b.isMega) return a.isMega ? b : a;
  return a.name.length <= b.name.length ? a : b;
}

export function SpeedTierView({ data }) {
  if (!data) {
    return (
      <div className="page-enter min-h-screen space-y-4">
        <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">Speed Tier</h2>
        </div>

        {/* Skeleton: resumen de velocidad del equipo */}
        <div className="panel p-4 space-y-3">
          <div className="skeleton h-4 w-56" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-lg bg-poke-dark/60 border border-poke-accent/40 p-2.5 flex items-center gap-2.5">
                <div className="skeleton w-10 h-10 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="skeleton h-3.5 w-24" />
                  <div className="skeleton h-3 w-32" />
                </div>
                <div className="skeleton h-6 w-10 rounded shrink-0" />
              </div>
            ))}
          </div>
        </div>

        {/* Skeleton: modificadores y filtros */}
        <div className="panel p-3 flex flex-wrap gap-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="skeleton h-8 w-24 rounded-lg" />
          ))}
        </div>

        {/* Skeleton: tabla de Speed Tiers */}
        <div className="panel overflow-hidden">
          <div className="bg-poke-dark border-b border-poke-accent/70 px-3 py-2.5 flex items-center gap-4">
            <div className="skeleton h-3 w-6" />
            <div className="skeleton h-3 w-24 flex-1" />
            <div className="skeleton h-3 w-12" />
            <div className="skeleton h-3 w-1/4 hidden sm:block" />
          </div>
          <div className="divide-y divide-poke-accent/30">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="px-3 py-2.5 flex items-center gap-4">
                <div className="skeleton h-3 w-6 shrink-0" />
                <div className="flex flex-wrap gap-2 flex-1">
                  <div className="flex items-center gap-2 rounded-lg px-2 py-1 bg-poke-dark/60 border border-poke-accent/30">
                    <div className="skeleton w-9 h-9 rounded-full shrink-0" />
                    <div className="space-y-1">
                      <div className="skeleton h-3 w-20" />
                      <div className="skeleton h-2.5 w-12" />
                    </div>
                  </div>
                </div>
                <div className="skeleton h-4 w-10 shrink-0" />
                <div className="w-1/4 hidden sm:block space-y-1.5">
                  <div className="skeleton h-2 rounded-full" style={{ width: `${92 - i * 8}%` }} />
                  <div className="skeleton h-3 w-16 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
  return <SpeedTierInner data={data} />;
}

function SpeedTierInner({ data }) {
  const { activeTeam } = useTeam();
  const { t, lang } = useLang();
  const [searchParams] = useSearchParams();
  const monParam = searchParams.get('mon');
  const [tailwind, setTailwind] = useState(false);
  const [weather, setWeather] = useState('none');
  const [trickRoom, setTrickRoom] = useState(false);
  const [unburden, setUnburden] = useState(false);
  const [showNeutral, setShowNeutral] = useState(false);
  const [showAbilities, setShowAbilities] = useState(false);
  const [showScarf, setShowScarf] = useState(false);
  const [builds, setBuilds] = useState(null);
  const [rawTopN, setTopN] = usePersistedState(TOP_KEY, 50);
  const topN = TOP_OPTIONS.includes(rawTopN) ? rawTopN : 50;
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [speedMin, setSpeedMin] = useState('');
  const [speedMax, setSpeedMax] = useState('');
  useEffect(() => { loadMetaBuilds().then(setBuilds); }, []);
  const [customState, setCustomState] = usePersistedState(CUSTOM_KEY, { include: [], exclude: [] });
  const userInclude = useMemo(() => new Set(customState?.include ?? []), [customState]);
  const userExclude = useMemo(() => new Set(customState?.exclude ?? []), [customState]);

  const addPokemon = (id) => {
    setCustomState((cur) => ({
      include: [...new Set([...(cur?.include ?? []), id])],
      exclude: (cur?.exclude ?? []).filter((x) => x !== id),
    }));
  };
  const removePokemon = (id) => {
    setCustomState((cur) => ({
      include: (cur?.include ?? []).filter((x) => x !== id),
      exclude: [...new Set([...(cur?.exclude ?? []), id])],
    }));
  };
  const resetCustom = () => { setCustomState({ include: [], exclude: [] }); };

  const benchmarks = useMemo(() => (showNeutral ? BENCHMARKS : BENCHMARKS.filter((b) => !b.neutral)), [showNeutral]);

  // Ranking de uso de Smogon (ordenado de mayor a menor % de uso).
  const usageRankedIds = useMemo(() => {
    if (!builds?.pokemon) return [];
    const validIds = new Set(data.species.map((s) => s.id));
    return Object.entries(builds.pokemon)
      .filter(([id]) => validIds.has(id))
      .sort((a, b) => b[1].usage - a[1].usage)
      .map(([id]) => id);
  }, [builds, data.species]);

  const topUsageSet = useMemo(() => {
    if (usageRankedIds.length === 0) return null;
    const slice = topN > 0 ? usageRankedIds.slice(0, topN) : usageRankedIds;
    return new Set(slice);
  }, [usageRankedIds, topN]);

  // Entradas de referencia (benchmarks). NO dependen de Tailwind/clima/TR/unburden,
  // así que se calculan una vez y no se rehacen en cada toggle del entorno.
  const benchmarkEntries = useMemo(() => {
    const entries = [];

    // Pokémon de referencia incluidos: Top N de uso en Smogon (+ añadidos manuales, − excluidos).
    // Si Smogon aún no ha publicado la regulación actual, también incluimos automáticamente
    // los Pokémon nuevos que aún no figuran en builds.json (por tier, o todos si topN=0).
    const buildsOutdated = !!(builds?.format && data.format && !builds.format.startsWith(data.format));
    const isIncluded = (sp) => {
      if (userExclude.has(sp.id)) return false;
      if (userInclude.has(sp.id)) return true;
      if (topUsageSet) {
        if (topUsageSet.has(sp.id)) return true;
        if (buildsOutdated && !builds.pokemon?.[sp.id]) {
          return topN === 0 || KEPT_TIERS.has(sp.tier ?? '');
        }
        return false;
      }
      return KEPT_TIERS.has(sp.tier ?? '');
    };

    // Colapsa formas del mismo Pokémon (mismo nº de dex) que comparten velocidad base
    // (megas con misma velocidad, Tauros de Paldea, Basculegion ♂/♀, etc.).
    const collapseSkip = new Set();
    const rep = new Map();
    for (const sp of data.species) {
      if (!isIncluded(sp) || userInclude.has(sp.id)) continue;
      const k = `${sp.num}-${sp.baseStats.spe}`;
      const cur = rep.get(k);
      if (!cur) { rep.set(k, sp); continue; }
      const keep = preferRep(cur, sp) === cur ? cur : sp;
      collapseSkip.add(keep === cur ? sp.id : cur.id);
      rep.set(k, keep);
    }

    // % de uso de Choice Scarf según los datos de Smogon (por id de Pokémon).
    const scarfPct = (id) =>
      builds?.pokemon?.[id]?.items.find((it) => it.name === 'Choice Scarf')?.pct ?? 0;

    // 4 entradas (o menos según toggle) por cada Pokémon del formato.
    for (const sp of data.species) {
      if (!isIncluded(sp) || collapseSkip.has(sp.id)) continue;
      // Habilidad que aumenta la velocidad (Clorofila, Nado Rápido, etc.).
      const spdAbility = sp.abilities?.find((a) => SPEED_ABILITIES[a]);
      for (const b of benchmarks) {
        entries.push({
          key: `${sp.id}-${b.label}`,
          name: sp.name,
          speciesId: sp.id,
          types: sp.types,
          baseSpe: sp.baseStats.spe,
          speed: speedOf(sp.baseStats, b.spe, b.nature),
          variant: b.label,
          isTeam: false,
        });
      }
      // Filas extra con el aumento de la habilidad (siempre, no según el clima).
      // Solo con inversión en Velocidad (sin las de 0 EVs ni naturaleza negativa).
      if (spdAbility && showAbilities) {
        const mult = SPEED_ABILITIES[spdAbility];
        for (const b of benchmarks) {
          if (b.spe === 0) continue;
          entries.push({
            key: `${sp.id}-${b.label}-${spdAbility}`,
            name: sp.name,
            speciesId: sp.id,
            types: sp.types,
            baseSpe: sp.baseStats.spe,
            speed: Math.floor(speedOf(sp.baseStats, b.spe, b.nature) * mult),
            variant: b.label,
            isTeam: false,
            boostAbility: spdAbility,
          });
        }
      }
      // Filas extra con Choice Scarf (×1.5) para portadores frecuentes en Smogon (>20%).
      if (showScarf && scarfPct(sp.id) > 20) {
        for (const b of benchmarks) {
          if (b.spe === 0) continue;
          entries.push({
            key: `${sp.id}-${b.label}-scarf`,
            name: sp.name,
            speciesId: sp.id,
            types: sp.types,
            baseSpe: sp.baseStats.spe,
            speed: Math.floor(speedOf(sp.baseStats, b.spe, b.nature) * 1.5),
            variant: b.label,
            isTeam: false,
            boostItem: 'Choice Scarf',
          });
        }
      }
    }

    return entries;
  }, [data, benchmarks, showAbilities, showScarf, builds, userInclude, userExclude, topUsageSet, topN]);

  const { groups, summary, shownIds } = useMemo(() => {
    const entries = [];

    // Tus Pokémon con la velocidad de su spread (Tailwind y clima solo afectan aquí).
    for (const p of activeTeam?.pokemon ?? []) {
      if (!p.speciesId) continue;
      const sp = getSpecies(p.speciesId);
      if (!sp) continue;
      const baseSpe = calcAllStats(sp.baseStats, p.evs, p.ivs, p.nature, 50, p.evMode ?? 'champions').spe;
      const weatherBoost = weather !== 'none' && p.ability === WEATHER_SPEED_ABILITY[weather];
      const unburdenBoost = unburden && p.ability === 'Unburden';
      const envMult = (tailwind ? 2 : 1) * (weatherBoost ? 2 : 1) * (unburdenBoost ? 2 : 1);
      const baseTags = [
        `${p.nature}${p.evs.spe ? ` · ${p.evs.spe} Spe` : ''}`,
        tailwind ? '+Tailwind' : '',
        weatherBoost ? `+${WEATHER_LABEL[weather].split(' ')[1]}` : '',
        unburdenBoost ? `+${localizeName('abilities', 'Unburden', lang)}` : '',
      ].filter(Boolean).join(' ');

      // Con Choice Scarf: dos filas (con la Scarf y sin ella, por Desarme/Truco).
      const scarfVariants = p.item === 'Choice Scarf'
        ? [{ mult: 1.5, label: ' · con Scarf' }, { mult: 1, label: ' · sin Scarf' }]
        : [{ mult: 1, label: '' }];

      for (const sv of scarfVariants) {
        entries.push({
          key: `team-${p.slotId}${sv.label}`,
          name: p.speciesName,
          speciesId: p.speciesId,
          types: sp.types,
          baseSpe: sp.baseStats.spe,
          speed: Math.floor(baseSpe * envMult * sv.mult),
          variant: `${baseTags}${sv.label}`,
          isTeam: true,
        });
      }
    }

    entries.push(...benchmarkEntries);

    const out = [];

    // Tus Pokémon siempre en filas en solitario.
    for (const e of entries) {
      if (e.isTeam) out.push({ key: e.key, speed: e.speed, items: [e], hasTeam: true });
    }

    // El resto agrupados por velocidad BASE + benchmark (solo se juntan los que
    // comparten velocidad base, no los que coinciden por casualidad). Hasta 3 por fila.
    const byKey = new Map();
    for (const e of entries) {
      if (e.isTeam) continue;
      const k = `${e.baseSpe}-${e.variant}-${e.boostAbility ?? ''}-${e.boostItem ?? ''}`;
      const arr = byKey.get(k);
      if (arr) arr.push(e);
      else byKey.set(k, [e]);
    }
    for (const [k, items] of byKey) {
      const speed = items[0].speed;
      for (let i = 0; i < items.length; i += 4) {
        out.push({ key: `${k}-${i}`, speed, items: items.slice(i, i + 4), hasTeam: false });
      }
    }

    // Ordenar por velocidad; en empate, tu equipo primero.
    out.sort((a, b) => {
      const d = trickRoom ? a.speed - b.speed : b.speed - a.speed;
      return d !== 0 ? d : Number(b.hasTeam) - Number(a.hasTeam);
    });

    // Rango de velocidad (mín 0 −Nat … máx +Nat) de cada amenaza del formato.
    const threatRange = new Map();
    for (const e of entries) {
      if (e.isTeam || e.boostAbility || e.boostItem) continue;
      const cur = threatRange.get(e.speciesId) ?? { min: Infinity, max: -Infinity };
      cur.min = Math.min(cur.min, e.speed);
      cur.max = Math.max(cur.max, e.speed);
      threatRange.set(e.speciesId, cur);
    }
    const threats = [...threatRange.values()];

    // Resumen: comparamos tu velocidad contra el RANGO de cada amenaza.
    // supera = ganas incluso a su máximo · pierde = ni a su mínimo llegas · resto = depende de EVs.
    const summary = entries
      .filter((e) => e.isTeam && !e.variant.includes('sin Scarf'))
      .map((e) => {
        let faster = 0, slower = 0, depends = 0;
        for (const t of threats) {
          // Bajo Trick Room actúa antes el más lento, así que se invierte.
          const beats = trickRoom ? e.speed < t.min : e.speed > t.max;
          const loses = trickRoom ? e.speed > t.max : e.speed < t.min;
          if (beats) faster++;
          else if (loses) slower++;
          else depends++;
        }
        return {
          key: e.key,
          name: e.name,
          speciesId: e.speciesId,
          speed: e.speed,
          scarfNote: e.variant.includes('con Scarf') ? ' (Scarf)' : e.variant.includes('sin Scarf') ? ' (sin Scarf)' : '',
          position: out.findIndex((g) => g.key === e.key) + 1,
          faster,
          tie: depends,
          slower,
          total: threats.length,
        };
      });

    const shownIds = new Set(entries.filter((e) => !e.isTeam).map((e) => e.speciesId));

    return { groups: out, summary, shownIds };
  }, [activeTeam, tailwind, weather, trickRoom, unburden, lang, benchmarkEntries]);

  const hasTableFilters = Boolean(searchQuery.trim() || typeFilter || speedMin !== '' || speedMax !== '');
  const clearTableFilters = () => {
    setSearchQuery('');
    setTypeFilter('');
    setSpeedMin('');
    setSpeedMax('');
  };

  const visibleGroups = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const minV = speedMin === '' ? null : parseInt(speedMin, 10);
    const maxV = speedMax === '' ? null : parseInt(speedMax, 10);
    if (!q && !typeFilter && minV == null && maxV == null) return groups;

    const out = [];
    for (const g of groups) {
      // Tus Pokémon siempre permanecen visibles para comparar su velocidad con lo filtrado.
      if (g.hasTeam) {
        out.push(g);
        continue;
      }
      if (minV != null && !Number.isNaN(minV) && g.speed < minV) continue;
      if (maxV != null && !Number.isNaN(maxV) && g.speed > maxV) continue;
      if (!q && !typeFilter) {
        out.push(g);
        continue;
      }
      const matched = g.items.filter((e) => {
        if (typeFilter && !e.types.includes(typeFilter)) return false;
        if (q && !e.name.toLowerCase().includes(q) && !e.speciesId.includes(q.replace(/\s+/g, ''))) return false;
        return true;
      });
      if (matched.length > 0) {
        out.push({ ...g, items: matched });
      }
    }
    return out;
  }, [groups, searchQuery, typeFilter, speedMin, speedMax]);

  const maxSpeed = Math.max(1, ...groups.map((g) => g.speed));

  // Renderizado progresivo de filas dentro de la tabla para no bloquear el hilo principal.
  const SPEED_PAGE = 30;
  const SPEED_STEP = 40;
  const filterKey = `${searchQuery}|${typeFilter}|${speedMin}|${speedMax}|${tailwind}|${weather}|${trickRoom}|${unburden}`;
  const [rowsState, setRowsState] = useState({ key: '', count: SPEED_PAGE });
  const renderedCount = rowsState.key === filterKey ? rowsState.count : SPEED_PAGE;
  const shownGroups = useMemo(() => visibleGroups.slice(0, renderedCount), [visibleGroups, renderedCount]);

  // Las filas se deslizan a su nueva posición al reordenar (solo con listas manejables).
  const flipBodyRef = useFlip(shownGroups, shownGroups.length <= 60);

  // id de fila a partir de su key (sin caracteres problemáticos para el DOM).
  const tableScrollRef = useRef(null);
  const sentinelRowRef = useRef(null);

  useEffect(() => {
    const el = sentinelRowRef.current;
    const root = tableScrollRef.current;
    if (!el || !root || renderedCount >= visibleGroups.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setRowsState((prev) => ({
            key: filterKey,
            count: (prev.key === filterKey ? prev.count : SPEED_PAGE) + SPEED_STEP,
          }));
        }
      },
      { root, rootMargin: '240px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [renderedCount, visibleGroups.length, filterKey]);

  const rowId = (key) => `speedrow-${key.replace(/[^a-z0-9]/gi, '-')}`;
  const scrollToRowEl = (key) => {
    const container = tableScrollRef.current;
    const el = document.getElementById(rowId(key));
    if (!container || !el) return;
    // Scroll SOLO dentro del contenedor de la tabla (sin mover la página).
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const top = container.scrollTop + (eRect.top - cRect.top) - (container.clientHeight - eRect.height) / 2;
    container.scrollTo({ top, behavior: 'smooth' });
    // Quita el resalte de cualquier fila anterior para no acumular varias.
    container.querySelectorAll('.row-flash').forEach((r) => r.classList.remove('row-flash'));
    void el.offsetWidth; // reinicia la animación
    el.classList.add('row-flash');
  };
  const goToRow = (key) => {
    const idx = visibleGroups.findIndex((g) => g.key === key);
    if (idx >= renderedCount) {
      setRowsState({ key: filterKey, count: idx + 15 });
      setTimeout(() => scrollToRowEl(key), 30);
    } else {
      scrollToRowEl(key);
    }
  };

  // Si se llega desde un atajo del Team Builder (?mon=speciesId), centra su fila.
  useEffect(() => {
    if (!monParam) return;
    const entry = summary.find((s) => s.speciesId === monParam);
    if (!entry) return;
    const id = setTimeout(() => goToRow(entry.key), 180);
    return () => clearTimeout(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monParam]);

  // Reordenamiento animado (FLIP): cuando las filas cambian de posición al togglear
  // un modificador, se deslizan suavemente a su nuevo sitio en vez de saltar.
  // Se omite con listas muy largas (>60 grupos) para evitar forced-reflow pesado.
  const prevRects = useRef(new Map());
  useLayoutEffect(() => {
    const container = tableScrollRef.current;
    if (!container) return;
    if (shownGroups.length > 60 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      prevRects.current = new Map();
      return;
    }
    const rows = container.querySelectorAll('tr[id^="speedrow-"]');
    const newRects = new Map();
    rows.forEach((row) => {
      const rect = row.getBoundingClientRect();
      newRects.set(row.id, rect);
      const prev = prevRects.current.get(row.id);
      if (prev) {
        const dy = prev.top - rect.top;
        if (Math.abs(dy) > 1) {
          row.style.transition = 'none';
          row.style.transform = `translateY(${dy}px)`;
          requestAnimationFrame(() => {
            row.style.transition = 'transform 0.35s ease';
            row.style.transform = '';
          });
        }
      }
    });
    prevRects.current = newRects;
  }, [shownGroups]);

  const toggleWeather = (w) => setWeather((cur) => (cur === w ? 'none' : w));

  return (
    <div className="page-enter">
      <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          Speed Tier
        </h2>
      </div>

      {/* Panel de modificadores agrupado en 2 filas limpias */}
      <div className="panel p-3.5 mb-4 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">{t('Campo')}</span>
          <ToggleChip label="≋ Tailwind" active={tailwind} onClick={() => setTailwind((v) => !v)} />
          <ToggleChip label={t(WEATHER_LABEL.sun)} active={weather === 'sun'} onClick={() => toggleWeather('sun')} />
          <ToggleChip label={t(WEATHER_LABEL.rain)} active={weather === 'rain'} onClick={() => toggleWeather('rain')} />
          <ToggleChip label={t(WEATHER_LABEL.snow)} active={weather === 'snow'} onClick={() => toggleWeather('snow')} />
          <ToggleChip label={t(WEATHER_LABEL.sand)} active={weather === 'sand'} onClick={() => toggleWeather('sand')} />
          <ToggleChip label={`⧗ ${t('Trick Room')}`} active={trickRoom} onClick={() => setTrickRoom((v) => !v)} />
          <ToggleChip label={`❧ ${localizeName('abilities', 'Unburden', lang)}`} active={unburden} onClick={() => setUnburden((v) => !v)} />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/[0.06]">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">{t('Referencias')}</span>
          <ToggleChip label={t('Habilidades')} active={showAbilities} onClick={() => setShowAbilities((v) => !v)} />
          <ToggleChip label="Choice Scarf" active={showScarf} onClick={() => setShowScarf((v) => !v)} />
          <ToggleChip label={t('Spreads Neutros')} active={showNeutral} onClick={() => setShowNeutral((v) => !v)} />
        </div>
      </div>

      {summary.length > 0 && (
        <div className="panel p-4 mb-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('Resumen de velocidad de tu equipo')}</div>
            {trickRoom && (
              <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-poke-pink/15 border border-poke-pink/40 text-poke-pink">
                Trick Room
              </span>
            )}
          </div>

          {/* Regla visual horizontal de velocidad */}
          {(() => {
            const rulerMax = Math.max(220, ...summary.map((s) => s.speed));
            const zones = trickRoom
              ? [
                  { label: 'Scarf / TW (171+)', left: 0, width: 22 },
                  { label: 'Rápido (121–170)', left: 22, width: 23 },
                  { label: 'Bulky (61–120)', left: 45, width: 28 },
                  { label: 'Trick Room (≤60)', left: 73, width: 27, last: true },
                ]
              : [
                  { label: 'Trick Room (≤60)', left: 0, width: 27 },
                  { label: 'Bulky (61–120)', left: 27, width: 28 },
                  { label: 'Rápido (121–170)', left: 55, width: 23 },
                  { label: 'Scarf / TW (171+)', left: 78, width: 22, last: true },
                ];
            return (
              <div className={`relative h-20 rounded-xl bg-poke-dark/70 border overflow-hidden mb-3 transition-[border-color,box-shadow] duration-300 ${
                trickRoom ? 'border-purple-500/60 ring-2 ring-purple-500/20' : 'border-poke-accent/50'
              }`}>
                {zones.map((z) => (
                  <div
                    key={z.label}
                    className={`absolute top-0 bottom-0 px-1.5 py-1 text-[9px] font-bold uppercase tracking-wide text-gray-500 truncate transition-[left,width] duration-500 ease-out ${z.last ? '' : 'border-r border-dashed border-poke-accent/50'}`}
                    style={{ left: `${z.left}%`, width: `${z.width}%` }}
                  >
                    {z.label}
                  </div>
                ))}
                {summary.map((s, idx) => {
                  const rawPct = Math.min(94, Math.max(6, (s.speed / rulerMax) * 100));
                  const pct = trickRoom ? 100 - rawPct : rawPct;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => {
                        if (hasTableFilters) {
                          clearTableFilters();
                          setTimeout(() => goToRow(s.key), 60);
                        } else {
                          goToRow(s.key);
                        }
                      }}
                      title={`${t(s.name)}: ${s.speed} Spe`}
                      className="absolute bottom-1.5 -translate-x-1/2 flex flex-col items-center group cursor-pointer transition-[left,transform] duration-500 ease-out hover:scale-110 hover:z-20"
                      style={{ left: `${pct}%`, zIndex: 10 + idx }}
                    >
                      <PokemonSprite speciesId={s.speciesId} glow="sm" className="w-9 h-9 object-contain drop-shadow" />
                      <span className={`font-mono text-[10px] font-bold text-white px-1.5 py-0 rounded-full -mt-1 leading-tight transition-colors duration-300 ${
                        trickRoom ? 'bg-purple-500' : 'bg-poke-pink'
                      }`}>
                        {s.speed}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {summary.map((s) => {
              const totalRef = Math.max(1, s.faster + s.tie + s.slower);
              const fastPct = (s.faster / totalRef) * 100;
              const tiePct = (s.tie / totalRef) * 100;
              const slowPct = (s.slower / totalRef) * 100;
              const primary = getSpecies(s.speciesId)?.types?.[0]?.toLowerCase();
              return (
                <button
                  type="button"
                  key={s.key}
                  onClick={() => {
                    if (hasTableFilters) {
                      clearTableFilters();
                      setTimeout(() => goToRow(s.key), 60);
                    } else {
                      goToRow(s.key);
                    }
                  }}
                  title={t('Ver en la tabla')}
                  className="group bg-poke-dark/55 border border-white/[0.07] hover:border-poke-pink/45 rounded-xl p-2.5 text-left w-full transition-all hover:-translate-y-0.5 active:scale-[0.98]"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="relative shrink-0 flex items-center justify-center">
                      {primary && <div className={`absolute inset-0.5 rounded-full blur-sm pointer-events-none type-glow-${primary}`} />}
                      <PokemonSprite speciesId={s.speciesId} className="relative w-10 h-10 object-contain drop-shadow" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          <span className="text-slate-500 font-mono mr-1">#{s.position}</span>
                          {t(s.name)}
                          {s.scarfNote && <span className="text-slate-400 font-normal"> {t(s.scarfNote.trim())}</span>}
                        </span>
                        <span className="font-mono text-base font-extrabold text-poke-pink shrink-0 leading-none">{s.speed}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        <span className="text-emerald-400 font-medium">{s.faster} {t('supera')}</span>
                        {' · '}<span className="text-amber-300">{s.tie} {t('depende')}</span>
                        {' · '}<span className="text-red-400">{s.slower} {t('pierde')}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex h-1.5 rounded-full overflow-hidden bg-black/50 mt-2">
                    <div className="bg-emerald-500 transition-[width] duration-500 ease-out" style={{ width: `${fastPct}%` }} />
                    <div className="bg-amber-400 transition-[width] duration-500 ease-out" style={{ width: `${tiePct}%` }} />
                    <div className="bg-red-500/80 transition-[width] duration-500 ease-out" style={{ width: `${slowPct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="panel p-3 mb-3 flex flex-wrap items-center gap-2">
        <Dropdown
          className="w-44 shrink-0"
          value={String(topN)}
          options={TOP_OPTIONS.map(String)}
          onChange={(v) => setTopN(parseInt(v, 10))}
          render={(v) => {
            const n = parseInt(v, 10);
            return n === 0
              ? `${t('Todos')} (${usageRankedIds.length || 'Smogon'})`
              : `Top ${n} Smogon`;
          }}
        />
        <input
          className="input-field flex-1 min-w-[11rem]"
          placeholder={t('Buscar Pokémon en la tabla…')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <Dropdown
          className="w-40 shrink-0"
          value={typeFilter}
          options={['', ...TYPE_NAMES]}
          placeholder={t('Todos los tipos')}
          render={(ty) => (ty ? ty : t('Todos los tipos'))}
          onChange={setTypeFilter}
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs text-gray-400">{t('Vel.')}</span>
          <input
            type="number"
            min={0}
            className="no-spinner input-field w-20 text-center"
            placeholder={t('Mín')}
            value={speedMin}
            onChange={(e) => setSpeedMin(e.target.value)}
          />
          <span className="text-gray-500">–</span>
          <input
            type="number"
            min={0}
            className="no-spinner input-field w-20 text-center"
            placeholder={t('Máx')}
            value={speedMax}
            onChange={(e) => setSpeedMax(e.target.value)}
          />
        </div>
        {hasTableFilters && (
          <button
            type="button"
            className="btn-secondary text-xs py-1.5 px-3"
            onClick={clearTableFilters}
          >
            {t('Limpiar')}
          </button>
        )}
      </div>

      <div className="panel overflow-hidden">
        <div ref={tableScrollRef} className="max-h-[72vh] overflow-auto">
        <table className="w-full min-w-[540px] text-sm">
          <thead className="bg-poke-dark border-b border-poke-accent/70 sticky top-0 z-10 text-[11px] uppercase tracking-wider text-gray-400">
            <tr>
              <th scope="col" className="text-left px-3 py-2.5 w-12 font-semibold">#</th>
              <th scope="col" className="text-left px-3 py-2.5 font-semibold">{t('Pokémon')}</th>
              <th scope="col" className="text-right px-3 py-2.5 w-20 font-semibold">{t('Vel.')}</th>
              <th scope="col" className="text-left px-3 py-2.5 w-[28%] font-semibold">
                <span className="sr-only">{t('Barra de velocidad')}</span>
              </th>
            </tr>
          </thead>
          <tbody ref={flipBodyRef}>
            {visibleGroups.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-gray-400">
                  {t('Ningún Pokémon coincide con los filtros.')}
                </td>
              </tr>
            ) : shownGroups.map((g, i) => {
              const barColor = g.hasTeam
                ? 'bg-poke-pink'
                : g.items[0].boostItem
                  ? 'bg-sky-400'
                  : g.items[0].boostAbility
                    ? 'bg-amber-400/80'
                    : 'bg-sky-500/45';
              return (
              <tr
                key={g.key}
                id={rowId(g.key)}
                data-flip-id={g.key}
                className={`border-t border-poke-accent/30 transition-colors hover:bg-white/[0.03] ${g.hasTeam ? 'bg-poke-pink/10 border-l-4 border-l-poke-pink' : i % 2 ? 'bg-white/[0.015]' : ''}`}
              >
                <td className="px-3 py-2 text-xs font-mono text-gray-400 align-top pt-3">{i + 1}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-2">
                    {g.items.map((e) => (
                      <div
                        key={e.key}
                        className={`flex items-center gap-2 min-w-0 rounded-lg px-2 py-1 border ${
                          e.isTeam
                            ? 'bg-poke-pink/15 border-poke-pink/50'
                            : 'bg-poke-dark/60 border-poke-accent/40'
                        }`}
                      >
                        <PokemonSprite speciesId={e.speciesId} glow="sm" className="w-10 h-10 object-contain shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                            {t(e.name)}
                            {e.isTeam && <span className="text-[10px] font-medium text-poke-pink">{t('(equipo)')}</span>}
                          </div>
                          <div className="flex gap-1 mt-0.5">
                            {e.types.map((tp) => (
                              <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[9px] font-medium leading-none`}>
                                {tp}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2 text-right align-top pt-2.5">
                  <span className={`inline-block px-2.5 py-0.5 rounded-md font-mono font-bold text-sm ${
                    g.hasTeam
                      ? 'bg-poke-pink text-white'
                      : 'bg-poke-dark text-gray-100 border border-poke-accent/50'
                  }`}>
                    {g.speed}
                  </span>
                </td>
                <td className="px-3 py-2 align-top pt-2.5">
                  <div className="h-2 rounded-full bg-black/35 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{
                        width: `${(g.speed / maxSpeed) * 100}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                    <span className={`px-1.5 py-0.5 rounded bg-poke-dark/70 border border-poke-accent/40 text-[10px] leading-none truncate max-w-full ${BENCHMARK_COLOR[g.items[0].variant] ?? 'text-gray-400'}`}>
                      {[...new Set(g.items.map((e) => t(e.variant)))].join(' / ')}
                    </span>
                    {g.items[0].boostAbility && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-medium leading-none">
                        {localizeName('abilities', g.items[0].boostAbility, lang)}
                      </span>
                    )}
                    {g.items[0].boostItem && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300 text-[10px] font-medium leading-none">
                        {localizeName('items', g.items[0].boostItem, lang)}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
              );
            })}
            {renderedCount < visibleGroups.length && (
              <tr ref={sentinelRowRef}>
                <td colSpan={4} className="py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setRowsState({ key: filterKey, count: renderedCount + SPEED_STEP })}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    {t('Mostrar más')} ({renderedCount} / {visibleGroups.length})
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <div className="panel p-3 mt-4">
        <h3 className="font-semibold text-sm mb-2">{t('Personalizar tabla')}</h3>
        <div className="flex flex-wrap gap-2 items-start">
          <SpeciesPicker species={data.species.filter((s) => !shownIds.has(s.id))} placeholder={t('+ Añadir Pokémon a la tabla')} onPick={(s) => addPokemon(s.id)} />
          <SpeciesPicker species={data.species.filter((s) => shownIds.has(s.id))} placeholder={t('− Quitar Pokémon de la tabla')} onPick={(s) => removePokemon(s.id)} />
          {(userInclude.size > 0 || userExclude.size > 0) && (
            <button type="button" className="btn-secondary text-sm border border-transparent" onClick={resetCustom}>
              {t('Restablecer')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SpeciesPicker({ species, placeholder, onPick }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const q = query.toLowerCase().trim();
  const results = species.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 30);

  return (
    <div ref={ref} className="relative flex-1 min-w-[200px]">
      <input
        className="input-field"
        placeholder={placeholder}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
      />
      {open && q && (
        <ul className="absolute z-20 w-full mt-1 max-h-60 overflow-auto bg-poke-panel border border-poke-accent rounded-lg shadow-xl">
          {results.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="w-full text-left px-3 py-2 hover:bg-poke-accent/50 flex items-center gap-2"
                onClick={() => { onPick(s); setQuery(''); setOpen(false); }}
              >
                <PokemonSprite speciesId={s.id} className="w-8 h-8 object-contain shrink-0" />
                <span>{s.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ToggleChip({ label, active, onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden px-3 py-1.5 rounded-lg text-sm border transition-all active:scale-95 ${className} ${
        active
          ? 'border-poke-pink text-white'
          : 'bg-poke-dark border-poke-accent text-gray-300 hover:bg-poke-accent/40'
      }`}
    >
      <span className={`absolute inset-0 bg-poke-pink origin-left transition-transform duration-300 ease-out ${active ? 'scale-x-100' : 'scale-x-0'}`} />
      <span className="relative">{label}</span>
    </button>
  );
}
