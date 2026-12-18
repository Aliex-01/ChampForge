import { useEffect, useMemo, useRef, useState } from 'react';
import { useTeam } from '../store/teamStore';
import { getSpecies, getSpeciesByName, localizeName } from '../lib/championsData';
import { getTypeEffectiveness, TYPE_NAMES } from '../lib/typeChart';
import { loadMetaBuilds } from '../lib/metaBuilds';
import { PokemonSprite } from '../components/PokemonSprite';
import { InfoTooltip } from '../components/InfoTooltip';
import { Icon } from '../components/Icons';
import { useLang } from '../lib/i18n';

// Habilidades que dan inmunidad / resistencia / debilidad extra (igual que en Cobertura).
const ABILITY_IMMUNE = {
  Levitate: 'Ground', 'Earth Eater': 'Ground', Eelevate: 'Ground',
  'Water Absorb': 'Water', 'Storm Drain': 'Water', 'Dry Skin': 'Water',
  'Volt Absorb': 'Electric', 'Lightning Rod': 'Electric', 'Motor Drive': 'Electric',
  'Flash Fire': 'Fire', 'Well-Baked Body': 'Fire', 'Sap Sipper': 'Grass',
};
const ABILITY_RESIST = {
  'Thick Fat': ['Fire', 'Ice'], Heatproof: ['Fire'], 'Water Bubble': ['Fire'], 'Purifying Salt': ['Ghost'],
};
function applyAbility(mult, attackType, ability) {
  if (!ability) return mult;
  if (ABILITY_IMMUNE[ability] === attackType) return 0;
  if (ABILITY_RESIST[ability]?.includes(attackType)) return mult * 0.5;
  if (ability === 'Fluffy' && attackType === 'Fire') return mult * 2;
  if (ability === 'Dry Skin' && attackType === 'Fire') return mult * 1.25;
  return mult;
}

// Efectividad ofensiva de un movimiento concreto (incluye -ate, Freeze-Dry, Flying Press y Thousand Arrows).
function moveEffOn(moveId, md, ability, defTypes, tc) {
  if (!md || md.category === 'Status') return 0;
  if (moveId === 'freezedry') {
    let mult = 1;
    for (const dt of defTypes) {
      mult *= dt === 'Water' ? 2 : getTypeEffectiveness('Ice', [dt], tc);
    }
    return mult;
  }
  if (moveId === 'flyingpress') {
    return getTypeEffectiveness('Fighting', defTypes, tc) * getTypeEffectiveness('Flying', defTypes, tc);
  }
  if (moveId === 'thousandarrows') {
    let mult = 1;
    for (const dt of defTypes) {
      mult *= dt === 'Flying' ? 1 : getTypeEffectiveness('Ground', [dt], tc);
    }
    return mult;
  }
  const realType = abilityMoveType(md.type, ability);
  return getTypeEffectiveness(realType, defTypes, tc);
}

// Conjuntos de movimientos por utilidad (ids de Showdown).
const SET = {
  tailwind: new Set(['tailwind']),
  trickRoom: new Set(['trickroom']),
  speedCtrl: new Set(['icywind', 'electroweb', 'thunderwave', 'glare', 'nuzzle', 'stickyweb', 'scaryface', 'bulldoze', 'rocktomb', 'cottonspore', 'stringshot', 'mudshot']),
  hazards: new Set(['stealthrock', 'spikes', 'toxicspikes', 'stickyweb', 'ceaselessedge', 'stoneaxe']),
  hazardRemoval: new Set(['rapidspin', 'defog', 'tidyup', 'mortalspin']),
  redirection: new Set(['followme', 'ragepowder']),
  fakeOut: new Set(['fakeout']),
  recovery: new Set(['recover', 'roost', 'synthesis', 'moonlight', 'morningsun', 'slackoff', 'softboiled', 'rest', 'wish', 'milkdrink', 'junglehealing', 'lifedew', 'strengthsap', 'shoreup']),
  priority: new Set(['fakeout', 'extremespeed', 'aquajet', 'bulletpunch', 'machpunch', 'iceshard', 'suckerpunch', 'shadowsneak', 'quickattack', 'vacuumwave', 'watershuriken', 'grassyglide', 'jetpunch', 'accelerock', 'feint', 'firstimpression']),
  screens: new Set(['reflect', 'lightscreen', 'auroraveil']),
  paralyze: new Set(['thunderwave', 'glare', 'nuzzle', 'stunspore']),
  burn: new Set(['willowisp']),
  sleep: new Set(['spore', 'sleeppowder', 'hypnosis', 'yawn', 'lovelykiss']),
  protect: new Set(['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark', 'maxguard', 'obstruct']),
  // Útiles en dobles:
  protectArea: new Set(['wideguard', 'quickguard', 'matblock']),
  allySupport: new Set(['helpinghand', 'decorate', 'coaching']),
  weatherMove: new Set(['sunnyday', 'raindance', 'sandstorm', 'snowscape', 'chillyreception']),
  terrainMove: new Set(['electricterrain', 'grassyterrain', 'psychicterrain', 'mistyterrain']),
  // Movimientos de mejora propia (setup) e intercambio (pivote).
  setup: new Set(['swordsdance', 'nastyplot', 'dragondance', 'calmmind', 'bulkup', 'quiverdance', 'shellsmash', 'irondefense', 'agility', 'rockpolish', 'workup', 'victorydance', 'tidyup', 'clangoroussoul', 'noretreat', 'filletaway', 'tailglow', 'geomancy', 'curse']),
  pivot: new Set(['uturn', 'voltswitch', 'flipturn', 'partingshot', 'teleport', 'chillyreception', 'batonpass']),
  // Ataques de área dañinos que golpean a ambos rivales (o a todos los adyacentes).
  spread: new Set([
    'heatwave', 'blizzard', 'muddywater', 'dazzlinggleam', 'hypervoice', 'eruption', 'waterspout',
    'rockslide', 'earthquake', 'surf', 'discharge', 'lavaplume', 'bulldoze', 'sludgewave', 'razorleaf',
    'snarl', 'strugglebug', 'makeitrain', 'paraboliccharge', 'breakingswipe', 'burningjealousy',
    'glaciate', 'dragonenergy', 'originpulse', 'precipiceblades', 'astralbarrage', 'glaciallance',
    'sandsearstorm', 'wildboltstorm', 'bleakwindstorm', 'springtidestorm', 'icywind', 'electroweb',
    'overdrive', 'fierywrath',
  ]),
};
const WEATHER_ABILITIES = new Set(['Drought', 'Drizzle', 'Sand Stream', 'Snow Warning', 'Orichalcum Pulse', 'Desolate Land', 'Primordial Sea']);
const TERRAIN_ABILITIES = new Set(['Electric Surge', 'Grassy Surge', 'Psychic Surge', 'Misty Surge', 'Hadron Engine', 'Seed Sower']);

// ---- Sinergias de clima/terreno ----
const WEATHER_BY_ABILITY = {
  Drought: 'sun', 'Orichalcum Pulse': 'sun', 'Desolate Land': 'sun',
  Drizzle: 'rain', 'Primordial Sea': 'rain',
  'Sand Stream': 'sand', 'Snow Warning': 'snow',
};
const WEATHER_BY_MOVE = {
  sunnyday: 'sun', raindance: 'rain', sandstorm: 'sand', snowscape: 'snow', chillyreception: 'snow',
};
const WEATHER_ABUSERS = {
  sun: ['Chlorophyll', 'Solar Power', 'Protosynthesis', 'Flower Gift', 'Leaf Guard'],
  rain: ['Swift Swim', 'Rain Dish', 'Dry Skin', 'Hydration'],
  sand: ['Sand Rush', 'Sand Force', 'Sand Veil'],
  snow: ['Slush Rush', 'Ice Body', 'Ice Face', 'Snow Cloak'],
};
const TERRAIN_BY_ABILITY = {
  'Electric Surge': 'electric', 'Hadron Engine': 'electric',
  'Grassy Surge': 'grassy', 'Seed Sower': 'grassy',
  'Psychic Surge': 'psychic', 'Misty Surge': 'misty',
};
const TERRAIN_BY_MOVE = {
  electricterrain: 'electric', grassyterrain: 'grassy', psychicterrain: 'psychic', mistyterrain: 'misty',
};
const WEATHER_LABEL = { sun: 'Sol', rain: 'Lluvia', sand: 'Arena', snow: 'Nieve' };

