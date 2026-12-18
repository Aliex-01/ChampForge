import { useState, useMemo, useEffect, useRef } from 'react';
import { useTeam } from '../store/teamStore';
import { getSpecies, localizeName } from '../lib/championsData';
import { subscribeCloudStore } from '../lib/cloudStore';
import { calcAllStats, getNatureMod, STAT_KEYS, STAT_LABELS, toChampionsSp, CHAMPIONS_LEVEL } from '../lib/stats';
import { DEFAULT_IVS, createEmptyPokemon } from '../types/pokemon';
import { loadMetaBuilds } from '../lib/metaBuilds';
import { parseShowdownTeam } from '../lib/showdownImport';
import {
  loadSavedSets,
  saveSavedSets,
  createSavedSet,
  normalizeSetPokemon,
  pokemonToShowdown,
} from '../lib/savedSets';
import { useLang } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useFlip } from '../lib/useFlip';
import { PokemonSprite, ItemSprite } from '../components/PokemonSprite';
import { PokemonEditor } from '../components/PokemonEditor';
import { FavoriteButton, StarIcon } from '../components/FavoriteButton';
import { TagPicker } from '../components/TagPicker';
import { Dropdown } from '../components/Dropdown';
import { Modal } from '../components/Modal';
import { Toast } from '../components/Toast';
import { Icon } from '../components/Icons';

const SORT_OPTIONS = ['recent', 'name'];

