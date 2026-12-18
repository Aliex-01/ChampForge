import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTeam } from '../store/teamStore';
import { useLang } from '../lib/i18n';
import { getSpecies, localizeName } from '../lib/championsData';
import { decodeSharedTeam, fetchSharedTeamById, formatShowdownTeam } from '../lib/shareTeam';
import { calcAllStats, getNatureMod, STAT_KEYS, STAT_LABELS, toChampionsSp } from '../lib/stats';
import { createEmptyTeam } from '../types/pokemon';
import { exportTeamSheetPng } from '../lib/teamSheetPng';
import { PokemonSprite, ItemSprite } from '../components/PokemonSprite';
import { Icon } from '../components/Icons';
import { Toast } from '../components/Toast';

export function SharedTeamView({ data }) {
  const { id } = useParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { t, lang } = useLang();
  const { setActiveTeamPokemon, importSavedTeam } = useTeam();
  const [copied, setCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [toast, setToast] = useState('');

  const lookupKey = id ? `id:${id}` : `hash:${hash}`;
  const [sharedState, setSharedState] = useState({ key: '', value: null });

  useEffect(() => {
    if (!data) return;
    let active = true;
    const promise = id ? fetchSharedTeamById(id, data) : decodeSharedTeam(hash, data);
    promise.then((decoded) => {
      if (active) setSharedState({ key: lookupKey, value: decoded });
    });
    return () => { active = false; };
  }, [id, hash, lookupKey, data]);

  const decoding = !data || sharedState.key !== lookupKey;
  const shared = sharedState.key === lookupKey ? sharedState.value : null;

  if (decoding) {
    return (
      <div className="page-enter min-h-screen space-y-4">
        <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="skeleton h-4 w-28 rounded-full" />
            <div className="skeleton h-7 w-52" />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="skeleton h-9 w-40 rounded-lg" />
            <div className="skeleton h-9 w-36 rounded-lg" />
            <div className="skeleton h-9 w-28 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="panel p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="skeleton w-16 h-16 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="skeleton h-4 w-28" />
                  <div className="flex gap-1"><div className="skeleton h-4 w-12 rounded" /><div className="skeleton h-4 w-12 rounded" /></div>
                  <div className="skeleton h-3 w-40" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {Array.from({ length: 4 }).map((_, j) => <div key={j} className="skeleton h-7 rounded-lg" />)}
              </div>
              <div className="skeleton h-12 w-full rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!shared) {
    return (
      <div className="page-enter panel p-8 text-center max-w-lg mx-auto my-8 space-y-3">
        <h2 className="text-xl font-bold text-white">{t('Enlace de equipo no válido')}</h2>
        <p className="text-sm text-gray-400">
          {t('Este enlace está incompleto o corrupto. Pide que te vuelvan a compartir el equipo.')}
        </p>
        <Link to="/" className="btn-primary inline-flex items-center gap-2 text-sm mt-2">
          {t('Volver al Constructor')}
        </Link>
      </div>
    );
  }

  const filledMons = shared.pokemon.filter((p) => p.speciesId);

  const importAsNew = () => {
    const created = createEmptyTeam(shared.name);
    created.pokemon = shared.pokemon;
    created.tags = shared.tags;
    importSavedTeam(created);
    navigate('/');
  };

  const replaceActive = () => {
    setActiveTeamPokemon(shared.pokemon);
    navigate('/');
  };

  const copyShowdown = async () => {
    const text = formatShowdownTeam(shared, data, { openSheet: shared.openSheet });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setToast(t('¡Copiado!'));
      setTimeout(() => setCopied(false), 1600);
    } catch { /* ignore */ }
  };

  const downloadPng = async () => {
    setExportingPng(true);
    try {
      await exportTeamSheetPng({
        team: shared,
        data,
        mode: shared.openSheet ? 'open' : 'full',
        lang,
      });
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="page-enter space-y-4">
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-poke-pink/15 border border-poke-pink/40 text-poke-pink">
              {t('Equipo compartido')}
            </span>
            {shared.openSheet && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-sky-300">
                {t('Lista abierta')}
              </span>
            )}
            {shared.tags.map((tg) => (
              <span key={tg} className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-gray-300">
                {/^Reg\s+/i.test(tg) ? tg : `#${tg}`}
              </span>
            ))}
          </div>
          <h2 className="text-2xl font-bold text-white mt-1.5 truncate">{shared.name}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={importAsNew} className="btn-primary text-xs sm:text-sm px-3.5 py-2 inline-flex items-center gap-1.5">
            <Icon name="plus" className="w-4 h-4" />
            {t('Importar como equipo nuevo')}
          </button>
          <button type="button" onClick={replaceActive} className="btn-secondary text-xs sm:text-sm px-3 py-2">
            {t('Reemplazar equipo activo')}
          </button>
          <button type="button" onClick={copyShowdown} className="btn-secondary text-xs sm:text-sm px-3 py-2 inline-flex items-center gap-1.5">
            <Icon name="copy" className="w-3.5 h-3.5" />
            {copied ? t('¡Copiado!') : t('Copiar Showdown')}
          </button>
          <button type="button" onClick={downloadPng} disabled={exportingPng} className="btn-secondary text-xs sm:text-sm px-3 py-2 inline-flex items-center gap-1.5 disabled:opacity-50">
            <Icon name="download" className="w-3.5 h-3.5" />
            {exportingPng ? t('Generando…') : t('Descargar PNG')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filledMons.map((p) => {
          const sp = getSpecies(p.speciesId);
          const item = p.item || (sp?.isMega ? sp.megaStone : '') || '';
          const finalStats = sp && !shared.openSheet
            ? calcAllStats(sp.baseStats, p.evs, p.ivs, p.nature, p.level || 50, p.evMode)
            : null;
          const spVals = !shared.openSheet ? toChampionsSp(p.evs, p.evMode) : null;

          return (
            <div key={p.slotId} className="panel p-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <PokemonSprite speciesId={p.speciesId} glow="md" className="w-16 h-16 object-contain shrink-0" alt={p.speciesName} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-base font-bold text-white truncate">{p.speciesName}</h3>
                    {sp?.isMega && (
                      <span className="mega-badge text-[9px] font-bold px-1.5 py-0.5 rounded bg-gradient-to-r from-poke-pink to-purple-500 text-white">
                        MEGA
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1 mt-1">
                    {(sp?.types ?? []).map((tp) => (
                      <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-medium`}>
                        {t(tp)}
                      </span>
                    ))}
                  </div>
                  <div className="text-xs text-gray-300 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {item && (
                      <span className="inline-flex items-center gap-1 font-medium text-white">
                        <ItemSprite item={item} size={16} />
                        {localizeName('items', item, lang)}
                      </span>
                    )}
                    {p.ability && (
                      <span className="text-gray-300">
                        · {localizeName('abilities', p.ability, lang)}
                      </span>
                    )}
                    {p.nature && (
                      <span className="text-poke-pink font-medium">
                        · {localizeName('natures', p.nature, lang)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Movimientos */}
              <div className="grid grid-cols-2 gap-1.5">
                {(p.moves ?? []).filter(Boolean).map((mv) => {
                  const md = data.moveData?.[mv];
                  const mType = md?.type?.toLowerCase();
                  return (
                    <div
                      key={mv}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-poke-dark/70 border border-poke-accent/35 text-xs text-gray-100 truncate"
                    >
                      {mType && <span className={`w-2 h-2 rounded-full shrink-0 type-${mType}`} />}
                      <span className="truncate">{localizeName('moves', data.moveNames?.[mv] ?? mv, lang)}</span>
                    </div>
                  );
                })}
              </div>

              {/* Stats + SP (solo si no es lista abierta) */}
              {finalStats && spVals && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 bg-poke-dark/75 border border-poke-accent/35 rounded-lg px-1.5 py-2 text-center font-mono">
                  {STAT_KEYS.map((k) => {
                    const mod = k === 'hp' ? 0 : getNatureMod(p.nature, k);
                    const cls = mod > 0 ? 'text-emerald-400' : mod < 0 ? 'text-rose-400' : 'text-gray-100';
                    const lblCls = mod > 0 ? 'text-emerald-400' : mod < 0 ? 'text-rose-400' : 'text-gray-400';
                    return (
                      <div key={k} className="min-w-0">
                        <div className={`text-[9px] uppercase font-sans font-bold ${lblCls}`}>{STAT_LABELS[k]}</div>
                        <div className={`text-xs font-bold mt-0.5 ${cls}`}>{finalStats[k]}</div>
                        <div className={`text-[10px] ${spVals[k] > 0 ? 'text-gray-300 font-semibold' : 'text-gray-500'}`}>
                          {spVals[k]}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
