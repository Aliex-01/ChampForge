import { useMemo, useState } from 'react';
import { getSpecies } from '../lib/championsData';
import { calcAllStats, CHAMPIONS_LEVEL } from '../lib/stats';
import { getTypeEffectiveness, TYPE_NAMES } from '../lib/typeChart';
import { DEFAULT_IVS } from '../types/pokemon';
import { useLang } from '../lib/i18n';
import { Modal } from './Modal';
import { Dropdown } from './Dropdown';
import { PokemonSprite } from './PokemonSprite';

/** Calcula métricas rápidas de un equipo reutilizando stats.js y typeChart.js. */
function summarizeTeam(team, data) {
  const filled = (team?.pokemon ?? []).filter((p) => p?.speciesId);
  const tc = data?.typeChart;
  const speeds = [];

  for (const mon of filled) {
    const sp = getSpecies(mon.speciesId);
    if (!sp) continue;
    const stats = calcAllStats(
      sp.baseStats,
      mon.evs,
      { ...DEFAULT_IVS, ...(mon.ivs ?? {}) },
      mon.nature,
      CHAMPIONS_LEVEL,
      mon.evMode ?? 'champions',
    );
    speeds.push(stats.spe);
  }

  const avgSpeed = speeds.length ? Math.round(speeds.reduce((a, b) => a + b, 0) / speeds.length) : 0;
  const maxSpeed = speeds.length ? Math.max(...speeds) : 0;

  let sharedWeak = [];
  let unresisted = [];
  let offCovered = 0;

  if (tc && filled.length > 0) {
    const monsWithSp = filled.map((m) => ({ m, sp: getSpecies(m.speciesId) })).filter((x) => x.sp);
    for (const tp of TYPE_NAMES) {
      let weak = 0;
      let resist = 0;
      for (const { sp } of monsWithSp) {
        const eff = getTypeEffectiveness(tp, sp.types, tc);
        if (eff > 1) weak++;
        if (eff < 1) resist++;
      }
      if (weak >= 2) sharedWeak.push({ type: tp, count: weak });
      if (resist === 0) unresisted.push(tp);

      // Cobertura ofensiva (algún movimiento dañino supereficaz)
      const hitsSe = monsWithSp.some(({ m }) =>
        (m.moves ?? []).some((mid) => {
          const md = data?.moveData?.[mid];
          return md && md.category !== 'Status' && getTypeEffectiveness(md.type, [tp], tc) > 1;
        }),
      );
      if (hitsSe) offCovered++;
    }
    sharedWeak.sort((a, b) => b.count - a.count);
  }

  return { filled, avgSpeed, maxSpeed, sharedWeak, unresisted, offCovered };
}

