import { useMemo, useState } from 'react';
import { useTeam } from '../store/teamStore';
import { getSpecies } from '../lib/championsData';
import { getTypeEffectiveness, TYPE_NAMES } from '../lib/typeChart';
import { PokemonSprite } from '../components/PokemonSprite';
import { InfoTooltip } from '../components/InfoTooltip';
import { SegmentedControl } from '../components/SegmentedControl';
import { useLang } from '../lib/i18n';

// Habilidades que dan inmunidad a un tipo (defensiva).
const ABILITY_IMMUNE = {
  Levitate: 'Ground', 'Earth Eater': 'Ground', Eelevate: 'Ground',
  'Water Absorb': 'Water', 'Storm Drain': 'Water', 'Dry Skin': 'Water',
  'Volt Absorb': 'Electric', 'Lightning Rod': 'Electric', 'Motor Drive': 'Electric',
  'Flash Fire': 'Fire', 'Well-Baked Body': 'Fire',
  'Sap Sipper': 'Grass',
};
// Habilidades que resisten (×0.5) ciertos tipos.
const ABILITY_RESIST = {
  'Thick Fat': ['Fire', 'Ice'], Heatproof: ['Fire'], 'Water Bubble': ['Fire'], 'Purifying Salt': ['Ghost'],
};
// Habilidades que añaden debilidad a un tipo.
const ABILITY_WEAK = {
  Fluffy: { Fire: 2 },
  'Dry Skin': { Fire: 1.25 },
};

function applyAbility(mult, attackType, ability) {
  if (!ability) return mult;
  if (ABILITY_IMMUNE[ability] === attackType) return 0;
  if (ABILITY_RESIST[ability]?.includes(attackType)) return mult * 0.5;
  const weakMult = ABILITY_WEAK[ability]?.[attackType];
  if (weakMult) return mult * weakMult;
  return mult;
}

// Habilidades "-ate" que cambian el tipo de los ataques (ofensiva).
// `from: '*'` => convierte cualquier tipo (Normalize).
const ABILITY_MOVE_TYPE = {
  Pixilate: { from: 'Normal', to: 'Fairy' },
  Refrigerate: { from: 'Normal', to: 'Ice' },
  Aerilate: { from: 'Normal', to: 'Flying' },
  Galvanize: { from: 'Normal', to: 'Electric' },
  Dragonize: { from: 'Normal', to: 'Dragon' }, // Feraligatr-Mega (Champions)
  Normalize: { from: '*', to: 'Normal' },
};

// Aplica la habilidad "-ate" del Pokémon al tipo de uno de sus movimientos.
function abilityMoveType(moveType, ability) {
  const conv = ABILITY_MOVE_TYPE[ability];
  if (conv && (conv.from === '*' || conv.from === moveType)) return conv.to;
  return moveType;
}

// Efectividad ofensiva de un movimiento concreto frente a un tipo defensor,
// contemplando excepciones como Liofilización (Freeze-Dry), Plancha Voladora
// (Flying Press) y Mil Flechas (Thousand Arrows).
function moveEffAgainstType(move, targetType, tc) {
  if (move.id === 'freezedry' && targetType === 'Water') return 2;
  if (move.id === 'flyingpress') {
    return getTypeEffectiveness('Fighting', [targetType], tc) * getTypeEffectiveness('Flying', [targetType], tc);
  }
  if (move.id === 'thousandarrows' && targetType === 'Flying') return 1;
  return getTypeEffectiveness(move.type, [targetType], tc);
}

function effLabel(m) {
  if (m === 0) return '0';
  if (m === 0.25) return '/4';
  if (m === 0.5) return '/2';
  if (m === 1) return '';
  if (m === 2) return '2';
  if (m === 4) return '4';
  return String(Number(m.toFixed(2)));
}

// Defensiva: débil = rojo, resiste = verde, inmune = azul.
function effClassDef(m) {
  if (m === 0) return 'bg-blue-900/70 text-blue-200';
  if (m > 1) return m >= 4 ? 'bg-red-900 text-red-100' : 'bg-red-600/80 text-white';
  if (m < 1) return m <= 0.25 ? 'bg-green-900 text-green-100' : 'bg-green-600/80 text-white';
  return 'bg-poke-dark/30 text-gray-600';
}

// Ofensiva: supereficaz = verde, poco eficaz/inmune = rojo/gris.
function effClassOff(m) {
  if (m === 0) return 'bg-blue-900/70 text-blue-200';
  if (m > 1) return m >= 4 ? 'bg-green-900 text-green-100' : 'bg-green-600/80 text-white';
  if (m < 1) return 'bg-red-600/80 text-white';
  return 'bg-poke-dark/30 text-gray-600';
}