const ROLE_KIND_CLASS = {
  off: 'bg-red-500/20 text-red-200 border-red-500/40',
  def: 'bg-sky-500/20 text-sky-200 border-sky-500/40',
  spe: 'bg-amber-500/20 text-amber-100 border-amber-500/40',
  sup: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
};
const ROLE_KIND_LABEL = {
  off: 'Ofensiva', def: 'Defensa', spe: 'Velocidad', sup: 'Apoyo',
};

// Habilidades "-ate": cambian el tipo de los ataques (ofensiva). `from: '*'` => cualquier tipo.
const ABILITY_MOVE_TYPE = {
  Pixilate: { from: 'Normal', to: 'Fairy' },
  Refrigerate: { from: 'Normal', to: 'Ice' },
  Aerilate: { from: 'Normal', to: 'Flying' },
  Galvanize: { from: 'Normal', to: 'Electric' },
  Dragonize: { from: 'Normal', to: 'Dragon' }, // Feraligatr-Mega (Champions)
  Normalize: { from: '*', to: 'Normal' },
};
function abilityMoveType(moveType, ability) {
  const conv = ABILITY_MOVE_TYPE[ability];
  if (conv && (conv.from === '*' || conv.from === moveType)) return conv.to;
  return moveType;
}

/**
 * Anima un número desde el último valor mostrado hasta `target`.
 * Al cambiar de equipo cuenta desde el valor anterior, no desde 0.
 * Respeta prefers-reduced-motion.
 */
function useCountUp(target, duration = 700) {
  const [value, setValue] = useState(0);
  const prevRef = useRef(0);
  const rafRef = useRef(undefined);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = prevRef.current;
    if (reduce || from === target) { setValue(target); prevRef.current = target; return; }
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (target - from) * eased);
      setValue(v);
      prevRef.current = v; // guarda el último valor mostrado (robusto ante interrupciones)
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [target, duration]);

  return value;
}

function CountUp({ value, className }) {
  const v = useCountUp(value);
  return <span className={className}>{v}</span>;
}

function useAnimatedRadar(s0, s1, s2, s3, duration = 600) {
  const [vals, setVals] = useState([0, 0, 0, 0]);
  const curRef = useRef([0, 0, 0, 0]);
  const rafRef = useRef(undefined);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = curRef.current;
    const to = [s0, s1, s2, s3];
    if (reduce) {
      curRef.current = to;
      rafRef.current = requestAnimationFrame(() => setVals(to));
      return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
    }
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = [
        from[0] + (to[0] - from[0]) * eased,
        from[1] + (to[1] - from[1]) * eased,
        from[2] + (to[2] - from[2]) * eased,
        from[3] + (to[3] - from[3]) * eased,
      ];
      curRef.current = next;
      setVals(next);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [s0, s1, s2, s3, duration]);

  return vals;
}

function GlowSprite({ speciesId, types, size = 'w-9 h-9' }) {
  const primary = (types ?? getSpecies(speciesId)?.types)?.[0]?.toLowerCase();
  return (
    <div className="relative shrink-0 flex items-center justify-center">
      {primary && <div className={`poke-glow-boost absolute inset-0.5 rounded-full blur-sm pointer-events-none type-glow-${primary}`} />}
      <PokemonSprite speciesId={speciesId} className={`poke-sprite-hop relative ${size} object-contain drop-shadow`} />
    </div>
  );
}

export function TeamAnalysisView({ data }) {
  const { activeTeam } = useTeam();
  const { t } = useLang();
  const hasTeam = (activeTeam?.pokemon ?? []).some((p) => p.speciesId);

  if (!hasTeam) {
    return (
      <div className="page-enter">
        <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            {t('Análisis del Equipo')}
          </h2>
        </div>
        <div className="panel p-6 text-gray-400 text-center">{t('Añade Pokémon a tu equipo para ver el análisis.')}</div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="page-enter min-h-screen">
        <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            {t('Análisis del Equipo')}
          </h2>
        </div>
        <div className="space-y-4">
          {/* Skeleton: puntuación global + arquetipo */}
          <div className="panel p-4 sm:p-5 grid grid-cols-1 md:grid-cols-[auto_1fr_auto] gap-5 items-center">
            <div className="skeleton w-24 h-24 rounded-full mx-auto md:mx-0" />
            <div className="space-y-2.5">
              <div className="skeleton h-5 w-44" />
              <div className="skeleton h-3 w-full max-w-md" />
              <div className="flex gap-2"><div className="skeleton h-6 w-20 rounded-full" /><div className="skeleton h-6 w-24 rounded-full" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2 w-full md:w-44">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-12 rounded-lg" />)}
            </div>
          </div>
          {/* Skeleton: radar ancho completo */}
          <div className="panel p-5 flex flex-col items-center gap-3">
            <div className="skeleton h-4 w-44 self-start" />
            <div className="skeleton w-52 h-52 rounded-full" />
          </div>
          {/* Skeleton: Sinergias (izq) y Avisos (der) */}
          <div className="grid gap-4 lg:grid-cols-2 items-start">
            <div className="panel p-4 border-t-2 border-t-emerald-400/50 space-y-2.5">
              <div className="skeleton h-4 w-28" />
              <div className="skeleton h-10 w-full rounded-lg" />
              <div className="skeleton h-10 w-full rounded-lg" />
            </div>
            <div className="panel p-4 border-t-2 border-t-amber-400/50 space-y-2.5">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-10 w-full rounded-lg" />
              <div className="skeleton h-10 w-full rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  return <TeamAnalysisInner data={data} />;
}

