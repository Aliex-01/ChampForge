import { getSpecies, localizeName } from '../lib/championsData';
import { PokemonSprite, ItemSprite } from './PokemonSprite';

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
  showOts = false,
  data = null,
  lang = 'es',
  compact = false,
}) {
  const handleToggle = (speciesId) => {
    if (disabled) return;
    onChange(toggleLeadBack(speciesId, leads, back));
  };

  const gridClass = compact
    ? 'grid grid-cols-3 sm:grid-cols-6 gap-2'
    : showOts
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
      : 'grid grid-cols-2 sm:grid-cols-3 gap-2.5';

  return (
    <div className={gridClass}>
      {pokemon.map((mon) => {
        const sp = showTypes || showOts ? getSpecies(mon.speciesId) : null;
        const primary = sp?.types?.[0]?.toLowerCase();
        const leadIdx = leads.indexOf(mon.speciesId);
        const backIdx = back.indexOf(mon.speciesId);
        const isLead = leadIdx !== -1;
        const isBack = backIdx !== -1;
        const itemRaw = mon.item || (sp?.isMega ? sp.megaStone : '') || '';

        return (
          <button
            key={mon.slotId ?? mon.speciesId}
            type="button"
            disabled={disabled}
            onClick={() => handleToggle(mon.speciesId)}
            className={`relative text-left ${compact ? 'p-2 rounded-lg' : 'p-3 rounded-xl'} border transition-all cursor-pointer disabled:cursor-default ${
              showOts ? 'space-y-2' : 'flex flex-col items-center gap-1'
            } ${
              isLead
                ? 'border-poke-pink bg-poke-pink/15 ring-1 ring-poke-pink/40'
                : isBack
                  ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/40'
                  : 'border-poke-accent/60 bg-poke-dark/40 hover:border-poke-pink/50'
            }`}
          >
            {(isLead || isBack) && (
              <span
                className={`absolute top-1.5 right-1.5 z-10 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  isLead ? 'bg-poke-pink text-white' : 'bg-sky-600 text-white'
                }`}
              >
                {isLead ? `L${leadIdx + 1}` : `B${backIdx + 1}`}
              </span>
            )}

            <div className={showOts ? 'flex items-center gap-2.5 pr-8' : 'flex flex-col items-center gap-1.5 w-full'}>
              <div className="relative flex items-center justify-center shrink-0">
                {primary && !compact && (
                  <div className={`absolute w-12 h-12 rounded-full pointer-events-none opacity-80 type-glow-${primary}`} />
                )}
                <PokemonSprite
                  speciesId={mon.speciesId}
                  className={compact ? 'relative w-11 h-11 object-contain' : 'relative w-12 h-12 object-contain'}
                />
              </div>

              <div className={showOts ? 'min-w-0 flex-1' : 'w-full text-center'}>
                <div className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold text-white truncate`}>
                  {mon.speciesName}
                </div>
                {(showTypes || showOts) && sp && (
                  <div className={`flex gap-1 flex-wrap mt-0.5 ${showOts ? '' : 'justify-center'}`}>
                    {(sp.types ?? []).map((tp) => (
                      <span key={tp} className={`type-${tp.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold`}>
                        {tp}
                      </span>
                    ))}
                  </div>
                )}
                {showOts && (
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-gray-400 mt-1">
                    {itemRaw && (
                      <span className="inline-flex items-center gap-1 text-gray-300">
                        <ItemSprite item={itemRaw} className="w-4 h-4" />
                        <span className="truncate">{localizeName('items', itemRaw, lang)}</span>
                      </span>
                    )}
                    {mon.ability && (
                      <span className="truncate">
                        {itemRaw ? '· ' : ''}{localizeName('abilities', mon.ability, lang)}
                      </span>
                    )}
                    {mon.nature && (
                      <span className="text-poke-pink font-medium truncate">
                        · {localizeName('natures', mon.nature, lang)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {showOts && (
              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-poke-accent/30">
                {(mon.moves ?? []).filter(Boolean).map((mid, mi) => (
                  <span
                    key={`${mid}-${mi}`}
                    className="text-[11px] px-1.5 py-0.5 rounded bg-poke-dark/50 border border-poke-accent/40 text-gray-200 truncate"
                  >
                    {localizeName('moves', data?.moveNames?.[mid] ?? mid, lang)}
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
