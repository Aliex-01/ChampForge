import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createEmptyTeam, createEmptyPokemon } from '../types/pokemon';
import { readUserKey, subscribeCloudStore, writeUserKey } from '../lib/cloudStore';

const STORAGE_KEY = 'champions-teams';

const TeamContext = createContext(null);

function normalizeTeamsList(rawTeams) {
  if (Array.isArray(rawTeams) && rawTeams.length > 0) {
    return rawTeams.map((team) => ({
      ...team,
      tags: Array.isArray(team.tags) ? team.tags : [],
      pokemon: (team.pokemon ?? []).map((p) => ({
        ...p,
        level: 50,
        evMode: p.evMode ?? 'champions',
        nature: p.nature === 'Serious' || p.nature === 'Hardy' ? 'Docile' : (p.nature ?? 'Docile'),
      })),
    }));
  }
  return [createEmptyTeam('Equipo 1')];
}

function loadTeams() {
  return normalizeTeamsList(readUserKey(STORAGE_KEY, null));
}

export function TeamProvider({ children }) {
  const [teams, setTeams] = useState(loadTeams);
  const [activeTeamId, setActiveTeamId] = useState(() => teams[0]?.id ?? null);
  const skipNextWrite = useRef(false);

  // Rehidrata equipos cuando cambia entre invitado ↔ cuenta o llegan cambios de otro dispositivo.
  useEffect(() => {
    return subscribeCloudStore(() => {
      const next = loadTeams();
      skipNextWrite.current = true;
      setTeams(next);
      setActiveTeamId((cur) => (next.some((t) => t.id === cur) ? cur : (next[0]?.id ?? null)));
    });
  }, []);

  useEffect(() => {
    if (skipNextWrite.current) {
      skipNextWrite.current = false;
      return;
    }
    writeUserKey(STORAGE_KEY, teams);
  }, [teams]);

  const activeTeam = teams.find((t) => t.id === activeTeamId) ?? teams[0] ?? null;

  const createTeam = useCallback((name, initialTags = []) => {
    const team = createEmptyTeam(name);
    if (Array.isArray(initialTags) && initialTags.length > 0) {
      team.tags = [...new Set(initialTags.map((x) => x.trim()).filter(Boolean))];
    }
    setTeams((prev) => [...prev, team]);
    setActiveTeamId(team.id);
    return team;
  }, []);

  const deleteTeam = useCallback((id) => {
    setTeams((prev) => {
      const filtered = prev.filter((t) => t.id !== id);
      if (filtered.length === 0) filtered.push(createEmptyTeam('Equipo 1'));
      if (activeTeamId === id) setActiveTeamId(filtered[0].id);
      return filtered;
    });
  }, [activeTeamId]);

  const renameTeam = useCallback((id, name) => {
    setTeams((prev) =>
      prev.map((t) => (t.id === id ? { ...t, name, updatedAt: new Date().toISOString() } : t))
    );
  }, []);

  const setTeamTags = useCallback((id, tags) => {
    const clean = [...new Set(tags.map((x) => x.trim()).filter(Boolean))];
    setTeams((prev) =>
      prev.map((t) => (t.id === id ? { ...t, tags: clean, updatedAt: new Date().toISOString() } : t))
    );
  }, []);

  const duplicateTeam = useCallback((id) => {
    let created = null;
    setTeams((prev) => {
      const src = prev.find((t) => t.id === id);
      if (!src) return prev;
      const now = new Date().toISOString();
      created = {
        ...src,
        id: crypto.randomUUID(),
        name: `${src.name} (copia)`,
        tags: [...(src.tags ?? [])],
        pokemon: src.pokemon.map((p, i) => ({
          ...p,
          slotId: `slot-${i}`,
          evs: { ...p.evs },
          ivs: { ...p.ivs },
          moves: [...p.moves],
        })),
        createdAt: now,
        updatedAt: now,
      };
      return [...prev, created];
    });
    if (created) setActiveTeamId(created.id);
    return created;
  }, []);

  const updatePokemon = useCallback((slotIndex, updates) => {
    if (!activeTeamId) return;
    setTeams((prev) =>
      prev.map((t) => {
        if (t.id !== activeTeamId) return t;
        const pokemon = [...t.pokemon];
        pokemon[slotIndex] = { ...pokemon[slotIndex], ...updates };
        return { ...t, pokemon, updatedAt: new Date().toISOString() };
      })
    );
  }, [activeTeamId]);

  const setActiveTeamPokemon = useCallback((pokemon) => {
    if (!activeTeamId) return;
    setTeams((prev) =>
      prev.map((t) => {
        if (t.id !== activeTeamId) return t;
        const filled = pokemon.slice(0, 6).map((p, i) => ({
          ...p,
          slotId: t.pokemon[i]?.slotId ?? `slot-${i}`,
        }));
        while (filled.length < 6) {
          const i = filled.length;
          filled.push(createEmptyPokemon(t.pokemon[i]?.slotId ?? `slot-${i}`));
        }
        return { ...t, pokemon: filled, updatedAt: new Date().toISOString() };
      })
    );
  }, [activeTeamId]);

  const importTeam = useCallback((team) => {
    setTeams((prev) => {
      const existing = prev.findIndex((t) => t.id === team.id);
      if (existing >= 0) {
        const updated = [...prev];
        updated[existing] = team;
        return updated;
      }
      return [...prev, team];
    });
    setActiveTeamId(team.id);
  }, []);

  const value = useMemo(() => ({
    teams,
    activeTeamId,
    activeTeam,
    setActiveTeamId,
    createTeam,
    deleteTeam,
    renameTeam,
    setTeamTags,
    duplicateTeam,
    updatePokemon,
    setActiveTeamPokemon,
    importTeam,
  }), [
    teams,
    activeTeamId,
    activeTeam,
    createTeam,
    deleteTeam,
    renameTeam,
    setTeamTags,
    duplicateTeam,
    updatePokemon,
    setActiveTeamPokemon,
    importTeam,
  ]);

  return (
    <TeamContext.Provider value={value}>
      {children}
    </TeamContext.Provider>
  );
}

export function useTeam() {
  const ctx = useContext(TeamContext);
  if (!ctx) throw new Error('useTeam must be used within TeamProvider');
  return ctx;
}

export function setPokemonAtSlot(team, slotIndex, speciesId, speciesName) {
  const pokemon = [...team.pokemon];
  pokemon[slotIndex] = {
    ...createEmptyPokemon(pokemon[slotIndex].slotId),
    speciesId,
    speciesName,
  };
  return { ...team, pokemon, updatedAt: new Date().toISOString() };
}