function TeamAnalysisInner({ data }) {
  const { activeTeam } = useTeam();
  const { t, lang } = useLang();
  const tc = data.typeChart;
  const [meta, setMeta] = useState(null);
  // Tras el primer frame las barras pasan de 0 a su valor (crecen al entrar);
  // después, los cambios de equipo transicionan suavemente entre valores.
  const [barsReady, setBarsReady] = useState(false);
  // Tipo de ataque resaltado al pasar el ratón (resalta los Pokémon débiles).
  const [hoverType, setHoverType] = useState(null);

  useEffect(() => { loadMetaBuilds().then(setMeta); }, []);
  useEffect(() => {
    const id = requestAnimationFrame(() => setBarsReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const analysis = useMemo(() => {
    const mons = (activeTeam?.pokemon ?? [])
      .filter((p) => p.speciesId)
      .map((p) => {
        const sp = getSpecies(p.speciesId);
        const moveIds = p.moves.filter(Boolean);
        const moveTypes = [...new Set(moveIds
          .map((id) => data.moveData?.[id])
          .filter((md) => !!md && md.category !== 'Status')
          // Habilidades "-ate" (Pixilate, etc.): el ataque cuenta como su tipo real.
          .map((md) => abilityMoveType(md.type, p.ability)))];
        const hasPhysical = moveIds.some((id) => data.moveData?.[id]?.category === 'Physical' && (data.moveData?.[id]?.power ?? 0) > 0);
        const hasSpecial = moveIds.some((id) => data.moveData?.[id]?.category === 'Special' && (data.moveData?.[id]?.power ?? 0) > 0);
        const has = (s) => moveIds.some((id) => s.has(id));
        const bulk = sp.baseStats.hp + sp.baseStats.def + sp.baseStats.spd;
        return { p, sp, name: p.speciesName, moveIds, moveTypes, hasPhysical, hasSpecial, has, bulk, ability: p.ability };
      });

    // Efectividad de un tipo atacante sobre un Pokémon (con su habilidad).
    const effOn = (atkType, m) =>
      applyAbility(getTypeEffectiveness(atkType, m.sp.types, tc), atkType, m.ability);

    // Matriz defensiva: 18 tipos × cada Pokémon (multiplicador recibido).
    const matrix = TYPE_NAMES.map((type) => ({
      type,
      cells: mons.map((m) => effOn(type, m)),
    }));

    // Debilidades defensivas compartidas (incluye habilidades).
    const weakByType = matrix
      .map(({ type, cells }) => ({ type, count: cells.filter((c) => c > 1).length }))
      .filter((w) => w.count >= 2).sort((a, b) => b.count - a.count);

    // Tipos que NADIE del equipo resiste ni es inmune (agujeros defensivos).
    const unresisted = matrix
      .filter(({ cells }) => cells.length > 0 && !cells.some((c) => c < 1))
      .map(({ type }) => type);

    // Huecos ofensivos: tipos a los que nadie pega supereficaz (incluye Freeze-Dry, Flying Press, Thousand Arrows).
    const offGaps = TYPE_NAMES.filter((type) =>
      !mons.some((m) => m.moveIds.some((id) => moveEffOn(id, data.moveData?.[id], m.ability, [type], tc) > 1)));

    const withMove = (s) => mons.filter((m) => m.has(s));
    const tailwind = withMove(SET.tailwind);
    const trickRoom = withMove(SET.trickRoom);
    const speedCtrl = withMove(SET.speedCtrl);
    const redirection = withMove(SET.redirection);
    const fakeOut = withMove(SET.fakeOut);
    const recovery = withMove(SET.recovery);
    const priority = withMove(SET.priority);
    const screens = withMove(SET.screens);
    const protectArea = withMove(SET.protectArea);
    const allySupport = withMove(SET.allySupport);
    const protect = withMove(SET.protect);
    const weatherSetters = mons.filter((m) => m.has(SET.weatherMove) || WEATHER_ABILITIES.has(m.ability));
    const terrainSetters = mons.filter((m) => m.has(SET.terrainMove) || TERRAIN_ABILITIES.has(m.ability));
    const intimidate = mons.filter((m) => m.ability === 'Intimidate');
    const scarf = mons.filter((m) => m.p.item === 'Choice Scarf');

    // Roles por Pokémon: etiquetas categorizadas (ofensiva / defensa / velocidad
    // / apoyo) deducidas de stats base, inversión de EVs, objeto, habilidad y
    // movimientos. Mucho más informativo que un simple "Físico/Soporte".
    const roles = mons.map((m) => {
      const tags = [];
      const bs = m.sp.baseStats;
      const ev = m.p.evs;
      // Umbrales según el modo de EVs (Champions usa 0–32; tradicional 0–252).
      const champ = m.p.evMode === 'champions';
      const HI = champ ? 20 : 160;   // inversión fuerte
      const MED = champ ? 12 : 100;  // inversión relevante
      const LOWSPE = champ ? 4 : 20;  // velocidad casi sin tocar
      const DEFBUDGET = champ ? 28 : 200;

      // --- Identidad ofensiva ---
      const physInv = ev.atk >= MED, specInv = ev.spa >= MED;
      if ((m.hasPhysical && m.hasSpecial) || (physInv && specInv)) tags.push({ label: 'Mixto', kind: 'off' });
      else if (physInv || (m.hasPhysical && bs.atk >= bs.spa)) tags.push({ label: 'Físico', kind: 'off' });
      else if (specInv || (m.hasSpecial && bs.spa > bs.atk)) tags.push({ label: 'Especial', kind: 'off' });
      if (m.has(SET.setup)) tags.push({ label: 'Setup', kind: 'off' });
      // Prioridad real (no contar Fake Out, que ya tiene su etiqueta).
      if (m.moveIds.some((id) => SET.priority.has(id) && id !== 'fakeout')) tags.push({ label: 'Prioridad', kind: 'off' });
      // Ataques de área: golpean a ambos rivales (clave en dobles).
      if (m.has(SET.spread)) tags.push({ label: 'Área', kind: 'off' });

      // --- Velocidad ---
      if (m.p.item === 'Choice Scarf') tags.push({ label: 'Scarfer', kind: 'spe' });
      else if (ev.spe >= HI) tags.push({ label: 'Veloz', kind: 'spe' });
      else if (bs.spe <= 55 && ev.spe <= LOWSPE) tags.push({ label: 'Lento (TR)', kind: 'spe' });

      // --- Defensa ---
      if (ev.hp + ev.def + ev.spd >= DEFBUDGET) {
        const diff = ev.def - ev.spd;
        if (diff >= MED / 2) tags.push({ label: 'Muro Físico', kind: 'def' });
        else if (-diff >= MED / 2) tags.push({ label: 'Muro Especial', kind: 'def' });
        else tags.push({ label: 'Tanque', kind: 'def' });
      }
      if (m.has(SET.recovery)) tags.push({ label: 'Recuperación', kind: 'def' });

      // --- Funciones de apoyo concretas (sustituyen al genérico "Soporte") ---
      if (m.ability === 'Intimidate') tags.push({ label: 'Intimida', kind: 'sup' });
      if (m.has(SET.fakeOut)) tags.push({ label: 'Fake Out', kind: 'sup' });
      if (m.has(SET.redirection)) tags.push({ label: 'Redirección', kind: 'sup' });
      if (m.has(SET.protectArea)) tags.push({ label: 'Prot. Área', kind: 'sup' });
      if (m.has(SET.screens)) tags.push({ label: 'Pantallas', kind: 'sup' });
      if (m.has(SET.allySupport)) tags.push({ label: 'Apoyo Aliado', kind: 'sup' });
      if (m.has(SET.trickRoom)) tags.push({ label: 'Trick Room', kind: 'spe' });
      if (m.has(SET.tailwind)) tags.push({ label: 'Tailwind', kind: 'spe' });
      if (m.has(SET.speedCtrl)) tags.push({ label: 'Control Veloc.', kind: 'spe' });
      if (m.has(SET.weatherMove) || WEATHER_ABILITIES.has(m.ability)) tags.push({ label: 'Clima', kind: 'sup' });
      if (m.has(SET.terrainMove) || TERRAIN_ABILITIES.has(m.ability)) tags.push({ label: 'Terreno', kind: 'sup' });
      if (m.has(SET.hazards)) tags.push({ label: 'Trampas', kind: 'sup' });
      if (m.has(SET.hazardRemoval)) tags.push({ label: 'Antitrampas', kind: 'sup' });
      if (m.has(SET.paralyze) || m.has(SET.burn) || m.has(SET.sleep)) tags.push({ label: 'Estados', kind: 'sup' });
      if (m.has(SET.pivot)) tags.push({ label: 'Pivote', kind: 'sup' });

      return { name: m.name, speciesId: m.p.speciesId, tags };
    });

    // ---- Arquetipo del equipo (puntuación ponderada) ----
    // En vez de elegir por prioridad fija (Trick Room > Tailwind > …), puntuamos
    // cada plan según las señales reales del equipo y gana el de mayor peso. Así,
    // un equipo cuyo eje es Tailwind pero lleva Trick Room de apoyo se etiqueta
    // como Tailwind, dejando Trick Room como arquetipo secundario.
    const avgSpe = mons.length ? mons.reduce((s, m) => s + m.sp.baseStats.spe, 0) / mons.length : 0;
    const slowMons = mons.filter((m) => m.sp.baseStats.spe <= 60);
    const fastMons = mons.filter((m) => m.sp.baseStats.spe >= 80);

    // Climas/terrenos presentes y cuántos Pokémon los aprovechan (habilidad abusadora).
    const teamWeathers = new Set();
    for (const m of mons) {
      const w = WEATHER_BY_ABILITY[m.ability]; if (w) teamWeathers.add(w);
      for (const id of m.moveIds) if (WEATHER_BY_MOVE[id]) teamWeathers.add(WEATHER_BY_MOVE[id]);
    }
    const wtSetters = weatherSetters.length + terrainSetters.length;
    const wtAbusers = mons.filter((m) => [...teamWeathers].some((w) => WEATHER_ABUSERS[w]?.includes(m.ability))).length;

    // Puntuación de cada plan (0 = no aplica). Pesos calibrados a mano: el nº de
    // inductores pesa, y se premia/penaliza según el equipo encaje con el plan
    // (lentos para Trick Room, rápidos para Tailwind/Hiperofensivo, abusadores
    // para Clima/Terreno).
    const archScores = [];
    if (trickRoom.length)
      archScores.push({ key: 'Trick Room', icon: '',
        score: 12 * trickRoom.length + 5 * slowMons.length - 0.2 * Math.max(0, avgSpe - 60) });
    if (tailwind.length)
      archScores.push({ key: 'Tailwind', icon: '',
        score: 12 * tailwind.length + 4 * fastMons.length + 0.15 * Math.max(0, avgSpe - 70) });
    if (wtSetters)
      archScores.push({ key: 'Clima / Terreno', icon: '',
        score: 9 * wtSetters + 6 * wtAbusers });
    archScores.push({ key: 'Hiperofensivo', icon: '',
      score: (avgSpe >= 95 ? 10 : 0) + 4 * fastMons.length + 3 * scarf.length + 3 * priority.length - 5 * slowMons.length });
    archScores.push({ key: 'Equilibrado', icon: '', score: 9 });

    archScores.sort((a, b) => b.score - a.score);
    const archetype = { key: archScores[0].key, icon: archScores[0].icon };
    // Plan secundario: otro arquetipo de estrategia (no Equilibrado) con peso
    // relevante. Se muestra como "+ apoyo" junto al principal.
    const STRATEGY_KEYS = ['Trick Room', 'Tailwind', 'Clima / Terreno'];
    const second = archScores.slice(1).find((a) => STRATEGY_KEYS.includes(a.key) && a.score >= 12);
    const archetypeSecondary = second ? { key: second.key, icon: second.icon } : null;

    // ---- Sinergias y anti-sinergias de habilidad ----
    const synergies = [];
    const antiSynergies = [];
    // Climas activos en el equipo.
    const activeWeathers = new Set();
    for (const m of mons) {
      const w = WEATHER_BY_ABILITY[m.ability];
      if (w) activeWeathers.add(w);
      for (const id of m.moveIds) if (WEATHER_BY_MOVE[id]) activeWeathers.add(WEATHER_BY_MOVE[id]);
    }
    for (const w of activeWeathers) {
      const abusers = mons.filter((m) => WEATHER_ABUSERS[w]?.includes(m.ability));
      if (abusers.length) synergies.push(`${t(WEATHER_LABEL[w])} + ${abusers.map((a) => a.name).join(', ')} (${t('aprovecha el clima')})`);
    }
    if (activeWeathers.size >= 2) antiSynergies.push(`${t('Dos climas distintos se anulan entre sí:')} ${[...activeWeathers].map((w) => t(WEATHER_LABEL[w])).join(' / ')}`);
    // Terrenos (por habilidad, habilidad pre-mega o movimiento).
    const activeTerrains = new Set();
    const terrainSettersByType = { electric: [], grassy: [], psychic: [], misty: [] };
    for (const m of mons) {
      for (const ab of [m.ability, m.p.preMegaAbility].filter(Boolean)) {
        const tr = TERRAIN_BY_ABILITY[ab];
        if (tr) {
          activeTerrains.add(tr);
          const entry = `${m.name} · ${localizeName('abilities', ab, lang)}`;
          if (!terrainSettersByType[tr].includes(entry)) terrainSettersByType[tr].push(entry);
        }
      }
      for (const id of m.moveIds) {
        const tr = TERRAIN_BY_MOVE[id];
        if (tr) {
          activeTerrains.add(tr);
          const moveLabel = localizeName('moves', data.moveNames?.[id] ?? id, lang);
          const entry = `${m.name} · ${moveLabel}`;
          if (!terrainSettersByType[tr].includes(entry)) terrainSettersByType[tr].push(entry);
        }
      }
    }
    if (activeTerrains.has('psychic')) {
      synergies.push(`${t('Terreno Psíquico')} (${t('bloquea prioridad rival')})`);
      if (priority.length > 0) {
        antiSynergies.push(`${t('Terreno Psíquico bloquea tu propia prioridad contra objetivos en tierra:')} ${priority.map((m) => m.name).join(', ')}`);
      }
    }
    if (activeTerrains.has('electric')) {
      const quark = mons.filter((m) => m.ability === 'Quark Drive');
      if (quark.length) synergies.push(`${t('Terreno Eléctrico')} + ${quark.map((q) => q.name).join(', ')} (Quark Drive)`);
    }
    if (activeTerrains.has('grassy')) {
      const gliders = mons.filter((m) => m.moveIds.includes('grassyglide'));
      if (gliders.length) synergies.push(`${t('Terreno Hierba')} + Grassy Glide (${gliders.map((g) => g.name).join(', ')})`);
    }
    // Semillas de terreno ↔ habilidades/movimientos que activan su campo (+ Unburden si aplica).
    const SEED_BY_TERRAIN = {
      electric: 'Electric Seed', grassy: 'Grassy Seed', psychic: 'Psychic Seed', misty: 'Misty Seed',
    };
    const TERRAIN_LABEL = { electric: 'Terreno Eléctrico', grassy: 'Terreno Hierba', psychic: 'Terreno Psíquico', misty: 'Terreno Niebla' };
    for (const [tr, seed] of Object.entries(SEED_BY_TERRAIN)) {
      const holders = mons.filter((m) => m.p.item === seed);
      if (!holders.length) continue;
      const seedLabel = localizeName('items', seed, lang);
      const holdersText = holders
        .map((h) => (h.ability === 'Unburden' ? `${h.name} · ${localizeName('abilities', 'Unburden', lang)}` : h.name))
        .join(', ');
      if (activeTerrains.has(tr)) {
        const settersText = terrainSettersByType[tr].join(', ');
        synergies.push(`${t(TERRAIN_LABEL[tr])} (${settersText}) + ${seedLabel} (${holdersText})`);
      } else {
        antiSynergies.push(`${seedLabel} (${holders.map((h) => h.name).join(', ')}) ${t('sin')} ${t(TERRAIN_LABEL[tr])} ${t('en el equipo.')}`);
      }
    }
    // Ataques de área con aliado inmune (Disquake, Surf + Absorbe Agua, etc.).
    const eqUsers = mons.filter((m) => m.moveIds.includes('earthquake') || m.moveIds.includes('bulldoze'));
    if (eqUsers.length) {
      const groundImmune = mons.filter((m) => effOn('Ground', m) === 0 && !eqUsers.every((u) => u === m));
      if (groundImmune.length) {
        synergies.push(`Earthquake (${eqUsers.map((m) => m.name).join(', ')}) + ${t('inmune a Tierra')} (${groundImmune.map((m) => m.name).join(', ')})`);
      }
    }
    const disUsers = mons.filter((m) => m.moveIds.includes('discharge'));
    if (disUsers.length) {
      const elecImmune = mons.filter((m) => effOn('Electric', m) === 0 && !disUsers.every((u) => u === m));
      if (elecImmune.length) {
        synergies.push(`Discharge (${disUsers.map((m) => m.name).join(', ')}) + ${t('inmune a Eléctrico')} (${elecImmune.map((m) => m.name).join(', ')})`);
      }
    }
    const surfUsers = mons.filter((m) => m.moveIds.includes('surf'));
    if (surfUsers.length) {
      const waterImmune = mons.filter((m) => effOn('Water', m) === 0 && !surfUsers.every((u) => u === m));
      if (waterImmune.length) {
        synergies.push(`Surf (${surfUsers.map((m) => m.name).join(', ')}) + ${t('inmune a Agua')} (${waterImmune.map((m) => m.name).join(', ')})`);
      }
    }
    // Climas que debilitan ataques propios (Sol vs Agua / Lluvia vs Fuego).
    if (activeWeathers.has('sun')) {
      const waterAtks = mons.filter((m) => m.moveTypes.includes('Water'));
      if (waterAtks.length) antiSynergies.push(`${t('El Sol reduce ×0,5 tus ataques de Agua:')} ${waterAtks.map((m) => m.name).join(', ')}`);
    }
    if (activeWeathers.has('rain')) {
      const fireAtks = mons.filter((m) => m.moveTypes.includes('Fire'));
      if (fireAtks.length) antiSynergies.push(`${t('La Lluvia reduce ×0,5 tus ataques de Fuego:')} ${fireAtks.map((m) => m.name).join(', ')}`);
    }
    if (activeTerrains.size >= 2) antiSynergies.push(`${t('Dos terrenos distintos se anulan entre sí.')}`);
    if (intimidate.length >= 2) synergies.push(`${t('Intimidación')} ×${intimidate.length} (${t('presión sobre el ataque rival')})`);
    if (redirection.length >= 1 && mons.some((m) => m.bulk < 280)) synergies.push(`${t('Redirección')} ${t('protege a tus frágiles')}`);

    // ---- Avisos ----
    const warnings = [];
    if (mons.length > 0) {
      if (tailwind.length === 0 && trickRoom.length === 0 && speedCtrl.length === 0) warnings.push('Sin control de velocidad (Tailwind, Trick Room, baja-velocidades).');
      if (priority.length === 0) warnings.push('Sin movimientos de prioridad.');
      if (redirection.length === 0 && protectArea.length === 0) warnings.push('Sin redirección ni protección de área (Follow Me, Vasta Guardia…).');
      if (fakeOut.length === 0) warnings.push('Sin Fake Out (presión de retroceso en dobles).');
      for (const w of weakByType.filter((x) => x.count >= 3)) warnings.push(`Débil en común a ${w.type} (${w.count}).`);
      if (!mons.some((m) => m.hasPhysical)) warnings.push('Ningún atacante físico.');
      if (!mons.some((m) => m.hasSpecial)) warnings.push('Ningún atacante especial.');
      // Nuevos avisos (#7):
      if (protect.length === 0) warnings.push('Nadie lleva Protección: casi todos los equipos VGC la usan.');
      if (slowMons.length >= 4 && trickRoom.length === 0) warnings.push('Muchos Pokémon lentos y sin Trick Room.');
      const itemCounts = new Map();
      for (const m of mons) if (m.p.item) itemCounts.set(m.p.item, (itemCounts.get(m.p.item) ?? 0) + 1);
      for (const [item, c] of itemCounts) if (c >= 2) warnings.push(`Objeto repetido: ${item} ×${c}.`);
    }

    // ---- Puntuación del equipo (0-100) ----
    const speedScore = Math.min(25,
      ((tailwind.length || trickRoom.length || speedCtrl.length) ? 13 : 0) +
      (priority.length ? 7 : 0) +
      ((tailwind.length + trickRoom.length + speedCtrl.length) >= 2 ? 5 : 0));
    const offenseScore = Math.round(25 * (1 - offGaps.length / TYPE_NAMES.length));
    const weak2 = weakByType.length;
    const weak3 = weakByType.filter((x) => x.count >= 3).length;
    const defenseScore = Math.max(0, 25 - weak3 * 5 - weak2 * 2 - (unresisted.length > 6 ? 3 : 0));
    const utilityScore = Math.min(25,
      (fakeOut.length ? 5 : 0) + ((redirection.length || protectArea.length) ? 6 : 0) +
      (recovery.length ? 4 : 0) + (allySupport.length ? 3 : 0) +
      (intimidate.length ? 3 : 0) + (screens.length ? 4 : 0));
    const scores = { speed: speedScore, offense: offenseScore, defense: defenseScore, utility: utilityScore };
    const total = speedScore + offenseScore + defenseScore + utilityScore;

    const physOnly = mons.filter((m) => m.hasPhysical && !m.hasSpecial).length;
    const specOnly = mons.filter((m) => m.hasSpecial && !m.hasPhysical).length;
    const mixedCount = mons.filter((m) => m.hasPhysical && m.hasSpecial).length;
    const attackBalance = { physOnly, specOnly, mixedCount };

    return { mons, weakByType, unresisted, offGaps, tailwind, trickRoom, speedCtrl, redirection, fakeOut, recovery, priority, protectArea, allySupport, protect, weatherSetters, terrainSetters, intimidate, scarf, roles, warnings, archetype, archetypeSecondary, synergies, antiSynergies, scores, total, avgSpe, attackBalance };
  }, [activeTeam, data, tc, t, lang]);

  // ---- Amenazas del meta (#1) ----
  const radarVals = useAnimatedRadar(
    analysis.scores.speed / 25,
    analysis.scores.offense / 25,
    analysis.scores.defense / 25,
    analysis.scores.utility / 25,
  );

  const threats = useMemo(() => {
    if (!meta || analysis.mons.length === 0) return [];
    const mons = analysis.mons;
    const top = Object.entries(meta.pokemon)
      .sort((a, b) => b[1].usage - a[1].usage)
      .slice(0, 30);
    const out = [];
    for (const [id, build] of top) {
      const sp = getSpecies(id) ?? getSpeciesByName(build.name);
      if (!sp) continue;
      const ttypes = sp.types;
      // ¿Alguien lo golpea supereficaz?
      const weHit = mons.some((m) => m.moveIds.some((mid) => moveEffOn(mid, data.moveData?.[mid], m.ability, ttypes, tc) > 1));
      // ¿Alguien resiste todos sus STAB?
      const weWall = mons.some((m) => ttypes.every((at) => applyAbility(getTypeEffectiveness(at, m.sp.types, tc), at, m.ability) <= 0.5));
      if (!weHit && !weWall) out.push({ id: sp.id, name: sp.name, usage: build.usage, types: ttypes });
    }
    return out.slice(0, 12);
  }, [meta, analysis.mons, data, tc]);

  if (analysis.mons.length === 0) {
    return (
      <div className="page-enter">
        <div className="mb-4">
          <h2 className="text-2xl font-bold flex items-center gap-2">
            {t('Análisis del Equipo')}
          </h2>
        </div>
        <div className="panel p-6 text-gray-400 text-center">{t('Añade Pokémon a tu equipo para ver el análisis.')}</div>
      </div>
    );
  }

  const scoreColor = (v, max) => {
    const r = v / max;
    if (r >= 0.75) return 'bg-green-500';
    if (r >= 0.45) return 'bg-yellow-500';
    return 'bg-red-500';
  };
  const SCORE_LABELS = { speed: 'Velocidad', offense: 'Cobertura ofensiva', defense: 'Solidez defensiva', utility: 'Utilidad' };

  // Multiplicador del tipo atacante sobre un Pokémon (con su habilidad).
  const effOn = (type, m) =>
    applyAbility(getTypeEffectiveness(type, m.sp.types, tc), type, m.ability);

  const ringR = 38;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (ringC * (barsReady ? analysis.total : 0)) / 100;
  const ringStroke = analysis.total >= 75 ? '#22c55e' : analysis.total >= 50 ? '#f59e0b' : '#ef4444';
  const avgBaseSpe = analysis.mons.length
    ? Math.round(analysis.mons.reduce((s, m) => s + m.sp.baseStats.spe, 0) / analysis.mons.length)
    : 0;
  const radarCx = 115;
  const radarCy = 96;
  const radarRad = 66;
  const radarPts = [
    [radarCx, radarCy - radarRad * radarVals[0]],
    [radarCx + radarRad * radarVals[1], radarCy],
    [radarCx, radarCy + radarRad * radarVals[2]],
    [radarCx - radarRad * radarVals[3], radarCy],
  ].map((p) => p.join(',')).join(' ');

  return (
    <div className="page-enter">
      {/* Cabecera uniforme de página */}
      <div className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          {t('Análisis del Equipo')}
        </h2>
      </div>

      {/* Hero Banner: Anillo de puntuación + Arquetipo + Tira de sprites del equipo */}
      <div className="panel p-4 sm:p-5 mb-4 grid grid-cols-1 md:grid-cols-[auto_1fr_auto] gap-5 items-center">
        <div className="relative w-[92px] h-[92px] mx-auto md:mx-0 shrink-0">
          <svg viewBox="0 0 92 92" className="w-[92px] h-[92px] -rotate-90">
            <circle cx="46" cy="46" r={ringR} fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="8" />
            <circle
              cx="46"
              cy="46"
              r={ringR}
              fill="none"
              stroke={ringStroke}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ringC}
              strokeDashoffset={ringOffset}
              style={{ transition: 'stroke-dashoffset 0.7s ease-out' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={`font-mono text-2xl font-extrabold leading-none ${analysis.total >= 75 ? 'text-green-400' : analysis.total >= 50 ? 'text-amber-300' : 'text-red-400'}`}>
              <CountUp value={analysis.total} />
            </span>
            <span className="text-[10px] text-slate-400 font-mono">/100</span>
          </div>
        </div>

        <div className="text-center md:text-left min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold flex items-center justify-center md:justify-start gap-1.5">
            {t('Arquetipo detectado')}
          </div>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mt-1">
            <div className="text-2xl font-bold text-white leading-tight">{t(analysis.archetype.key)}</div>
            {analysis.archetypeSecondary && (
              <span
                key={analysis.archetypeSecondary.key}
                className="pop-in inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full bg-poke-pink/15 text-xs font-semibold border border-poke-pink/35 text-poke-pink"
                title={t('Plan secundario del equipo')}
              >
                <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-poke-pink/25 text-white leading-none">
                  {t('apoyo')}
                </span>
                {t(analysis.archetypeSecondary.key)}
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400 mt-1.5 flex flex-wrap items-center justify-center md:justify-start gap-x-2.5 gap-y-1">
            <span>{t('Vel. base media')} <strong className="font-mono text-white">{avgBaseSpe}</strong></span>
            <span>·</span>
            <span>{t('Protección')} <strong className={`font-mono ${analysis.protect.length >= 3 ? 'text-green-400' : 'text-amber-300'}`}>{analysis.protect.length}/{analysis.mons.length}</strong></span>
            <span>·</span>
            <span>{t('Fís.')}/{t('Esp.')} <strong className="font-mono text-white">{analysis.attackBalance.physOnly} / {analysis.attackBalance.specOnly}</strong></span>
          </div>
        </div>

        <div className="flex flex-wrap justify-center md:justify-end gap-2">
          {analysis.mons.map((m, i) => {
            const primary = m.sp.types?.[0]?.toLowerCase();
            return (
              <div
                key={i}
                title={m.name}
                className="relative w-12 h-12 sm:w-[54px] sm:h-[54px] rounded-xl bg-poke-dark/65 border border-white/[0.08] flex items-center justify-center"
              >
                {primary && <div className={`absolute inset-1.5 rounded-full blur-md pointer-events-none type-glow-${primary}`} />}
                <PokemonSprite speciesId={m.p.speciesId} className="relative w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow" />
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* ── Resumen: Radar SVG + Puntuación por categoría ── */}
        <div className="panel p-4 lg:col-span-2 animate-fade-in-up">
          <h3 className="font-semibold mb-2 inline-flex items-center gap-1.5"><Icon name="barChart" className="w-4 h-4 text-poke-pink" />{t('Perfil del equipo (Radar)')}
            <InfoTooltip label={t('Más información')} side="bottom">
              {lang === 'en'
                ? 'Category score: your team rated out of 25 in each of Speed (speed control + priority), Offensive coverage (types you hit super-effectively), Defensive solidity (shared weaknesses and unresisted types) and Utility (Fake Out, redirection, recovery, screens…). They add up to the /100 total.'
                : 'Puntuación por categoría: tu equipo valorado sobre 25 en Velocidad (control de velocidad + prioridad), Cobertura ofensiva (tipos que golpeas supereficaz), Solidez defensiva (debilidades compartidas y tipos sin resistir) y Utilidad (Fake Out, redirección, recuperación, pantallas…). Suman el total /100.'}
            </InfoTooltip>
          </h3>
          <div className="grid sm:grid-cols-[auto_1fr] gap-4 items-center">
            <svg viewBox="0 0 230 192" className="w-full max-w-[230px] mx-auto">
              {[0.33, 0.66, 1].map((f) => (
                <polygon
                  key={f}
                  points={`${radarCx},${radarCy - radarRad * f} ${radarCx + radarRad * f},${radarCy} ${radarCx},${radarCy + radarRad * f} ${radarCx - radarRad * f},${radarCy}`}
                  fill="none"
                  stroke="rgba(148,163,184,0.20)"
                  strokeWidth="1"
                />
              ))}
              <line x1={radarCx} y1={radarCy - radarRad} x2={radarCx} y2={radarCy + radarRad} stroke="rgba(148,163,184,0.18)" />
              <line x1={radarCx - radarRad} y1={radarCy} x2={radarCx + radarRad} y2={radarCy} stroke="rgba(148,163,184,0.18)" />
              <polygon
                points={radarPts}
                fill="rgba(244,63,94,0.26)"
                stroke="#f43f5e"
                strokeWidth="2"
              />
              <text x={radarCx} y="16" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontWeight="600">{t('Velocidad')} {analysis.scores.speed}</text>
              <text x="224" y={radarCy + 3} textAnchor="end" fill="#cbd5e1" fontSize="10" fontWeight="600">{t('Ofensiva')} {analysis.scores.offense}</text>
              <text x={radarCx} y="183" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontWeight="600">{t('Defensa')} {analysis.scores.defense}</text>
              <text x="6" y={radarCy + 3} textAnchor="start" fill="#cbd5e1" fontSize="10" fontWeight="600">{t('Utilidad')} {analysis.scores.utility}</text>
            </svg>

            <div className="space-y-2.5">
              {(['speed', 'offense', 'defense', 'utility']).map((k, idx) => (
                <div key={k}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300">{t(SCORE_LABELS[k])}</span>
                    <span className="font-mono text-slate-400"><CountUp value={analysis.scores[k]} />/25</span>
                  </div>
                  <div className="h-2 rounded-full bg-black/45 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width,background-color] duration-500 ease-out ${scoreColor(analysis.scores[k], 25)}`}
                      style={{
                        width: `${barsReady ? (analysis.scores[k] / 25) * 100 : 0}%`,
                        transitionDelay: barsReady ? `${idx * 80}ms` : '0ms',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sinergias */}
        <div className="panel p-4 animate-fade-in-up space-y-3" style={{ animationDelay: '40ms' }}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-emerald-400 inline-flex items-center gap-1.5">
              <Icon name="sparkles" className="w-4 h-4" />
              {t('Sinergias')}
            </h3>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {analysis.synergies.length}
            </span>
          </div>

          {analysis.synergies.length === 0 ? (
            <p className="text-sm text-gray-400">{t('No se detectan sinergias específicas todavía.')}</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {analysis.synergies.map((s, i) => (
                <li key={`s${i}`} className="flex items-start gap-2 text-emerald-300 bg-emerald-500/[0.07] border border-emerald-500/20 rounded-lg px-2.5 py-1.5 animate-fade-in-up" style={{ animationDelay: `${i * 40}ms` }}>
                  <span className="text-emerald-400 font-bold shrink-0">✓</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Avisos y anti-sinergias */}
        <div className="panel p-4 animate-fade-in-up space-y-3" style={{ animationDelay: '60ms' }}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-amber-400 inline-flex items-center gap-1.5">
              <Icon name="alert" className="w-4 h-4" />
              {t('Avisos')}
            </h3>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {analysis.warnings.length + analysis.antiSynergies.length}
            </span>
          </div>

          {analysis.warnings.length === 0 && analysis.antiSynergies.length === 0 ? (
            <p className="text-sm text-emerald-400">{t('Sin huecos evidentes. ¡Buen equipo!')}</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {analysis.warnings.map((w, i) => (
                <li key={`w${i}`} className="flex items-start gap-2 text-amber-300 bg-amber-500/[0.07] border border-amber-500/20 rounded-lg px-2.5 py-1.5 animate-fade-in-up" style={{ animationDelay: `${i * 40}ms` }}>
                  <Icon name="alert" className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <span>{t(w)}</span>
                </li>
              ))}
              {analysis.antiSynergies.map((s, i) => (
                <li key={`a${i}`} className="flex items-start gap-2 text-amber-300 bg-amber-500/[0.07] border border-amber-500/20 rounded-lg px-2.5 py-1.5 animate-fade-in-up" style={{ animationDelay: `${(analysis.warnings.length + i) * 40}ms` }}>
                  <Icon name="alert" className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* ── Composición del equipo ── */}
        {/* Roles (Tarjetas 3×2) */}
        <div className="panel p-4 lg:col-span-2 animate-fade-in-up" style={{ animationDelay: '80ms' }}>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h3 className="font-semibold inline-flex items-center gap-1.5"><Icon name="grid" className="w-4 h-4 text-poke-pink" />{t('Roles')}</h3>
            <div className="flex flex-wrap gap-2.5">
              {(Object.keys(ROLE_KIND_LABEL)).map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5 text-[11px] text-gray-400">
                  <span className={`w-2.5 h-2.5 rounded-sm border ${ROLE_KIND_CLASS[k]}`} />
                  {t(ROLE_KIND_LABEL[k])}
                </span>
              ))}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {analysis.roles.map((r, i) => {
              const mon = analysis.mons[i];
              const mult = hoverType ? effOn(hoverType, mon) : 1;
              const hl = hoverType
                ? (mult > 1 ? 'border-red-400/70 bg-red-950/25' : 'opacity-30 border-white/10 bg-poke-dark/55')
                : 'border-white/10 bg-poke-dark/55';
              return (
                <div
                  key={i}
                  className={`poke-hover-card card-lift rounded-xl border p-3 animate-fade-in-up ${hl}`}
                  style={{ animationDelay: `${i * 40}ms` }}
                >
                  <div className="flex items-center gap-2.5 pb-2.5 mb-2.5 border-b border-white/[0.06]">
                    <GlowSprite speciesId={r.speciesId} types={mon.sp.types} size="w-9 h-9" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-white truncate">{r.name}</div>
                      {mon.p.item && <div className="text-[11px] text-gray-400 truncate">{mon.p.item}</div>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {mon.sp.types.map((tp) => (
                        <span key={tp} className={`type-${tp.toLowerCase()} text-[10px] font-bold px-1.5 py-0.5 rounded`}>
                          {tp}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {r.tags.length === 0 ? (
                      <span className="text-xs text-gray-500">—</span>
                    ) : (
                      r.tags.map((tag) => (
                        <span key={tag.label} className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${ROLE_KIND_CLASS[tag.kind]}`}>
                          {t(tag.label)}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Análisis de tipos y utilidad ── */}
        {/* Cobertura resumida (3 sub-tarjetas con severidad y contador) */}
        <div className="panel p-4 lg:col-span-2 animate-fade-in-up" style={{ animationDelay: '120ms' }}>
          <h3 className="font-semibold mb-3 inline-flex items-center gap-1.5"><Icon name="shield" className="w-4 h-4 text-poke-pink" />{t('Cobertura de Tipos')}</h3>
          {(() => {
            const hasCritWeak = analysis.weakByType.some((w) => w.count >= 3);
            const weakTone = analysis.weakByType.length === 0 ? 'ok' : hasCritWeak ? 'bad' : 'warn';
            const unresTone = analysis.unresisted.length === 0 ? 'ok' : analysis.unresisted.length >= 4 ? 'bad' : 'warn';
            const offTone = analysis.offGaps.length === 0 ? 'ok' : analysis.offGaps.length >= 3 ? 'bad' : 'warn';
            const toneBorder = { ok: 'border-t-emerald-500', warn: 'border-t-amber-500', bad: 'border-t-red-500' };
            const toneText = { ok: 'text-emerald-400', warn: 'text-amber-400', bad: 'text-red-400' };
            const hoverWeakMons = hoverType ? analysis.mons.filter((m) => effOn(hoverType, m) > 1) : [];
            return (
              <>
                <div className="grid sm:grid-cols-3 gap-3 text-sm">
                  <div className={`rounded-xl bg-poke-dark/55 border border-white/10 border-t-2 ${toneBorder[weakTone]} p-3.5`}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">{t('Debilidades compartidas (2+)')}</span>
                      <span className={`text-xl font-extrabold tabular-nums ${toneText[weakTone]}`}>{analysis.weakByType.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.weakByType.length === 0 ? (
                        <span className="text-emerald-400 text-xs font-medium">{t('Ninguna')}</span>
                      ) : (
                        analysis.weakByType.map(({ type, count }, i) => (
                          <span
                            key={type}
                            onMouseEnter={() => setHoverType(type)}
                            onMouseLeave={() => setHoverType(null)}
                            className={`pop-in cursor-help inline-flex items-center gap-1 type-${type.toLowerCase()} px-2 py-0.5 rounded-md text-xs font-bold border border-white/15 ${count >= 3 ? 'ring-2 ring-red-400' : ''}`}
                            style={{ animationDelay: `${i * 35}ms` }}
                          >
                            {type}
                            <span className="bg-black/35 px-1 rounded text-[10px] tabular-nums">×{count}</span>
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className={`rounded-xl bg-poke-dark/55 border border-white/10 border-t-2 ${toneBorder[unresTone]} p-3.5`}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">{t('Tipos que nadie resiste')}</span>
                      <span className={`text-xl font-extrabold tabular-nums ${toneText[unresTone]}`}>{analysis.unresisted.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.unresisted.length === 0 ? (
                        <span className="text-emerald-400 text-xs font-medium">{t('Ninguno')}</span>
                      ) : (
                        analysis.unresisted.map((type, i) => (
                          <span
                            key={type}
                            onMouseEnter={() => setHoverType(type)}
                            onMouseLeave={() => setHoverType(null)}
                            className={`pop-in cursor-help type-${type.toLowerCase()} px-2 py-0.5 rounded-md text-xs font-bold border border-white/15 opacity-90`}
                            style={{ animationDelay: `${i * 35}ms` }}
                          >
                            {type}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className={`rounded-xl bg-poke-dark/55 border border-white/10 border-t-2 ${toneBorder[offTone]} p-3.5`}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">{t('Huecos ofensivos')}</span>
                      <span className={`text-xl font-extrabold tabular-nums ${toneText[offTone]}`}>{analysis.offGaps.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.offGaps.length === 0 ? (
                        <span className="text-emerald-400 text-xs font-medium">{t('Ninguno')}</span>
                      ) : (
                        analysis.offGaps.map((type, i) => (
                          <span
                            key={type}
                            className={`pop-in type-${type.toLowerCase()} px-2 py-0.5 rounded-md text-xs font-bold border border-white/15 opacity-90`}
                            style={{ animationDelay: `${i * 35}ms` }}
                          >
                            {type}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-gray-400 mt-2.5 min-h-[18px]">
                  {hoverType ? (
                    <>
                      {t('Débiles a')} <strong className="text-white">{hoverType}</strong>:{' '}
                      {hoverWeakMons.length > 0 ? hoverWeakMons.map((m) => m.name).join(', ') : t('Ninguno')}
                    </>
                  ) : (
                    t('Pasa el ratón por un tipo de Debilidades o Sin Resistir para resaltar qué Pokémon se ven afectados.')
                  )}
                </p>
              </>
            );
          })()}
        </div>

        {/* Utilidad y Control (fichas de herramientas) */}
        <div className="panel p-4 lg:col-span-2 animate-fade-in-up" style={{ animationDelay: '160ms' }}>
          {(() => {
            const tools = [
              { label: t('Fake Out'), mons: analysis.fakeOut },
              { label: t('Intimidación'), mons: analysis.intimidate },
              { label: t('Redirección'), mons: analysis.redirection },
              { label: t('Protección de Área'), mons: analysis.protectArea },
              { label: t('Apoyo a Aliado'), mons: analysis.allySupport },
              { label: t('Tailwind'), mons: analysis.tailwind },
              { label: t('Trick Room'), mons: analysis.trickRoom },
              { label: t('Ralentizar'), mons: analysis.speedCtrl },
              { label: t('Clima'), mons: analysis.weatherSetters },
              { label: t('Terreno'), mons: analysis.terrainSetters },
            ];
            const coveredTools = tools.filter((tl) => tl.mons.length > 0).length;
            const { physOnly, specOnly, mixedCount } = analysis.attackBalance;
            const totalAtk = physOnly + specOnly + mixedCount;
            const physPct = totalAtk ? (physOnly / totalAtk) * 100 : 0;
            const mixedPct = totalAtk ? (mixedCount / totalAtk) * 100 : 0;
            const specPct = totalAtk ? (specOnly / totalAtk) * 100 : 0;
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="font-semibold inline-flex items-center gap-1.5"><Icon name="sliders" className="w-4 h-4 text-poke-pink" />{t('Utilidad y Control')}</h3>
                  <span className="text-xs text-gray-400 font-semibold tabular-nums">
                    <strong className="text-emerald-400">{coveredTools}</strong> / {tools.length} {t('herramientas cubiertas')}
                  </span>
                </div>

                {/* Balance Físico / Especial + Protección */}
                <div className="grid sm:grid-cols-2 gap-3 mb-3.5">
                  <div className="bg-poke-dark/55 rounded-xl px-3.5 py-2.5 border border-white/10">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="text-[11px] text-gray-400 uppercase font-bold tracking-wider">{t('Balance Físico / Especial')}</span>
                      <span className="font-mono text-[11px] text-gray-300">
                        <span className="text-orange-300">{physOnly} {t('Fís.')}</span>
                        {mixedCount > 0 && <> · <span className="text-purple-300">{mixedCount} {t('Mix.')}</span></>}
                        {' · '}
                        <span className="text-sky-300">{specOnly} {t('Esp.')}</span>
                      </span>
                    </div>
                    <div className="flex h-2 rounded-full overflow-hidden bg-black/40">
                      <div className="bg-orange-500/85 transition-[width] duration-300" style={{ width: `${physPct}%` }} />
                      <div className="bg-purple-500/85 transition-[width] duration-300" style={{ width: `${mixedPct}%` }} />
                      <div className="bg-sky-500/85 transition-[width] duration-300" style={{ width: `${specPct}%` }} />
                    </div>
                  </div>

                  <div className="bg-poke-dark/55 rounded-xl px-3.5 py-2.5 border border-white/10 flex items-center justify-between gap-2">
                    <div className="shrink-0">
                      <div className="text-[11px] text-gray-400 uppercase font-bold tracking-wider">{t('Protección')}</div>
                      <div className={`font-mono text-base font-extrabold ${analysis.protect.length >= 3 ? 'text-emerald-400' : analysis.protect.length >= 1 ? 'text-amber-300' : 'text-red-400'}`}>
                        {analysis.protect.length} / {analysis.mons.length}
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {analysis.protect.length === 0 ? (
                        <span className="text-xs text-red-400/80">—</span>
                      ) : (
                        analysis.protect.map((m, i) => (
                          <GlowSprite key={i} speciesId={m.p.speciesId} types={m.sp.types} size="w-7 h-7" />
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Grid de fichas de herramientas */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {tools.map((tl) => {
                    const has = tl.mons.length > 0;
                    return (
                      <div
                        key={tl.label}
                        className={`rounded-xl p-2.5 border flex flex-col justify-between gap-2 min-h-[74px] ${
                          has
                            ? 'border-emerald-500/30 bg-emerald-500/[0.05]'
                            : 'border-white/10 border-dashed bg-poke-dark/45 opacity-55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-white truncate">{tl.label}</span>
                          <span
                            className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0 ${
                              has ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/15 text-red-400'
                            }`}
                          >
                            {has ? '✓' : '—'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 min-h-[28px]">
                          {has ? (
                            tl.mons.map((m, idx) => (
                              <GlowSprite key={idx} speciesId={m.p?.speciesId ?? m.speciesId ?? ''} types={m.sp?.types} size="w-7 h-7" />
                            ))
                          ) : (
                            <span className="text-[11px] text-gray-500">{t('Sin cobertura')}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>

        {/* Amenazas del meta (Tarjetas con prioridad y barra de uso) */}
        <div className="panel p-4 lg:col-span-2 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
          <h3 className="font-semibold mb-1 inline-flex items-center gap-1.5"><Icon name="target" className="w-4 h-4 text-poke-pink" />{t('Amenazas del meta')}
            <InfoTooltip label={t('Más información')}>
              {lang === 'en'
                ? 'Uncovered meta threats: the most-used Pokémon (from Smogon usage stats) that your team neither hits super-effectively nor walls (nobody resists all their STAB). They are the matchups you should plan an answer for.'
                : 'Amenazas del meta no cubiertas: los Pokémon más usados (según las estadísticas de uso de Smogon) que tu equipo ni golpea supereficaz ni contiene (nadie resiste todos sus STAB). Son los emparejamientos para los que deberías preparar una respuesta.'}
            </InfoTooltip>
          </h3>
          <p className="text-xs text-gray-500 mb-3">
            {t('Pokémon muy usados que tu equipo ni resiste ni golpea supereficaz.')}
            {meta?.month && <span> · {meta.month}</span>}
          </p>
          {!meta ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 bg-poke-dark/55 rounded-xl p-3 border border-white/10">
                  <div className="skeleton w-10 h-10 rounded-lg shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-3 w-24" />
                    <div className="skeleton h-1.5 w-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : threats.length === 0 ? (
            <p className="text-sm text-emerald-400">{t('Tu equipo tiene respuesta para las amenazas más usadas.')}</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {threats.map((th, i) => {
                const high = th.usage >= 15;
                const barW = Math.min(100, Math.round((th.usage / 35) * 100));
                return (
                  <div
                    key={th.id}
                    className={`pop-in poke-hover-card card-lift flex items-center gap-3 bg-poke-dark/55 rounded-xl px-3 py-2.5 border border-white/10 !border-l-4 hover:bg-white/[0.035] ${
                      high ? '!border-l-red-500' : '!border-l-amber-500'
                    }`}
                    style={{ animationDelay: `${i * 35}ms` }}
                  >
                    <GlowSprite speciesId={th.id} types={th.types} size="w-10 h-10" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white truncate">{th.name}</span>
                        <span className={`text-xs font-bold tabular-nums shrink-0 ${high ? 'text-red-400' : 'text-amber-400'}`}>
                          {th.usage.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-white/10 my-1.5 overflow-hidden">
                        <div className={`h-full rounded-full ${high ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${barW}%` }} />
                      </div>
                      <div className="flex items-center gap-1">
                        {th.types.map((tp) => (
                          <span key={tp} className={`type-${tp.toLowerCase()} text-[10px] font-bold px-1.5 py-0.5 rounded`}>
                            {tp}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
