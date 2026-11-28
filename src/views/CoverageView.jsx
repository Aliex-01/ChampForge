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

// Defensiva (Heatmap): débil = rojo, resiste = verde, inmune = celeste.
function effClassDef(m) {
  if (m === 0) return 'bg-sky-500/25 text-sky-300 border border-sky-400/40';
  if (m > 1) return m >= 4 ? 'bg-red-600/55 text-red-100 border border-red-400/50' : 'bg-red-500/25 text-red-200';
  if (m < 1) return m <= 0.25 ? 'bg-emerald-600/45 text-emerald-100 border border-emerald-400/40' : 'bg-emerald-500/22 text-emerald-300';
  return 'bg-white/[0.03] text-slate-600';
}

// Ofensiva (Heatmap): supereficaz = verde, poco eficaz = rojo, inmune = celeste.
function effClassOff(m) {
  if (m === 0) return 'bg-sky-500/25 text-sky-300 border border-sky-400/40';
  if (m > 1) return m >= 4 ? 'bg-emerald-600/45 text-emerald-100 border border-emerald-400/40' : 'bg-emerald-500/22 text-emerald-300';
  if (m < 1) return 'bg-red-500/25 text-red-200';
  return 'bg-white/[0.03] text-slate-600';
}

export function CoverageView({ data }) {
  const { activeTeam } = useTeam();
  const { t, lang } = useLang();
  const [mode, setMode] = useState('def');
  const [activeType, setActiveType] = useState(null);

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
      <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          {t('Cobertura de Tipos')}
          <InfoTooltip side="bottom" label={t('Más información')}>
            {lang === 'en'
              ? 'Type coverage of your team: defensively, which types you are weak to; offensively, which types you hit super-effectively. Switch between both views below.'
              : 'Cobertura de tipos de tu equipo: en defensa, a qué tipos eres débil; en ataque, a qué tipos golpeas supereficaz. Cambia entre ambas vistas abajo.'}
          </InfoTooltip>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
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
      </div>

      {team.length === 0 ? (
        <div className="panel p-6 text-gray-400 text-center">{t('Añade Pokémon a tu equipo para ver la cobertura.')}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              {legend.map(({ v, t: label }) => (
                <div key={v} className="flex items-center gap-1.5">
                  <div className={`w-7 rounded font-mono text-center py-0.5 ${effClass(v)}`}>{effLabel(v)}</div>
                  <span>{t(label)}</span>
                </div>
              ))}
            </div>
            <span className="text-[11px] text-slate-500">{t('Haz clic en cualquier fila para resaltar ese tipo')}</span>
          </div>

          <div className="panel p-2 overflow-x-auto">
            <table className="w-full table-fixed text-sm border-separate border-spacing-y-1">
              <thead>
                <tr>
                  <th className="px-3 py-2 text-left text-xs uppercase tracking-wider text-slate-400 sticky left-0 bg-poke-panel z-10 w-24">{t('Tipo')}</th>
                  {team.map((m) => (
                    <th key={m.speciesId} className="px-1 py-2 align-bottom">
                      <div className="flex flex-col items-center gap-1">
                        <div className="relative flex items-center justify-center">
                          {m.types[0] && <div className={`absolute inset-0.5 rounded-full blur-sm pointer-events-none type-glow-${m.types[0].toLowerCase()}`} />}
                          <PokemonSprite speciesId={m.speciesId} className="relative w-9 h-9 object-contain drop-shadow" />
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium text-center leading-tight break-words">{m.name}</span>
                      </div>
                    </th>
                  ))}
                  <th className="px-1 py-2 text-center text-[11px] uppercase tracking-wider text-slate-400 w-12">{mode === 'def' ? t('Déb') : t('SE')}</th>
                  <th className="px-1 py-2 text-center text-[11px] uppercase tracking-wider text-slate-400 w-12">{mode === 'def' ? t('Res') : t('PE')}</th>
                  <th className="px-1 py-2 text-center text-[11px] uppercase tracking-wider text-slate-400 w-12">{t('Inm')}</th>
                </tr>
              </thead>
              <tbody>
                {TYPE_NAMES.map((type, ti) => {
                  const vals = team.map((m) => cellValue(type, m));
                  const weak = vals.filter((v) => v > 1).length;
                  const resist = vals.filter((v) => v < 1 && v > 0).length;
                  const immune = vals.filter((v) => v === 0).length;
                  const dimmed = activeType !== null && activeType !== type;
                  const selectedRow = activeType === type;
                  return (
                    <tr
                      key={type}
                      onClick={() => setActiveType((cur) => (cur === type ? null : type))}
                      className={`cursor-pointer group transition-opacity duration-150 animate-fade-in-up ${dimmed ? 'opacity-25 hover:opacity-60' : ''} ${selectedRow ? 'bg-poke-pink/[0.08]' : 'hover:bg-white/[0.03]'}`}
                      style={{ animationDelay: `${ti * 15}ms` }}
                    >
                      <td className="px-3 py-1 sticky left-0 bg-poke-panel z-10 rounded-l-lg">
                        <span className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-semibold`}>{type}</span>
                      </td>
                      {vals.map((v, i) => (
                        <td key={i} className="px-1 py-0.5 text-center">
                          <div className={`w-full max-w-[52px] h-7 mx-auto rounded-md font-mono text-xs font-bold flex items-center justify-center transition-colors duration-200 ${effClass(v)}`}>{effLabel(v)}</div>
                        </td>
                      ))}
                      <td className={`px-2 py-1 text-center font-mono font-bold text-xs ${mode === 'def' ? 'text-red-400' : 'text-emerald-400'}`}>{weak || ''}</td>
                      <td className={`px-2 py-1 text-center font-mono font-bold text-xs ${mode === 'def' ? 'text-emerald-400' : 'text-red-400'}`}>{resist || ''}</td>
                      <td className="px-2 py-1 text-center font-mono font-bold text-xs text-sky-300 rounded-r-lg">{immune || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 3 Tarjetas de resumen (KPIs de Cobertura) debajo de la tabla */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
            <div className="rounded-xl p-3.5 border border-red-500/35 bg-red-950/20">
              <div className="text-[11px] uppercase tracking-wider font-bold text-red-300">{t('Debilidades críticas (3+)')}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {analysis.weakTypes.length === 0 ? (
                  <span className="text-xs font-semibold text-emerald-400">{t('Ninguna')}</span>
                ) : (
                  analysis.weakTypes.map(({ type, count }) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setActiveType((cur) => (cur === type ? null : type))}
                      className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-semibold cursor-pointer hover:brightness-110`}
                    >
                      {type} ×{count}
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl p-3.5 border border-amber-500/35 bg-amber-950/20">
              <div className="text-[11px] uppercase tracking-wider font-bold text-amber-300">{t('Sin resistencia (0 res/inm)')}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {analysis.noResistTypes.length === 0 ? (
                  <span className="text-xs font-semibold text-emerald-400">{t('Todos resistidos')}</span>
                ) : (
                  analysis.noResistTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setActiveType((cur) => (cur === type ? null : type))}
                      className={`type-${type.toLowerCase()} px-2 py-0.5 rounded text-xs font-semibold cursor-pointer hover:brightness-110`}
                    >
                      {type}
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className={`rounded-xl p-3.5 border ${analysis.offGaps.length === 0 ? 'border-emerald-500/35 bg-emerald-950/20' : 'border-amber-500/35 bg-amber-950/15'}`}>
              <div className={`text-[11px] uppercase tracking-wider font-bold ${analysis.offGaps.length === 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                {t('Cobertura ofensiva')}
              </div>
              <div className="mt-1.5 font-mono text-sm font-bold text-white">
                <span className={analysis.offGaps.length === 0 ? 'text-emerald-400' : 'text-amber-300'}>{18 - analysis.offGaps.length} / 18</span>{' '}
                <span className="font-sans text-xs font-normal text-slate-400">{t('tipos cubiertos')}</span>
              </div>
              {analysis.offGaps.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {analysis.offGaps.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => { setMode('off'); setActiveType((cur) => (cur === type ? null : type)); }}
                      className={`type-${type.toLowerCase()} px-1.5 py-0.5 rounded text-[10px] font-semibold opacity-90 cursor-pointer`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
