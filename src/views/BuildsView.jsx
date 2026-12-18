import { useEffect, useMemo, useState } from 'react';
import { useTeam } from '../store/teamStore';
import { getSpecies, getSpeciesByName, localizeName } from '../lib/championsData';
import { calcAllStats, formatNatureLabel, getNatureMod, parseSpread } from '../lib/stats';
import { loadMetaBuilds } from '../lib/metaBuilds';
import { PokemonSprite, ItemSprite } from '../components/PokemonSprite';
import { StatValue } from '../components/StatValue';
import { useLang } from '../lib/i18n';
import { DEFAULT_IVS } from '../types/pokemon';

const STAT_KEYS = [
  ['hp', 'HP'], ['atk', 'Atk'], ['def', 'Def'],
  ['spa', 'SpA'], ['spd', 'SpD'], ['spe', 'Spe'],
];

function formatSpreadSp(evs) {
  if (!evs) return '—';
  const labels = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
  const parts = evs.split('/').map((n, i) => {
    const v = parseInt(n, 10) || 0;
    return v > 0 ? `${v} ${labels[i]}` : null;
  }).filter(Boolean);
  return parts.length ? parts.join(' / ') : '0 SP';
}

export function BuildsView({ data }) {
  const { activeTeam, updatePokemon } = useTeam();
  const { t, lang } = useLang();
  const [builds, setBuilds] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState(null);
  // Cambia en cada "Aplicar" para relanzar el destello verde y el confeti.
  const [applyKey, setApplyKey] = useState(0);

  // Selección del usuario por apartado.
  const [prevKey, setPrevKey] = useState(null);
  const [selAbility, setSelAbility] = useState('');
  const [selItem, setSelItem] = useState('');
  const [selNature, setSelNature] = useState('');
  const [selEvs, setSelEvs] = useState('');
  const [selMoves, setSelMoves] = useState([]);

  useEffect(() => {
    loadMetaBuilds().then((b) => {
      setBuilds(b);
      setLoading(false);
    });
  }, []);

  const moveIdByName = useMemo(() => {
    const m = new Map();
    for (const [id, name] of Object.entries(data?.moveNames ?? {})) {
      m.set(name.toLowerCase().replace(/[^a-z0-9]/g, ''), id);
    }
    return m;
  }, [data]);

  const moveTooltip = (name) => {
    const id = moveIdByName.get(name.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? '';
    const md = data?.moveData?.[id];
    if (!md) return null;
    const cat = md.category === 'Physical' ? 'Físico' : md.category === 'Special' ? 'Especial' : 'Estado';
    const catBg = md.category === 'Physical' ? 'bg-red-600' : md.category === 'Special' ? 'bg-blue-600' : 'bg-gray-500';
    return (
      <div className="w-56 p-2 rounded-lg bg-poke-panel border border-poke-accent shadow-xl text-xs">
        <div className="flex items-center gap-1.5 mb-1">
          <span className={`type-${md.type.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>{md.type}</span>
          <span className={`px-1.5 py-0.5 rounded text-white text-[10px] font-medium ${catBg}`}>{cat}</span>
        </div>
        <div className="text-gray-400">
          Pot: {md.power > 0 ? md.power : '—'} · Prec: {md.accuracy != null ? `${md.accuracy}%` : '—'} · PP: {md.pp}
        </div>
        {md.desc && <div className="text-gray-300 mt-1">{md.desc}</div>}
      </div>
    );
  };

  // Rango de uso (#N) de cada Pokémon en el meta.
  const rankById = useMemo(() => {
    const m = new Map();
    if (builds) {
      Object.entries(builds.pokemon)
        .sort((a, b) => b[1].usage - a[1].usage)
        .forEach(([id], i) => m.set(id, i + 1));
    }
    return m;
  }, [builds]);

  const buildIdFor = (speciesId) => {
    if (!builds) return null;
    if (builds.pokemon[speciesId]) return speciesId;
    const sp = getSpecies(speciesId);
    if (sp?.baseSpeciesId && builds.pokemon[sp.baseSpeciesId]) return sp.baseSpeciesId;
    return null;
  };

  const slotMon = selectedSlot != null ? activeTeam?.pokemon[selectedSlot] : null;
  const buildId = slotMon?.speciesId ? buildIdFor(slotMon.speciesId) : null;
  const build = buildId && builds ? builds.pokemon[buildId] : null;

  // Al cambiar de Pokémon, inicializa la selección con lo más usado (durante el render).
  const key = selectedSlot != null && buildId ? `${selectedSlot}-${buildId}` : null;
  if (build && key !== prevKey) {
    setPrevKey(key);
    setSelAbility(build.abilities[0]?.name ?? '');
    setSelItem(build.items[0]?.name ?? '');
    setSelNature(build.spreads[0]?.nature ?? build.natures[0]?.name ?? '');
    setSelEvs(build.spreads[0]?.evs ?? '');
    setSelMoves(build.moves.slice(0, 4).map((mv) => mv.name));
  }

  const toggleMove = (name) =>
    setSelMoves((cur) =>
      cur.includes(name) ? cur.filter((n) => n !== name) : cur.length < 4 ? [...cur, name] : cur
    );

  const loadTop1 = () => {
    if (!build) return;
    setSelAbility(build.abilities[0]?.name ?? '');
    setSelItem(build.items[0]?.name ?? '');
    setSelNature(build.spreads[0]?.nature ?? build.natures[0]?.name ?? '');
    setSelEvs(build.spreads[0]?.evs ?? '');
    setSelMoves(build.moves.slice(0, 4).map((mv) => mv.name));
  };

  const slotSpecies = slotMon?.speciesId ? getSpecies(slotMon.speciesId) : null;
  const previewStats = useMemo(() => {
    if (!slotSpecies) return null;
    const evs = selEvs ? parseSpread(selEvs) : { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const nat = selNature || slotMon?.nature || 'Docile';
    return calcAllStats(slotSpecies.baseStats, evs, slotMon?.ivs ?? DEFAULT_IVS, nat, 50, 'champions');
  }, [slotSpecies, selEvs, selNature, slotMon]);

  const applySelection = (slot) => {
    const moves = selMoves.map((name) => {
      const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return moveIdByName.get(norm) ?? norm;
    });
    while (moves.length < 4) moves.push('');
    updatePokemon(slot, {
      ability: selAbility || slotMon?.ability || '',
      item: selItem && selItem !== 'Sin objeto' ? selItem : '',
      nature: selNature || slotMon?.nature || 'Docile',
      evMode: 'champions',
      evs: selEvs ? parseSpread(selEvs) : { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      moves: moves.slice(0, 4),
    });
    // Confirmación visual: destello verde en el panel + mini-confeti.
    setApplyKey((k) => k + 1);
  };

  const hasTeam = (activeTeam?.pokemon ?? []).some((p) => p.speciesId);

  return (
    <div className="page-enter">
      <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          {t('Builds Meta')}
        </h2>
        {builds && !builds.format.includes('regmd') ? (
          <span className="text-xs text-amber-400">{t('Reg M-D aún no publicada en Smogon: mostrando la regulación anterior.')}</span>
        ) : builds ? (
          <span className="text-xs font-mono text-gray-400">
            Smogon · Reg M-D · {builds.month} · {builds.rating}+
          </span>
        ) : null}
      </div>

      {!hasTeam && activeTeam ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-4">
            {activeTeam.pokemon.map((p) => (
              <div
                key={p.slotId}
                className="panel p-2 flex flex-col items-center justify-center border-dashed opacity-50 text-gray-400 text-xs text-center min-h-[5.5rem]"
              >
                {t('Vacío')}
              </div>
            ))}
          </div>
          <p className="text-gray-400 text-center py-12">{t('Selecciona un Pokémon de tu equipo para ver y elegir su build')}</p>
        </>
      ) : loading ? (
        <>
          {/* Skeleton: fila de 6 huecos + panel de build (imita el layout real) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="panel p-2 flex flex-col items-center gap-2">
                <div className="skeleton w-14 h-14 rounded-lg" />
                <div className="skeleton h-3 w-16" />
              </div>
            ))}
          </div>
          <div className="panel p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="skeleton w-16 h-16 rounded-lg shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-40" />
                <div className="skeleton h-3 w-24" />
              </div>
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <div className="skeleton h-3 w-28" />
                <div className="skeleton h-2.5 w-full" />
              </div>
            ))}
          </div>
        </>
      ) : !builds ? (
        <div className="panel p-4 text-gray-400">
          {t('No hay datos de builds. Ejecuta')} <code className="text-poke-pink">npm run generate-data</code>.
        </div>
      ) : !activeTeam ? null : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-4">
            {activeTeam.pokemon.map((p, i) => {
              const primaryType = p.speciesId ? getSpecies(p.speciesId)?.types?.[0]?.toLowerCase() : null;
              return p.speciesId ? (
                <button
                  key={p.slotId}
                  type="button"
                  onClick={() => setSelectedSlot(i)}
                  className={`panel p-2 flex flex-col items-center gap-1 transition-all active:scale-[0.98] hover:-translate-y-0.5 ${
                    selectedSlot === i
                      ? 'border-poke-pink ring-2 ring-poke-pink/60 shadow-lg shadow-poke-pink/20'
                      : 'hover:border-poke-pink/50'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    {primaryType && <div className={`absolute inset-1 rounded-full blur-md pointer-events-none type-glow-${primaryType}`} />}
                    <PokemonSprite speciesId={p.speciesId} className={`relative w-14 h-14 object-contain drop-shadow ${selectedSlot === i ? 'slot-hop' : ''}`} />
                  </div>
                  <span className="text-xs font-medium text-center truncate w-full">{p.speciesName}</span>
                </button>
              ) : (
                <div
                  key={p.slotId}
                  className="panel p-2 flex flex-col items-center justify-center border-dashed opacity-50 text-gray-500 text-xs text-center min-h-[5.5rem]"
                >
                  {t('Vacío')}
                </div>
              );
            })}
          </div>

          {selectedSlot == null ? (
            <p className="text-gray-400 text-center py-12">{t('Selecciona un Pokémon de tu equipo para ver y elegir su build')}</p>
          ) : !slotMon?.speciesId ? (
            <p className="text-gray-400 text-center py-12">{t('Ese hueco está vacío')}</p>
          ) : !build ? (
            <div className="panel p-4 text-gray-400">{t('Sin datos de uso para')} {slotMon.speciesName} {t('en este formato.')}</div>
          ) : (
            <div className="panel p-4 relative space-y-4">
              {applyKey > 0 && (
                <div key={`flash-${applyKey}`} className="green-flash pointer-events-none absolute inset-0 rounded-xl" />
              )}

              {/* Hero Card con sprite, tipo, ranking y stats finales al Nv. 50 en vivo */}
              <div className="rounded-xl border border-poke-accent/60 bg-poke-dark/60 p-4 sm:p-5 flex flex-wrap items-center gap-5">
                <div key={slotMon.speciesId} className="relative shrink-0 flex items-center justify-center">
                  {slotSpecies?.types?.[0] && (
                    <div className={`absolute inset-1 rounded-full blur-xl pointer-events-none type-glow-${slotSpecies.types[0].toLowerCase()}`} />
                  )}
                  <span className="spawn-ring" aria-hidden />
                  <PokemonSprite speciesId={slotMon.speciesId} className="mon-spawn relative w-20 h-20 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]" />
                </div>

                <div className="flex-1 min-w-[230px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-2xl font-extrabold tracking-tight truncate text-white">{slotMon.speciesName}</h3>
                    {slotSpecies?.types?.map((tp) => (
                      <span key={tp} className={`type-${tp.toLowerCase()} px-2 py-0.5 rounded text-[10px] font-bold leading-none`}>{t(tp)}</span>
                    ))}
                    <span className="font-mono text-xs font-bold text-poke-pink px-2.5 py-0.5 rounded-full bg-poke-pink/15 border border-poke-pink/30">
                      {buildId && rankById.has(buildId) ? `#${rankById.get(buildId)} Meta · ` : ''}
                      {build.usage}% {t('de uso')}
                    </span>
                  </div>

                  {previewStats && (
                    <>
                      <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mt-3">
                        {t('Stats finales al Nv. 50')} ({localizeName('natures', selNature || slotMon.nature || 'Docile', lang)} · {formatSpreadSp(selEvs)})
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mt-1.5 font-mono">
                        {STAT_KEYS.map(([k, lbl]) => {
                          const mod = getNatureMod(selNature || slotMon.nature || 'Docile', k);
                          const pillCls = mod > 0
                            ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300'
                            : mod < 0
                              ? 'border-red-500/40 bg-red-950/25 text-red-300'
                              : 'border-white/[0.08] bg-black/30 text-white';
                          return (
                            <div key={k} className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${pillCls}`}>
                              <div className="text-[10px] text-slate-400 font-sans font-semibold">{lbl}</div>
                              <StatValue value={previewStats[k]} className="text-sm font-bold leading-tight mt-0.5" animateFade={false} />
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0 w-full sm:w-auto">
                  <button type="button" className="btn-primary text-xs sm:text-sm flex-1 sm:flex-none whitespace-nowrap" onClick={() => applySelection(selectedSlot)}>
                    {t('Aplicar selección')}
                  </button>
                  <button type="button" className="btn-secondary text-xs sm:text-sm flex-1 sm:flex-none whitespace-nowrap" onClick={loadTop1}>
                    {t('Cargar Top #1')}
                  </button>
                </div>
              </div>

              <div key={selectedSlot} className="grid sm:grid-cols-2 gap-4 rounded-lg">
                {build.spreads.length > 0 && (
                  <div className="rounded-xl border border-white/[0.07] bg-poke-dark/55 p-3.5 animate-fade-in-up">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5 pb-2 border-b border-white/[0.06]">
                      {t('Spread (EVs en stat points)')}
                    </h4>
                    <ul className="space-y-1.5">
                      {build.spreads.map((s, i) => {
                        const sel = s.nature === selNature && s.evs === selEvs;
                        return (
                          <li key={i}>
                            <button
                              type="button"
                              onClick={() => { setSelNature(s.nature); setSelEvs(s.evs); }}
                              className={`w-full flex justify-between items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-colors border ${
                                sel
                                  ? 'bg-poke-pink/15 text-white border-poke-pink/50'
                                  : 'bg-white/[0.02] text-slate-200 border-white/[0.05] hover:border-poke-pink/35 hover:bg-white/[0.04]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-white truncate">{localizeName('natures', s.nature, lang)}</div>
                                <div className="font-mono text-[11px] text-slate-400 truncate">{formatSpreadSp(s.evs)}</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="w-16 h-1.5 bg-white/[0.07] rounded-full overflow-hidden hidden sm:block">
                                  <div className="h-full bg-poke-pink rounded-full grow-x" style={{ width: `${Math.min(100, s.pct)}%` }} />
                                </div>
                                <span className="text-poke-pink w-11 text-right font-mono text-xs font-bold">{s.pct}%</span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                <PickSection
                  title={`${t('Movimientos')} (${selMoves.length}/4)`}
                  items={build.moves}
                  isSelected={(n) => selMoves.includes(n)}
                  onPick={toggleMove}
                  tooltip={moveTooltip}
                  badge={(n) => {
                    const id = moveIdByName.get(n.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? '';
                    const mType = data?.moveData?.[id]?.type;
                    return mType ? <span className={`type-${mType.toLowerCase()} px-1.5 py-0.5 rounded text-[9px] font-bold leading-none shrink-0`}>{mType}</span> : null;
                  }}
                  label={(n) => localizeName('moves', n, lang)}
                  delay={60}
                />

                <PickSection title={t('Habilidad')} items={build.abilities} isSelected={(n) => n === selAbility} onPick={setSelAbility} label={(n) => localizeName('abilities', n, lang)} delay={120} />

                <PickSection
                  title={t('Objeto')}
                  items={build.items}
                  isSelected={(n) => n === selItem}
                  onPick={setSelItem}
                  icon={(n) => <ItemSprite item={n} size={18} />}
                  label={(n) => localizeName('items', n, lang)}
                  delay={180}
                />

                <PickSection title={t('Naturaleza')} items={build.natures} isSelected={(n) => n === selNature} onPick={setSelNature} label={(n) => formatNatureLabel(n, localizeName('natures', n, lang))} delay={240} />

                {build.teammates.length > 0 && (
                  <div className="sm:col-span-2 rounded-xl border border-white/[0.07] bg-poke-dark/55 p-3.5 animate-fade-in-up" style={{ animationDelay: '280ms' }}>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 pb-2 border-b border-white/[0.06]">
                      {t('Compañeros más frecuentes')}
                    </h4>
                    <div className="flex flex-wrap gap-2.5">
                      {build.teammates.map((tm) => {
                        const sp = getSpeciesByName(tm.name);
                        const primary = sp?.types?.[0]?.toLowerCase();
                        return (
                          <div
                            key={tm.name}
                            className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-poke-pink/40 transition-colors"
                          >
                            {sp && (
                              <div className="relative flex items-center justify-center shrink-0">
                                {primary && <div className={`absolute inset-0.5 rounded-full blur-sm pointer-events-none type-glow-${primary}`} />}
                                <PokemonSprite speciesId={sp.id} className="relative w-9 h-9 object-contain" />
                              </div>
                            )}
                            <div className="leading-tight">
                              <div className="text-xs font-semibold text-white">{tm.name}</div>
                              <div className="font-mono text-[11px] font-bold text-poke-pink">{tm.pct}%</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PickSection({
  title,
  items,
  isSelected,
  onPick,
  icon,
  badge,
  label,
  tooltip,
  delay = 0,
}) {
  if (!items.length) return null;
  return (
    <div className="rounded-xl border border-white/[0.07] bg-poke-dark/55 p-3.5 animate-fade-in-up" style={{ animationDelay: `${delay}ms` }}>
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5 pb-2 border-b border-white/[0.06]">{title}</h4>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.name} className="relative group">
            {tooltip && (
              <div className="hidden group-hover:block absolute z-30 left-2 top-full mt-0.5 pointer-events-none">
                {tooltip(item.name)}
              </div>
            )}
            <button
              type="button"
              onClick={() => onPick(item.name)}
              className={`w-full flex justify-between items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm transition-colors ${
                isSelected(item.name) ? 'bg-poke-pink/15 text-white ring-1 ring-poke-pink/40' : 'text-slate-200 hover:bg-white/[0.05]'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {icon?.(item.name)}
                <span className="truncate">{label ? label(item.name) : item.name}</span>
                {badge?.(item.name)}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-20 h-1.5 bg-white/[0.07] rounded-full overflow-hidden">
                  <div className="h-full bg-poke-pink rounded-full grow-x" style={{ width: `${Math.min(100, item.pct)}%` }} />
                </div>
                <span className="text-poke-pink w-11 text-right font-mono text-xs font-semibold">{item.pct}%</span>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
