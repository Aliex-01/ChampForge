import { getSpecies } from '../lib/championsData';
import { PokemonSprite } from './PokemonSprite';

/**
 * Alterna un Pokémon en la selección VGC (2 Leads + 2 Atrás):
 * libre → Lead (si cabe) o Atrás → si era Lead pasa a Atrás (si cabe) → si era Atrás se quita.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function toggleLeadBack(speciesId, leads, back) {
  if (leads.includes(speciesId)) {
    const nextLeads = leads.filter((x) => x !== speciesId);
    const nextBack = back.length < 2 ? [...back, speciesId] : back;
    return { leads: nextLeads, back: nextBack };
  }
  if (back.includes(speciesId)) {
    return { leads, back: back.filter((x) => x !== speciesId) };
  }
  if (leads.length < 2) {
    return { leads: [...leads, speciesId], back };
  }
  if (back.length < 2) {
    return { leads, back: [...back, speciesId] };
  }
  return { leads, back };
}

/** Selector visual reutilizable de 2 Leads + 2 Atrás (usado en Matchups y Team Preview). */
export function LeadBackPicker({
  pokemon,
  leads,
  back,
  onChange,
  disabled = false,
  showTypes = false,
  compact = false,
}) {
  const handleToggle = (speciesId) => {
    if (disabled) return;
    onChange(toggleLeadBack(speciesId, leads, back));
  };

  return (
    <div className={compact ? 'grid grid-cols-3 sm:grid-cols-6 gap-2' : 'grid grid-cols-2 sm:grid-cols-3 gap-2.5'}>
      {pokemon.map((mon) => {
        const sp = showTypes ? getSpecies(mon.speciesId) : null;
        const leadIdx = leads.indexOf(mon.speciesId);
        const backIdx = back.indexOf(mon.speciesId);
        const isLead = leadIdx !== -1;
        const isBack = backIdx !== -1;
        return (
          <button
            key={mon.slotId ?? mon.speciesId}
            type="button"
            disabled={disabled}
            onClick={() => handleToggle(mon.speciesId)}
            className={`relative ${compact ? 'p-2 rounded-lg' : 'p-3 rounded-xl'} border flex flex-col items-center gap-1 transition-all cursor-pointer disabled:cursor-default ${
              isLead
                ? 'border-poke-pink bg-poke-pink/15 ring-1 ring-poke-pink/40'
                : isBack
                  ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/40'
                  : 'border-poke-accent/60 bg-poke-panel hover:border-poke-pink/50 opacity-85 hover:opacity-100'
            }`}
          >
            {(isLead || isBack) && (
              <span
                className={`absolute top-1 right-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  isLead ? 'bg-poke-pink text-white' : 'bg-sky-600 text-white'
                }`}
              >
                {isLead ? `L${leadIdx + 1}` : `B${backIdx + 1}`}
              </span>
            )}
            <PokemonSprite
              speciesId={mon.speciesId}
              className={compact ? 'w-11 h-11 object-contain' : 'w-14 h-14 object-contain'}
            />
            <span className={`${compact ? 'text-[11px]' : 'text-xs'} font-semibold text-gray-200 truncate w-full text-center`}>
              {mon.speciesName}
            </span>
            {showTypes && sp && (
              <div className="flex gap-1 justify-center flex-wrap">
                {(sp.types ?? []).map((tp) => (
                  <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold`}>
                    {tp}
                  </span>
                ))}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
