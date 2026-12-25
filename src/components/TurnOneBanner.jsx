import { useMemo } from 'react';
import { getSpecies } from '../lib/championsData';
import { calcAllStats, CHAMPIONS_LEVEL } from '../lib/stats';
import { DEFAULT_IVS } from '../types/pokemon';
import { useLang } from '../lib/i18n';
import { PokemonSprite } from './PokemonSprite';

/**
 * Banner visual tipo estadio «Turno 1 (2 vs 2)»: muestra tus 2 Leads frente a los 2 Leads
 * esperados del rival y el orden exacto de velocidad en el turno 1.
 */
export function TurnOneBanner({ myMons, leads, oppMons, oppLeads }) {
  const { t } = useLang();

  const myLeadObjs = useMemo(() => {
    return leads
      .map((sid) => myMons.find((m) => m.speciesId === sid))
      .filter(Boolean)
      .map((mon) => {
        const sp = getSpecies(mon.speciesId);
        const spe = sp
          ? calcAllStats(
              sp.baseStats,
              mon.evs,
              { ...DEFAULT_IVS, ...(mon.ivs ?? {}) },
              mon.nature,
              CHAMPIONS_LEVEL,
              mon.evMode ?? 'champions',
            ).spe
          : 0;
        return {
          side: 'mine',
          id: mon.speciesId,
          name: mon.speciesName,
          primary: sp?.types?.[0]?.toLowerCase(),
          spe,
        };
      });
  }, [myMons, leads]);

  const oppLeadObjs = useMemo(() => {
    return oppLeads
      .map((key) => oppMons.find((o) => o.key === key))
      .filter(Boolean)
      .map((om) => {
        const spe = om.sp
          ? om.ots
            ? calcAllStats(
                om.sp.baseStats,
                om.ots.evs,
                { ...DEFAULT_IVS, ...(om.ots.ivs ?? {}) },
                om.ots.nature || 'Serious',
                CHAMPIONS_LEVEL,
                om.ots.evMode ?? 'traditional',
              ).spe
            : calcAllStats(
                om.sp.baseStats,
                { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 32 },
                DEFAULT_IVS,
                'Jolly',
                CHAMPIONS_LEVEL,
                'champions',
              ).spe
          : 0;
        return {
          side: 'opp',
          id: om.speciesId,
          name: om.name,
          primary: om.types?.[0]?.toLowerCase(),
          spe,
        };
      });
  }, [oppMons, oppLeads]);

  const turnOrder = useMemo(
    () => [...myLeadObjs, ...oppLeadObjs].sort((a, b) => b.spe - a.spe),
    [myLeadObjs, oppLeadObjs],
  );

  if (myLeadObjs.length === 0 && oppLeadObjs.length === 0) return null;

  const renderSlot = (item, side, idx) => {
    if (!item) {
      return (
        <div
          key={`empty-${side}-${idx}`}
          className="h-20 rounded-xl border border-dashed border-poke-accent/60 bg-poke-dark/30 flex items-center justify-center text-[11px] text-gray-500 px-2 text-center"
        >
          {side === 'mine' ? `${t('Tu Lead')} ${idx + 1}` : `${t('Lead rival')} ${idx + 1}`}
        </div>
      );
    }
    return (
      <div
        key={`${side}-${item.id}-${idx}`}
        className={`h-20 rounded-xl border px-2.5 py-2 flex items-center gap-2 ${
          side === 'mine'
            ? 'border-poke-pink/50 bg-poke-pink/10'
            : 'border-sky-400/50 bg-sky-500/10'
        }`}
      >
        <div className="relative flex items-center justify-center shrink-0">
          {item.primary && <div className={`absolute w-12 h-12 rounded-full pointer-events-none opacity-80 type-glow-${item.primary}`} />}
          {item.id && <PokemonSprite speciesId={item.id} className="relative w-12 h-12 object-contain" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white truncate">{item.name}</div>
          <div className={`text-[11px] font-mono font-bold ${side === 'mine' ? 'text-poke-pink' : 'text-sky-400'}`}>
            {item.spe} Spe
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="panel p-3.5 space-y-3 animate-fade-in-up">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center">
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((i) => renderSlot(myLeadObjs[i], 'mine', i))}
        </div>

        <div className="flex md:flex-col items-center justify-center gap-1 px-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
            {t('Turno 1')}
          </span>
          <span className="w-9 h-9 rounded-full bg-poke-dark border border-poke-accent flex items-center justify-center text-xs font-extrabold text-poke-pink">
            VS
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((i) => renderSlot(oppLeadObjs[i], 'opp', i))}
        </div>
      </div>

      {turnOrder.length >= 2 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-poke-accent/40 text-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mr-1">
            {t('Orden de velocidad T1')}:
          </span>
          {turnOrder.map((m, i) => (
            <span
              key={`${m.side}-${m.id}-${i}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                m.side === 'mine'
                  ? 'bg-poke-pink/15 border-poke-pink/40 text-white'
                  : 'bg-sky-500/15 border-sky-400/40 text-white'
              }`}
            >
              <span className="font-mono text-[10px] opacity-75">{i + 1}º</span>
              <span>{m.name}</span>
              <span className="font-mono text-[11px] opacity-80">({m.spe})</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
