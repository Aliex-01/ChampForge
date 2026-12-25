import { useMemo } from 'react';
import { calcDoubleTarget } from '../lib/damageCalc';
import { useLang } from '../lib/i18n';
import { PokemonSprite } from './PokemonSprite';
import { Icon } from './Icons';

/**
 * Sumador de daño combinado (Double Target / 2v1) para VGC dobles.
 * Delega el cálculo completo y las interacciones de 2 golpes a `calcDoubleTarget` en damageCalc.js.
 */
export function DoubleTargetPanel({ hits, onRemove, onSwap, onClear }) {
  const { t } = useLang();

  const summary = useMemo(
    () => (hits.length > 0 ? calcDoubleTarget(hits[0], hits[1]) : null),
    [hits],
  );

  if (!summary) return null;

  const koTone = summary.koPct >= 100
    ? 'text-red-400'
    : summary.koPct > 0
      ? 'text-amber-400'
      : 'text-emerald-400';

  const barMin = Math.min(100, Math.max(0, summary.pctMin));
  const barExtra = Math.min(100 - barMin, Math.max(0, summary.pctMax - summary.pctMin));

  return (
    <div className="panel p-4 mt-4 border-poke-pink/40 animate-fade-in-up space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Icon name="sword" className="w-4 h-4 text-poke-pink" />
          <h3 className="font-semibold text-sm text-white">{t('Daño combinado (2v1)')}</h3>
          <span className="text-xs text-gray-400 inline-flex items-center gap-1">
            → {summary.defenderId && <PokemonSprite speciesId={summary.defenderId} className="w-5 h-5 object-contain" />}
            <span className="font-medium text-gray-200">{summary.defenderName}</span>
            <span className="font-mono">({summary.startHp}/{summary.maxHp} HP)</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {hits.length === 2 && onSwap && (
            <button type="button" onClick={onSwap} className="btn-secondary text-xs px-2.5 py-1">
              ⇄ {t('Cambiar orden')}
            </button>
          )}
          <button type="button" onClick={onClear} className="btn-secondary text-xs px-2.5 py-1">
            {t('Limpiar')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {[0, 1].map((idx) => {
          const hit = hits[idx];
          if (!hit) {
            return (
              <div key={idx} className="rounded-lg border border-dashed border-poke-accent/60 px-3 py-2.5 text-xs text-gray-400 flex items-center justify-center">
                {t('Pulsa «+ 2v1» en otro movimiento para sumar el 2º golpe.')}
              </div>
            );
          }
          const calcRes = idx === 0 ? summary.res1 : summary.res2;
          return (
            <div key={hit.id} className="rounded-lg bg-poke-dark/40 border border-poke-accent/50 px-3 py-2 flex items-center gap-2 text-xs">
              <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded bg-poke-pink/20 text-poke-pink shrink-0">
                #{idx + 1}
              </span>
              {hit.attackerId && <PokemonSprite speciesId={hit.attackerId} className="w-7 h-7 object-contain shrink-0" />}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white truncate">
                  {hit.attackerName} · <span className="text-poke-pink">{hit.moveName}</span>
                </div>
                <div className="font-mono text-gray-400">
                  {calcRes.min}–{calcRes.max} ({calcRes.pctMin}–{calcRes.pctMax}%)
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRemove(hit.id)}
                aria-label={t('Quitar')}
                className="px-2 py-0.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20 text-xs font-semibold cursor-pointer"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      {/* Interacciones detectadas automáticamente (Globo Helio, Protección + Amago, Bayas, etc.) */}
      {summary.events.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {summary.events.map((ev, i) => (
            <span
              key={i}
              className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300"
            >
              ⚡ {ev}
            </span>
          ))}
        </div>
      )}

      {/* Resumen combinado + barra de daño */}
      <div className="rounded-lg bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <span className="text-gray-400 uppercase font-bold tracking-wider">{t('Total combinado')}: </span>
            <span className="font-mono font-bold text-white ml-1">
              {summary.min}–{summary.max} ({summary.pctMin}–{summary.pctMax}%)
            </span>
          </div>
          <div className={`font-mono text-sm font-extrabold ${koTone}`}>
            {summary.koPct >= 100
              ? t('KO Garantizado (100%)')
              : summary.koPct > 0
                ? `${summary.koPct}% ${t('prob. de KO')}`
                : t('Sobrevive (0% KO)')}
          </div>
        </div>
        <div className="h-2 rounded-full bg-emerald-500/25 overflow-hidden flex">
          <div className="h-full bg-red-500 transition-all duration-300" style={{ width: `${barMin}%` }} />
          <div className="h-full bg-amber-400 transition-all duration-300" style={{ width: `${barExtra}%` }} />
        </div>
      </div>
    </div>
  );
}
