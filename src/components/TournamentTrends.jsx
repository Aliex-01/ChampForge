import { useMemo, useState } from 'react';
import { getSpeciesByName } from '../lib/championsData';
import { useLang } from '../lib/i18n';
import { PokemonSprite } from './PokemonSprite';
import { SegmentedControl } from './SegmentedControl';
import { Icon } from './Icons';

function rankBadgeClass(idx) {
  if (idx === 0) return 'bg-amber-400/20 text-amber-300 border-amber-400/40';
  if (idx === 1) return 'bg-slate-300/20 text-slate-200 border-slate-300/40';
  if (idx === 2) return 'bg-orange-400/20 text-orange-300 border-orange-400/40';
  return 'bg-poke-accent/30 text-gray-400 border-poke-accent/50';
}

/**
 * Dashboard plegable de Tendencias del Meta sobre los equipos de torneo filtrados:
 * Top 10 Pokémon con barras de uso + halo de tipo, y Top 6 Cores (Parejas o Tríos).
 */
export function TournamentTrends({ teams, activeQuery, onPickQuery }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [coreSize, setCoreSize] = useState('2'); // '2' | '3'

  const stats = useMemo(() => {
    const total = teams.length;
    if (total === 0) return { topMons: [], topPairs: [], topTrios: [], maxMonPct: 1, maxCorePct: 1 };

    const monCounts = new Map();
    const pairCounts = new Map();
    const trioCounts = new Map();

    for (const tm of teams) {
      const unique = [...new Set((tm.mons ?? []).filter(Boolean))].sort();
      for (const m of unique) {
        monCounts.set(m, (monCounts.get(m) ?? 0) + 1);
      }
      for (let i = 0; i < unique.length; i++) {
        for (let j = i + 1; j < unique.length; j++) {
          const pKey = `${unique[i]}|||${unique[j]}`;
          pairCounts.set(pKey, (pairCounts.get(pKey) ?? 0) + 1);
          for (let k = j + 1; k < unique.length; k++) {
            const tKey = `${unique[i]}|||${unique[j]}|||${unique[k]}`;
            trioCounts.set(tKey, (trioCounts.get(tKey) ?? 0) + 1);
          }
        }
      }
    }

    const topMons = [...monCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({
        name,
        count,
        sp: getSpeciesByName(name),
        pct: Math.round((count / total) * 1000) / 10,
      }));

    const mapCores = (counts) =>
      [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([key, count]) => {
          const names = key.split('|||');
          return {
            names,
            query: names.join(', '),
            species: names.map((nm) => getSpeciesByName(nm)),
            count,
            pct: Math.round((count / total) * 1000) / 10,
          };
        });

    const topPairs = mapCores(pairCounts);
    const topTrios = mapCores(trioCounts);

    return {
      topMons,
      topPairs,
      topTrios,
      maxMonPct: topMons[0]?.pct || 1,
      maxPairPct: topPairs[0]?.pct || 1,
      maxTrioPct: topTrios[0]?.pct || 1,
    };
  }, [teams]);

  if (teams.length === 0) return null;

  const activeCores = coreSize === '3' ? stats.topTrios : stats.topPairs;
  const maxCorePct = coreSize === '3' ? stats.maxTrioPct : stats.maxPairPct;

  return (
    <div className="panel p-4 mb-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <Icon name="trendingUp" className="w-4 h-4 text-poke-pink" />
          <h3 className="text-sm font-semibold text-white">{t('Tendencias y Cores del Meta')}</h3>
          <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-poke-pink/15 text-poke-pink">
            {teams.length} {t('equipos')}
          </span>
          {activeQuery.trim() && (
            <button
              type="button"
              onClick={() => onPickQuery('')}
              className="btn-secondary text-xs px-2 py-0.5 inline-flex items-center gap-1"
            >
              <span>{activeQuery}</span>
              <span className="text-poke-pink font-bold">×</span>
            </button>
          )}
        </div>
        <button
          type="button"
          className="btn-secondary text-sm min-w-[90px] text-center"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t('Ocultar') : t('Mostrar')}
        </button>
      </div>

      {open && (
        <div className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-4 animate-fade-in-up">
          {/* Columna izquierda: Top 10 Pokémon con ranking y barra de uso */}
          <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
                {t('Top Pokémon en torneos')}
              </span>
              <span className="text-[11px] text-gray-400">{t('Pulsa para filtrar')}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {stats.topMons.map(({ name, count, sp, pct }, idx) => {
                const selected = activeQuery.trim().toLowerCase() === name.toLowerCase();
                const primaryType = sp?.types?.[0]?.toLowerCase();
                const barWidth = Math.max(8, Math.round((pct / stats.maxMonPct) * 100));
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => onPickQuery(selected ? '' : name)}
                    className={`group flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-poke-pink bg-poke-pink/15 ring-1 ring-poke-pink/40'
                        : 'border-poke-accent/50 bg-poke-panel hover:border-poke-pink/60'
                    }`}
                  >
                    <span className={`w-6 h-6 rounded-md border text-[11px] font-mono font-bold flex items-center justify-center shrink-0 ${rankBadgeClass(idx)}`}>
                      {idx + 1}
                    </span>
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${primaryType ? `type-glow-${primaryType}` : ''}`}>
                      {sp && <PokemonSprite speciesId={sp.id} className="w-9 h-9 object-contain group-hover:scale-110 transition-transform" />}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-1.5">
                        <span className="text-xs font-semibold text-white truncate">{name}</span>
                        <span className="font-mono text-xs font-bold text-poke-pink shrink-0">{pct}%</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-poke-dark/70 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-poke-pink transition-all duration-500"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-gray-400 shrink-0">{count}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Columna derecha: Cores más repetidos (Parejas o Tríos) */}
          <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
                {t('Cores más repetidos')}
              </span>
              <SegmentedControl
                value={coreSize}
                onChange={setCoreSize}
                options={[
                  { value: '2', label: t('Parejas (2)') },
                  { value: '3', label: t('Tríos (3)') },
                ]}
              />
            </div>

            <div className="space-y-2">
              {activeCores.map(({ names, query, species, count, pct }, idx) => {
                const selected = activeQuery.trim().toLowerCase() === query.toLowerCase();
                const barWidth = Math.max(10, Math.round((pct / maxCorePct) * 100));
                return (
                  <button
                    key={query}
                    type="button"
                    onClick={() => onPickQuery(selected ? '' : query)}
                    className={`group w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-poke-pink bg-poke-pink/15 ring-1 ring-poke-pink/40'
                        : 'border-poke-accent/50 bg-poke-panel hover:border-poke-pink/60'
                    }`}
                  >
                    <span className={`w-6 h-6 rounded-md border text-[11px] font-mono font-bold flex items-center justify-center shrink-0 ${rankBadgeClass(idx)}`}>
                      {idx + 1}
                    </span>
                    <div className="flex items-center -space-x-1.5 shrink-0">
                      {species.map((sp, i) => (
                        <div
                          key={`${names[i]}-${i}`}
                          className={`w-9 h-9 rounded-full flex items-center justify-center ${sp?.types?.[0] ? `type-glow-${sp.types[0].toLowerCase()}` : ''}`}
                        >
                          {sp && <PokemonSprite speciesId={sp.id} className="w-9 h-9 object-contain" />}
                        </div>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">{names.join(' + ')}</span>
                        <span className="font-mono text-xs font-bold text-poke-pink shrink-0">{pct}%</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-poke-dark/70 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-sky-500 transition-all duration-500"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-gray-400 shrink-0">{count} {t('equipos')}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
