import { useState } from 'react';
import { SYNC_KEYS } from '../lib/cloudStore';
import { usePersistedState } from '../lib/usePersistedState';
import { useLang } from '../lib/i18n';
import { Modal } from './Modal';
import { PokemonSprite } from './PokemonSprite';

const MAX_SNAPSHOTS_PER_TEAM = 15;

function clonePokemonList(list) {
  return (list ?? []).map((p) => ({
    ...p,
    evs: { ...(p.evs ?? {}) },
    ivs: { ...(p.ivs ?? {}) },
    moves: [...(p.moves ?? [])],
  }));
}

/** Resume diferencias clave entre una versión guardada y el equipo actual. */
function diffTeams(snapMons, curMons, t) {
  const changes = [];
  const snapMap = new Map(snapMons.filter((p) => p?.speciesId).map((p) => [p.speciesId, p]));
  const curMap = new Map(curMons.filter((p) => p?.speciesId).map((p) => [p.speciesId, p]));

  for (const [id, m] of snapMap) {
    if (!curMap.has(id)) {
      changes.push(`+ ${m.speciesName} (${t('en esta versión')})`);
    } else {
      const c = curMap.get(id);
      const parts = [];
      if ((m.item || '') !== (c.item || '')) parts.push(t('objeto'));
      if ((m.ability || '') !== (c.ability || '')) parts.push(t('habilidad'));
      if ((m.nature || '') !== (c.nature || '')) parts.push(t('naturaleza'));
      if (JSON.stringify(m.moves ?? []) !== JSON.stringify(c.moves ?? [])) parts.push(t('movimientos'));
      if (JSON.stringify(m.evs ?? {}) !== JSON.stringify(c.evs ?? {})) parts.push('EVs/SP');
      if (parts.length > 0) changes.push(`${m.speciesName}: ${parts.join(', ')}`);
    }
  }
  for (const [id, c] of curMap) {
    if (!snapMap.has(id)) changes.push(`− ${c.speciesName} (${t('solo en actual')})`);
  }
  return changes;
}

export function TeamSnapshotsModal({ open, onClose, team, onRestore }) {
  const { t, lang } = useLang();
  const [byTeam, setByTeam] = usePersistedState(SYNC_KEYS.TEAM_SNAPSHOTS, {});
  const [label, setLabel] = useState('');

  if (!team) return null;
  const snapshots = Array.isArray(byTeam?.[team.id]) ? byTeam[team.id] : [];

  const saveSnapshot = (e) => {
    e.preventDefault();
    const name = label.trim() || `v${snapshots.length + 1}`;
    const entry = {
      id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: name,
      savedAt: new Date().toISOString(),
      pokemon: clonePokemonList(team.pokemon),
    };
    setByTeam((prev) => {
      const cur = Array.isArray(prev?.[team.id]) ? prev[team.id] : [];
      return { ...(prev ?? {}), [team.id]: [entry, ...cur].slice(0, MAX_SNAPSHOTS_PER_TEAM) };
    });
    setLabel('');
  };

  const deleteSnapshot = (id) => {
    setByTeam((prev) => {
      const cur = Array.isArray(prev?.[team.id]) ? prev[team.id] : [];
      return { ...(prev ?? {}), [team.id]: cur.filter((s) => s.id !== id) };
    });
  };

  const fmtDate = (iso) => {
    try {
      return new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : lang === 'it' ? 'it-IT' : 'es-ES', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      });
    } catch { return ''; }
  };

  return (
    <Modal open={open} onClose={onClose} title={`${t('Historial de versiones')} · ${team.name}`} widthClass="max-w-2xl">
      <div className="space-y-4">
        <form onSubmit={saveSnapshot} className="flex flex-wrap gap-2">
          <input
            type="text"
            className="input-field flex-1 min-w-[180px] text-sm"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t('Nombre de la versión (ej. v2 con Farigiraf, Regional…)')}
          />
          <button type="submit" className="btn-primary text-sm">
            + {t('Guardar versión')}
          </button>
        </form>

        {snapshots.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-6">
            {t('Aún no has guardado versiones de este equipo. Guarda instantáneas antes de probar cambios para poder volver atrás en un clic.')}
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
            {snapshots.map((snap) => {
              const diffs = diffTeams(snap.pokemon, team.pokemon, t);
              const filled = (snap.pokemon ?? []).filter((p) => p?.speciesId);
              return (
                <div key={snap.id} className="rounded-xl bg-poke-dark/40 border border-poke-accent/50 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-white">{snap.label}</span>
                      <span className="text-xs text-gray-400 ml-2">{fmtDate(snap.savedAt)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => { onRestore(clonePokemonList(snap.pokemon), snap.label); onClose(); }}
                        className="btn-secondary text-xs px-2.5 py-1"
                      >
                        {t('Restaurar')}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSnapshot(snap.id)}
                        aria-label={t('Eliminar')}
                        className="px-2 py-1 rounded-lg border border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20 text-xs font-semibold cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {filled.map((mon, idx) => (
                      <span key={`${mon.speciesId}-${idx}`} title={mon.speciesName} className="inline-flex rounded-lg bg-poke-panel border border-poke-accent/40 p-0.5">
                        <PokemonSprite speciesId={mon.speciesId} className="w-8 h-8 object-contain" />
                      </span>
                    ))}
                  </div>

                  <div className="text-xs text-gray-300 border-t border-poke-accent/30 pt-1.5">
                    {diffs.length === 0 ? (
                      <span className="text-emerald-400">{t('Idéntico al equipo actual.')}</span>
                    ) : (
                      <ul className="space-y-0.5 text-gray-300">
                        {diffs.map((d, i) => <li key={i} className="truncate">• {d}</li>)}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