export function SavedSetsView({ data }) {
  const { teams, activeTeam, updatePokemon, importTeam } = useTeam();
  const { t, lang } = useLang();
  const { hydrating } = useAuth();

  const [sets, setSets] = useState(loadSavedSets);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('all');
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [sortBy, setSortBy] = useState('recent');
  const [copiedId, setCopiedId] = useState(null);
  const [addedId, setAddedId] = useState(null);
  const [toast, setToast] = useState({ message: '', action: null });

  // Modales
  const [builds, setBuilds] = useState(null);
  const [pickFromTeamOpen, setPickFromTeamOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importTags, setImportTags] = useState(['Reg M-D']);
  const [importError, setImportError] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSetId, setEditingSetId] = useState(null);
  const [draftPokemon, setDraftPokemon] = useState(() => createEmptyPokemon('draft-set'));
  const [editLabel, setEditLabel] = useState('');
  const [editTags, setEditTags] = useState(['Reg M-D']);
  const [editNotes, setEditNotes] = useState('');
  const [slotPickerSet, setSlotPickerSet] = useState(null);
  const [targetTeamId, setTargetTeamId] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);

  const skipNextWrite = useRef(false);
  useEffect(() => subscribeCloudStore(() => {
    skipNextWrite.current = true;
    setSets(loadSavedSets());
  }), []);

  useEffect(() => {
    loadMetaBuilds().then(setBuilds);
  }, []);

  useEffect(() => {
    if (skipNextWrite.current) {
      skipNextWrite.current = false;
      return;
    }
    saveSavedSets(sets);
  }, [sets]);

  const { allTags, tagCounts, favCount } = useMemo(() => {
    const counts = {};
    let favs = 0;
    for (const entry of sets) {
      if (entry.favorite) favs += 1;
      for (const tg of entry.tags ?? []) {
        counts[tg] = (counts[tg] ?? 0) + 1;
      }
    }
    return { allTags: Object.keys(counts), tagCounts: counts, favCount: favs };
  }, [sets]);

  // Mapa speciesId → nombres de equipos donde aparece ese Pokémon.
  const teamsBySpecies = useMemo(() => {
    const map = new Map();
    for (const tm of teams) {
      const seen = new Set();
      for (const mon of tm.pokemon ?? []) {
        if (!mon.speciesId || seen.has(mon.speciesId)) continue;
        seen.add(mon.speciesId);
        const list = map.get(mon.speciesId) ?? [];
        list.push(tm.name);
        map.set(mon.speciesId, list);
      }
    }
    return map;
  }, [teams]);

  const filteredSets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = sets.filter((entry) => {
      if (onlyFavs && !entry.favorite) return false;
      if (tagFilter !== 'all' && !(entry.tags ?? []).includes(tagFilter)) return false;
      if (!q) return true;
      const p = entry.pokemon;
      const moveNames = (p.moves ?? [])
        .filter(Boolean)
        .map((m) => localizeName('moves', data?.moveNames?.[m] ?? m, lang).toLowerCase());
      const haystack = [
        p.speciesName,
        entry.label,
        ...(entry.tags ?? []),
        entry.notes,
        p.item,
        localizeName('items', p.item, lang),
        p.ability,
        localizeName('abilities', p.ability, lang),
        p.nature,
        localizeName('natures', p.nature, lang),
        ...moveNames,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q);
    });

    // Favoritos siempre primero, luego criterio elegido.
    return [...list].sort((a, b) => {
      if (Boolean(b.favorite) !== Boolean(a.favorite)) return b.favorite ? 1 : -1;
      if (sortBy === 'name') {
        return (a.pokemon.speciesName ?? '').localeCompare(b.pokemon.speciesName ?? '');
      }
      return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
    });
  }, [sets, search, tagFilter, onlyFavs, sortBy, data, lang]);

  const gridRef = useFlip(filteredSets, filteredSets.length <= 60);

  const toggleFavorite = (id) => {
    setSets((cur) => cur.map((s) => (s.id === id ? { ...s, favorite: !s.favorite } : s)));
  };

  const showToast = (message, action = null) => setToast({ message, action });

  const insertIntoTeamSlot = (entry, team, slotIndex) => {
    const p = normalizeSetPokemon(entry.pokemon);
    if (team.id === activeTeam?.id) {
      updatePokemon(slotIndex, {
        ...p,
        slotId: team.pokemon?.[slotIndex]?.slotId ?? `slot-${slotIndex}`,
      });
    } else {
      const nextPokemon = team.pokemon.map((mon, idx) => (
        idx === slotIndex
          ? { ...p, slotId: mon?.slotId ?? `slot-${idx}` }
          : mon
      ));
      importTeam({ ...team, pokemon: nextPokemon, updatedAt: new Date().toISOString() });
    }
    setSlotPickerSet(null);
    setSelectedSlot(null);
    setAddedId(entry.id);
    setTimeout(() => setAddedId((cur) => (cur === entry.id ? null : cur)), 1400);
    showToast(`${entry.pokemon.speciesName} → ${team.name ?? t('Equipo')} (#${slotIndex + 1})`);
  };

  const handleAddToTeam = (entry) => {
    if (!activeTeam) return;
    const emptyIdx = activeTeam.pokemon.findIndex((p) => !p.speciesId);
    if (emptyIdx >= 0) {
      insertIntoTeamSlot(entry, activeTeam, emptyIdx);
    } else {
      setTargetTeamId(activeTeam.id);
      setSelectedSlot(null);
      setSlotPickerSet(entry);
    }
  };

  const targetTeam = teams.find((tm) => tm.id === targetTeamId) ?? activeTeam;
  const targetEmptyIdx = targetTeam ? targetTeam.pokemon.findIndex((p) => !p.speciesId) : -1;
  const effectiveSelectedSlot = targetEmptyIdx >= 0 ? targetEmptyIdx : selectedSlot;
  const outgoingMon = targetTeam && effectiveSelectedSlot != null ? targetTeam.pokemon[effectiveSelectedSlot] : null;

  const handleCopyShowdown = async (entry) => {
    try {
      await navigator.clipboard.writeText(pokemonToShowdown(entry.pokemon, data));
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((cur) => (cur === entry.id ? null : cur)), 1400);
      showToast(t('Set copiado en formato Showdown'));
    } catch { /* ignore */ }
  };

  const handleDelete = (entry) => {
    const prev = sets;
    setSets((cur) => cur.filter((s) => s.id !== entry.id));
    showToast(`${t('Set eliminado')}: ${entry.label || entry.pokemon.speciesName}`, {
      label: t('Deshacer'),
      onClick: () => setSets(prev),
    });
  };

  const openNewSet = () => {
    setEditingSetId(null);
    setDraftPokemon(createEmptyPokemon('draft-set'));
    setEditLabel('');
    setEditTags(['Reg M-D']);
    setEditNotes('');
    setEditorOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEdit = (entry) => {
    setEditingSetId(entry.id);
    setDraftPokemon({ ...normalizeSetPokemon(entry.pokemon), slotId: 'draft-set' });
    setEditLabel(entry.label ?? '');
    setEditTags(entry.tags ?? []);
    setEditNotes(entry.notes ?? '');
    setEditorOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveDraftSet = (e) => {
    e.preventDefault();
    if (!draftPokemon?.speciesId) return;
    const normalized = normalizeSetPokemon(draftPokemon);
    if (editingSetId) {
      setSets((cur) => cur.map((s) => (
        s.id === editingSetId
          ? { ...s, pokemon: normalized, label: editLabel.trim(), tags: editTags, notes: editNotes.trim() }
          : s
      )));
      showToast(t('Set actualizado'));
    } else {
      const sp = getSpecies(normalized.speciesId);
      const fallbackItem = normalized.item || (sp?.isMega ? sp.megaStone : '') || '';
      const autoLabel = editLabel.trim() || (fallbackItem ? localizeName('items', fallbackItem, lang) : '');
      const entry = createSavedSet({
        pokemon: normalized,
        label: autoLabel,
        tags: editTags,
        notes: editNotes,
      });
      setSets((cur) => [entry, ...cur]);
      showToast(`${t('Set guardado')}: ${normalized.speciesName}`);
    }
    setEditorOpen(false);
  };

  const saveFromActiveSlot = (mon) => {
    if (!mon?.speciesId) return;
    const teamTags = (activeTeam?.tags ?? []).filter(Boolean);
    const entry = createSavedSet({
      pokemon: mon,
      label: mon.item ? localizeName('items', mon.item, lang) : '',
      tags: teamTags,
      notes: activeTeam?.name ? `${t('Desde')}: ${activeTeam.name}` : '',
    });
    setSets((cur) => [entry, ...cur]);
    setPickFromTeamOpen(false);
    showToast(`${t('Set guardado')}: ${mon.speciesName}`);
  };

  const handleImportShowdown = (e) => {
    e.preventDefault();
    setImportError('');
    const parsed = parseShowdownTeam(importText, data);
    const valid = parsed.filter((p) => p.speciesId);
    if (!valid.length) {
      setImportError(t('No se reconoció ningún Pokémon legal del formato.'));
      return;
    }
    const newEntries = valid.map((p) => createSavedSet({
      pokemon: p,
      label: p.item ? localizeName('items', p.item, lang) : '',
      tags: importTags,
    }));
    setSets((cur) => [...newEntries, ...cur]);
    setImportText('');
    setImportOpen(false);
    showToast(`${newEntries.length} ${newEntries.length === 1 ? t('set importado') : t('sets importados')}`);
  };

  const activeFilledMons = (activeTeam?.pokemon ?? []).filter((p) => p.speciesId);

  // Subvista a pantalla completa para crear o editar un set (sin modal).
  if (editorOpen) {
    return (
      <div className="page-enter space-y-4">
        <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5"
            >
              <span aria-hidden>←</span>
              {t('Volver a Mis Sets')}
            </button>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              {editingSetId
                ? `${t('Editar set')}${draftPokemon?.speciesName ? ` — ${draftPokemon.speciesName}` : ''}`
                : t('Crear nuevo set')}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="btn-secondary text-xs px-3 py-2"
            >
              {t('Cancelar')}
            </button>
            <button
              type="submit"
              form="saved-set-editor-form"
              disabled={!draftPokemon?.speciesId}
              className="btn-primary text-xs px-4 py-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {editingSetId ? t('Guardar cambios') : t('Guardar en Mis Sets')}
            </button>
          </div>
        </div>

        <form id="saved-set-editor-form" onSubmit={saveDraftSet} className="space-y-4">
          {data ? (
            <PokemonEditor
              data={data}
              builds={builds}
              pokemon={draftPokemon}
              isActive
              hideSaveSet
              onUpdate={(updates) => setDraftPokemon((prev) => ({ ...prev, ...updates }))}
              onDelete={() => setDraftPokemon(createEmptyPokemon('draft-set'))}
            />
          ) : (
            <div className="panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                <div className="skeleton w-24 h-24 rounded-full shrink-0" />
                <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="skeleton h-10 w-full rounded-lg" />
                  <div className="skeleton h-10 w-full rounded-lg" />
                  <div className="skeleton h-10 w-full rounded-lg" />
                  <div className="skeleton h-10 w-full rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton h-10 w-full rounded-lg" />
                ))}
              </div>
            </div>
          )}

          <div className="panel p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">{t('Nombre del set (opcional)')}</label>
                  <input
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    placeholder={t('Ej. Bulky AV, Rápido, Anti-TR…')}
                    className="input-field w-full text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">{t('Notas')}</label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder={t('Para qué sirve este reparto, matchups clave…')}
                    className="input-field w-full text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1.5">{t('Etiquetas')}</label>
                <TagPicker tags={editTags} onChange={setEditTags} />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-poke-accent/30">
              <button type="button" onClick={() => setEditorOpen(false)} className="btn-secondary text-xs px-3 py-2">
                {t('Cancelar')}
              </button>
              <button
                type="submit"
                disabled={!draftPokemon?.speciesId}
                className="btn-primary text-xs px-4 py-2 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {editingSetId ? t('Guardar cambios') : t('Guardar en Mis Sets')}
              </button>
            </div>
          </div>
        </form>

        <Toast message={toast.msg} tone={toast.tone} action={toast.action} onClose={() => setToast({ msg: '', tone: 'success', action: null })} />
      </div>
    );
  }

  return (
    <div className="page-enter space-y-4">
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            {t('Mis Sets')}
            <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-poke-pink/20 text-poke-pink border border-poke-pink/40">
              {sets.length}
            </span>
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {t('Guarda builds de Pokémon para reutilizarlos en cualquier equipo con un clic.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewSet}
            className="btn-primary text-xs px-3 py-2 inline-flex items-center gap-1.5"
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            {t('Nuevo set')}
          </button>
          <button
            type="button"
            disabled={activeFilledMons.length === 0}
            onClick={() => setPickFromTeamOpen(true)}
            className="btn-secondary text-xs px-3 py-2 disabled:opacity-40 inline-flex items-center gap-1.5"
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            {t('Guardar del equipo')}
          </button>
          <button
            type="button"
            onClick={() => { setImportError(''); setImportOpen(true); }}
            className="btn-secondary text-xs px-3 py-2 inline-flex items-center gap-1.5"
          >
            <Icon name="upload" className="w-3.5 h-3.5" />
            {t('Importar Showdown')}
          </button>
        </div>
      </div>

      {/* Buscador, favoritos, etiquetas y ordenación */}
      {sets.length > 0 && (
        <div className="panel p-3 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Buscar por Pokémon, objeto, habilidad, movimiento o nota…')}
            className="input-field flex-1 min-w-[200px] text-sm py-2"
          />
          <button
            type="button"
            onClick={() => setOnlyFavs((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors shrink-0 cursor-pointer ${
              onlyFavs
                ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                : 'border-poke-accent bg-poke-dark text-gray-300 hover:bg-poke-accent/40'
            }`}
          >
            <StarIcon filled={onlyFavs} className="w-4 h-4" />
            <span>{t('Favoritos')}</span>
            {favCount > 0 && <span className="font-mono text-xs opacity-80">({favCount})</span>}
          </button>
          {allTags.length > 0 && (
            <div className="w-full sm:w-56 shrink-0">
              <Dropdown
                value={allTags.includes(tagFilter) ? tagFilter : 'all'}
                options={['all', ...allTags]}
                onChange={setTagFilter}
                render={(tg) => (tg === 'all' ? `${t('Todas las etiquetas')} (${sets.length})` : `${tg} (${tagCounts[tg] ?? 0})`)}
              />
            </div>
          )}
          <div className="w-full sm:w-44 shrink-0">
            <Dropdown
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={setSortBy}
              render={(s) => (s === 'recent' ? t('Más recientes') : t('Nombre A–Z'))}
            />
          </div>
        </div>
      )}

      {/* Lista de sets */}
      {hydrating && sets.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="panel p-3.5 space-y-3">
              <div className="flex items-start gap-2.5">
                <div className="skeleton w-14 h-14 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5 pt-1">
                  <div className="skeleton h-4 w-28" />
                  <div className="skeleton h-3 w-40" />
                  <div className="flex gap-1 pt-0.5">
                    <div className="skeleton h-4 w-14 rounded" />
                    <div className="skeleton h-4 w-12 rounded" />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="skeleton h-6 rounded" />
                <div className="skeleton h-6 rounded" />
                <div className="skeleton h-6 rounded" />
                <div className="skeleton h-6 rounded" />
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 6 }).map((__, j) => (
                  <div key={j} className="skeleton h-8 rounded" />
                ))}
              </div>
              <div className="flex items-center gap-1.5 pt-2 border-t border-poke-accent/40">
                <div className="skeleton h-7 flex-1 rounded-lg" />
                <div className="skeleton h-7 w-16 rounded-lg" />
                <div className="skeleton h-7 w-7 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : sets.length === 0 ? (
        <div className="panel p-10 text-center space-y-3">
          <p className="text-gray-300 font-medium">{t('Todavía no has guardado ningún set.')}</p>
          <p className="text-xs text-gray-400 max-w-md mx-auto">
            {t('Puedes guardar cualquier Pokémon desde el Constructor de Equipo, elegir uno del equipo activo o pegar un set de Showdown aquí.')}
          </p>
        </div>
      ) : filteredSets.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-gray-400">
          {t('No hay sets que coincidan con el filtro.')}
        </div>
      ) : (
        <div ref={gridRef} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredSets.map((entry) => {
            const p = entry.pokemon;
            const sp = getSpecies(p.speciesId);
            const itemName = p.item || (sp?.isMega ? sp.megaStone : '') || '';
            const natName = localizeName('natures', p.nature, lang);
            const spVals = toChampionsSp(p.evs, p.evMode ?? 'champions');
            const finalStats = sp
              ? calcAllStats(sp.baseStats, spVals, { ...DEFAULT_IVS, ...(p.ivs ?? {}) }, p.nature, CHAMPIONS_LEVEL, 'champions')
              : null;
            const usedInTeams = teamsBySpecies.get(p.speciesId) ?? [];
            const entryTags = entry.tags ?? [];
            const isCopied = copiedId === entry.id;
            const isAdded = addedId === entry.id;
            return (
              <div
                key={entry.id}
                data-flip-id={entry.id}
                className={`panel card-lift poke-hover-card p-3.5 flex flex-col gap-2.5 border transition-colors ${
                  entry.favorite
                    ? 'border-amber-400/50 hover:border-amber-400/75'
                    : 'border-poke-accent/45 hover:border-poke-pink/55'
                }`}
              >
                {/* Cabecera del set */}
                <div className="flex items-start gap-3">
                  <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                    {sp?.types?.[0] && (
                      <div className={`poke-glow-boost absolute inset-1 rounded-full blur-md pointer-events-none type-glow-${sp.types[0].toLowerCase()}`} />
                    )}
                    <PokemonSprite speciesId={p.speciesId} alt={p.speciesName} className="poke-sprite-hop relative w-12 h-12 object-contain drop-shadow" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <h3 className="font-bold text-white text-sm truncate">{p.speciesName}</h3>
                      <FavoriteButton
                        active={entry.favorite}
                        onToggle={() => toggleFavorite(entry.id)}
                        ariaLabel={entry.favorite ? t('Quitar de favoritos') : t('Añadir a favoritos')}
                        title={entry.favorite ? t('Quitar de favoritos') : t('Añadir a favoritos')}
                        iconClassName="w-5 h-5"
                        className="-mt-1 -mr-1"
                      />
                    </div>
                    <p className="text-[11.5px] text-rose-300 font-semibold truncate">
                      {entry.label ? `${entry.label} · ${natName}` : natName}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-400 mt-0.5">
                      {itemName && (
                        <span className="inline-flex items-center gap-1 text-gray-300">
                          <ItemSprite item={itemName} className="w-4 h-4" />
                          <span className="truncate">{localizeName('items', itemName, lang)}</span>
                        </span>
                      )}
                      {p.ability && (
                        <span className="truncate">
                          {itemName ? '· ' : ''}{localizeName('abilities', p.ability, lang)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Etiquetas + indicador de uso en equipos */}
                {(entryTags.length > 0 || usedInTeams.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {entryTags.map((tg) => (
                      <span
                        key={tg}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                          /^Reg\s/i.test(tg)
                            ? 'bg-sky-500/15 text-sky-300 border-sky-400/40'
                            : 'bg-poke-accent/40 text-gray-200 border-poke-accent/70'
                        }`}
                      >
                        {tg}
                      </span>
                    ))}
                    {usedInTeams.length > 0 && (
                      <span
                        title={`${t('En equipos')}: ${usedInTeams.join(', ')}`}
                        className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/12 text-emerald-300 border border-emerald-500/35 truncate max-w-[160px]"
                      >
                        {usedInTeams.length === 1
                          ? `${t('En')}: ${usedInTeams[0]}`
                          : `${t('En')} ${usedInTeams.length} ${t('equipos')}`}
                      </span>
                    )}
                  </div>
                )}

                {/* Stats reales a Nivel 50 + Stat Points */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-1 bg-poke-dark/75 border border-poke-accent/35 rounded-lg px-2 sm:px-1.5 py-2 text-center font-mono">
                  {STAT_KEYS.map((k) => {
                    const mod = k === 'hp' ? 0 : getNatureMod(p.nature, k);
                    const lblColor = mod > 0
                      ? 'text-emerald-400'
                      : mod < 0
                        ? 'text-rose-400'
                        : 'text-gray-500';
                    const valColor = mod > 0
                      ? 'text-emerald-400'
                      : mod < 0
                        ? 'text-rose-400'
                        : 'text-gray-100';
                    const spNum = spVals[k] ?? 0;
                    return (
                      <div key={k} className="min-w-0">
                        <div className={`text-[9px] uppercase tracking-wide font-sans font-bold ${lblColor}`}>
                          {STAT_LABELS[k]}
                        </div>
                        <div className={`text-[13px] font-bold leading-tight mt-0.5 ${valColor}`}>
                          {finalStats ? finalStats[k] : '—'}
                        </div>
                        <div className={`text-[10px] leading-tight mt-0.5 ${spNum > 0 ? 'text-gray-300 font-semibold' : 'text-gray-600'}`}>
                          {spNum}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Movimientos */}
                <div className="grid grid-cols-2 gap-1.5">
                  {(p.moves ?? []).map((mv, idx) => {
                    const md = mv ? data?.moveData?.[mv] : null;
                    const moveLabel = mv ? localizeName('moves', data?.moveNames?.[mv] ?? mv, lang) : '—';
                    return (
                      <div
                        key={idx}
                        className="bg-poke-dark/55 border border-poke-accent/30 rounded-md px-2 py-1 text-xs flex items-center gap-1.5 min-w-0"
                      >
                        {md?.type && (
                          <span className={`type-${md.type.toLowerCase()} w-1.5 h-3.5 rounded-full shrink-0`} />
                        )}
                        <span className={`truncate ${mv ? 'text-gray-200' : 'text-gray-600'}`}>{moveLabel}</span>
                      </div>
                    );
                  })}
                </div>

                {entry.notes && (
                  <p className="text-[11px] text-gray-400 italic line-clamp-2">{entry.notes}</p>
                )}

                {/* Acciones */}
                <div className="mt-auto pt-2 border-t border-poke-accent/30 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddToTeam(entry)}
                    className={`flex-1 h-9 px-3 rounded-lg font-medium text-xs inline-flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                      isAdded
                        ? 'bg-emerald-600 text-white'
                        : 'bg-poke-pink hover:bg-poke-pink/85 text-white'
                    }`}
                  >
                    {isAdded ? (
                      <><span className="check-pop">✓</span>{t('Añadido')}</>
                    ) : (
                      <><Icon name="plus" className="w-3.5 h-3.5 shrink-0" />{t('Añadir al equipo')}</>
                    )}
                  </button>
                  <button
                    type="button"
                    title={t('Copiar Showdown')}
                    onClick={() => handleCopyShowdown(entry)}
                    className={`h-9 w-9 rounded-lg inline-flex items-center justify-center shrink-0 transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                      isCopied
                        ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
                        : 'bg-poke-accent hover:bg-poke-accent/80 text-white'
                    }`}
                  >
                    {isCopied ? <span className="check-pop text-sm font-bold">✓</span> : <Icon name="copy" className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    title={t('Editar')}
                    onClick={() => openEdit(entry)}
                    className="h-9 px-3 rounded-lg bg-poke-accent hover:bg-poke-accent/80 text-white font-medium text-xs inline-flex items-center justify-center shrink-0 transition-all duration-150 active:scale-[0.97] cursor-pointer"
                  >
                    {t('Editar')}
                  </button>
                  <button
                    type="button"
                    aria-label={t('Eliminar')}
                    title={t('Eliminar')}
                    onClick={() => handleDelete(entry)}
                    className="h-9 w-9 rounded-lg border border-red-700/50 text-red-400 hover:bg-red-900/30 text-base leading-none inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: guardar desde el equipo activo */}
      <Modal
        open={pickFromTeamOpen}
        onClose={() => setPickFromTeamOpen(false)}
        title={`${t('Guardar del equipo')} (${activeTeam?.name ?? ''})`}
        widthClass="max-w-lg"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {activeFilledMons.map((mon) => (
            <button
              key={mon.slotId}
              type="button"
              onClick={() => saveFromActiveSlot(mon)}
              className="flex items-center gap-2.5 p-2.5 rounded-lg bg-poke-dark/60 hover:bg-poke-dark border border-poke-accent/40 hover:border-poke-pink/60 text-left transition-colors"
            >
              <PokemonSprite speciesId={mon.speciesId} glow="sm" className="w-10 h-10 object-contain shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-white truncate">{mon.speciesName}</div>
                <div className="text-[11px] text-gray-400 truncate">
                  {mon.item ? localizeName('items', mon.item, lang) : t('Sin objeto')} · {localizeName('natures', mon.nature, lang)}
                </div>
              </div>
            </button>
          ))}
        </div>
      </Modal>

      {/* Modal: importar desde Showdown */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={t('Importar sets (Showdown)')}
      >
        <form onSubmit={handleImportShowdown} className="space-y-3">
          <textarea
            rows={8}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'Incineroar @ Assault Vest\nAbility: Intimidate\nEVs: 32 HP / 10 Atk / 8 Def / 14 SpD / 2 Spe\nCareful Nature\n- Fake Out\n- Flare Blitz\n- Knock Off\n- U-turn'}
            className="input-field w-full font-mono text-xs"
            required
          />
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">{t('Etiquetas (opcional)')}</label>
            <TagPicker tags={importTags} onChange={setImportTags} />
          </div>
          {importError && <p className="text-xs text-red-400">{importError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="btn-secondary text-xs px-3 py-1.5">
              {t('Cancelar')}
            </button>
            <button type="submit" className="btn-primary text-xs px-4 py-1.5">
              {t('Importar')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: selección + confirmación visual para reemplazar en equipo lleno */}
      <Modal
        open={Boolean(slotPickerSet)}
        onClose={() => { setSlotPickerSet(null); setSelectedSlot(null); }}
        title={targetTeam ? `${t('Añadir a')} ${targetTeam.name}` : t('Reemplazar Pokémon')}
        widthClass="max-w-xl"
      >
        {slotPickerSet && targetTeam && (
          <div className="space-y-3.5">
            {teams.length > 1 && (
              <div>
                <label className="block text-xs text-gray-400 mb-1">{t('Equipo destino')}</label>
                <Dropdown
                  value={targetTeam.id}
                  options={teams.map((tm) => tm.id)}
                  onChange={(id) => { setTargetTeamId(id); setSelectedSlot(null); }}
                  render={(id) => {
                    const tm = teams.find((x) => x.id === id);
                    if (!tm) return '';
                    const count = tm.pokemon.filter((p) => p.speciesId).length;
                    const regTag = (tm.tags ?? []).find((tg) => /^Reg\s/i.test(tg));
                    return `${tm.name}${regTag ? ` · ${regTag}` : ''} (${count}/6)`;
                  }}
                />
              </div>
            )}

            {targetEmptyIdx >= 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200">
                <PokemonSprite speciesId={slotPickerSet.pokemon.speciesId} glow="sm" className="w-9 h-9 object-contain shrink-0" />
                <div>
                  <div className="font-semibold text-white">{slotPickerSet.pokemon.speciesName}</div>
                  <div>{t('Este equipo tiene hueco libre')} (#{targetEmptyIdx + 1}).</div>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <p className="text-xs text-gray-400 mb-2">{t('Elige qué Pokémon reemplazar:')}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {targetTeam.pokemon.map((mon, idx) => {
                      const isSel = effectiveSelectedSlot === idx;
                      return (
                        <button
                          key={mon.slotId ?? idx}
                          type="button"
                          onClick={() => setSelectedSlot(idx)}
                          className={`flex flex-col items-center text-center gap-1.5 p-3.5 rounded-xl border transition-all cursor-pointer ${
                            isSel
                              ? 'bg-poke-pink/15 border-poke-pink ring-1 ring-poke-pink/40'
                              : 'bg-poke-dark/65 border-poke-accent/40 hover:border-poke-pink/55 hover:bg-poke-dark'
                          }`}
                        >
                          {mon.speciesId && (
                            <PokemonSprite
                              speciesId={mon.speciesId}
                              glow
                              className={`w-14 h-14 object-contain ${isSel ? 'slot-hop' : ''}`}
                            />
                          )}
                          <div className="font-semibold text-sm text-white truncate max-w-full">
                            {mon.speciesName || t('Vacío')}
                          </div>
                          <div className={`text-xs truncate max-w-full ${isSel ? 'text-rose-300 font-medium' : 'text-gray-400'}`}>
                            {isSel
                              ? t('Seleccionado')
                              : (mon.item ? localizeName('items', mon.item, lang) : t('Sin objeto'))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-poke-dark/80 border border-poke-accent/40 text-xs">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {outgoingMon?.speciesId ? (
                      <>
                        <PokemonSprite speciesId={outgoingMon.speciesId} glow="sm" className="w-10 h-10 object-contain shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold text-red-400">{t('Sale')}</div>
                          <div className="font-semibold text-white truncate">{outgoingMon.speciesName}</div>
                        </div>
                      </>
                    ) : (
                      <span className="text-gray-500 italic">{t('Selecciona un Pokémon arriba…')}</span>
                    )}
                  </div>
                  <span className="text-poke-pink font-bold text-base shrink-0">→</span>
                  <div className="flex items-center gap-2 min-w-0 flex-1 justify-end text-right">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold text-emerald-400">{t('Entra')}</div>
                      <div className="font-semibold text-white truncate">{slotPickerSet.pokemon.speciesName}</div>
                    </div>
                    <PokemonSprite speciesId={slotPickerSet.pokemon.speciesId} glow="sm" className="w-10 h-10 object-contain shrink-0" />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-poke-accent/30">
              <button
                type="button"
                onClick={() => { setSlotPickerSet(null); setSelectedSlot(null); }}
                className="px-3.5 py-2 rounded-lg border border-poke-accent/60 text-xs font-medium text-gray-300 hover:bg-poke-accent/30 transition-colors cursor-pointer"
              >
                {t('Cancelar')}
              </button>
              <button
                type="button"
                disabled={effectiveSelectedSlot == null}
                onClick={() => insertIntoTeamSlot(slotPickerSet, targetTeam, effectiveSelectedSlot)}
                className="px-4 py-2 rounded-lg bg-poke-pink hover:bg-poke-pink/85 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {targetEmptyIdx >= 0 ? t('Añadir al hueco libre') : t('Confirmar reemplazo')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Toast
        message={toast.message}
        action={toast.action}
        onClose={() => setToast({ message: '', action: null })}
      />
    </div>
  );
}