export function CoverageView({ data }) {
  const { activeTeam } = useTeam();
  const { t, lang } = useLang();
  const [mode, setMode] = useState('def');

  const team = useMemo(() => {
    return (activeTeam?.pokemon ?? [])
      .filter((p) => p.speciesId)
      .map((p) => {
        const sp = getSpecies(p.speciesId);
        const attackMoves = p.moves
          .filter(Boolean)
          .map((id) => ({ id, md: data.moveData?.[id] }))
          .filter(({ md }) => !!md && md.category !== 'Status')
          // Aplica habilidades "-ate" (Pixilate, etc.): un ataque Normal pasa a su tipo real.
          .map(({ id, md }) => ({ id, type: abilityMoveType(md.type, p.ability) }));
        return { name: p.speciesName, speciesId: p.speciesId, ability: p.ability, types: sp?.types ?? [], attackMoves };
      });
  }, [activeTeam, data]);

  const tc = data.typeChart;

  const cellValue = (type, mon) => {
    if (mode === 'def') return applyAbility(getTypeEffectiveness(type, mon.types, tc), type, mon.ability);
    return mon.attackMoves.length ? Math.max(...mon.attackMoves.map((mv) => moveEffAgainstType(mv, type, tc))) : 1;
  };

  // Análisis: tipos a los que el equipo es muy débil, tipos sin resistencia y huecos ofensivos.
  const analysis = useMemo(() => {
    const weakTypes = [];
    const noResistTypes = [];
    const offGaps = [];
    for (const type of TYPE_NAMES) {
      const defVals = team.map((m) => applyAbility(getTypeEffectiveness(type, m.types, tc), type, m.ability));
      const defWeak = defVals.filter((v) => v > 1).length;
      const defResOrImm = defVals.filter((v) => v < 1).length;
      if (defWeak >= 3) weakTypes.push({ type, count: defWeak });
      if (team.length > 0 && defResOrImm === 0) noResistTypes.push(type);
      const se = team.filter((m) => m.attackMoves.length && Math.max(...m.attackMoves.map((mv) => moveEffAgainstType(mv, type, tc))) > 1).length;
      if (se === 0) offGaps.push(type);
    }
    weakTypes.sort((a, b) => b.count - a.count);
    return { weakTypes, noResistTypes, offGaps };
  }, [team, tc]);

  const effClass = mode === 'def' ? effClassDef : effClassOff;
  const legend = mode === 'def'
    ? [{ v: 4, t: 'Débil ×4' }, { v: 2, t: 'Débil ×2' }, { v: 0.5, t: 'Resiste /2' }, { v: 0.25, t: 'Resiste /4' }, { v: 0, t: 'Inmune' }]
    : [{ v: 2, t: 'Supereficaz' }, { v: 0.5, t: 'Poco eficaz' }, { v: 0, t: 'Sin efecto' }];

  return (
    <div className="page-enter">
      <div className="mb-4">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          {t('Cobertura de Tipos')}
          <InfoTooltip side="bottom" label={t('Más información')}>
            {lang === 'en'
              ? 'Type coverage of your team: defensively, which types you are weak to; offensively, which types you hit super-effectively. Switch between both views below.'
              : 'Cobertura de tipos de tu equipo: en defensa, a qué tipos eres débil; en ataque, a qué tipos golpeas supereficaz. Cambia entre ambas vistas abajo.'}
          </InfoTooltip>
        </h2>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: 'def', label: t('Defensiva') },
            { value: 'off', label: t('Ofensiva') },
          ]}
        />
        <InfoTooltip label={t('Más información')}>
          {mode === 'def'
            ? (lang === 'en'
                ? 'Defensive coverage: which attacking types your team is weak to (how much damage each type deals against your Pokémon, abilities included).'
                : 'Cobertura defensiva: a qué tipos de ataque es débil tu equipo (cuánto daño te hace cada tipo, habilidades incluidas).')
            : (lang === 'en'
                ? 'Offensive coverage: which types your team can hit super-effectively with its moves. Gaps are types nobody hits for 2×.'
                : 'Cobertura ofensiva: a qué tipos golpea tu equipo de forma supereficaz con sus movimientos. Los huecos son tipos que nadie golpea ×2.')}
        </InfoTooltip>
      </div>

      {team.length === 0 ? (
        <div className="panel p-6 text-gray-400 text-center">{t('Añade Pokémon a tu equipo para ver la cobertura.')}</div>
      ) : (
        <>
          {mode === 'def' && (analysis.weakTypes.length > 0 || analysis.noResistTypes.length > 0) && (
            <div className="panel p-3 mb-4 space-y-2">
              {analysis.weakTypes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm text-red-400 font-semibold mr-1">{t('Debilidades comunes (3+):')}</span>
                  {analysis.weakTypes.map(({ type, count }) => (
                    <span key={type} className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-medium`}>{type} ×{count}</span>
                  ))}
                </div>
              )}
              {analysis.noResistTypes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm text-amber-400 font-semibold mr-1">{t('Sin resistencia (0 res/inm):')}</span>
                  {analysis.noResistTypes.map((type) => (
                    <span key={type} className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-medium opacity-85`}>{type}</span>
                  ))}
                </div>
              )}
            </div>
          )}
          {mode === 'off' && (
            <div className="panel p-3 mb-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm text-amber-400 font-semibold mr-1">{t('Huecos ofensivos:')}</span>
                {analysis.offGaps.length === 0 ? (
                  <span className="text-xs text-green-400">{t('Golpeas supereficaz a todos los tipos')}</span>
                ) : (
                  analysis.offGaps.map((type) => (
                    <span key={type} className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-medium opacity-80`}>{type}</span>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 mb-3 text-xs text-gray-400">
            {legend.map(({ v, t: label }) => (
              <div key={v} className="flex items-center gap-1.5">
                <div className={`w-7 rounded font-mono text-center py-0.5 ${effClass(v)}`}>{effLabel(v)}</div>
                <span>{t(label)}</span>
              </div>
            ))}
          </div>

          <div className="panel overflow-x-auto">
            <table className="w-full table-fixed text-sm border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-white/[0.02]">
                  <th className="px-3 py-2.5 text-left text-xs uppercase tracking-wider text-slate-400 sticky left-0 bg-[#121722] z-10 w-24">{t('Tipo')}</th>
                  {team.map((m) => (
                    <th key={m.speciesId} className="px-1 py-2.5 align-bottom">
                      <div className="flex flex-col items-center gap-1">
                        <div className="relative flex items-center justify-center">
                          {m.types[0] && <div className={`absolute inset-0.5 rounded-full blur-sm pointer-events-none type-glow-${m.types[0].toLowerCase()}`} />}
                          <PokemonSprite speciesId={m.speciesId} className="relative w-9 h-9 object-contain drop-shadow" />
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium text-center leading-tight break-words">{m.name}</span>
                      </div>
                    </th>
                  ))}
                  <th className="px-1 py-2.5 text-center text-[11px] uppercase tracking-wider text-slate-400 w-12">{mode === 'def' ? t('Déb') : t('SE')}</th>
                  <th className="px-1 py-2.5 text-center text-[11px] uppercase tracking-wider text-slate-400 w-12">{mode === 'def' ? t('Res') : t('PE')}</th>
                  <th className="px-1 py-2.5 text-center text-[11px] uppercase tracking-wider text-slate-400 w-12">{t('Inm')}</th>
                </tr>
              </thead>
              <tbody>
                {TYPE_NAMES.map((type, ti) => {
                  const vals = team.map((m) => cellValue(type, m));
                  const weak = vals.filter((v) => v > 1).length;
                  const resist = vals.filter((v) => v < 1 && v > 0).length;
                  const immune = vals.filter((v) => v === 0).length;
                  return (
                    <tr key={type} className="border-t border-white/[0.05] hover:bg-white/[0.03] group animate-fade-in-up" style={{ animationDelay: `${ti * 20}ms` }}>
                      <td className="px-3 py-1.5 sticky left-0 bg-[#121722] z-10 group-hover:bg-[#171d2b] transition-colors">
                        <span className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-semibold`}>{type}</span>
                      </td>
                      {vals.map((v, i) => (
                        <td key={i} className="px-1 py-1.5 text-center">
                          <div className={`w-10 h-6 mx-auto rounded-md font-mono text-xs font-semibold flex items-center justify-center transition-colors duration-300 ${effClass(v)}`}>{effLabel(v)}</div>
                        </td>
                      ))}
                      <td className={`px-2 py-1.5 text-center font-mono font-bold text-xs ${mode === 'def' ? 'text-red-400' : 'text-green-400'}`}>{weak || ''}</td>
                      <td className={`px-2 py-1.5 text-center font-mono font-bold text-xs ${mode === 'def' ? 'text-green-400' : 'text-red-400'}`}>{resist || ''}</td>
                      <td className="px-2 py-1.5 text-center font-mono font-bold text-xs text-sky-300">{immune || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
