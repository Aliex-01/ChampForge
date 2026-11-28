import { useEffect, useMemo, useState } from 'react';
import { useTeam } from '../store/teamStore';
import { getSpecies, getSpeciesByName, localizeName } from '../lib/championsData';
import { formatNatureLabel } from '../lib/stats';
import { loadMetaBuilds } from '../lib/metaBuilds';
import { PokemonSprite, ItemSprite } from '../components/PokemonSprite';
import { useLang } from '../lib/i18n';
import { InfoTooltip } from '../components/InfoTooltip';

function parseSpread(evs) {
  const [hp, atk, def, spa, spd, spe] = evs.split('/').map((n) => parseInt(n, 10) || 0);
  return { hp, atk, def, spa, spd, spe };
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
    loadMetaBuilds().then((b) => { setBuilds(b); setLoading(false); });
  }, []);

  const moveIdByName = useMemo(() => {
    const m = new Map();
    for (const [id, name] of Object.entries(data.moveNames ?? {})) {
      m.set(name.toLowerCase().replace(/[^a-z0-9]/g, ''), id);
    }
    return m;
  }, [data]);

  const moveTooltip = (name) => {
    const id = moveIdByName.get(name.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? '';
    const md = data.moveData?.[id];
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

  return (
    <div className="page-enter">
      <div className="mb-4">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          {t('Builds Meta')}
          <InfoTooltip side="bottom" label={t('Más información')}>
            {lang === 'en'
              ? 'These sets come from real Smogon usage stats (the most-used ability, item, nature, EVs, moves and teammates for each Pokémon), not hand-picked builds.'
              : 'Estos sets salen del uso real en las estadísticas de Smogon (la habilidad, objeto, naturaleza, EVs, movimientos y compañeros más usados de cada Pokémon), no son builds elegidos a mano.'}
          </InfoTooltip>
        </h2>
        {builds && !builds.format.includes('regmc') ? (
          <p className="text-xs text-amber-400 mt-1">{t('Reg M-C aún no publicada en Smogon: mostrando Reg M-A.')}</p>
        ) : builds ? (
          <p className="text-xs text-gray-400 mt-1">
            Smogon · Reg M-C · {builds.month} · {builds.rating}+
          </p>
        ) : null}
      </div>

      {loading ? (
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
                    <PokemonSprite speciesId={p.speciesId} className="relative w-14 h-14 object-contain drop-shadow" />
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
            <div className="panel p-4 relative">
              {applyKey > 0 && (
                <div key={`flash-${applyKey}`} className="green-flash pointer-events-none absolute inset-0 rounded-xl" />
              )}
              <div className="flex flex-wrap items-center gap-3.5 mb-4 pb-4 border-b border-white/[0.07]">
                <div className="relative shrink-0 flex items-center justify-center">
                  {getSpecies(slotMon.speciesId)?.types?.[0] && (
                    <div className={`absolute inset-1 rounded-full blur-md pointer-events-none type-glow-${getSpecies(slotMon.speciesId).types[0].toLowerCase()}`} />
                  )}
                  <PokemonSprite speciesId={slotMon.speciesId} className="relative w-16 h-16 object-contain drop-shadow" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl font-bold tracking-tight truncate">{slotMon.speciesName}</h3>
                    {getSpecies(slotMon.speciesId)?.types?.map((tp) => (
                      <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none`}>{t(tp)}</span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-xs">
                    {buildId && rankById.has(buildId) && (
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.08] font-mono text-slate-300">
                        #{rankById.get(buildId)}
                      </span>
                    )}
                    <span className="font-mono font-semibold text-poke-pink">{build.usage}% {t('de uso')}</span>
                  </div>
                </div>
                <button type="button" className="btn-primary text-sm" onClick={() => applySelection(selectedSlot)}>
                  {t('Aplicar selección')}
                </button>
              </div>
              <div key={selectedSlot} className="grid sm:grid-cols-2 gap-4 rounded-lg">
                <PickSection title={t('Habilidad')} items={build.abilities} isSelected={(n) => n === selAbility} onPick={setSelAbility} label={(n) => localizeName('abilities', n, lang)} delay={0} />
                <PickSection
                  title={t('Objeto')}
                  items={build.items}
                  isSelected={(n) => n === selItem}
                  onPick={setSelItem}
                  icon={(n) => <ItemSprite item={n} size={18} />}
                  label={(n) => localizeName('items', n, lang)}
                  delay={60}
                />
                <PickSection title={t('Naturaleza')} items={build.natures} isSelected={(n) => n === selNature} onPick={setSelNature} label={(n) => formatNatureLabel(n, localizeName('natures', n, lang))} delay={120} />
                <PickSection
                  title={`${t('Movimientos')} (${selMoves.length}/4)`}
                  items={build.moves}
                  isSelected={(n) => selMoves.includes(n)}
                  onPick={toggleMove}
                  tooltip={moveTooltip}
                  label={(n) => localizeName('moves', n, lang)}
                  delay={180}
                />
                {build.spreads.length > 0 && (
                  <div className="rounded-xl border border-white/[0.07] bg-[#090d15]/70 p-3.5 animate-fade-in-up" style={{ animationDelay: '240ms' }}>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5 pb-2 border-b border-white/[0.06]">{t('Spread (EVs en stat points)')}</h4>
                    <ul className="space-y-1">
                      {build.spreads.map((s, i) => {
                        const sel = s.nature === selNature && s.evs === selEvs;
                        return (
                          <li key={i}>
                            <button
                              type="button"
                              onClick={() => { setSelNature(s.nature); setSelEvs(s.evs); }}
                              className={`w-full flex justify-between items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm transition-colors ${
                                sel ? 'bg-poke-pink/15 text-white ring-1 ring-poke-pink/40' : 'text-slate-200 hover:bg-white/[0.05]'
                              }`}
                            >
                              <span className="truncate font-mono text-xs">{localizeName('natures', s.nature, lang)} · {s.evs}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="w-20 h-1.5 bg-white/[0.07] rounded-full overflow-hidden">
                                  <div className="h-full bg-gradient-to-r from-poke-pink to-rose-400 rounded-full grow-x" style={{ width: `${Math.min(100, s.pct)}%` }} />
                                </div>
                                <span className="text-poke-pink w-11 text-right font-mono text-xs font-semibold">{s.pct}%</span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                <PickSection
                  title={t('Compañeros (info)')}
                  items={build.teammates}
                  isSelected={() => false}
                  onPick={() => {}}
                  delay={300}
                  icon={(n) => {
                    const sp = getSpeciesByName(n);
                    return sp ? <PokemonSprite speciesId={sp.id} className="w-6 h-6 object-contain" /> : null;
                  }}
                />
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
  label,
  tooltip,
  delay = 0,
}) {
  if (!items.length) return null;
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#090d15]/70 p-3.5 animate-fade-in-up" style={{ animationDelay: `${delay}ms` }}>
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
                {label ? label(item.name) : <span className="truncate">{item.name}</span>}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-20 h-1.5 bg-white/[0.07] rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-poke-pink to-rose-400 rounded-full grow-x" style={{ width: `${Math.min(100, item.pct)}%` }} />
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
