import { useEffect, useMemo, useRef, useState } from 'react';
import { useTeam } from '../store/teamStore';
import { useLang } from '../lib/i18n';
import { getSpecies, localizeName } from '../lib/championsData';
import { PokemonSprite } from '../components/PokemonSprite';
import { Logo } from '../components/Logo';
import { InfoTooltip } from '../components/InfoTooltip';
import { Icon } from '../components/Icons';
import { parseReplayId, fetchReplay, parseReplay, userInReplay, searchUserReplays } from '../lib/replay';
import { computeStats, matchSavedTeam, computeUsage, computeMatchups, computeMoveUsageByMon, computeLeads, groupSets } from '../lib/replayStats';

const USERNAME_KEY = 'champions-sd-username';
const MATCHES_KEY = 'champions-replays';
// Paleta tomada de los colores que ya usa la página (rosa de marca, azul cielo
// del rival, verde/amarillo/naranja de los win-rates, rojo Pokémon).
const PIE_COLORS = ['#e94560', '#38bdf8', '#22c55e', '#eab308', '#fb923c', '#ee1515', '#f9a8d4', '#7dd3fc'];

function usePersistedState(key, initial) {
  const [state, setState] = useState(() => {
    try { const raw = localStorage.getItem(key); if (raw != null) return JSON.parse(raw); } catch { /* ignore */ }
    return initial;
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* ignore */ } }, [key, state]);
  return [state, setState];
}

const spName = (id) => getSpecies(id)?.name ?? id;
const wrColor = (wr) => (wr >= 60 ? 'text-green-400' : wr >= 45 ? 'text-yellow-400' : 'text-red-400');
const wrBg = (wr) => (wr >= 60 ? 'bg-green-500' : wr >= 45 ? 'bg-yellow-500' : 'bg-red-500');
const pct = (w, d) => (d ? Math.round((w / d) * 100) : 0);

// Anima un número de 0 al objetivo (easeOutCubic), respetando reduce-motion.
function useCountUp(target, duration = 800) {
  const [v, setV] = useState(0);
  const raf = useRef(undefined);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(target); return; }
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [target, duration]);
  return v;
}

function CountUp({ value, decimals = 0 }) {
  const v = useCountUp(value);
  return <>{v.toFixed(decimals)}</>;
}

