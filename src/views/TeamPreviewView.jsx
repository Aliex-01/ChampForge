import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTeam } from '../store/teamStore';
import { useLang } from '../lib/i18n';
import { getSpeciesByName, localizeName } from '../lib/championsData';
import { parseShowdownTeam } from '../lib/showdownImport';
import { SYNC_KEYS } from '../lib/cloudStore';
import { usePersistedState } from '../lib/usePersistedState';
import { PokemonSprite, ItemSprite } from '../components/PokemonSprite';
import { Dropdown } from '../components/Dropdown';
import { Combobox } from '../components/Combobox';
import { Modal } from '../components/Modal';
import { SegmentedControl } from '../components/SegmentedControl';
import { LeadBackPicker } from '../components/LeadBackPicker';
import { TurnOneBanner } from '../components/TurnOneBanner';
import { TeamPreviewDebrief } from '../components/TeamPreviewDebrief';
import { Icon } from '../components/Icons';

// Detectores rápidos por composición para filtrar rivales por arquetipo sin descargar el paste.
const ARCHETYPE_MONS = {
  sun: /torkoal|charizard-mega-y|ninetales(?!-alola)|groudon|venusaur|victreebel|lilligant/i,
  rain: /politoed|pelipper|kyogre|basculegion|kingdra|ludicolo|barraskewda|archaludon/i,
  tr: /farigiraf|indeedee|cresselia|hatterene|porygon2|dusclops|torkoal|ursaluna|armarouge|oranguru/i,
  tw: /whimsicott|tornadus|talonflame|murkrow|aerodactyl|pelipper|kilowattrel|suicune/i,
};

const ARCHETYPE_OPTIONS = [
  { id: 'all', label: 'Todos' },
  { id: 'sun', label: 'Sun' },
  { id: 'rain', label: 'Rain' },
  { id: 'tr', label: 'Trick Room' },
  { id: 'tw', label: 'Tailwind' },
];

const CONTROL_CHECKS = [
  { label: 'Sorpresa', test: (m) => m.moves?.includes('fakeout') },
  { label: 'Intimidación', test: (m) => m.ability === 'Intimidate' },
  { label: 'Viento Afín', test: (m) => m.moves?.includes('tailwind') },
  { label: 'Espacio Raro', test: (m) => m.moves?.includes('trickroom') },
  { label: 'Redirección', test: (m) => m.moves?.some((mv) => mv === 'followme' || mv === 'ragepowder') },
  { label: 'Clima', test: (m) => /^(Drought|Drizzle|Sand Stream|Snow Warning|Mega Sol)$/.test(m.ability || '') },
  { label: 'Terreno', test: (m) => /^(Electric|Grassy|Psychic|Misty) Surge$/.test(m.ability || '') },
];

function pickRandom(list, excludeId) {
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  let pick = list[Math.floor(Math.random() * list.length)];
  if (pick.id === excludeId) {
    pick = list[(list.indexOf(pick) + 1) % list.length];
  }
  return pick;
}

function matchesPool(tm, reg, archetype, monQuery) {
  if ((tm.mons?.length ?? 0) < 4) return false;
  if (reg !== 'all' && tm.reg !== reg) return false;
  if (archetype !== 'all') {
    const rx = ARCHETYPE_MONS[archetype];
    if (rx && !tm.mons.some((m) => rx.test(m))) return false;
  }
  if (monQuery.trim()) {
    const queries = monQuery.split(',').map((s) => s.toLowerCase().trim()).filter(Boolean);
    if (!queries.every((q) => tm.mons.some((m) => m.toLowerCase().includes(q)))) return false;
  }
  return true;
}

