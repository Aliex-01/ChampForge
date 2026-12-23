import { useMemo, useState } from 'react';
import { SYNC_KEYS } from '../lib/cloudStore';
import { usePersistedState } from '../lib/usePersistedState';
import { getSpecies } from '../lib/championsData';
import { useLang } from '../lib/i18n';
import { PokemonSprite } from './PokemonSprite';
import { Combobox } from './Combobox';
import { LeadBackPicker } from './LeadBackPicker';
import { Icon } from './Icons';

const ARCHETYPE_PRESETS = ['Sun', 'Rain', 'Trick Room', 'Tailwind', 'Balance', 'Perish', 'Mirror'];

const EMPTY_DRAFT = { id: null, opponent: '', oppMons: [], oppPaste: '', leads: [], back: [], notes: '' };

function MatchupForm({ draft, setDraft, filledMons, allSpeciesIds, onSave, onCancel, t }) {
  const addOppMon = (speciesId) => {
    if (!speciesId) return;
    setDraft((cur) => (
      cur.oppMons.length >= 6 || cur.oppMons.includes(speciesId)
        ? cur
        : { ...cur, oppMons: [...cur.oppMons, speciesId] }
    ));
  };

  const removeOppMon = (speciesId) => {
    setDraft((cur) => ({ ...cur, oppMons: cur.oppMons.filter((x) => x !== speciesId) }));
  };

  return (
    <div className="rounded-xl bg-poke-dark/50 border border-poke-accent/60 p-3.5 space-y-3">
      <span className="block text-xs font-semibold uppercase tracking-wide text-gray-300">
        {draft.id ? t('Editar plan de matchup') : t('Nuevo plan de matchup')}
      </span>

      <div className="space-y-1.5">
        <input
          type="text"
          className="input-field text-sm"
          value={draft.opponent}
          onChange={(e) => setDraft((cur) => ({ ...cur, opponent: e.target.value }))}
          placeholder={t('Rival o arquetipo (ej. Trick Room, Sun, jugador…)')}
        />
        <div className="flex flex-wrap gap-1.5">
          {ARCHETYPE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setDraft((cur) => ({ ...cur, opponent: preset }))}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                draft.opponent === preset
                  ? 'bg-poke-pink/20 border-poke-pink/50 text-poke-pink'
                  : 'bg-poke-panel border-poke-accent/60 text-gray-300 hover:border-poke-pink/50'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {allSpeciesIds.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Pokémon del rival (opcional, hasta 6)')}</span>
            <span className="font-mono">{draft.oppMons.length}/6</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {draft.oppMons.length < 6 && (
              <div className="w-full sm:w-64">
                <Combobox
                  items={allSpeciesIds.filter((id) => !draft.oppMons.includes(id))}
                  value=""
                  getLabel={(id) => getSpecies(id)?.name ?? id}
                  renderOption={(id) => (
                    <span className="flex items-center gap-2">
                      <PokemonSprite speciesId={id} className="w-6 h-6 object-contain" />
                      <span>{getSpecies(id)?.name ?? id}</span>
                    </span>
                  )}
                  onPick={addOppMon}
                  placeholder={t('+ Añadir Pokémon rival…')}
                />
              </div>
            )}
            {draft.oppMons.map((sid) => {
              const name = getSpecies(sid)?.name ?? sid;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => removeOppMon(sid)}
                  title={`${name} (${t('Quitar')})`}
                  className="inline-flex items-center gap-1 pl-1 pr-2 py-0.5 rounded-lg bg-poke-panel border border-poke-accent/60 hover:border-red-400/60 text-xs text-gray-200 cursor-pointer"
                >
                  <PokemonSprite speciesId={sid} className="w-7 h-7 object-contain" />
                  <span>{name}</span>
                  <span className="text-gray-400 ml-0.5">×</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between text-xs text-gray-400 mb-1.5">
          <span>{t('Pulsa tus Pokémon: 1º/2º clic → Lead, siguiente → Atrás')}</span>
          <span className="font-mono">
            {t('Leads')}: {draft.leads.length}/2 · {t('Atrás')}: {draft.back.length}/2
          </span>
        </div>
        {filledMons.length === 0 ? (
          <p className="text-xs text-gray-400">{t('Añade Pokémon al equipo primero.')}</p>
        ) : (
          <LeadBackPicker
            pokemon={filledMons}
            leads={draft.leads}
            back={draft.back}
            onChange={({ leads, back }) => setDraft((cur) => ({ ...cur, leads, back }))}
            compact
          />
        )}
      </div>

      <textarea
        rows={2}
        className="input-field text-xs"
        value={draft.notes}
        onChange={(e) => setDraft((cur) => ({ ...cur, notes: e.target.value }))}
        placeholder={t('Notas de turno 1, amenazas a vigilar o condición de victoria…')}
      />

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary text-xs px-3 py-1.5" onClick={onCancel}>
          {t('Cancelar')}
        </button>
        <button
          type="button"
          disabled={!draft.opponent.trim()}
          className="btn-primary text-xs px-4 py-1.5 disabled:opacity-40"
          onClick={onSave}
        >
          {draft.id ? t('Guardar cambios') : t('Guardar plan')}
        </button>
      </div>
    </div>
  );
}

function MatchupCard({ plan, onEdit, onDelete, t }) {
  return (
    <div className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold text-sm text-white truncate">vs {plan.opponent}</h4>
        <div className="flex items-center gap-1.5 shrink-0">
          {plan.oppPaste && (
            <a
              href={`https://pokepast.es/${plan.oppPaste}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary text-[11px] px-2 py-1"
            >
              Poképaste ↗
            </a>
          )}
          <button type="button" onClick={() => onEdit(plan)} className="btn-secondary text-[11px] px-2 py-1">
            {t('Editar')}
          </button>
          <button
            type="button"
            onClick={() => onDelete(plan.id)}
            aria-label={t('Eliminar')}
            title={t('Eliminar')}
            className="px-2 py-1 rounded-lg border border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20 text-xs font-semibold transition-colors cursor-pointer"
          >
            ×
          </button>
        </div>
      </div>

      {Array.isArray(plan.oppMons) && plan.oppMons.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap rounded-lg bg-poke-panel/80 border border-poke-accent/40 px-2 py-1.5">
          <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">{t('Rival')}</span>
          {plan.oppMons.map((sid) => (
            <span key={sid} title={getSpecies(sid)?.name ?? sid} className="inline-flex">
              <PokemonSprite speciesId={sid} className="w-8 h-8 object-contain" />
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-poke-pink/20 text-poke-pink">
            {t('Leads')}
          </span>
          {(plan.leads ?? []).map((sid) => (
            <span key={sid} title={getSpecies(sid)?.name ?? sid} className="inline-flex">
              <PokemonSprite speciesId={sid} className="w-9 h-9 object-contain" />
            </span>
          ))}
          {(plan.leads ?? []).length === 0 && <span className="text-xs text-gray-500">—</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
            {t('Atrás')}
          </span>
          {(plan.back ?? []).map((sid) => (
            <span key={sid} title={getSpecies(sid)?.name ?? sid} className="inline-flex">
              <PokemonSprite speciesId={sid} className="w-9 h-9 object-contain" />
            </span>
          ))}
          {(plan.back ?? []).length === 0 && <span className="text-xs text-gray-500">—</span>}
        </div>
      </div>

      {plan.notes && (
        <p className="text-xs text-gray-300 whitespace-pre-wrap border-t border-poke-accent/30 pt-2">
          {plan.notes}
        </p>
      )}
    </div>
  );
}

export function MatchupSheetPanel({ team, data }) {
  const { t } = useLang();
  const [byTeam, setByTeam] = usePersistedState(SYNC_KEYS.MATCHUPS, {});
  const [open, setOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  const allSpeciesIds = useMemo(() => (data?.species ?? []).map((s) => s.id), [data]);

  if (!team) return null;
  const filledMons = (team.pokemon ?? []).filter((p) => p?.speciesId);
  const plans = Array.isArray(byTeam?.[team.id]) ? byTeam[team.id] : [];

  const closeForm = () => {
    setDraft(EMPTY_DRAFT);
    setFormOpen(false);
  };

  const openNew = () => {
    setDraft(EMPTY_DRAFT);
    setOpen(true);
    setFormOpen(true);
  };

  const openEdit = (plan) => {
    setDraft({
      id: plan.id,
      opponent: plan.opponent ?? '',
      oppMons: Array.isArray(plan.oppMons) ? plan.oppMons : [],
      oppPaste: plan.oppPaste ?? '',
      leads: Array.isArray(plan.leads) ? plan.leads : [],
      back: Array.isArray(plan.back) ? plan.back : [],
      notes: plan.notes ?? '',
    });
    setOpen(true);
    setFormOpen(true);
  };

  const savePlan = () => {
    const cleanOpp = draft.opponent.trim();
    if (!cleanOpp) return;
    const entry = {
      id: draft.id || `mp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      opponent: cleanOpp,
      oppMons: draft.oppMons,
      ...(draft.oppPaste ? { oppPaste: draft.oppPaste } : {}),
      leads: draft.leads,
      back: draft.back,
      notes: draft.notes.trim(),
      updatedAt: new Date().toISOString(),
    };
    setByTeam((prev) => {
      const cur = Array.isArray(prev?.[team.id]) ? prev[team.id] : [];
      const next = draft.id ? cur.map((p) => (p.id === draft.id ? entry : p)) : [entry, ...cur];
      return { ...(prev ?? {}), [team.id]: next };
    });
    closeForm();
  };

  const deletePlan = (id) => {
    setByTeam((prev) => {
      const cur = Array.isArray(prev?.[team.id]) ? prev[team.id] : [];
      return { ...(prev ?? {}), [team.id]: cur.filter((p) => p.id !== id) };
    });
    if (draft.id === id) closeForm();
  };

  return (
    <div className="panel p-4 mt-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Icon name="target" className="w-4 h-4 text-poke-pink" />
          <h3 className="text-sm font-semibold text-gray-200">{t('Plan de Matchups y Leads')}</h3>
          {plans.length > 0 && (
            <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-poke-pink/15 text-poke-pink">
              {plans.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-primary text-sm" onClick={openNew}>
            + {t('Añadir matchup')}
          </button>
          <button
            type="button"
            className="btn-secondary text-sm min-w-[90px] text-center"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? t('Ocultar') : t('Mostrar')}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-4 space-y-4">
          {formOpen && (
            <MatchupForm
              draft={draft}
              setDraft={setDraft}
              filledMons={filledMons}
              allSpeciesIds={allSpeciesIds}
              onSave={savePlan}
              onCancel={closeForm}
              t={t}
            />
          )}

          {plans.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-4">
              {t('Aún no has guardado planes de matchup para este equipo. Añade tus leads contra los arquetipos más comunes.')}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {plans.map((plan) => (
                <MatchupCard key={plan.id} plan={plan} onEdit={openEdit} onDelete={deletePlan} t={t} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