export function TeamCompareModal({ open, onClose, teams, activeTeamId, data }) {
  const { t } = useLang();
  const defaultB = teams.find((tm) => tm.id !== activeTeamId)?.id ?? activeTeamId ?? '';
  const [idA, setIdA] = useState(activeTeamId ?? teams[0]?.id ?? '');
  const [idB, setIdB] = useState(defaultB);

  const teamA = teams.find((tm) => tm.id === idA) ?? teams[0];
  const teamB = teams.find((tm) => tm.id === idB) ?? teams[1] ?? teams[0];

  const sumA = useMemo(() => summarizeTeam(teamA, data), [teamA, data]);
  const sumB = useMemo(() => summarizeTeam(teamB, data), [teamB, data]);

  const setA = useMemo(() => new Set(sumA.filled.map((p) => p.speciesId)), [sumA]);
  const setB = useMemo(() => new Set(sumB.filled.map((p) => p.speciesId)), [sumB]);

  const sharedSetDiffs = useMemo(() => {
    const mapB = new Map(sumB.filled.map((p) => [p.speciesId, p]));
    const rows = [];
    for (const a of sumA.filled) {
      const b = mapB.get(a.speciesId);
      if (!b) continue;
      const diffs = [];
      if ((a.item || '') !== (b.item || '')) diffs.push(`${t('objeto')}: ${a.item || '—'} vs ${b.item || '—'}`);
      if ((a.ability || '') !== (b.ability || '')) diffs.push(`${t('habilidad')}: ${a.ability || '—'} vs ${b.ability || '—'}`);
      if ((a.nature || '') !== (b.nature || '')) diffs.push(`${t('naturaleza')}: ${a.nature} vs ${b.nature}`);
      if (JSON.stringify(a.moves ?? []) !== JSON.stringify(b.moves ?? [])) diffs.push(t('movimientos distintos'));
      if (JSON.stringify(a.evs ?? {}) !== JSON.stringify(b.evs ?? {})) diffs.push(t('EVs/SP distintos'));
      if (diffs.length > 0) rows.push({ speciesId: a.speciesId, name: a.speciesName, diffs });
    }
    return rows;
  }, [sumA, sumB, t]);

  if (!teamA || !teamB) return null;

  const teamIds = teams.map((tm) => tm.id);
  const renderName = (id) => teams.find((tm) => tm.id === id)?.name ?? id;

  const renderColumn = (sum, otherSet, uniqueClass) => (
    <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-3">
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {sum.filled.map((mon, idx) => {
          const isCommon = otherSet.has(mon.speciesId);
          return (
            <div
              key={`${mon.speciesId}-${idx}`}
              title={mon.speciesName}
              className={`p-1 rounded-lg border flex flex-col items-center bg-poke-panel ${
                isCommon ? 'border-poke-accent/50' : uniqueClass
              }`}
            >
              <PokemonSprite speciesId={mon.speciesId} className="w-10 h-10 object-contain" />
              <span className="text-[10px] truncate w-full text-center text-gray-300">{mon.speciesName}</span>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-poke-panel border border-poke-accent/40 p-2">
          <div className="text-[10px] uppercase text-gray-400">{t('Vel. media')}</div>
          <div className="font-mono font-bold text-sm text-white">{sum.avgSpeed}</div>
        </div>
        <div className="rounded-lg bg-poke-panel border border-poke-accent/40 p-2">
          <div className="text-[10px] uppercase text-gray-400">{t('Vel. máx.')}</div>
          <div className="font-mono font-bold text-sm text-white">{sum.maxSpeed}</div>
        </div>
        <div className="rounded-lg bg-poke-panel border border-poke-accent/40 p-2">
          <div className="text-[10px] uppercase text-gray-400">{t('Cobertura')}</div>
          <div className="font-mono font-bold text-sm text-emerald-400">{sum.offCovered}/18</div>
        </div>
      </div>

      <div className="space-y-1.5 text-xs">
        <div>
          <span className="text-gray-400 uppercase text-[10px] font-bold">{t('Debilidades compartidas (2+)')} ({sum.sharedWeak.length})</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {sum.sharedWeak.length === 0 ? (
              <span className="text-emerald-400">{t('Ninguna')}</span>
            ) : (
              sum.sharedWeak.slice(0, 6).map(({ type, count }) => (
                <span key={type} className={`type-${type.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold`}>
                  {type} ×{count}
                </span>
              ))
            )}
          </div>
        </div>
        <div>
          <span className="text-gray-400 uppercase text-[10px] font-bold">{t('Sin resistencia')} ({sum.unresisted.length})</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {sum.unresisted.length === 0 ? (
              <span className="text-emerald-400">{t('Ninguna')}</span>
            ) : (
              sum.unresisted.slice(0, 6).map((type) => (
                <span key={type} className={`type-${type.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold`}>
                  {type}
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title={t('Comparar equipos (A vs B)')} widthClass="max-w-4xl">
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-2">
            <Dropdown value={teamA.id} options={teamIds} onChange={setIdA} render={renderName} />
            {renderColumn(sumA, setB, 'border-poke-pink ring-1 ring-poke-pink/40')}
          </div>
          <div className="space-y-2">
            <Dropdown value={teamB.id} options={teamIds} onChange={setIdB} render={renderName} />
            {renderColumn(sumB, setA, 'border-sky-400 ring-1 ring-sky-400/40')}
          </div>
        </div>

        {sharedSetDiffs.length > 0 && (
          <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-400">
              {t('Diferencias en Pokémon compartidos')}
            </div>
            <div className="space-y-1">
              {sharedSetDiffs.map((row) => (
                <div key={row.speciesId} className="flex items-center gap-2 text-xs text-gray-200">
                  <PokemonSprite speciesId={row.speciesId} className="w-6 h-6 object-contain shrink-0" />
                  <span className="font-semibold text-white">{row.name}:</span>
                  <span className="text-gray-300 truncate">{row.diffs.join(' · ')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
