import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTeam } from '../store/teamStore';
import { useLang } from '../lib/i18n';
import { getSpecies, getSpeciesByName } from '../lib/championsData';
import { calcAllStats, CHAMPIONS_LEVEL } from '../lib/stats';
import { getTypeEffectiveness } from '../lib/typeChart';
import { SYNC_KEYS } from '../lib/cloudStore';
import { usePersistedState } from '../lib/usePersistedState';
import { DEFAULT_IVS } from '../types/pokemon';
import { PokemonSprite } from '../components/PokemonSprite';
import { Dropdown } from '../components/Dropdown';
import { LeadBackPicker } from '../components/LeadBackPicker';
import { Icon } from '../components/Icons';

const PREVIEW_SECONDS = 90;

function pickRandom(list, excludeId) {
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  let pick = list[Math.floor(Math.random() * list.length)];
  if (pick.id === excludeId) {
    pick = list[(list.indexOf(pick) + 1) % list.length];
  }
  return pick;
}

export function TeamPreviewView({ data }) {
  const { activeTeam } = useTeam();
  const { t } = useLang();
  const [, setMatchupsByTeam] = usePersistedState(SYNC_KEYS.MATCHUPS, {});

  const [teams, setTeams] = useState(null);
  const [reg, setReg] = useState('all');
  const [opponent, setOpponent] = useState(null);
  const [leads, setLeads] = useState([]);
  const [back, setBack] = useState([]);
  const [locked, setLocked] = useState(false);
  const [timerOn, setTimerOn] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(PREVIEW_SECONDS);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    fetch('/data/tournament-teams.json')
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d.teams) ? d.teams : [];
        setTeams(list);
        const valid = list.filter((tm) => (tm.mons?.length ?? 0) >= 4);
        setOpponent(pickRandom(valid, null));
      })
      .catch(() => setTeams([]));
  }, []);

  const regs = useMemo(() => [...new Set((teams ?? []).map((x) => x.reg).filter(Boolean))], [teams]);

  const pool = useMemo(() => {
    if (!teams) return [];
    return teams.filter((tm) => (reg === 'all' || tm.reg === reg) && (tm.mons?.length ?? 0) >= 4);
  }, [teams, reg]);

  const startNewRound = useCallback((sourcePool, currentId) => {
    const next = pickRandom(sourcePool, currentId);
    setOpponent(next);
    setLeads([]);
    setBack([]);
    setLocked(false);
    setSecondsLeft(PREVIEW_SECONDS);
    setSavedNotice(false);
  }, []);

  const handleRegChange = (nextReg) => {
    setReg(nextReg);
    const nextPool = (teams ?? []).filter((tm) => (nextReg === 'all' || tm.reg === nextReg) && (tm.mons?.length ?? 0) >= 4);
    startNewRound(nextPool, opponent?.id);
  };

  // Cuenta atrás de 90 s (estilo Team Preview de VGC).
  useEffect(() => {
    if (!timerOn || locked || !opponent || secondsLeft <= 0) return undefined;
    const id = setTimeout(() => {
      if (secondsLeft <= 1) {
        setSecondsLeft(0);
        setLocked(true);
      } else {
        setSecondsLeft((s) => s - 1);
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [timerOn, locked, opponent, secondsLeft]);

  const myMons = useMemo(
    () => (activeTeam?.pokemon ?? []).filter((p) => p?.speciesId),
    [activeTeam],
  );

  const oppMons = useMemo(() => {
    if (!opponent?.mons) return [];
    return opponent.mons.map((name, idx) => {
      const sp = getSpeciesByName(name);
      return {
        key: `${name}-${idx}`,
        name: sp?.name ?? name,
        speciesId: sp?.id ?? '',
        types: sp?.types ?? [],
        sp,
      };
    });
  }, [opponent]);

  // Análisis táctico tras confirmar selección (Speed Tier + amenazas de tipo).
  const debrief = useMemo(() => {
    if (!locked || !data) return null;
    const chosenIds = [...leads, ...back];
    const chosenMons = chosenIds
      .map((sid) => myMons.find((m) => m.speciesId === sid))
      .filter(Boolean);

    const speedRows = [];
    for (const mon of chosenMons) {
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
      speedRows.push({
        side: 'mine',
        role: leads.includes(mon.speciesId) ? 'Lead' : 'Atrás',
        name: mon.speciesName,
        speciesId: mon.speciesId,
        spe: stats.spe,
      });
    }
    for (const om of oppMons) {
      if (!om.sp) continue;
      const maxStats = calcAllStats(
        om.sp.baseStats,
        { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 32 },
        DEFAULT_IVS,
        'Jolly',
        CHAMPIONS_LEVEL,
        'champions',
      );
      speedRows.push({
        side: 'opp',
        role: 'Max +Nat',
        name: om.name,
        speciesId: om.speciesId,
        spe: maxStats.spe,
      });
    }
    speedRows.sort((a, b) => b.spe - a.spe);

    // Amenazas STAB del rival que golpean supereficaz a 2+ de tus 4 elegidos.
    const tc = data.typeChart;
    const oppTypes = [...new Set(oppMons.flatMap((o) => o.types))];
    const threats = [];
    if (tc && chosenMons.length > 0) {
      for (const atkType of oppTypes) {
        const hit = chosenMons.filter((m) => {
          const sp = getSpecies(m.speciesId);
          return sp && getTypeEffectiveness(atkType, sp.types, tc) > 1;
        });
        if (hit.length >= 2) {
          threats.push({ type: atkType, count: hit.length, names: hit.map((h) => h.speciesName) });
        }
      }
      threats.sort((a, b) => b.count - a.count);
    }

    return { speedRows, threats };
  }, [locked, data, leads, back, myMons, oppMons]);

  const saveToMatchups = () => {
    if (!activeTeam || !opponent) return;
    const cleanEvent = opponent.event && opponent.event !== '-' ? opponent.event : '';
    const oppLabel = opponent.player || cleanEvent || t('Equipo de torneo');
    const noteParts = [opponent.reg, cleanEvent].filter(Boolean);
    const entry = {
      id: `mp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      opponent: oppLabel,
      oppMons: oppMons.map((m) => m.speciesId).filter(Boolean).slice(0, 6),
      ...(opponent.paste ? { oppPaste: opponent.paste } : {}),
      leads,
      back,
      notes: noteParts.join(' · '),
      updatedAt: new Date().toISOString(),
    };
    setMatchupsByTeam((prev) => {
      const cur = Array.isArray(prev?.[activeTeam.id]) ? prev[activeTeam.id] : [];
      return { ...(prev ?? {}), [activeTeam.id]: [entry, ...cur] };
    });
    setSavedNotice(true);
  };

  if (!data || teams === null) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="panel p-4 flex items-center justify-between gap-3">
          <div className="skeleton h-7 w-56" />
          <div className="skeleton h-9 w-36 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="panel p-4 grid grid-cols-3 gap-2">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}
          </div>
          <div className="panel p-4 grid grid-cols-3 gap-2">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter space-y-4">
      {/* Cabecera */}
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Icon name="clock" className="w-5 h-5 text-poke-pink" />
            {t('Práctica de Team Preview')}
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {t('Enfrenta tu equipo activo contra equipos reales de torneo y practica tus 2 leads + 2 atrás en 90 segundos.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {regs.length > 1 && (
            <div className="w-32">
              <Dropdown
                value={reg}
                options={['all', ...regs]}
                onChange={handleRegChange}
                render={(r) => (r === 'all' ? t('Todas') : r)}
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => setTimerOn((v) => !v)}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              timerOn
                ? 'border-poke-pink/50 bg-poke-pink/15 text-poke-pink'
                : 'border-poke-accent bg-poke-dark text-gray-300'
            }`}
          >
            {timerOn ? `⏱ ${secondsLeft}s` : t('Temporizador: Off')}
          </button>
          <button
            type="button"
            onClick={() => startNewRound(pool, opponent?.id)}
            className="btn-primary text-xs px-3.5 py-2 inline-flex items-center gap-1.5"
          >
            <Icon name="refresh" className="w-3.5 h-3.5" />
            {t('Siguiente rival')}
          </button>
        </div>
      </div>

      {myMons.length < 4 ? (
        <div className="panel p-8 text-center space-y-3">
          <p className="text-gray-300 font-medium">{t('Necesitas al menos 4 Pokémon en tu equipo activo para practicar Team Preview.')}</p>
          <Link to="/" className="btn-primary inline-block text-sm">{t('Ir al Constructor')}</Link>
        </div>
      ) : (
        <>
          {/* Panel VS: Tu equipo vs Equipo rival */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Tu equipo */}
            <div className="panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-poke-pink uppercase tracking-wide">
                  {t('Tu equipo')} · {activeTeam?.name}
                </h3>
                <span className="text-xs font-mono text-gray-400">
                  {t('Leads')}: {leads.length}/2 · {t('Atrás')}: {back.length}/2
                </span>
              </div>
              <LeadBackPicker
                pokemon={myMons}
                leads={leads}
                back={back}
                onChange={(sel) => { setLeads(sel.leads); setBack(sel.back); }}
                disabled={locked}
                showTypes
              />

              {!locked && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => { setLeads([]); setBack([]); }}
                    className="btn-secondary text-xs px-3 py-1.5"
                    disabled={leads.length === 0 && back.length === 0}
                  >
                    {t('Limpiar selección')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocked(true)}
                    disabled={leads.length < 2 || back.length < 2}
                    className="btn-primary text-xs px-4 py-2 disabled:opacity-40"
                  >
                    {t('Confirmar selección')} ({leads.length + back.length}/4)
                  </button>
                </div>
              )}
            </div>

            {/* Equipo rival */}
            <div className="panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-sky-400 uppercase tracking-wide">
                  {t('Equipo rival')} {opponent?.reg ? `· ${opponent.reg}` : ''}
                </h3>
                {locked && opponent && (
                  <span className="text-xs text-gray-400">
                    {opponent.player}{opponent.rank ? ` · ${opponent.rank}` : ''}{opponent.event ? ` · ${opponent.event}` : ''}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {oppMons.map((om) => (
                  <div
                    key={om.key}
                    className="p-3 rounded-xl border border-poke-accent/60 bg-poke-dark/40 flex flex-col items-center gap-1.5"
                  >
                    {om.speciesId ? (
                      <PokemonSprite speciesId={om.speciesId} className="w-14 h-14 object-contain" />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-poke-accent/30 flex items-center justify-center text-xs text-gray-400">?</div>
                    )}
                    <span className="text-xs font-semibold text-white truncate w-full text-center">
                      {om.name}
                    </span>
                    <div className="flex gap-1 justify-center flex-wrap">
                      {om.types.map((tp) => (
                        <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold`}>
                          {tp}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {locked && opponent?.paste && (
                <div className="flex justify-end pt-1">
                  <a
                    href={`https://pokepast.es/${opponent.paste}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary text-xs px-3 py-1.5"
                  >
                    {t('Ver Poképaste rival')} ↗
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Resumen táctico tras confirmar */}
          {locked && debrief && (
            <div className="panel p-4 space-y-4 animate-fade-in-up">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Icon name="bolt" className="w-4 h-4 text-poke-pink" />
                  {t('Resumen táctico de tu selección')}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={saveToMatchups}
                    disabled={savedNotice || leads.length === 0}
                    className="btn-secondary text-xs px-3 py-1.5 disabled:opacity-60"
                  >
                    {savedNotice ? `✓ ${t('Guardado en Plan de Matchups')}` : t('Guardar en Plan de Matchups')}
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewRound(pool, opponent?.id)}
                    className="btn-primary text-xs px-3.5 py-1.5"
                  >
                    {t('Practicar otro rival')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Mini Speed Tier */}
                <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-gray-400">
                    {t('Speed Tier (Tus 4 vs Rival Max +Nat)')}
                  </h4>
                  <div className="space-y-1.5">
                    {debrief.speedRows.map((row, idx) => (
                      <div
                        key={`${row.side}-${row.name}-${idx}`}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs border ${
                          row.side === 'mine'
                            ? 'bg-poke-pink/15 border-poke-pink/40'
                            : 'bg-poke-panel border-poke-accent/40'
                        }`}
                      >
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

                {/* Amenazas STAB del rival */}
                <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-gray-400">
                    {t('Tipos STAB rivales que golpean a 2+ de tus elegidos')}
                  </h4>
                  {debrief.threats.length === 0 ? (
                    <p className="text-xs text-emerald-400 font-medium py-3">
                      {t('¡Buena sinergia defensiva! Ningún tipo STAB rival golpea supereficaz a 2 o más de tus 4 elegidos.')}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {debrief.threats.map((th) => (
                        <div key={th.type} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-poke-panel border border-poke-accent/40 text-xs">
                          <div className="flex items-center gap-2">
                            <span className={`type-${th.type.toLowerCase()} px-2 py-0.5 rounded font-semibold`}>
                              {th.type}
                            </span>
                            <span className="text-gray-300">{th.names.join(', ')}</span>
                          </div>
                          <span className="font-mono font-bold text-red-400 shrink-0">×{th.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
