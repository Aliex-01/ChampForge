import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSpecies } from '../lib/championsData';
import { calcAllStats, CHAMPIONS_LEVEL } from '../lib/stats';
import { getTypeEffectiveness } from '../lib/typeChart';
import { DEFAULT_IVS } from '../types/pokemon';
import { useLang } from '../lib/i18n';
import { PokemonSprite } from './PokemonSprite';
import { Icon } from './Icons';

/**
 * Resumen táctico interactivo tras confirmar los 2 Leads + 2 Atrás en Team Preview:
 *  - Speed Tier interactivo (Tu Tailwind / Tailwind rival / Trick Room)
 *  - Cobertura ofensiva de tus 4 sobre los 6 rivales (avisa si hay huecos) + enlace directo a Calculadora
 *  - Amenazas STAB del rival sobre tus 4 elegidos
 *  - Notas rápidas de turno 1 con guardado directo al Plan de Matchups
 */
export function TeamPreviewDebrief({
  data,
  myMons,
  oppMons,
  oppDetail,
  leads,
  back,
  notes,
  onNotesChange,
  savedNotice,
  onSaveToMatchups,
  onNextOpponent,
}) {
  const { t } = useLang();
  const [myTw, setMyTw] = useState(false);
  const [oppTw, setOppTw] = useState(false);
  const [trickRoom, setTrickRoom] = useState(false);

  const chosenMons = useMemo(
    () => [...leads, ...back].map((sid) => myMons.find((m) => m.speciesId === sid)).filter(Boolean),
    [leads, back, myMons],
  );

  // Mapa rápido del set OTS del rival por speciesId (si está cargado).
  const oppSetById = useMemo(() => {
    const m = new Map();
    for (const p of oppDetail ?? []) {
      if (p?.speciesId) m.set(p.speciesId, p);
    }
    return m;
  }, [oppDetail]);

  // 1. Speed Tier interactivo (reutiliza calcAllStats de stats.js).
  const speedRows = useMemo(() => {
    const rows = [];
    for (const mon of chosenMons) {
      const sp = getSpecies(mon.speciesId);
      if (!sp) continue;
      const base = calcAllStats(
        sp.baseStats,
        mon.evs,
        { ...DEFAULT_IVS, ...(mon.ivs ?? {}) },
        mon.nature,
        CHAMPIONS_LEVEL,
        mon.evMode ?? 'champions',
      ).spe;
      rows.push({
        side: 'mine',
        role: leads.includes(mon.speciesId) ? 'Lead' : 'Atrás',
        name: mon.speciesName,
        speciesId: mon.speciesId,
        spe: myTw ? base * 2 : base,
      });
    }

    for (const om of oppMons) {
      if (!om.sp) continue;
      const otsMon = oppSetById.get(om.speciesId);
      const base = otsMon
        ? calcAllStats(
            om.sp.baseStats,
            otsMon.evs,
            { ...DEFAULT_IVS, ...(otsMon.ivs ?? {}) },
            otsMon.nature || 'Serious',
            CHAMPIONS_LEVEL,
            otsMon.evMode ?? 'traditional',
          ).spe
        : calcAllStats(
            om.sp.baseStats,
            { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 32 },
            DEFAULT_IVS,
            'Jolly',
            CHAMPIONS_LEVEL,
            'champions',
          ).spe;
      rows.push({
        side: 'opp',
        role: otsMon ? 'OTS' : 'Max +Nat',
        name: om.name,
        speciesId: om.speciesId,
        spe: oppTw ? base * 2 : base,
      });
    }

    rows.sort((a, b) => (trickRoom ? a.spe - b.spe : b.spe - a.spe));
    return rows;
  }, [chosenMons, leads, oppMons, oppSetById, myTw, oppTw, trickRoom]);

  // 2. Cobertura ofensiva de tus 4 sobre cada Pokémon rival.
  const oppMatchups = useMemo(() => {
    const tc = data?.typeChart;
    if (!tc) return [];
    return oppMons.map((om) => {
      const seAttackers = [];
      if (om.types.length > 0) {
        for (const mon of chosenMons) {
          const hitsSe = (mon.moves ?? []).some((mid) => {
            const md = data?.moveData?.[mid];
            return md && md.category !== 'Status' && getTypeEffectiveness(md.type, om.types, tc) > 1;
          });
          if (hitsSe) seAttackers.push(mon);
        }
      }
      return { ...om, seAttackers };
    });
  }, [oppMons, chosenMons, data]);

  // 3. Amenazas STAB rivales que golpean supereficaz a 2+ de tus 4 elegidos.
  const threats = useMemo(() => {
    const tc = data?.typeChart;
    if (!tc || chosenMons.length === 0) return [];
    const oppTypes = [...new Set(oppMons.flatMap((o) => o.types))];
    const list = [];
    for (const atkType of oppTypes) {
      const hit = chosenMons.filter((m) => {
        const sp = getSpecies(m.speciesId);
        return sp && getTypeEffectiveness(atkType, sp.types, tc) > 1;
      });
      if (hit.length >= 2) {
        list.push({ type: atkType, count: hit.length, names: hit.map((h) => h.speciesName) });
      }
    }
    return list.sort((a, b) => b.count - a.count);
  }, [oppMons, chosenMons, data]);

  const toggleBtn = (active) =>
    `px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
      active
        ? 'border-poke-pink bg-poke-pink/20 text-poke-pink'
        : 'border-poke-accent bg-poke-panel text-gray-300 hover:border-poke-pink/50'
    }`;

  return (
    <div className="panel p-4 space-y-4 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Icon name="bolt" className="w-4 h-4 text-poke-pink" />
          {t('Resumen táctico de tu selección')}
        </h3>
        <button type="button" onClick={onNextOpponent} className="btn-primary text-xs px-3.5 py-1.5">
          {t('Practicar otro rival')}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Speed Tier interactivo */}
        <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-gray-400">
              {t('Speed Tier interactivo')}
            </h4>
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => setMyTw((v) => !v)} className={toggleBtn(myTw)}>
                {t('Tu Tailwind')}
              </button>
              <button type="button" onClick={() => setOppTw((v) => !v)} className={toggleBtn(oppTw)}>
                {t('TW rival')}
              </button>
              <button type="button" onClick={() => setTrickRoom((v) => !v)} className={toggleBtn(trickRoom)}>
                Trick Room
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {speedRows.map((row, idx) => (
              <div
                key={`${row.side}-${row.name}-${idx}`}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs border ${
                  row.side === 'mine'
                    ? 'bg-poke-pink/15 border-poke-pink/40'
                    : 'bg-poke-panel border-poke-accent/40'
                }`}
              >
                <span className="font-mono text-[10px] text-gray-400 w-4">{idx + 1}.</span>
                <PokemonSprite speciesId={row.speciesId} className="w-7 h-7 object-contain shrink-0" />
                <span className="font-semibold text-white truncate flex-1">{row.name}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${row.side === 'mine' ? 'bg-poke-pink text-white' : 'bg-poke-accent/40 text-gray-300'}`}>
                  {t(row.role)}
                </span>
                <span className="font-mono font-bold text-sm w-10 text-right">{row.spe}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Columna derecha: Cobertura sobre rivales + Amenazas STAB */}
        <div className="space-y-3">
          {/* Presión ofensiva sobre cada rival + salto a Calculadora */}
          <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-gray-400">
              {t('Tu cobertura ofensiva sobre el rival')}
            </h4>
            <div className="space-y-1.5">
              {oppMatchups.map((om) => (
                <div key={om.key} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-poke-panel border border-poke-accent/40 text-xs">
                  {om.speciesId && <PokemonSprite speciesId={om.speciesId} className="w-7 h-7 object-contain shrink-0" />}
                  <span className="font-semibold text-white truncate min-w-0 flex-1">{om.name}</span>
                  {om.seAttackers.length > 0 ? (
                    <div className="flex items-center gap-0.5 shrink-0" title={om.seAttackers.map((a) => a.speciesName).join(', ')}>
                      <span className="text-[10px] font-semibold text-emerald-400 mr-1">SE:</span>
                      {om.seAttackers.map((a) => (
                        <PokemonSprite key={a.speciesId} speciesId={a.speciesId} className="w-6 h-6 object-contain" />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 shrink-0">
                      {t('Sin respuesta SE')}
                    </span>
                  )}
                  {om.speciesId && (
                    <Link
                      to={`/damage?rival=${encodeURIComponent(om.speciesId)}`}
                      className="btn-secondary text-[10px] px-2 py-1 shrink-0"
                      title={t('Abrir en Calculadora')}
                    >
                      Calc ↗
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Amenazas STAB del rival */}
          <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-gray-400">
              {t('Tipos STAB rivales que golpean a 2+ de tus elegidos')}
            </h4>
            {threats.length === 0 ? (
              <p className="text-xs text-emerald-400 font-medium py-1">
                {t('¡Buena sinergia defensiva! Ningún tipo STAB rival golpea supereficaz a 2 o más de tus 4 elegidos.')}
              </p>
            ) : (
              <div className="space-y-1.5">
                {threats.map((th) => (
                  <div key={th.type} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-poke-panel border border-poke-accent/40 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`type-${th.type.toLowerCase()} px-2 py-0.5 rounded font-semibold shrink-0`}>
                        {th.type}
                      </span>
                      <span className="text-gray-300 truncate">{th.names.join(', ')}</span>
                    </div>
                    <span className="font-mono font-bold text-red-400 shrink-0">×{th.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Nota rápida de turno 1 + guardar en Plan de Matchups */}
      <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="preview-notes" className="text-xs font-bold uppercase tracking-wide text-gray-400">
            {t('Notas de turno 1 / Plan de juego')}
          </label>
          <button
            type="button"
            onClick={onSaveToMatchups}
            disabled={savedNotice || leads.length === 0}
            className="btn-primary text-xs px-3.5 py-1.5 disabled:opacity-60"
          >
            {savedNotice ? `✓ ${t('Guardado en Plan de Matchups')}` : t('Guardar en Plan de Matchups')}
          </button>
        </div>
        <textarea
          id="preview-notes"
          rows={2}
          className="input-field text-xs"
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder={t('Apunta tu idea de turno 1, amenazas clave o condición de victoria antes de guardar…')}
        />
      </div>
    </div>
  );
}