export function TeamPreviewView({ data }) {
  const { activeTeam } = useTeam();
  const { t, lang } = useLang();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTeamId = searchParams.get('team');
  const [, setMatchupsByTeam] = usePersistedState(SYNC_KEYS.MATCHUPS, {});

  const [teams, setTeams] = useState(null);
  const [reg, setReg] = useState('all');
  const [archetype, setArchetype] = useState('all');
  const [monQuery, setMonQuery] = useState('');
  const [sheetMode, setSheetMode] = useState('ots'); // 'ots' | 'cts'
  const [opponent, setOpponent] = useState(null);
  const [oppDetail, setOppDetail] = useState(null);
  const [loadingOts, setLoadingOts] = useState(false);
  const [leads, setLeads] = useState([]);
  const [back, setBack] = useState([]);
  const [oppLeads, setOppLeads] = useState([]);
  const [locked, setLocked] = useState(false);
  const [notes, setNotes] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Modal "+ Pegar rival" (Poképaste o texto Showdown)
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteName, setPasteName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteBusy, setPasteBusy] = useState(false);
  const [pasteErr, setPasteErr] = useState('');

  useEffect(() => {
    fetch('/data/tournament-teams.json')
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d.teams) ? d.teams : [];
        setTeams(list);
        const valid = list.filter((tm) => (tm.mons?.length ?? 0) >= 4);
        const requested = requestedTeamId ? valid.find((tm) => tm.id === requestedTeamId) : null;
        setOpponent(requested ?? pickRandom(valid, null));
      })
      .catch(() => setTeams([]));
  }, [requestedTeamId]);

  // Descarga el Poképaste real cuando estamos en modo OTS o tras confirmar selección (salvo rivales pegados a mano).
  useEffect(() => {
    if (!opponent?.paste || opponent.custom || !data || (sheetMode !== 'ots' && !locked)) return undefined;
    let cancelled = false;
    fetch(`https://pokepast.es/${opponent.paste}/raw`)
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        if (!cancelled) {
          setOppDetail(txt ? parseShowdownTeam(txt, data) : []);
          setLoadingOts(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOppDetail([]);
          setLoadingOts(false);
        }
      });
    return () => { cancelled = true; };
  }, [opponent, data, sheetMode, locked]);

  const regs = useMemo(() => [...new Set((teams ?? []).map((x) => x.reg).filter(Boolean))], [teams]);

  // Lista de Pokémon presentes en los equipos de torneo (ordenados por frecuencia de aparición).
  const availableOppMons = useMemo(() => {
    const counts = new Map();
    for (const tm of teams ?? []) {
      for (const m of new Set(tm.mons ?? [])) {
        if (!m || m === '-') continue;
        counts.set(m, (counts.get(m) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [teams]);

  const pool = useMemo(
    () => (teams ?? []).filter((tm) => matchesPool(tm, reg, archetype, monQuery)),
    [teams, reg, archetype, monQuery],
  );

  const startNewRound = useCallback((sourcePool, currentId, nextMode = sheetMode) => {
    if (requestedTeamId) setSearchParams({}, { replace: true });
    const next = pickRandom(sourcePool, currentId);
    setOpponent(next);
    setOppDetail(null);
    setLoadingOts(nextMode === 'ots' && Boolean(next?.paste));
    setLeads([]);
    setBack([]);
    setOppLeads([]);
    setLocked(false);
    setNotes('');
    setSavedNotice(false);
  }, [requestedTeamId, setSearchParams, sheetMode]);

  const applyFilter = (nextReg, nextArch, nextQ) => {
    setReg(nextReg);
    setArchetype(nextArch);
    setMonQuery(nextQ);
    const nextPool = (teams ?? []).filter((tm) => matchesPool(tm, nextReg, nextArch, nextQ));
    if (nextPool.length > 0 && (!opponent || !nextPool.some((tm) => tm.id === opponent.id))) {
      startNewRound(nextPool, opponent?.id);
    }
  };

  const toggleOppLead = (key) => {
    setOppLeads((cur) => {
      if (cur.includes(key)) return cur.filter((x) => x !== key);
      if (cur.length >= 2) return [cur[1], key];
      return [...cur, key];
    });
  };

  const importCustomOpponent = async (e) => {
    e.preventDefault();
    const raw = pasteText.trim();
    if (!raw || !data) return;
    setPasteErr('');
    setPasteBusy(true);
    try {
      let textToParse = raw;
      let pasteId = '';
      const m = raw.match(/pokepast\.es\/([a-z0-9]+)/i);
      if (m) {
        pasteId = m[1];
        const res = await fetch(`https://pokepast.es/${pasteId}/raw`);
        if (!res.ok) throw new Error('fetch');
        textToParse = await res.text();
      }
      const parsed = parseShowdownTeam(textToParse, data).filter((p) => p?.speciesId).slice(0, 6);
      if (parsed.length === 0) {
        setPasteErr(t('No se reconoció ningún Pokémon legal del formato en el texto pegado.'));
        return;
      }
      setOpponent({
        id: `custom-${Date.now()}`,
        custom: true,
        player: pasteName.trim() || t('Rival personalizado'),
        reg: '',
        event: '',
        rank: '',
        paste: pasteId,
        mons: parsed.map((p) => p.speciesName),
      });
      setOppDetail(parsed);
      setLoadingOts(false);
      setLeads([]);
      setBack([]);
      setOppLeads([]);
      setLocked(false);
      setNotes('');
      setSavedNotice(false);
      setPasteOpen(false);
      setPasteText('');
      setPasteName('');
    } catch {
      setPasteErr(t('No se pudo cargar ese Poképaste. Prueba a pegar el texto directamente.'));
    } finally {
      setPasteBusy(false);
    }
  };

  const myMons = useMemo(
    () => (activeTeam?.pokemon ?? []).filter((p) => p?.speciesId),
    [activeTeam],
  );

  const oppMons = useMemo(() => {
    if (!opponent?.mons) return [];
    const byId = new Map((oppDetail ?? []).map((p) => [p.speciesId, p]));
    return opponent.mons.map((name, idx) => {
      const sp = getSpeciesByName(name);
      const ots = sp ? byId.get(sp.id) ?? oppDetail?.[idx] ?? null : null;
      return {
        key: `${name}-${idx}`,
        name: sp?.name ?? name,
        speciesId: sp?.id ?? '',
        types: sp?.types ?? [],
        sp,
        ots,
      };
    });
  }, [opponent, oppDetail]);

  const myControlBadges = useMemo(() => {
    if (!myMons.length || sheetMode !== 'ots') return [];
    return CONTROL_CHECKS.filter((c) => myMons.some((m) => c.test(m))).map((c) => c.label);
  }, [myMons, sheetMode]);

  const controlBadges = useMemo(() => {
    if (!oppDetail?.length || (sheetMode !== 'ots' && !locked)) return [];
    return CONTROL_CHECKS.filter((c) => oppDetail.some((m) => c.test(m))).map((c) => c.label);
  }, [oppDetail, sheetMode, locked]);

  const saveToMatchups = () => {
    if (!activeTeam || !opponent) return;
    const cleanEvent = opponent.event && opponent.event !== '-' ? opponent.event : '';
    const oppLabel = opponent.player || cleanEvent || t('Equipo de torneo');
    const autoMeta = [opponent.reg ? `Reg ${opponent.reg}` : '', cleanEvent].filter(Boolean).join(' · ');
    const combinedNotes = [notes.trim(), autoMeta].filter(Boolean).join('\n');
    const entry = {
      id: `mp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      opponent: oppLabel,
      oppMons: oppMons.map((m) => m.speciesId).filter(Boolean).slice(0, 6),
      ...(opponent.paste ? { oppPaste: opponent.paste } : {}),
      leads,
      back,
      notes: combinedNotes,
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
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-28 rounded-xl" />)}
          </div>
          <div className="panel p-4 grid grid-cols-3 gap-2">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-28 rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter space-y-4">
      {/* Cabecera + modo CTS/OTS + Pegar rival + Siguiente rival */}
      <div className="panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Icon name="target" className="w-5 h-5 text-poke-pink" />
              {t('Práctica de Team Preview')}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {t('Entrena tus 2 leads + 2 atrás frente a equipos reales de torneo en formato CTS (Ladder) u OTS (Torneo).')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={sheetMode}
              onChange={(m) => {
                setSheetMode(m);
                if (m === 'ots' && !oppDetail && opponent?.paste && !opponent.custom) setLoadingOts(true);
              }}
              options={[
                { value: 'ots', label: t('OTS (Torneo)') },
                { value: 'cts', label: t('CTS (Ladder)') },
              ]}
            />
            <button
              type="button"
              onClick={() => { setPasteErr(''); setPasteOpen(true); }}
              className="btn-secondary text-xs px-3 py-2"
            >
              + {t('Pegar rival')}
            </button>
            <button
              type="button"
              onClick={() => startNewRound(pool, opponent?.id)}
              disabled={pool.length === 0}
              className="btn-primary text-xs px-3.5 py-2 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Icon name="refresh" className="w-3.5 h-3.5" />
              {t('Siguiente rival')}
            </button>
          </div>
        </div>

        {/* Filtros de rival: Regulación + Arquetipo + Pokémon concreto */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-poke-accent/40">
          {regs.length > 1 && (
            <div className="w-28 shrink-0">
              <Dropdown
                value={reg}
                options={['all', ...regs]}
                onChange={(r) => applyFilter(r, archetype, monQuery)}
                render={(r) => (r === 'all' ? t('Todas') : `Reg ${r}`)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {ARCHETYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => applyFilter(reg, opt.id, monQuery)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  archetype === opt.id
                    ? 'border-poke-pink bg-poke-pink/20 text-poke-pink'
                    : 'border-poke-accent bg-poke-dark text-gray-300 hover:border-poke-pink/50'
                }`}
              >
                {t(opt.label)}
              </button>
            ))}
          </div>
          <div className="flex-1 min-w-[190px] max-w-xs">
            <Combobox
              items={availableOppMons}
              value={monQuery}
              getLabel={(name) => name}
              renderOption={(name) => {
                const sp = getSpeciesByName(name);
                return (
                  <span className="flex items-center gap-2">
                    {sp && <PokemonSprite speciesId={sp.id} className="w-6 h-6 object-contain shrink-0" />}
                    <span className="truncate">{name}</span>
                  </span>
                );
              }}
              onPick={(name) => applyFilter(reg, archetype, name)}
              placeholder={t('Filtrar rival por Pokémon…')}
              clearable
            />
          </div>
          <span className="text-xs font-mono text-gray-400 shrink-0">
            {pool.length} {t('equipos')}
          </span>
        </div>
      </div>

      {myMons.length < 4 ? (
        <div className="panel p-8 text-center space-y-3">
          <p className="text-gray-300 font-medium">{t('Necesitas al menos 4 Pokémon en tu equipo activo para practicar Team Preview.')}</p>
          <Link to="/" className="btn-primary inline-block text-sm">{t('Ir al Constructor')}</Link>
        </div>
      ) : pool.length === 0 && !opponent?.custom ? (
        <div className="panel p-8 text-center space-y-3">
          <p className="text-gray-300 font-medium">{t('No hay equipos rivales que coincidan con ese filtro.')}</p>
          <button type="button" onClick={() => applyFilter('all', 'all', '')} className="btn-secondary text-xs">
            {t('Limpiar filtros')}
          </button>
        </div>
      ) : (
        <>
          {/* Banner visual de Turno 1 (2 vs 2) con orden de velocidad */}
          <TurnOneBanner myMons={myMons} leads={leads} oppMons={oppMons} oppLeads={oppLeads} />

          {/* Arena VS: Tu equipo vs Equipo rival (misma altura y simetría) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            {/* Tu equipo */}
            <div className="panel p-4 border-t-2 border-t-poke-pink/70 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 min-h-7">
                <h3 className="text-sm font-bold text-poke-pink uppercase tracking-wide truncate">
                  {t('Tu equipo')} · {activeTeam?.name}
                </h3>
                <span className="text-xs font-mono text-gray-400 shrink-0">
                  {t('Leads')}: {leads.length}/2 · {t('Atrás')}: {back.length}/2
                </span>
              </div>

              {(myControlBadges.length > 0 || controlBadges.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 min-h-6">
                  {myControlBadges.map((lbl) => (
                    <span
                      key={lbl}
                      className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-poke-pink/15 border border-poke-pink/40 text-poke-pink"
                    >
                      {t(lbl)}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex-1">
                <LeadBackPicker
                  pokemon={myMons}
                  leads={leads}
                  back={back}
                  onChange={(sel) => { setLeads(sel.leads); setBack(sel.back); }}
                  disabled={locked}
                  showTypes
                  showOts={sheetMode === 'ots'}
                  data={data}
                  lang={lang}
                />
              </div>

              {/* Pie simétrico: resumen visual de tus 4 elegidos */}
              <div className="mt-auto rounded-xl bg-poke-dark/40 border border-poke-accent/40 px-3 py-2 min-h-12 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-poke-pink/20 text-poke-pink">
                      {t('Leads')}
                    </span>
                    {leads.length ? leads.map((sid) => (
                      <PokemonSprite key={sid} speciesId={sid} className="w-8 h-8 object-contain" />
                    )) : <span className="text-gray-500">—</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                      {t('Atrás')}
                    </span>
                    {back.length ? back.map((sid) => (
                      <PokemonSprite key={sid} speciesId={sid} className="w-8 h-8 object-contain" />
                    )) : <span className="text-gray-500">—</span>}
                  </div>
                </div>

                {!locked ? (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => { setLeads([]); setBack([]); }}
                      className="btn-secondary text-xs px-2.5 py-1.5"
                      disabled={leads.length === 0 && back.length === 0}
                    >
                      {t('Limpiar')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLocked(true);
                        if (!oppDetail && opponent?.paste && !opponent.custom) setLoadingOts(true);
                      }}
                      disabled={leads.length < 2 || back.length < 2}
                      className="btn-primary text-xs px-3.5 py-1.5 disabled:opacity-40"
                    >
                      {t('Confirmar')} ({leads.length + back.length}/4)
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLocked(false)}
                    className="btn-secondary text-xs px-2.5 py-1.5 ml-auto"
                  >
                    {t('Cambiar selección')}
                  </button>
                )}
              </div>
            </div>

            {/* Equipo rival (clicable para marcar los 2 leads esperados del rival) */}
            <div className="panel p-4 border-t-2 border-t-sky-400/70 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 min-h-7 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-sky-400 uppercase tracking-wide shrink-0">
                    {t('Equipo rival')}
                  </h3>
                  {opponent?.reg && (
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 shrink-0">
                      Reg {opponent.reg}
                    </span>
                  )}
                  {(locked || sheetMode === 'ots') && opponent?.player && (
                    <span className="text-xs text-gray-400 truncate max-w-[150px]">
                      · {opponent.player}
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono text-gray-400 shrink-0">
                  {t('Leads rival')}: {oppLeads.length}/2
                </span>
              </div>

              {/* Alertas automáticas de control rival (alineadas con la fila de tu equipo) */}
              {(myControlBadges.length > 0 || controlBadges.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 min-h-6">
                  {controlBadges.map((lbl) => (
                    <span
                      key={lbl}
                      className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-300"
                    >
                      {t(lbl)}
                    </span>
                  ))}
                </div>
              )}

              <div className={`flex-1 ${sheetMode === 'ots' ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'grid grid-cols-2 sm:grid-cols-3 gap-2.5'}`}>
                {oppMons.map((om) => {
                  const primary = om.types[0]?.toLowerCase();
                  const showOtsCard = sheetMode === 'ots' && om.ots;
                  const itemRaw = om.ots?.item || (om.sp?.isMega ? om.sp.megaStone : '') || '';
                  const oppLeadIdx = oppLeads.indexOf(om.key);
                  const isOppLead = oppLeadIdx !== -1;

                  return (
                    <button
                      key={om.key}
                      type="button"
                      onClick={() => toggleOppLead(om.key)}
                      title={t('Pulsa para marcar como Lead esperado del rival')}
                      className={`relative text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        showOtsCard ? 'space-y-2' : 'flex flex-col items-center gap-1.5'
                      } ${
                        isOppLead
                          ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/40'
                          : 'border-poke-accent/60 bg-poke-dark/40 hover:border-sky-400/60'
                      }`}
                    >
                      {isOppLead && (
                        <span className="absolute top-1.5 right-1.5 z-10 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-600 text-white">
                          R{oppLeadIdx + 1}
                        </span>
                      )}

                      <div className={showOtsCard ? 'flex items-center gap-2.5 pr-7' : 'flex flex-col items-center gap-1.5 w-full'}>
                        <div className="relative flex items-center justify-center shrink-0">
                          {primary && <div className={`absolute w-12 h-12 rounded-full pointer-events-none opacity-80 type-glow-${primary}`} />}
                          {om.speciesId ? (
                            <PokemonSprite speciesId={om.speciesId} className="relative w-12 h-12 object-contain" />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-poke-accent/30 flex items-center justify-center text-xs text-gray-400">?</div>
                          )}
                        </div>
                        <div className={showOtsCard ? 'min-w-0 flex-1' : 'w-full text-center'}>
                          <div className="text-xs font-bold text-white truncate">{om.name}</div>
                          <div className={`flex gap-1 flex-wrap mt-0.5 ${showOtsCard ? '' : 'justify-center'}`}>
                            {om.types.map((tp) => (
                              <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold`}>
                                {tp}
                              </span>
                            ))}
                          </div>
                          {showOtsCard && (
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-gray-400 mt-1">
                              {itemRaw && (
                                <span className="inline-flex items-center gap-1 text-gray-300">
                                  <ItemSprite item={itemRaw} className="w-4 h-4" />
                                  <span className="truncate">{localizeName('items', itemRaw, lang)}</span>
                                </span>
                              )}
                              {om.ots.ability && (
                                <span className="truncate">
                                  {itemRaw ? '· ' : ''}{localizeName('abilities', om.ots.ability, lang)}
                                </span>
                              )}
                              {om.ots.nature && (
                                <span className="text-sky-400 font-medium truncate">
                                  · {localizeName('natures', om.ots.nature, lang)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {showOtsCard && (
                        <div className="grid grid-cols-2 gap-1 pt-1 border-t border-poke-accent/30">
                          {(om.ots.moves ?? []).filter(Boolean).map((mid, mi) => (
                            <span
                              key={`${mid}-${mi}`}
                              className="text-[11px] px-1.5 py-0.5 rounded bg-poke-panel border border-poke-accent/40 text-gray-200 truncate"
                            >
                              {localizeName('moves', data?.moveNames?.[mid] ?? mid, lang)}
                            </span>
                          ))}
                        </div>
                      )}

                      {sheetMode === 'ots' && loadingOts && !om.ots && (
                        <div className="grid grid-cols-2 gap-1 w-full pt-1">
                          <div className="skeleton h-5 rounded" />
                          <div className="skeleton h-5 rounded" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              {/* Pie simétrico rival: leads esperados + Limpiar + Poképaste */}
              <div className="mt-auto rounded-xl bg-poke-dark/40 border border-poke-accent/40 px-3 py-2 min-h-12 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                    {t('Leads rival')}
                  </span>
                  {oppLeads.length > 0 ? (
                    oppLeads.map((k) => {
                      const om = oppMons.find((o) => o.key === k);
                      return om?.speciesId ? (
                        <PokemonSprite key={k} speciesId={om.speciesId} className="w-8 h-8 object-contain" />
                      ) : null;
                    })
                  ) : (
                    <span className="text-gray-400 text-[11px]">{t('Pulsa hasta 2 rivales')}</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 ml-auto">
                  {oppLeads.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOppLeads([])}
                      className="btn-secondary text-xs px-2.5 py-1.5"
                    >
                      {t('Limpiar')}
                    </button>
                  )}
                  {(locked || sheetMode === 'ots') && opponent?.paste && (
                    <a
                      href={`https://pokepast.es/${opponent.paste}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary text-xs px-2.5 py-1.5"
                    >
                      Poképaste ↗
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Resumen táctico interactivo */}
          {locked && (
            <TeamPreviewDebrief
              data={data}
              myMons={myMons}
              oppMons={oppMons}
              oppDetail={oppDetail}
              leads={leads}
              back={back}
              notes={notes}
              onNotesChange={setNotes}
              savedNotice={savedNotice}
              onSaveToMatchups={saveToMatchups}
              onNextOpponent={() => startNewRound(pool, opponent?.id)}
            />
          )}
        </>
      )}

      {/* Modal "+ Pegar rival" (Poképaste o texto Showdown) */}
      <Modal open={pasteOpen} onClose={() => setPasteOpen(false)} title={t('Practicar contra un equipo propio')} widthClass="max-w-lg">
        <form onSubmit={importCustomOpponent} className="space-y-3">
          <p className="text-xs text-gray-400">
            {t('Pega una URL de pokepast.es o el texto de Showdown del equipo rival contra el que quieras entrenar.')}
          </p>
          <input
            type="text"
            className="input-field text-sm"
            value={pasteName}
            onChange={(e) => setPasteName(e.target.value)}
            placeholder={t('Nombre del rival o arquetipo (opcional)')}
          />
          <textarea
            rows={7}
            className="input-field font-mono text-xs"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="https://pokepast.es/...  o pega el equipo en formato Showdown"
            required
          />
          {pasteErr && <p className="text-xs text-red-400">{pasteErr}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPasteOpen(false)} className="btn-secondary text-xs px-3 py-2">
              {t('Cancelar')}
            </button>
            <button type="submit" disabled={pasteBusy || !pasteText.trim()} className="btn-primary text-xs px-4 py-2 disabled:opacity-40">
              {pasteBusy ? t('Cargando…') : t('Cargar rival')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