function timeAgo(ts, lang) {
  const d = Math.floor(Date.now() / 1000 - ts);
  const day = Math.floor(d / 86400);
  if (day < 1) return lang === 'es' ? 'hoy' : 'today';
  if (day < 7) return `${day}${lang === 'es' ? 'd' : 'd'}`;
  if (day < 30) return `${Math.floor(day / 7)}${lang === 'es' ? ' sem' : 'w'}`;
  if (day < 365) return `${Math.floor(day / 30)}${lang === 'es' ? ' mes' : 'mo'}`;
  return `${Math.floor(day / 365)}${lang === 'es' ? ' a' : 'y'}`;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportReplaysCsv(matches, lang) {
  const header = lang === 'en'
    ? ['Date', 'Result', 'Team', 'Opponent', 'Opponent Team', 'Your Picks', 'Your Leads', 'Opp Picks', 'Turns', 'Note', 'URL']
    : ['Fecha', 'Resultado', 'Equipo', 'Rival', 'Equipo rival', 'Tus picks', 'Tus leads', 'Sus picks', 'Turnos', 'Nota', 'URL'];
  const rows = [header.map(csvCell).join(',')];
  for (const m of matches) {
    const date = m.uploadtime ? new Date(m.uploadtime * 1000).toISOString().slice(0, 10) : '';
    const res = m.win === true ? (lang === 'en' ? 'Win' : 'Victoria') : m.win === false ? (lang === 'en' ? 'Loss' : 'Derrota') : (lang === 'en' ? 'Tie' : 'Empate');
    rows.push([
      date,
      res,
      m.teamName ?? '',
      m.oppName ?? '',
      (m.oppTeam ?? []).map(spName).join(' / '),
      (m.myBrought ?? []).map(spName).join(' / '),
      (m.myLeads ?? []).map(spName).join(' / '),
      (m.oppBrought ?? []).map(spName).join(' / '),
      m.turns ?? '',
      m.note ?? '',
      `https://replay.pokemonshowdown.com/${m.id}`,
    ].map(csvCell).join(','));
  }
  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `replays-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const TABS = [
  { id: 'overview', label: 'Resumen' },
  { id: 'games', label: 'Partida a partida' },
  { id: 'sets', label: 'Sets' },
  { id: 'usage', label: 'Uso de Pokémon' },
  { id: 'matchup', label: 'Matchups' },
  { id: 'moves', label: 'Uso de movimientos' },
];

export function ReplaysView(_props) {
  const { teams, activeTeam, activeTeamId } = useTeam();
  const { t, lang } = useLang();
  const [username, setUsername] = usePersistedState(USERNAME_KEY, '');
  const [matches, setMatches] = usePersistedState(MATCHES_KEY, []);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [allTeams, setAllTeams] = useState(false);
  const [dateRange, setDateRange] = useState('all'); // '7d' | '30d' | 'all'
  const [gameQuery, setGameQuery] = useState('');
  const [tab, setTab] = useState('overview');
  const [syncing, setSyncing] = useState(null);

  // Si se elimina un equipo, se borran también las repeticiones asociadas a él.
  useEffect(() => {
    const ids = new Set(teams.map((tm) => tm.id));
    setMatches((prev) => {
      const next = prev.filter((m) => !m.teamId || ids.has(m.teamId));
      return next.length === prev.length ? prev : next;
    });
  }, [teams, setMatches]);

  const filtered = useMemo(() => {
    // Solo partidas asociadas a un equipo (se excluyen las «sin asociar»).
    let list = (allTeams ? matches : matches.filter((m) => m.teamId === activeTeamId)).filter((m) => m.teamId);
    if (dateRange !== 'all') {
      const days = dateRange === '7d' ? 7 : 30;
      const cutoff = Math.floor(Date.now() / 1000) - days * 86400;
      list = list.filter((m) => (m.uploadtime ?? 0) >= cutoff);
    }
    return list;
  }, [matches, allTeams, activeTeamId, dateRange]);

  // En modo general solo se ofrece el Resumen; las demás pestañas son por equipo.
  useEffect(() => { if (allTeams) setTab('overview'); }, [allTeams]);

  const addReplay = async () => {
    setError(null);
    const u = username.trim();
    if (!u) { setError(t('Pon tu usuario de Showdown primero.')); return; }
    const id = parseReplayId(input);
    if (!id) { setError(t('URL o ID de repetición no válido.')); return; }
    if (matches.some((m) => m.id === id)) { setError(t('Esa repetición ya está añadida.')); return; }
    setBusy(true);
    try {
      const raw = await fetchReplay(id);
      if (!userInReplay(raw, u)) { setError(t('Tu usuario no aparece en esta repetición. Revisa que esté bien escrito.')); return; }
      const rec = parseReplay(raw, u);
      const matched = matchSavedTeam(rec.myTeam, teams);
      if (matched) { rec.teamId = matched.id; rec.teamName = matched.name; }
      setMatches((prev) => [rec, ...prev].sort((a, b) => b.uploadtime - a.uploadtime));
      setInput('');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('No se pudo cargar la repetición.'));
    } finally { setBusy(false); }
  };

  const removeMatch = (id) => setMatches((prev) => prev.filter((m) => m.id !== id));
  const updateNote = (id, note) => setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, note } : m)));
  const clearAll = () => { if (confirm(t('¿Borrar todas las repeticiones guardadas?'))) setMatches([]); };

  // Vuelve a descargar y reparsear todas las repeticiones (refresca datos tras
  // mejorar el parser). Conserva las que fallen al descargar.
  const resyncAll = async () => {
    const u = username.trim();
    if (!u) { setError(t('Pon tu usuario de Showdown primero.')); return; }
    setError(null);
    setSyncing({ done: 0, total: matches.length });
    const updated = [];
    for (let i = 0; i < matches.length; i++) {
      const old = matches[i];
      try {
        const raw = await fetchReplay(old.id);
        const rec = parseReplay(raw, u);
        const matched = matchSavedTeam(rec.myTeam, teams);
        if (matched) { rec.teamId = matched.id; rec.teamName = matched.name; }
        if (old.note) rec.note = old.note;
        updated.push(rec);
      } catch {
        updated.push(old); // si falla, mantenemos el registro anterior
      }
      setSyncing({ done: i + 1, total: matches.length });
    }
    updated.sort((a, b) => b.uploadtime - a.uploadtime);
    setMatches(updated);
    setSyncing(null);
  };

  // Trae automáticamente las últimas repeticiones de Champions de tu usuario en Showdown.
  const autoImport = async () => {
    const u = username.trim();
    if (!u) { setError(t('Pon tu usuario de Showdown primero.')); return; }
    setError(null); setBusy(true);
    try {
      const list = await searchUserReplays(u);
      const champions = list.filter((r) => /champions/i.test(r.format) || /champions/i.test(r.id));
      const fresh = champions.filter((r) => !matches.some((m) => m.id === r.id));
      if (fresh.length === 0) {
        setError(champions.length === 0 ? t('No se encontraron repeticiones de Champions para tu usuario.') : t('No hay partidas nuevas que importar.'));
        return;
      }
      const recs = [];
      setSyncing({ done: 0, total: fresh.length });
      for (const r of fresh) {
        try {
          const raw = await fetchReplay(r.id);
          if (userInReplay(raw, u)) {
            const rec = parseReplay(raw, u);
            const matched = matchSavedTeam(rec.myTeam, teams);
            if (matched) { rec.teamId = matched.id; rec.teamName = matched.name; }
            recs.push(rec);
          }
        } catch { /* salta la que falle */ }
        setSyncing({ done: recs.length, total: fresh.length });
      }
      setMatches((prev) => [...recs, ...prev].sort((a, b) => b.uploadtime - a.uploadtime));
    } catch {
      setError(t('No se pudieron buscar tus repeticiones.'));
    } finally { setBusy(false); setSyncing(null); }
  };

  return (
    <div className="page-enter">
      <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          {t('Repeticiones')}
          <InfoTooltip label={t('Más información')} side="bottom" className="h-5 w-5 text-xs">
            {lang === 'en'
              ? 'Import your Pokémon Showdown Champions replays (by URL or automatically from your username) and this page analyses them: win rate, most-used leads, matchups against each opponent, and Pokémon and move usage. Everything is computed locally from your saved replays.'
              : 'Importa tus repeticiones de Champions de Pokémon Showdown (por URL o automáticamente desde tu usuario) y esta página las analiza: win rate, leads más usados, matchups contra cada rival, y uso de Pokémon y movimientos. Todo se calcula en local a partir de tus repeticiones guardadas.'}
          </InfoTooltip>
        </h2>
      </div>

      <div className="panel p-4 mb-4 border-poke-pink/20">
        <div className="grid sm:grid-cols-[180px_1fr_auto] gap-2 items-end">
          <label className="block">
            <span className="text-xs text-gray-400 uppercase">{t('Usuario de Showdown')}</span>
            <input className="input-field mt-1" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="usuario" />
          </label>
          <label className="block">
            <span className="text-xs text-gray-400 uppercase">{t('URL o ID de la repetición')}</span>
            <input className="input-field mt-1" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addReplay(); }} placeholder="https://replay.pokemonshowdown.com/…" />
          </label>
          <button type="button" onClick={addReplay} disabled={busy} className="btn-primary px-5 py-2.5 disabled:opacity-50">{busy ? `⏳ ${t('Cargando…')}` : `＋ ${t('Añadir')}`}</button>
        </div>
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <button type="button" onClick={autoImport} disabled={busy} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 inline-flex items-center gap-1.5">
            <Icon name="refresh" className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? `${t('Importando…')} ${syncing.done}/${syncing.total}` : t('Importar mis últimas partidas')}
          </button>
          <span className="text-xs text-gray-500 inline-flex items-center gap-1.5">
            {t('Trae automáticamente tus repeticiones públicas de Champions en Showdown.')}
            <InfoTooltip label={t('Más información')} side="bottom">
              {lang === 'en'
                ? 'Two ways to add games: paste a single replay URL/ID in the field above, or click here to auto-fetch your latest public Champions replays for the Showdown username entered. Only public replays are found automatically — save the replay on Showdown to make it public.'
                : 'Dos formas de añadir partidas: pega la URL/ID de una repetición en el campo de arriba, o pulsa aquí para traer automáticamente tus últimas repeticiones públicas de Champions del usuario de Showdown indicado. Solo se encuentran las repeticiones públicas: guarda la repetición en Showdown para hacerla pública.'}
            </InfoTooltip>
          </span>
        </div>
        {error && <p className="text-sm text-red-400 mt-2">⚠ {error}</p>}
      </div>

      {matches.length === 0 ? (
        <div className="panel p-10 text-center flex flex-col items-center gap-3">
          <Logo className="w-14 h-14 opacity-40" />
          <p className="text-gray-400 max-w-sm">{t('Aún no has añadido repeticiones. Pega el enlace de una partida de Showdown arriba.')}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => setAllTeams((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${allTeams ? 'border-poke-pink bg-poke-pink/15 text-poke-pink' : 'border-poke-accent text-gray-300 hover:bg-poke-accent/40'}`}
              title={t('Activado: todas las partidas. Desactivado: solo el equipo seleccionado.')}
            >
              {allTeams ? `★ ${t('Todos los equipos')}` : `☆ ${activeTeam?.name ?? t('Equipo seleccionado')}`}
            </button>
            <div className="inline-flex items-center gap-1 rounded-lg bg-poke-dark/60 border border-poke-accent/50 p-0.5">
              {[
                { id: '7d', label: '7d' },
                { id: '30d', label: '30d' },
                { id: 'all', label: t('Todo') },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setDateRange(r.id)}
                  className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                    dateRange === r.id ? 'bg-poke-pink text-white' : 'text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-gray-500">{filtered.length} {t('partidas')}</span>
            <button
              type="button"
              onClick={() => exportReplaysCsv(filtered, lang)}
              disabled={filtered.length === 0}
              className="ml-auto btn-secondary text-xs py-1.5 px-3 disabled:opacity-40 inline-flex items-center gap-1.5"
            >
              <Icon name="download" className="w-3.5 h-3.5" />
              {t('Exportar CSV')}
            </button>
            <button
              type="button"
              onClick={resyncAll}
              disabled={!!syncing}
              className="text-xs text-sky-400 hover:text-sky-300 disabled:opacity-50 inline-flex items-center gap-1"
              title={t('Vuelve a descargar y reparsear todas las repeticiones')}
            >
              <Icon name="refresh" className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? `${t('Re-sincronizando…')} ${syncing.done}/${syncing.total}` : t('Re-sincronizar')}
            </button>
            <button type="button" onClick={clearAll} className="text-xs text-red-400 hover:text-red-300">{t('Borrar todas')}</button>
          </div>

          {!allTeams && (
            <div className="inline-flex gap-1 mb-4 p-1 rounded-xl bg-poke-dark/50 border border-poke-accent/40 overflow-x-auto max-w-full">
              {TABS.map((tb) => (
                <button key={tb.id} type="button" onClick={() => setTab(tb.id)} className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-all active:scale-95 ${tab === tb.id ? 'bg-poke-pink text-white shadow-sm' : 'text-gray-400 hover:bg-poke-accent/40 hover:text-gray-200'}`}>{t(tb.label)}</button>
              ))}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="panel p-10 text-center flex flex-col items-center gap-3">
              <Logo className="w-12 h-12 opacity-40" />
              <p className="text-gray-400 max-w-sm">{t('No hay partidas para este equipo. Activa «Todos los equipos» o importa más repeticiones.')}</p>
            </div>
          ) : (
            <div key={tab} className="page-enter">
              {tab === 'overview' && <Overview matches={filtered} lang={lang} t={t} />}
              {tab === 'games' && <GameByGame matches={filtered} query={gameQuery} onQuery={setGameQuery} onDelete={removeMatch} onNote={updateNote} lang={lang} t={t} />}
              {tab === 'sets' && <MatchByMatch sets={groupSets(filtered)} lang={lang} t={t} />}
              {tab === 'usage' && <UsageStats rows={computeUsage(filtered)} leads={computeLeads(filtered)} total={filtered.length} lang={lang} t={t} />}
              {tab === 'matchup' && (
                <MatchupStats
                  rows={computeMatchups(filtered)}
                  total={filtered.length}
                  onPickOpponent={(id) => { setGameQuery(spName(id)); setTab('games'); }}
                  lang={lang}
                  t={t}
                />
              )}
              {tab === 'moves' && <MoveUsage rows={computeMoveUsageByMon(filtered)} lang={lang} t={t} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Anillo de win-rate ───────────────────────────────────────────────────────
function WinRing({ winrate }) {
  const v = useCountUp(winrate); // valor animado 0 → winrate (rellena el aro)
  const r = 30, c = 2 * Math.PI * r;
  const stroke = winrate >= 60 ? '#22c55e' : winrate >= 45 ? '#eab308' : '#ef4444';
  return (
    <div className="relative w-20 h-20 shrink-0">
      <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
        <circle cx="36" cy="36" r={r} fill="none" stroke="rgb(15 52 96 / 0.6)" strokeWidth="7" />
        <circle
          cx="36" cy="36" r={r} fill="none" stroke={stroke} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * v) / 100}
        />
      </svg>
      <div className={`absolute inset-0 flex items-center justify-center font-bold text-lg ${wrColor(winrate)}`}>{v.toFixed(Number.isInteger(winrate) ? 0 : 1)}%</div>
    </div>
  );
}

// ── Filas de Pokémon ─────────────────────────────────────────────────────────
function TeamRow({ ids, size = 'w-9 h-9' }) {
  return <div className="flex flex-wrap gap-1">{ids.map((id, i) => <PokemonSprite key={`${id}-${i}`} speciesId={id} className={`${size} object-contain`} />)}</div>;
}

function PicksRow({ ids, leads, ring }) {
  const slots = [...ids];
  while (slots.length < 4) slots.push('');
  return (
    <div className="flex gap-1">
      {slots.map((id, i) => id ? (
        <PokemonSprite key={`${id}-${i}`} speciesId={id} className={`w-7 h-7 object-contain ${leads.includes(id) ? `ring-2 ${ring} rounded-full` : ''}`} />
      ) : (
        <div key={i} className="w-7 h-7 rounded border border-dashed border-poke-accent/40" />
      ))}
    </div>
  );
}

function MegaCell({ id, label }) {
  return (
    <div className="flex items-center gap-1 text-xs">
      <span className="text-gray-500 w-7">{label}</span>
      {id ? <PokemonSprite speciesId={id} className="w-7 h-7 object-contain" /> : <span className="text-gray-600">—</span>}
    </div>
  );
}

// ── Resumen ──────────────────────────────────────────────────────────────────
function Overview({ matches, lang, t }) {
  const stats = useMemo(() => computeStats(matches), [matches]);
  const [selGameIdx, setSelGameIdx] = useState(0);
  const turnStats = useMemo(() => {
    const allTurns = matches.filter((m) => m.turns > 0).map((m) => m.turns);
    const winTurns = matches.filter((m) => m.win === true && m.turns > 0).map((m) => m.turns);
    const lossTurns = matches.filter((m) => m.win === false && m.turns > 0).map((m) => m.turns);
    const avg = (arr) => (arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : '—');
    return { allAvg: avg(allTurns), winAvg: avg(winTurns), lossAvg: avg(lossTurns) };
  }, [matches]);

  const recentGames = useMemo(
    () => matches.filter((m) => m.win === true || m.win === false).slice(0, 20),
    [matches]
  );
  const safeIdx = selGameIdx < recentGames.length ? selGameIdx : 0;
  const activeGame = recentGames[safeIdx] ?? null;

  const { bestMatchups, worstMatchups } = useMemo(() => {
    const all = computeMatchups(matches);
    const pool = all.filter((m) => m.total >= 2);
    const src = pool.length >= 2 ? pool : all;
    const withWr = src.map((m) => ({ ...m, wr: pct(m.wins, m.total) }));
    const best = [...withWr].sort((a, b) => b.wr - a.wr || b.total - a.total).slice(0, 3);
    const worst = [...withWr].sort((a, b) => a.wr - b.wr || b.total - a.total).slice(0, 3);
    return { bestMatchups: best, worstMatchups: worst };
  }, [matches]);

  return (
    <div className="grid gap-4 md:grid-cols-2 items-stretch">
      <div className="panel p-4 animate-fade-in-up">
          <h3 className="font-semibold mb-3 flex items-center gap-1.5">
            <Icon name="trendingUp" className="w-4 h-4 text-poke-pink" />
            {t('Resumen')}
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Win rate is the percentage of games won out of your total analysed replays. The ring and the green/red bar show that split; the numbers below are wins, total games and losses.'
                : 'El win rate es el porcentaje de partidas ganadas sobre el total de repeticiones analizadas. El aro y la barra verde/roja muestran ese reparto; los números de abajo son victorias, partidas totales y derrotas.'}
            </InfoTooltip>
          </h3>
          <div className="flex items-center gap-4">
            <WinRing winrate={stats.winrate} />
            <div className="flex-1 min-w-0">
              <div className="grid grid-cols-3 gap-2 mb-2.5">
                <div className="bg-poke-dark/55 border border-emerald-500/20 rounded-lg py-2 px-1 text-center"><div className="font-mono text-xl font-extrabold text-emerald-400 leading-none"><CountUp value={stats.wins} /></div><div className="text-[10px] uppercase text-slate-400 mt-1">{t('Ganadas')}</div></div>
                <div className="bg-poke-dark/55 border border-white/[0.08] rounded-lg py-2 px-1 text-center"><div className="font-mono text-xl font-extrabold text-white leading-none"><CountUp value={stats.total} /></div><div className="text-[10px] uppercase text-slate-400 mt-1">{t('partidas')}</div></div>
                <div className="bg-poke-dark/55 border border-red-500/20 rounded-lg py-2 px-1 text-center"><div className="font-mono text-xl font-extrabold text-red-400 leading-none"><CountUp value={stats.losses} /></div><div className="text-[10px] uppercase text-slate-400 mt-1">{t('Perdidas')}</div></div>
              </div>
              <div className="flex h-2 rounded-full overflow-hidden bg-black/50">
                <div className="bg-emerald-500 grow-x" style={{ width: `${stats.winrate}%` }} />
                <div className="bg-red-500/75 grow-x" style={{ width: `${100 - stats.winrate}%` }} />
              </div>
            </div>
          </div>
        </div>
        <div className="panel p-4 animate-fade-in-up flex flex-col" style={{ animationDelay: '40ms' }}>
          <h3 className="font-semibold mb-3 flex items-center gap-1.5">
            <Icon name="clock" className="w-4 h-4 text-poke-pink" />
            {t('Turnos medios')}
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Average number of turns per game, split between wins and losses. Helps you spot whether your team closes games fast or struggles in longer matches.'
                : 'Número medio de turnos por partida, separado entre victorias y derrotas. Ayuda a ver si tu equipo cierra rápido o sufre cuando las partidas se alargan.'}
            </InfoTooltip>
          </h3>
          <div className="grid grid-cols-3 gap-2.5 text-center flex-1">
            <div className="bg-poke-dark/55 rounded-xl py-3 px-2 border border-emerald-500/20 flex flex-col items-center justify-center">
              <div className="font-mono text-2xl font-extrabold text-emerald-400 leading-none">{turnStats.winAvg}</div>
              <div className="text-[11px] uppercase text-slate-400 mt-1.5">{t('Ganadas')}</div>
            </div>
            <div className="bg-poke-dark/55 rounded-xl py-3 px-2 border border-white/[0.08] flex flex-col items-center justify-center">
              <div className="font-mono text-2xl font-extrabold text-white leading-none">{turnStats.allAvg}</div>
              <div className="text-[11px] uppercase text-slate-400 mt-1.5">{t('Total')}</div>
            </div>
            <div className="bg-poke-dark/55 rounded-xl py-3 px-2 border border-red-500/20 flex flex-col items-center justify-center">
              <div className="font-mono text-2xl font-extrabold text-red-400 leading-none">{turnStats.lossAvg}</div>
              <div className="text-[11px] uppercase text-slate-400 mt-1.5">{t('Perdidas')}</div>
            </div>
          </div>
        </div>

        {/* Racha reciente (clic en cada partida) */}
        {recentGames.length > 0 && (
          <div className="panel p-4 md:col-span-2 animate-fade-in-up" style={{ animationDelay: '50ms' }}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-semibold flex items-center gap-1.5">
                <Icon name="bolt" className="w-4 h-4 text-poke-pink" />
                {t('Racha reciente')}
              </h3>
              {activeGame && (
                <div className="text-xs text-gray-300">
                  #{safeIdx + 1}: <strong className="text-white">{activeGame.oppName}</strong>
                  {activeGame.turns > 0 && <> · <span className="font-mono">{activeGame.turns} {t('turnos')}</span></>}
                  {' · '}
                  <strong className={activeGame.win ? 'text-emerald-400' : 'text-red-400'}>
                    {activeGame.win ? t('Victoria') : t('Derrota')}
                  </strong>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recentGames.map((gm, i) => (
                <button
                  key={gm.id}
                  type="button"
                  onClick={() => setSelGameIdx(i)}
                  title={`${gm.oppName} · ${gm.win ? t('Victoria') : t('Derrota')}`}
                  className={`w-7 h-7 rounded-lg font-mono text-xs font-extrabold border transition-all ${
                    gm.win
                      ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-400'
                      : 'bg-red-500/20 border-red-500/45 text-red-400'
                  } ${i === safeIdx ? 'ring-2 ring-white' : 'opacity-80 hover:opacity-100'}`}
                >
                  {gm.win ? 'W' : 'L'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mejores y peores matchups */}
        {bestMatchups.length > 0 && (
          <div className="panel p-4 border-emerald-500/30 animate-fade-in-up">
            <h3 className="font-semibold mb-3 text-emerald-400 flex items-center gap-1.5">
              <Icon name="trendingUp" className="w-4 h-4" />
              {t('Mejores matchups')}
            </h3>
            <div className="space-y-2">
              {bestMatchups.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 bg-poke-dark/55 rounded-lg px-2.5 py-1.5 border border-poke-accent/30">
                  <div className="flex items-center gap-2 min-w-0">
                    <PokemonSprite speciesId={m.id} className="w-7 h-7 object-contain shrink-0" />
                    <span className="text-xs font-medium text-white truncate">{spName(m.id)}</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-emerald-400 shrink-0">
                    {m.wr}% <span className="text-gray-400 font-normal">({m.wins}/{m.total})</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        {worstMatchups.length > 0 && (
          <div className="panel p-4 border-red-500/30 animate-fade-in-up">
            <h3 className="font-semibold mb-3 text-red-400 flex items-center gap-1.5">
              <Icon name="alert" className="w-4 h-4" />
              {t('Matchups más difíciles')}
            </h3>
            <div className="space-y-2">
              {worstMatchups.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 bg-poke-dark/55 rounded-lg px-2.5 py-1.5 border border-poke-accent/30">
                  <div className="flex items-center gap-2 min-w-0">
                    <PokemonSprite speciesId={m.id} className="w-7 h-7 object-contain shrink-0" />
                    <span className="text-xs font-medium text-white truncate">{spName(m.id)}</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-red-400 shrink-0">
                    {m.wr}% <span className="text-gray-400 font-normal">({m.wins}/{m.total})</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        <MonGrid
          title={<><Icon name="users" className="w-4 h-4 text-poke-pink" />{t('Rivales más enfrentados')}</>}
          mons={stats.topOpponents.slice(0, 8)}
          total={stats.total}
          info={
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'The Pokémon that appeared most often on your opponents’ teams, with how many games they showed up in. A quick read of what the meta is bringing against you.'
                : 'Los Pokémon que más aparecen en los equipos rivales, con el número de partidas en que salieron. Una lectura rápida de lo que el meta trae contra ti.'}
            </InfoTooltip>
          }
        />
        <MonGrid
          title={<><Icon name="box" className="w-4 h-4 text-poke-pink" />{t('Tu bring-rate')}</>}
          mons={stats.bring.slice(0, 8)}
          total={stats.total}
          info={
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Bring-rate: how often you actually brought each of your Pokémon to Team Preview, and in what share of games. Shows which members you rely on most.'
                : 'Bring-rate: con qué frecuencia llevaste cada uno de tus Pokémon a la vista previa, y en qué porcentaje de partidas. Muestra en qué miembros te apoyas más.'}
            </InfoTooltip>
          }
        />
        <div className="panel p-4 animate-fade-in-up" style={{ animationDelay: '60ms' }}>
          <h3 className="font-semibold mb-3 flex items-center gap-1.5">
            <Icon name="layers" className="w-4 h-4 text-poke-pink" />
            {t('Por equipo')}
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Win rate broken down by each of your saved teams, so you can compare how they perform. Only teams matched to a replay appear here.'
                : 'Win rate desglosado por cada uno de tus equipos guardados, para comparar cómo rinden. Solo aparecen los equipos asociados a alguna repetición.'}
            </InfoTooltip>
          </h3>
          <div className="space-y-2">
            {stats.byTeam.filter((ts) => ts.key !== '__none__').map((ts) => {
              const wr = pct(ts.wins, ts.total);
              return (
                <div key={ts.key}>
                  <div className="flex justify-between text-xs mb-1"><span className="text-gray-300 truncate">{ts.name === 'Sin asociar' ? t('Sin asociar') : ts.name}</span><span className="text-gray-400">{ts.wins}/{ts.total} · {wr}%</span></div>
                  <div className="h-2 rounded-full bg-poke-dark/60 overflow-hidden"><div className={`h-full grow-x ${wrBg(wr)}`} style={{ width: `${wr}%` }} /></div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="panel p-4 animate-fade-in-up" style={{ animationDelay: '120ms' }}>
          <h3 className="font-semibold mb-3 flex items-center gap-1.5">
            <Icon name="target" className="w-4 h-4 text-poke-pink" />
            {t('Leads más usados')}
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Leads are the two Pokémon you send out first each game. This lists your most frequent lead pairs with their win rate (wins/games), so you can see which openings actually work.'
                : 'Los leads son los dos Pokémon que sacas al principio de cada partida. Aquí se listan tus parejas de lead más frecuentes con su win rate (victorias/partidas), para ver qué aperturas te funcionan de verdad.'}
            </InfoTooltip>
          </h3>
          {stats.leads.length === 0 ? <p className="text-sm text-gray-500">—</p> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {stats.leads.map((l) => {
                const wr = pct(l.wins, l.total);
                return (
                  <div key={l.ids.join('+')} className="bg-poke-dark/55 border border-white/[0.07] rounded-xl p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex -space-x-1">
                        {l.ids.map((id) => <PokemonSprite key={id} speciesId={id} className="w-8 h-8 object-contain drop-shadow" />)}
                      </div>
                      <div className="text-right font-mono leading-tight">
                        <div className={`text-xs font-bold ${wrColor(wr)}`}>{wr}%</div>
                        <div className="text-[10px] text-slate-500">{l.wins}/{l.total}</div>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/50 overflow-hidden">
                      <div className={`h-full rounded-full ${wrBg(wr)}`} style={{ width: `${wr}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
    </div>
  );
}

function MatchSidePicks({ team = [], brought = [], leads = [], leadBorder, t }) {
  // Ordena los 4 elegidos poniendo primero los 2 leads, y deja al final los del banquillo atenuados.
  const leadSet = new Set(leads);
  const broughtOrdered = [
    ...brought.filter((id) => leadSet.has(id)),
    ...brought.filter((id) => !leadSet.has(id)),
  ];
  const broughtSet = new Set(brought);
  const bench = team.filter((id) => !broughtSet.has(id));
  return (
    <div className="flex items-center gap-1 flex-wrap">
      {broughtOrdered.map((id, idx) => {
        const isLead = leadSet.has(id);
        return (
          <div
            key={`b-${id}-${idx}`}
            title={`${spName(id)}${isLead ? ' (Lead)' : ''}`}
            className={`p-0.5 rounded-lg border bg-poke-dark/70 ${isLead ? leadBorder : 'border-poke-accent/60'}`}
          >
            <PokemonSprite speciesId={id} className="w-9 h-9 object-contain" />
          </div>
        );
      })}
      {bench.length > 0 && (
        <div className="flex items-center gap-0.5 pl-1 ml-0.5 border-l border-poke-accent/30">
          {bench.map((id, idx) => (
            <div key={`bn-${id}-${idx}`} title={`${spName(id)} (${t('Banquillo')})`} className="opacity-35">
              <PokemonSprite speciesId={id} className="w-7 h-7 object-contain" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Partida a partida ────────────────────────────────────────────────────────
function GameByGame({ matches, query: q, onQuery: setQ, onDelete, onNote, lang, t }) {
  const [resultFilter, setResultFilter] = useState('all');
  const shown = useMemo(() => {
    const query = q.toLowerCase().trim();
    return matches.filter((m) => {
      if (resultFilter === 'win' && m.win !== true) return false;
      if (resultFilter === 'loss' && m.win !== false) return false;
      if (!query) return true;
      return (
        m.oppTeam.some((id) => spName(id).toLowerCase().includes(query)) ||
        m.oppName.toLowerCase().includes(query) ||
        (m.note ?? '').toLowerCase().includes(query)
      );
    });
  }, [matches, q, resultFilter]);

  const RESULT_OPTS = [
    { id: 'all', label: 'Todas' },
    { id: 'win', label: 'Victorias' },
    { id: 'loss', label: 'Derrotas' },
  ];

  return (
    <>
      <h3 className="font-semibold mb-3 flex items-center gap-1.5">
        {t('Partida a partida')}
        <InfoTooltip label={t('Más información')} side="bottom">
          {lang === 'en'
            ? 'Every analysed game, newest first: result, opponent, the full enemy team, what each side actually brought (leads ringed), Megas, turn count and your notes. Filter by result, opposing Pokémon or note.'
            : 'Todas las partidas analizadas, de más nueva a más antigua: resultado, rival, el equipo enemigo completo, lo que llevó cada lado (leads resaltados), Megas, número de turnos y tus notas. Filtra por resultado, Pokémon rival o nota.'}
        </InfoTooltip>
      </h3>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input
          className="input-field flex-1 min-w-[200px]"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Filtrar por Pokémon rival o nota…')}
        />
        <div className="flex items-center gap-1.5">
          {RESULT_OPTS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setResultFilter(opt.id)}
              className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                resultFilter === opt.id
                  ? 'border-poke-pink bg-poke-pink/15 text-poke-pink'
                  : 'border-poke-accent bg-poke-dark text-gray-300 hover:bg-poke-accent/40'
              }`}
            >
              {t(opt.label)}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {shown.map((m, i) => {
          const cls = m.win === true ? 'border-green-500/40 !border-l-4 !border-l-emerald-500' : m.win === false ? 'border-red-500/40 !border-l-4 !border-l-red-500' : 'border-poke-accent/30 !border-l-4 !border-l-poke-accent';
          const badge = m.win === true ? 'bg-green-600/30 text-green-300' : m.win === false ? 'bg-red-600/30 text-red-300' : 'bg-poke-accent/50 text-gray-300';
          const label = m.win === true ? t('Victoria') : m.win === false ? t('Derrota') : t('Empate');
          return (
            <div key={m.id} className={`panel ${cls} p-3 animate-fade-in-up transition-transform duration-150 hover:-translate-y-0.5`} style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <div className="w-32 shrink-0">
                  <span className={`text-xs font-bold uppercase px-2 py-0.5 rounded ${badge}`}>{label}</span>
                  <div className="text-sm font-medium mt-1 truncate">vs {m.oppName}</div>
                  <div className="text-xs text-gray-500">{timeAgo(m.uploadtime, lang)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-poke-pink font-semibold mb-1">{t('Tus picks')}</div>
                    <MatchSidePicks team={m.myTeam} brought={m.myBrought} leads={m.myLeads} leadBorder="border-poke-pink" t={t} />
                  </div>
                  <span className="text-[11px] font-extrabold text-gray-500 px-1.5 py-0.5 rounded-full bg-poke-dark border border-poke-accent/50 mt-3.5">VS</span>
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-sky-400 font-semibold mb-1">{t('Sus picks')}</div>
                    <MatchSidePicks team={m.oppTeam} brought={m.oppBrought} leads={m.oppLeads} leadBorder="border-sky-400" t={t} />
                  </div>
                </div>
                {(m.myMega || m.oppMega) && (
                  <div className="shrink-0">
                    <div className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold mb-1">{t('Mega')}</div>
                    <MegaCell id={m.myMega} label={t('Tú')} />
                    <MegaCell id={m.oppMega} label={t('Riv')} />
                  </div>
                )}
                <div className="ml-auto flex items-center gap-3 text-xs text-gray-400">
                  <span>{m.turns} {t('turnos')}</span>
                  {m.teamName && <span className="text-poke-pink/80">{m.teamName}</span>}
                  <a href={`https://replay.pokemonshowdown.com/${m.id}`} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs py-1 px-2.5">{t('Ver repetición')}</a>
                  <button type="button" onClick={() => onDelete(m.id)} className="btn-primary text-xs py-1 px-2.5">{t('Eliminar')}</button>
                </div>
              </div>
              <div className="mt-2.5 pt-2 border-t border-poke-accent/20 flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wide text-gray-500 shrink-0">{t('Nota')}</span>
                <input
                  type="text"
                  value={m.note ?? ''}
                  onChange={(e) => onNote(m.id, e.target.value)}
                  placeholder={t('Añadir nota sobre la partida…')}
                  className="w-full bg-transparent text-xs text-gray-200 placeholder-gray-600 focus:text-white outline-none py-0.5"
                />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── Sets (Bo3/Bo5) ───────────────────────────────────────────────────────────
function MatchByMatch({ sets, lang, t }) {
  const wins = sets.filter((s) => s.result === 'win').length;
  const losses = sets.filter((s) => s.result === 'loss').length;
  const wr = pct(wins, wins + losses);
  return (
    <>
      <h3 className="font-semibold mb-3 flex items-center gap-1.5">
        {t('Sets')}
        <InfoTooltip label={t('Más información')} side="bottom">
          {lang === 'en'
            ? 'Games grouped into Best-of-3/Best-of-5 sets against the same opponent. Shows the set score, each individual game with the picks used, and your set win rate — the format that actually decides tournaments.'
            : 'Partidas agrupadas en sets al mejor de 3/5 contra el mismo rival. Muestra el marcador del set, cada partida individual con los picks usados y tu win rate por sets, el formato que de verdad decide los torneos.'}
        </InfoTooltip>
      </h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard value={sets.length} label={t('Sets totales')} delay={0} />
        <StatCard value={wins} label={t('Ganados')} color="text-green-400" delay={60} />
        <StatCard value={losses} label={t('Perdidos')} color="text-red-400" delay={120} />
        <StatCard value={`${wr}%`} label={t('Victorias')} color={wrColor(wr)} delay={180} />
      </div>
      <div className="space-y-3">
        {sets.map((s, si) => {
          const borderCls = s.result === 'win'
            ? 'border-emerald-500/40 !border-l-4 !border-l-emerald-500'
            : s.result === 'loss'
              ? 'border-red-500/40 !border-l-4 !border-l-red-500'
              : 'border-poke-accent/40 !border-l-4 !border-l-poke-accent';
          const scoreCls = s.result === 'win'
            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
            : s.result === 'loss'
              ? 'bg-red-500/20 text-red-400 border-red-500/40'
              : 'bg-poke-accent/40 text-gray-300 border-poke-accent';
          // Coloca cada juego en su posición (por nº si lo hay, si no en orden).
          const ordered = [];
          for (const g of s.games) {
            const idx = g.gameNum ? g.gameNum - 1 : ordered.length;
            ordered[idx] = g;
          }
          const expected = Math.max(s.bestOf ?? 0, ordered.length, s.games.length);
          const gridCols = expected === 1
            ? 'grid-cols-1'
            : expected === 2
              ? 'grid-cols-1 md:grid-cols-2'
              : expected >= 4
                ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
                : 'grid-cols-1 md:grid-cols-3';
          return (
            <div key={s.key} className={`panel ${borderCls} p-4 animate-fade-in-up`} style={{ animationDelay: `${si * 50}ms` }}>
              {/* Cabecera marcador estilo torneo + equipo rival */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-poke-accent/35">
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`font-mono text-lg font-extrabold px-3 py-1 rounded-lg border leading-none shrink-0 ${scoreCls}`}>
                    {s.myWins} – {s.oppWins}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">vs {s.oppName}</div>
                    <div className="text-xs text-gray-400 flex items-center gap-1.5 mt-0.5">
                      <Icon name="trophy" className="w-3 h-3 shrink-0" />
                      <span>Bo{expected} · {s.games.length} {s.games.length === 1 ? t('partida') : t('partidas')}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-poke-dark/70 border border-poke-accent/50 rounded-lg px-2 py-1">
                  <TeamRow ids={s.games[0].oppTeam} size="w-8 h-8" />
                </div>
              </div>

              {/* Evolución G1 → G2 → G3 en columnas (adaptado a Bo1 / Bo3 / Bo5) */}
              <div className={`grid ${gridCols} gap-2.5`}>
                {Array.from({ length: expected }).map((_, i) => {
                  const g = ordered[i];
                  const gBorder = !g
                    ? 'border-poke-accent/25 opacity-60'
                    : g.win === true
                      ? 'border-emerald-500/35'
                      : g.win === false
                        ? 'border-red-500/35'
                        : 'border-poke-accent/40';
                  return (
                    <div key={i} className={`bg-poke-dark/55 border ${gBorder} rounded-xl p-3 flex flex-col gap-2.5`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-white">{t('Partida')} {i + 1}</span>
                          {g ? (
                            <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                              g.win === true ? 'bg-emerald-500/20 text-emerald-400' : g.win === false ? 'bg-red-500/20 text-red-400' : 'bg-poke-accent/50 text-gray-300'
                            }`}>
                              {g.win === true ? t('Victoria') : g.win === false ? t('Derrota') : '—'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-gray-500">{t('Sin jugar')}</span>
                          )}
                        </div>
                        {g && (
                          <a href={`https://replay.pokemonshowdown.com/${g.id}`} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs py-1 px-2.5 shrink-0">
                            {t('Ver repetición')}
                          </a>
                        )}
                      </div>
                      {g && (
                        <div className={expected === 1 ? 'flex flex-wrap items-center gap-x-6 gap-y-2' : 'space-y-2'}>
                          <div>
                            <div className="text-[10px] uppercase tracking-wide text-poke-pink font-semibold mb-1">{t('Tus picks')}</div>
                            <MatchSidePicks brought={g.myBrought} leads={g.myLeads} leadBorder="border-poke-pink" t={t} />
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wide text-sky-400 font-semibold mb-1">{t('Sus picks')}</div>
                            <MatchSidePicks brought={g.oppBrought} leads={g.oppLeads} leadBorder="border-sky-400" t={t} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function StatCard({ value, label, color = 'text-white', delay = 0 }) {
  return (
    <div className="panel p-4 text-center pop-in" style={{ animationDelay: `${delay}ms` }}>
      <div className={`text-3xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-gray-400 mt-1">{label}</div>
    </div>
  );
}

// ── Helpers compartidos de tablas (Uso y Matchups) ───────────────────────────
function wrPillClass(p) {
  if (p >= 60) return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35';
  if (p >= 45) return 'bg-amber-500/15 text-amber-400 border-amber-500/35';
  return 'bg-red-500/15 text-red-400 border-red-500/35';
}

function WrPill({ wins, total }) {
  if (!total) return <span className="text-gray-600">—</span>;
  const p = pct(wins, total);
  return (
    <span className={`inline-flex items-center justify-center min-w-[48px] px-2 py-0.5 rounded-md text-xs font-bold tabular-nums border ${wrPillClass(p)}`}>
      {p}%
    </span>
  );
}

function SortArrow({ active, dir }) {
  if (!active) return <span className="ml-1 text-[10px] opacity-40">↕</span>;
  return <span className="ml-1 text-[10px] text-poke-pink">{dir === 'desc' ? '↓' : '↑'}</span>;
}

// ── Uso de Pokémon ───────────────────────────────────────────────────────────
function UsageStats({ rows, leads, total, lang, t }) {
  const [sort, setSort] = useState({ key: 'brought', dir: 'desc' });
  const toggleSort = (key) => setSort((prev) => (
    prev.key === key
      ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
      : { key, dir: key === 'name' ? 'asc' : 'desc' }
  ));

  const sortedRows = useMemo(() => {
    const list = rows.map((r) => ({
      ...r,
      name: spName(r.id),
      usePct: total ? Math.round((r.brought / total) * 100) : 0,
      wr: r.broughtDec ? pct(r.broughtWins, r.broughtDec) : -1,
      leadWr: r.ledDec ? pct(r.ledWins, r.ledDec) : -1,
      megaWr: r.megaDec ? pct(r.megaWins, r.megaDec) : -1,
    }));
    list.sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'string') return sort.dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      if (va !== vb) return sort.dir === 'asc' ? va - vb : vb - va;
      return b.brought - a.brought;
    });
    return list;
  }, [rows, total, sort]);

  const common = [...leads].sort((a, b) => b.total - a.total).slice(0, 5);
  const best = [...leads].sort((a, b) => (b.wins / b.total) - (a.wins / a.total) || b.total - a.total).slice(0, 5);

  const thClass = (key, align = 'text-right') =>
    `${align} py-2.5 px-3 text-[11px] font-bold uppercase tracking-wider cursor-pointer select-none whitespace-nowrap transition-colors hover:text-white ${
      sort.key === key ? 'text-poke-pink' : 'text-gray-400'
    }`;

  return (
    <>
      <div className="panel p-4 mb-4 animate-fade-in-up">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-semibold flex items-center gap-1.5">
            <Icon name="barChart" className="w-4 h-4 text-poke-pink" />
            {t('Rendimiento de tu equipo')}
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Per-Pokémon breakdown: how often you brought it (Usage) and its win rate, plus lead usage/win rate and Mega usage/win rate. Percentages are computed only over games where that stat applies.'
                : 'Desglose por Pokémon: con qué frecuencia lo llevaste (Uso) y su win rate, además del uso/win rate como lead y como Mega. Los porcentajes se calculan solo sobre las partidas donde aplica cada dato.'}
            </InfoTooltip>
          </h3>
          <span className="text-xs text-gray-500">{total} {t('partidas')}</span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/10 bg-poke-dark/35">
          <table className="w-full text-sm min-w-[680px] border-collapse">
            <thead>
              <tr className="bg-poke-dark border-b border-white/10">
                <th className={thClass('name', 'text-left')} onClick={() => toggleSort('name')}>
                  {t('Pokémon')}<SortArrow active={sort.key === 'name'} dir={sort.dir} />
                </th>
                <th className={thClass('brought')} onClick={() => toggleSort('brought')}>
                  {t('Uso')}<SortArrow active={sort.key === 'brought'} dir={sort.dir} />
                </th>
                <th className={thClass('wr', 'text-center')} onClick={() => toggleSort('wr')}>
                  Win %<SortArrow active={sort.key === 'wr'} dir={sort.dir} />
                </th>
                <th className={thClass('led')} onClick={() => toggleSort('led')}>
                  {t('Lead')}<SortArrow active={sort.key === 'led'} dir={sort.dir} />
                </th>
                <th className={thClass('leadWr', 'text-center')} onClick={() => toggleSort('leadWr')}>
                  Lead Win %<SortArrow active={sort.key === 'leadWr'} dir={sort.dir} />
                </th>
                <th className={thClass('mega')} onClick={() => toggleSort('mega')}>
                  {t('Mega')}<SortArrow active={sort.key === 'mega'} dir={sort.dir} />
                </th>
                <th className={thClass('megaWr', 'text-center')} onClick={() => toggleSort('megaWr')}>
                  Mega Win %<SortArrow active={sort.key === 'megaWr'} dir={sort.dir} />
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((r) => {
                const leadPct = total ? Math.round((r.led / total) * 100) : 0;
                const megaPct = r.brought ? Math.round((r.mega / r.brought) * 100) : 0;
                return (
                  <tr key={r.id} className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.035] transition-colors">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <PokemonSprite speciesId={r.id} className="w-8 h-8 object-contain shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{r.name}</div>
                          {r.broughtDec > 0 && (
                            <div className="text-[11px] text-gray-500 tabular-nums">
                              {r.broughtWins}{t('V')} – {r.broughtDec - r.broughtWins}{t('D')}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex flex-col items-end gap-1">
                        <div className="text-xs tabular-nums">
                          <span className="font-bold text-white">{r.brought}</span>
                          <span className="text-gray-500 ml-1">({r.usePct}%)</span>
                        </div>
                        <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div className="h-full rounded-full bg-poke-pink" style={{ width: `${r.usePct}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <WrPill wins={r.broughtWins} total={r.broughtDec} />
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {r.led > 0 ? (
                        <div className="inline-flex flex-col items-end gap-1">
                          <div className="text-xs tabular-nums">
                            <span className="font-bold text-white">{r.led}</span>
                            <span className="text-gray-500 ml-1">({leadPct}%)</span>
                          </div>
                          <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div className="h-full rounded-full bg-sky-400" style={{ width: `${leadPct}%` }} />
                          </div>
                        </div>
                      ) : <span className="text-gray-600">—</span>}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <WrPill wins={r.ledWins} total={r.ledDec} />
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {r.mega > 0 ? (
                        <span className="text-xs tabular-nums">
                          <span className="font-bold text-white">{r.mega}</span>
                          <span className="text-gray-500 ml-1">({megaPct}%)</span>
                        </span>
                      ) : <span className="text-gray-600">—</span>}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <WrPill wins={r.megaWins} total={r.megaDec} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <LeadTable
          title={<><Icon name="users" className="w-4 h-4 text-poke-pink" />{t('Leads más comunes')}</>}
          leads={common}
          totalGames={total}
          t={t}
          info={
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Your most frequently used lead pairs (the two Pokémon sent out first), ranked by how many games you opened with them, with their win-loss record.'
                : 'Tus parejas de lead más usadas (los dos Pokémon que sacas primero), ordenadas por en cuántas partidas abriste con ellas, con su registro de victorias-derrotas.'}
            </InfoTooltip>
          }
        />
        <LeadTable
          title={<><Icon name="star" className="w-4 h-4 text-poke-pink" />{t('Mejores leads (Win %)')}</>}
          leads={best}
          totalGames={total}
          t={t}
          info={
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Your lead pairs ranked by win rate instead of frequency, so you can spot which openings win the most (not just which you use most).'
                : 'Tus parejas de lead ordenadas por win rate en vez de por frecuencia, para ver qué aperturas ganan más (no solo las que más usas).'}
            </InfoTooltip>
          }
        />
      </div>
    </>
  );
}

function LeadTable({ title, leads, totalGames, t, info }) {
  return (
    <div className="panel p-4 animate-fade-in-up">
      <h3 className="font-semibold mb-3 flex items-center gap-1.5">{title}{info}</h3>
      {leads.length === 0 ? <p className="text-sm text-gray-500">—</p> : (
        <div className="overflow-x-auto rounded-xl border border-white/10 bg-poke-dark/35">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-poke-dark border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                <th className="py-2 px-2.5 text-center w-8">#</th>
                <th className="py-2 px-2.5 text-left">{t('Pareja')}</th>
                <th className="py-2 px-2.5 text-right">{t('Uso')}</th>
                <th className="py-2 px-2.5 text-center">{t('Balance')}</th>
                <th className="py-2 px-2.5 text-right">Win %</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l, i) => {
                const usePct = totalGames ? Math.round((l.total / totalGames) * 100) : 0;
                return (
                  <tr key={l.ids.join('+')} className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.035] transition-colors">
                    <td className="py-2 px-2.5 text-center text-xs font-bold text-poke-pink">{i + 1}</td>
                    <td className="py-2 px-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex -space-x-1 shrink-0">
                          {l.ids.map((id) => <PokemonSprite key={id} speciesId={id} className="w-7 h-7 object-contain" />)}
                        </div>
                        <span className="font-medium text-white truncate">{l.ids.map(spName).join(' + ')}</span>
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap text-xs tabular-nums">
                      <span className="font-semibold text-gray-200">{l.total}</span>
                      <span className="text-gray-500 ml-1">({usePct}%)</span>
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap text-xs font-semibold tabular-nums">
                      <span className="text-emerald-400">{l.wins}{t('V')}</span>
                      <span className="text-gray-500 mx-0.5">–</span>
                      <span className="text-red-400">{l.total - l.wins}{t('D')}</span>
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      <WrPill wins={l.wins} total={l.total} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Matchups ─────────────────────────────────────────────────────────────────
function MatchupStats({ rows, total, onPickOpponent, lang, t }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'good' | 'mid' | 'bad'
  const [min3, setMin3] = useState(false);
  const [sort, setSort] = useState({ key: 'games', dir: 'desc' });

  const toggleSort = (key) => setSort((prev) => (
    prev.key === key
      ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
      : { key, dir: key === 'name' ? 'asc' : 'desc' }
  ));

  const enriched = useMemo(() => rows.map((r) => ({
    ...r,
    name: spName(r.id),
    losses: r.games - r.wins,
    wr: pct(r.wins, r.games),
    seenPct: total ? Math.round((r.games / total) * 100) : 0,
  })), [rows, total]);

  const counts = useMemo(() => ({
    all: enriched.length,
    good: enriched.filter((m) => m.wr >= 60).length,
    mid: enriched.filter((m) => m.wr >= 45 && m.wr < 60).length,
    bad: enriched.filter((m) => m.wr < 45).length,
  }), [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enriched.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q)) return false;
      if (min3 && m.games < 3) return false;
      if (filter === 'good' && m.wr < 60) return false;
      if (filter === 'mid' && (m.wr < 45 || m.wr >= 60)) return false;
      if (filter === 'bad' && m.wr >= 45) return false;
      return true;
    });
    list.sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'string') return sort.dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      if (va !== vb) return sort.dir === 'asc' ? va - vb : vb - va;
      return b.games - a.games;
    });
    return list;
  }, [enriched, search, filter, min3, sort]);

  const thClass = (key, align = 'text-right') =>
    `${align} py-2.5 px-3 text-[11px] font-bold uppercase tracking-wider cursor-pointer select-none whitespace-nowrap transition-colors hover:text-white ${
      sort.key === key ? 'text-poke-pink' : 'text-gray-400'
    }`;

  const chipBase = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer';

  return (
    <div className="panel p-4 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="font-semibold flex items-center gap-1.5">
            <Icon name="sword" className="w-4 h-4 text-poke-pink" />
            {t('Matchups contra Pokémon rivales')}
            <InfoTooltip label={t('Más información')} side="bottom">
              {lang === 'en'
                ? 'A matchup is how you fare against each opposing Pokémon: your win rate in games where that Pokémon appeared on the enemy team. Click "View games" on any row to jump to those games.'
                : 'Un matchup es cómo te va contra cada Pokémon rival: tu win rate en las partidas donde ese Pokémon estuvo en el equipo enemigo. Pulsa «Ver partidas» en cualquier fila para ver esas partidas.'}
            </InfoTooltip>
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            {filtered.length} / {enriched.length} {t('rivales')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Icon name="search" className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Buscar Pokémon rival…')}
            className="input-field !pl-8 !py-1.5 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`${chipBase} ${filter === 'all' ? 'bg-poke-accent text-white border-sky-400/60' : 'bg-poke-dark text-gray-400 border-white/10 hover:text-white'}`}
          >
            {t('Todos')} <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 tabular-nums">{counts.all}</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('good')}
            className={`${chipBase} ${filter === 'good' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40' : 'bg-poke-dark text-gray-400 border-white/10 hover:text-white'}`}
          >
            {t('Favorables')} ≥60% <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 tabular-nums">{counts.good}</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('mid')}
            className={`${chipBase} ${filter === 'mid' ? 'bg-amber-500/15 text-amber-400 border-amber-500/40' : 'bg-poke-dark text-gray-400 border-white/10 hover:text-white'}`}
          >
            {t('Igualados')} <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 tabular-nums">{counts.mid}</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('bad')}
            className={`${chipBase} ${filter === 'bad' ? 'bg-red-500/15 text-red-400 border-red-500/40' : 'bg-poke-dark text-gray-400 border-white/10 hover:text-white'}`}
          >
            {t('Difíciles')} &lt;45% <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 tabular-nums">{counts.bad}</span>
          </button>
          <button
            type="button"
            onClick={() => setMin3((v) => !v)}
            className={`${chipBase} ${min3 ? 'bg-poke-accent text-white border-sky-400/60' : 'bg-poke-dark text-gray-400 border-white/10 hover:text-white'}`}
          >
            ≥3 {t('partidas')}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-poke-dark/35">
        <table className="w-full text-sm min-w-[640px] border-collapse">
          <thead>
            <tr className="bg-poke-dark border-b border-white/10">
              <th className="py-2.5 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-400 w-10">#</th>
              <th className={thClass('name', 'text-left')} onClick={() => toggleSort('name')}>
                {t('Pokémon rival')}<SortArrow active={sort.key === 'name'} dir={sort.dir} />
              </th>
              <th className={thClass('games')} onClick={() => toggleSort('games')}>
                {t('Enfrentamientos')}<SortArrow active={sort.key === 'games'} dir={sort.dir} />
              </th>
              <th className="py-2.5 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-400">{t('Balance')}</th>
              <th className={thClass('wr')} onClick={() => toggleSort('wr')}>
                Win %<SortArrow active={sort.key === 'wr'} dir={sort.dir} />
              </th>
              <th className="py-2.5 px-3 text-right text-[11px] font-bold uppercase tracking-wider text-gray-400 w-32">{t('Partidas')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-sm text-gray-500">
                  {t('Ningún Pokémon rival coincide con el filtro.')}
                </td>
              </tr>
            ) : filtered.map((r, idx) => (
              <tr key={r.id} className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.035] transition-colors">
                <td className="py-2.5 px-3 text-center text-xs text-gray-500 tabular-nums">{idx + 1}</td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <div className="flex items-center gap-2.5">
                    <PokemonSprite speciesId={r.id} className="w-8 h-8 object-contain shrink-0" />
                    <span className="font-semibold text-white">{r.name}</span>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <div className="inline-flex flex-col items-end gap-1">
                    <div className="text-xs tabular-nums">
                      <span className="font-bold text-white">{r.games}</span>
                      <span className="text-gray-500 ml-1">({r.seenPct}%)</span>
                    </div>
                    <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full rounded-full bg-sky-400" style={{ width: `${Math.min(100, r.seenPct * 2)}%` }} />
                    </div>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-center whitespace-nowrap text-xs font-semibold tabular-nums">
                  <span className="text-emerald-400">{r.wins}{t('V')}</span>
                  <span className="text-gray-500 mx-1">–</span>
                  <span className="text-red-400">{r.losses}{t('D')}</span>
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-2.5">
                    <div className="w-24 h-1.5 rounded-full bg-red-500/20 overflow-hidden hidden sm:flex">
                      <div className="h-full bg-emerald-400" style={{ width: `${r.wr}%` }} />
                      <div className="h-full bg-red-400/60" style={{ width: `${100 - r.wr}%` }} />
                    </div>
                    <WrPill wins={r.wins} total={r.games} />
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onPickOpponent?.(r.id)}
                    className="btn-secondary !py-1 !px-2.5 text-xs inline-flex items-center gap-1"
                  >
                    {t('Ver partidas')}
                    <Icon name="arrowRight" className="w-3 h-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Uso de movimientos (por Pokémon) ────────────────────────────────────────
function MoveUsage({ rows, lang, t }) {
  if (rows.length === 0) return <div className="panel p-8 text-center text-gray-400">{t('Sin datos de movimientos todavía.')}</div>;
  return (
    <>
      <h3 className="font-semibold mb-3 flex items-center gap-1.5">
        {t('Uso de movimientos')}
        <InfoTooltip label={t('Más información')} side="bottom">
          {lang === 'en'
            ? 'For each of your Pokémon, the share of games in which it used each move (a pie per Pokémon). Reveals your real move choices across replays — useful for spotting predictable or unused options.'
            : 'Para cada uno de tus Pokémon, el porcentaje de partidas en que usó cada movimiento (un gráfico por Pokémon). Revela tus elecciones reales de movimientos en las repeticiones, útil para detectar opciones predecibles o que no usas.'}
        </InfoTooltip>
      </h3>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((mon, i) => {
        const primary = getSpecies(mon.id)?.types?.[0]?.toLowerCase();
        return (
          <div key={mon.id} className="panel p-4 flex flex-col animate-fade-in-up" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="flex items-center gap-2.5 mb-3 pb-2.5 border-b border-poke-accent/30">
              <div className="relative shrink-0 flex items-center justify-center">
                {primary && <div className={`absolute inset-0.5 rounded-full blur-sm pointer-events-none type-glow-${primary}`} />}
                <PokemonSprite speciesId={mon.id} className="relative w-10 h-10 object-contain drop-shadow" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-white truncate">{spName(mon.id)}</div>
              </div>
              <span className="font-mono text-[11px] text-gray-400 shrink-0">
                {mon.moves.length} {mon.moves.length === 1 ? t('mov.') : t('movs')}
              </span>
            </div>
            {mon.total === 0 ? (
              <p className="text-xs text-gray-500 text-center py-6 flex-1 flex items-center justify-center">{t('Sin datos de movimientos')}</p>
            ) : (
              <div className="flex-1 flex items-center">
                <MovePie mon={mon} lang={lang} t={t} />
              </div>
            )}
          </div>
        );
      })}
      </div>
    </>
  );
}

function MovePie({ mon, lang, t }) {
  const [hi, setHi] = useState(null);
  const r = 44;
  const circ = 2 * Math.PI * r;

  const slices = mon.moves.reduce((list, mv, i) => {
    const prevEnd = list.length ? list[list.length - 1].end : 0;
    const len = (mv.count / mon.total) * circ;
    list.push({
      mv,
      i,
      len,
      offset: -prevEnd,
      end: prevEnd + len,
      color: PIE_COLORS[i % PIE_COLORS.length],
    });
    return list;
  }, []);

  const activeSlice = hi !== null ? slices[hi] : null;

  return (
    <div className="w-full grid sm:grid-cols-[104px_1fr] gap-3 items-center">
      {/* Donut interactivo con total en el centro */}
      <div className="relative w-24 h-24 mx-auto shrink-0">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(15, 52, 96, 0.5)" strokeWidth="15" />
          {slices.map((s) => (
            <circle
              key={s.mv.name}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={hi === s.i ? 19 : 15}
              strokeDasharray={`${s.len} ${circ - s.len}`}
              strokeDashoffset={s.offset}
              opacity={hi === null || hi === s.i ? 1 : 0.25}
              onMouseEnter={() => setHi(s.i)}
              onMouseLeave={() => setHi(null)}
              style={{ transition: 'stroke-width 0.15s ease, opacity 0.15s ease', cursor: 'pointer' }}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
          <span className="font-mono text-lg font-extrabold text-white leading-none">
            {activeSlice ? `${Math.round((activeSlice.mv.count / mon.total) * 100)}%` : mon.total}
          </span>
          <span className="text-[10px] text-gray-400 truncate max-w-full mt-0.5">
            {activeSlice ? `${activeSlice.mv.count} ${t('usos')}` : t('usos')}
          </span>
        </div>
      </div>

      {/* Lista de movimientos con barra de porcentaje */}
      <div className="space-y-1.5 min-w-0">
        {slices.map((s) => {
          const p = Math.round((s.mv.count / mon.total) * 100);
          const isHi = hi === s.i;
          return (
            <div
              key={s.mv.name}
              onMouseEnter={() => setHi(s.i)}
              onMouseLeave={() => setHi(null)}
              className={`rounded-lg px-2.5 py-1.5 border transition-colors cursor-default ${
                isHi ? 'bg-poke-pink/15 border-poke-pink/60' : 'bg-poke-dark/55 border-poke-accent/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs mb-1">
                <span className="flex items-center gap-2 min-w-0 font-medium text-white">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: s.color }} />
                  <span className="truncate">{localizeName('moves', s.mv.name, lang)}</span>
                </span>
                <span className="font-mono shrink-0">
                  <strong className="text-white">{s.mv.count}</strong>{' '}
                  <span className="text-gray-400">({p}%)</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${p}%`, background: s.color }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Compartidos ──────────────────────────────────────────────────────────────
function MonGrid({ title, mons, total, info }) {
  return (
    <div className="panel p-4 animate-fade-in-up">
      <h3 className="font-semibold mb-3 flex items-center gap-1.5">{title}{info}</h3>
      {mons.length === 0 ? <p className="text-sm text-gray-500">—</p> : (
        <div className="flex flex-wrap gap-2">
          {mons.map((mon, i) => (
            <div key={mon.id} className="flex flex-col items-center w-16 pop-in transition-transform hover:scale-110" style={{ animationDelay: `${i * 40}ms` }} title={spName(mon.id)}>
              <PokemonSprite speciesId={mon.id} className="w-10 h-10 object-contain" />
              <span className="text-xs text-gray-400">{mon.count}{total ? ` · ${Math.round((mon.count / total) * 100)}%` : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
