import { calculate, Generations, Pokemon, Move, Field, Side } from '@smogon/calc';
import { getSpecies } from './championsData';
import { toTraditionalEvs } from './stats';

const RESIST_BERRY_TYPE = {
  'Occa Berry': 'Fire', 'Passho Berry': 'Water', 'Wacan Berry': 'Electric', 'Rindo Berry': 'Grass',
  'Yache Berry': 'Ice', 'Chople Berry': 'Fighting', 'Kebia Berry': 'Poison', 'Shuca Berry': 'Ground',
  'Coba Berry': 'Flying', 'Payapa Berry': 'Psychic', 'Tanga Berry': 'Bug', 'Charti Berry': 'Rock',
  'Kasib Berry': 'Ghost', 'Haban Berry': 'Dragon', 'Colbur Berry': 'Dark', 'Babiri Berry': 'Steel',
  'Roseli Berry': 'Fairy', 'Chilan Berry': 'Normal',
};
const PINCH_BERRIES = new Set(['Figy Berry', 'Wiki Berry', 'Mago Berry', 'Aguav Berry', 'Iapapa Berry']);
const PROTECT_BREAKERS = new Set(['feint', 'hyperspacefury', 'hyperspacehole', 'shadowforce', 'phantomforce']);
const SCREEN_BREAKERS = new Set(['brickbreak', 'psychicfangs', 'ragingbull']);

const gen = Generations.get(9);

export const emptySide = () => ({
  reflect: false, lightScreen: false, auroraVeil: false, helpingHand: false, friendGuard: false, protected: false,
});

function buildPokemon(m) {
  const sp = getSpecies(m.speciesId);
  if (!sp) return null;
  const evs = m.evMode === 'champions' ? toTraditionalEvs(m.evs) : m.evs;
  const poke = new Pokemon(gen, m.speciesName || sp.name, {
    level: m.level || 50,
    ability: m.ability || sp.abilities[0] || '',
    item: m.item || undefined,
    nature: m.nature,
    evs: evs,
    ivs: m.ivs,
    boosts: m.boosts,
    status: (m.status || ''),
    moves: m.moves.filter(Boolean),
    // Supreme Overlord (General Supremo) lo aplica @smogon/calc con este valor.
    alliesFainted: Math.min(5, Math.max(0, m.alliesFainted || 0)),
  });
  if (m.curHPPercent != null && m.curHPPercent < 100) {
    const pct = Math.max(1, Math.min(100, m.curHPPercent));
    poke.originalCurHP = Math.max(1, Math.round((poke.maxHP() * pct) / 100));
  }
  return poke;
}

/** Opciones de nº de golpes si el movimiento es multigolpe variable (2–5 o Population Bomb). */
export function getMultiHitOptions(moveId) {
  if (!moveId) return null;
  if (moveId === 'populationbomb') return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  try {
    const md = gen.moves.get(moveId);
    if (md && Array.isArray(md.multihit)) {
      const [lo, hi] = md.multihit;
      const out = [];
      for (let h = lo; h <= hi; h++) out.push(h);
      return out;
    }
  } catch { /* ignore */ }
  return null;
}

// La protección se aplica a mano (mecánica de Champions), no vía @smogon/calc.
function sideOpts(s) {
  return {
    isReflect: s.reflect,
    isLightScreen: s.lightScreen,
    isAuroraVeil: s.auroraVeil,
    isHelpingHand: s.helpingHand,
    isFriendGuard: s.friendGuard,
  };
}

// Habilidades que atraviesan Protección en Champions: hacen el 25% del daño (con contacto).
const PIERCE_PROTECT = new Set(['Unseen Fist', 'Piercing Drill']);

/** Calcula un movimiento del atacante contra el defensor con el campo dado. */
export function calcMove(
  attacker,
  defender,
  moveId,
  field,
  attackerSide,
  defenderSide,
  hitsOverride,
) {
  if (!moveId || !attacker.speciesId || !defender.speciesId) return null;
  const a = buildPokemon(attacker);
  const d = buildPokemon(defender);
  if (!a || !d) return null;

  try {
    // Pasamos la habilidad del atacante para que el nº de golpes multigolpe
    // (Skill Link → 5) sea correcto; el resto del daño usa la habilidad del Pokémon.
    const moveOpts = {
      isCrit: field.crit,
      ability: attacker.ability || undefined,
      ...(hitsOverride ? { hits: hitsOverride } : {}),
    };

    // @smogon/calc identifica movimientos con lógica de tipo dinámica (Weather
    // Ball, Techno Blast, Multi-Attack…) por `move.originalName`, que fija al
    // string exacto que recibe el constructor. Si le pasamos el id ("weatherball")
    // esa comprobación falla y el tipo no cambia con el clima. Reconstruimos con
    // el nombre canónico ("Weather Ball") para que esas mecánicas funcionen.
    let move = new Move(gen, moveId, moveOpts);
    const moveName = move.name || moveId;
    if (moveName !== moveId) move = new Move(gen, moveName, moveOpts);
    const overrides = {};

    // Dragonize (Feraligatr-Mega): movimientos Normal → Dragón (+1.2x potencia).
    let dragonize = false;
    if (attacker.ability === 'Dragonize' && move.type === 'Normal') {
      dragonize = true;
      overrides.type = 'Dragon';
    }

    // Objetivo único de un ataque de área (Heat Wave, Earthquake…): al pegar a un
    // solo Pokémon no se aplica la reducción ×0.75 de dobles. Lo conseguimos
    // cambiando su `target` a uno individual, así @smogon/calc no lo trata como área.
    const isSpreadMove = ['allAdjacent', 'allAdjacentFoes'].includes(move.target);
    if (field.singleTarget && isSpreadMove) overrides.target = 'normal';

    // Last Respects (Última Baza): @smogon/calc no escala su potencia, lo hacemos a mano.
    // BP = 50 × (1 + aliados debilitados), tope 5 aliados → 300.
    if (move.name === 'Last Respects') {
      const fainted = Math.min(5, Math.max(0, attacker.alliesFainted || 0));
      overrides.basePower = 50 * (1 + fainted);
    }

    if (Object.keys(overrides).length) {
      move = new Move(gen, moveName, { ...moveOpts, overrides });
    }

    // Mega Sol (Meganium-Mega): sus ataques actúan como con Sol.
    const weather = attacker.ability === 'Mega Sol' ? 'Sun' : field.weather;

    const fld = new Field({
      gameType: 'Doubles',
      weather: (weather || undefined),
      terrain: (field.terrain || undefined),
      isGravity: field.gravity,
      isMagicRoom: field.magicRoom,
      isWonderRoom: field.wonderRoom,
      attackerSide: new Side(sideOpts(attackerSide)),
      defenderSide: new Side(sideOpts(defenderSide)),
    });

    const result = calculate(gen, a, d, move, fld);
    // range() devuelve el daño TOTAL [min,max] (suma correctamente los multigolpe).
    // Pero LANZA si el daño es 0 por inmunidad (Volador/Levitación/etc.): en ese
    // caso lo tratamos como inmune para mostrar el movimiento igualmente.
    let min = 0, max = 0;
    try {
      [min, max] = result.range();
    } catch {
      // range() lanza si el daño es 0 por inmunidad: lo dejamos en 0.
    }
    // Tiradas individuales (16 rolls en orden ascendente) para cálculos exactos de 15/16 (93.8%).
    const rawDmg = result.damage;
    let rolls = Array.isArray(rawDmg) && typeof rawDmg[0] === 'number' && rawDmg.length === 16
      ? [...rawDmg]
      : null;
    const scaleDmg = (factor) => {
      min = Math.floor(min * factor);
      max = Math.floor(max * factor);
      if (rolls) rolls = rolls.map((v) => Math.floor(v * factor));
    };
    let descNote = '';
    if (isSpreadMove) descNote += field.singleTarget ? ' — objetivo único' : ' — área ×0.75';

    // Toxic Boost (Ímpetu Tóxico) en Champions: ×2 a ataques físicos envenenado
    // (en Gen 9 / @smogon/calc es ×1.5, así que ajustamos ×(2 / 1.5) = ×4/3).
    if (
      a.ability === 'Toxic Boost' &&
      defender.ability !== 'Neutralizing Gas' &&
      (a.status === 'psn' || a.status === 'tox') &&
      move.category === 'Physical'
    ) {
      scaleDmg(4 / 3);
      descNote += ' — Ímpetu Tóxico ×2';
    }

    // Habilidades nuevas de Z-A que @smogon/calc no implementa:
    // Fire Mane (Pyroar-Mega): +50% en ataques de Fuego.
    if (attacker.ability === 'Fire Mane' && move.type === 'Fire') scaleDmg(1.5);
    // Dragonize: +20% de potencia (el cambio de tipo ya se aplicó arriba).
    if (dragonize) scaleDmg(1.2);
    // Eelevate (Eelektross-Mega): inmune a Tierra (salvo con Gravedad, que anula la inmunidad).
    if (defender.ability === 'Eelevate' && move.type === 'Ground' && !field.gravity) {
      min = 0; max = 0; rolls = null; descNote = ' — Eelevate: inmune a Tierra';
    }
    // Aura Guard (Aura Protectora) (Lucario-Mega-Z): reduce a la mitad el daño
    // recibido de movimientos de contacto.
    if (defender.ability === 'Aura Guard' && move.flags?.contact === 1) {
      scaleDmg(0.5);
      descNote += ' — Aura Guard: contacto reducido 50%';
    }

    // Protección (mecánica de Champions): bloquea salvo movimientos que rompen Protección
    // (Amago, Paso Dimensional, Golpe Fantasma…) o habilidades que la atraviesan por contacto (25%).
    if (defenderSide.protected) {
      const contact = move.flags?.contact === 1;
      if (PROTECT_BREAKERS.has(moveId)) {
        descNote += ' — rompe Protección';
      } else if (PIERCE_PROTECT.has(attacker.ability) && contact) {
        scaleDmg(0.25);
        descNote = ` — Protección: 25% (${attacker.ability})`;
      } else {
        min = 0; max = 0; rolls = null;
        descNote = ' — bloqueado por Protección';
      }
    }

    // desc() puede lanzar si el daño es 0 por inmunidad; usamos un texto de respaldo.
    let safeDesc;
    try { safeDesc = result.desc(); }
    catch { safeDesc = `${attacker.speciesName} ${moveId} vs. ${defender.speciesName}: inmune`; }

    const multiHitOptions = getMultiHitOptions(moveId);
    const defenderHpPct = defender.curHPPercent ?? 100;

    if (max === 0) {
      const koChance = defenderSide.protected ? 'Protegido' : 'Inmune';
      return { moveId, min: 0, max: 0, pctMin: 0, pctMax: 0, koChance, desc: safeDesc + descNote, hits: move.hits, multiHitOptions, defenderHpPct, maxHp: d.maxHP(), rolls: Array(16).fill(0) };
    }

    const maxHp = d.maxHP();
    const curHp = d.curHP();
    if (!rolls) {
      rolls = Array.from({ length: 16 }, (_, i) => Math.floor(min + ((max - min) * i) / 15));
    }
    const pctMin = Math.round((min / maxHp) * 1000) / 10;
    const pctMax = Math.round((max / maxHp) * 1000) / 10;

    const sashBlocks = defender.item === 'Focus Sash' && defenderHpPct >= 100 && (move.hits ?? 1) <= 1;
    let koChance = '';
    if (sashBlocks && max >= curHp) koChance = '2HKO (Sash)';
    else if (min >= curHp) koChance = 'OHKO';
    else if (max >= curHp) koChance = `${Math.round(((max - curHp + 1) / (max - min + 1)) * 100)}% OHKO`;
    else koChance = `${Math.ceil(curHp / max)}HKO`;

    return { moveId, min, max, pctMin, pctMax, koChance, desc: safeDesc + descNote, hits: move.hits, multiHitOptions, defenderHpPct, maxHp, rolls };
  } catch {
    return null;
  }
}

function isBerryItem(item) {
  return !!item && /berry$/i.test(item);
}

/**
 * Calcula daño combinado de 2 golpes consecutivos (Double Target / 2v1) sobre el mismo defensor,
 * recalculando el 2º golpe con `calcMove` tras los cambios de estado producidos por el 1º:
 *  - Baya Zidra (+25% al bajar ≤50%) y bayas pinch (+33% al bajar ≤25% / ≤50% con Gula)
 *  - Bayas reductoras de daño (el 1er golpe la consume; el 2º ya no se reduce)
 *  - Globo Helio (un 1er golpe con daño lo revienta; un 2º ataque de Tierra sí impacta)
 *  - Protección + Amago / rompe-protección (el 2º golpe entra con daño normal)
 *  - Banda Aguante (evita OHKO del 1er golpe al 100% HP; el 2º sí remata)
 *  - Multiescamas / Guardia Espectro (rotas tras el 1er golpe)
 *  - Desarme / Calcinación (quitan objeto/baya antes del 2º golpe)
 *  - Demolición / Psicocolmillo / Furia Taurina (rompen pantallas antes del 2º golpe)
 */
export function calcDoubleTarget(hit1, hit2) {
  if (!hit1) return null;

  const events = [];
  const res1 = hit1.ctx
    ? calcMove(
        hit1.ctx.attacker,
        hit1.ctx.defender,
        hit1.ctx.moveId,
        hit1.ctx.field,
        hit1.ctx.attackerSide,
        hit1.ctx.defenderSide,
        hit1.ctx.hits,
      )
    : hit1;

  if (!res1) return null;

  const maxHp = res1.maxHp || hit1.maxHp || 1;
  const startPct = hit1.ctx?.defender?.curHPPercent ?? hit1.defenderHpPct ?? 100;
  const startHp = Math.max(1, Math.round((maxHp * startPct) / 100));
  const defItem = hit1.ctx?.defender?.item ?? hit1.defenderItem ?? '';
  const defAbility = hit1.ctx?.defender?.ability ?? '';
  const defSp = getSpecies(hit1.defenderId);
  const move1Id = hit1.ctx?.moveId ?? '';
  const move1DealsDamage = res1.max > 0;
  const isMultiHit1 = (res1.hits ?? 1) > 1;

  // Caso de 1 solo golpe cargado aún.
  if (!hit2) {
    const rolls = res1.rolls ?? [res1.min, res1.max];
    const hasFocusSash = defItem === 'Focus Sash' && startPct >= 100 && !isMultiHit1;
    const kos = hasFocusSash ? 0 : rolls.filter((r) => r >= startHp).length;
    if (hasFocusSash && res1.max >= startHp) events.push('Banda Aguante evita el OHKO');
    else if (defItem === 'Focus Sash' && startPct >= 100 && isMultiHit1 && res1.max >= startHp) {
      events.push('Multigolpe ignora Banda Aguante');
    }
    return {
      single: true,
      res1,
      res2: null,
      min: res1.min,
      max: res1.max,
      pctMin: Math.round((res1.min / maxHp) * 1000) / 10,
      pctMax: Math.round((res1.max / maxHp) * 1000) / 10,
      koPct: Math.round((kos / Math.max(1, rolls.length)) * 1000) / 10,
      maxHp,
      startHp,
      defenderName: hit1.defenderName,
      defenderId: hit1.defenderId,
      events,
    };
  }

  // Prepara el estado del defensor y su lado tras el 1er golpe para recalcular el 2º golpe.
  let nextDef = hit2.ctx ? { ...hit2.ctx.defender } : null;
  let nextDefSide = hit2.ctx ? { ...hit2.ctx.defenderSide } : null;
  let berryConsumedByHit1 = false;
  let itemRemovedByHit1 = false;

  if (nextDef && nextDefSide) {
    // 1. Protección + Amago (u otro rompe-protección).
    if (nextDefSide.protected && PROTECT_BREAKERS.has(move1Id) && move1DealsDamage) {
      nextDefSide.protected = false;
      events.push('Protección rota (2º golpe sin bloqueo)');
    }

    // 2. Pantallas rotas por Demolición / Psicocolmillo / Furia Taurina.
    if (
      SCREEN_BREAKERS.has(move1Id) &&
      move1DealsDamage &&
      (nextDefSide.reflect || nextDefSide.lightScreen || nextDefSide.auroraVeil)
    ) {
      nextDefSide.reflect = false;
      nextDefSide.lightScreen = false;
      nextDefSide.auroraVeil = false;
      events.push('Pantallas rotas antes del 2º golpe');
    }

    // 3. Globo Helio: cualquier golpe con daño lo revienta.
    if (defItem === 'Air Balloon' && move1DealsDamage) {
      nextDef.item = '';
      itemRemovedByHit1 = true;
      events.push('Globo Helio roto (Tierra ya golpea)');
    }

    // 4. Desarme (quita objeto si no es megapiedra) / Calcinación (quema bayas).
    const isMegaStone = defSp?.isMega && defSp?.megaStone && defItem === defSp.megaStone;
    if (move1Id === 'knockoff' && move1DealsDamage && defItem && !isMegaStone && !itemRemovedByHit1) {
      nextDef.item = '';
      itemRemovedByHit1 = true;
      events.push(`Desarme quita ${defItem}`);
    } else if (move1Id === 'incinerate' && move1DealsDamage && isBerryItem(defItem) && !itemRemovedByHit1) {
      nextDef.item = '';
      itemRemovedByHit1 = true;
      events.push(`Calcinación quema ${defItem}`);
    }

    // 5. Bayas reductoras de daño: si el 1er golpe activó la baya, el 2º ya no tiene reducción.
    const resistType = RESIST_BERRY_TYPE[defItem];
    if (resistType && move1DealsDamage && !itemRemovedByHit1) {
      const m1Type = gen.moves.get(move1Id)?.type;
      const calcNoBerry = calcMove(
        hit1.ctx.attacker,
        { ...hit1.ctx.defender, item: '' },
        move1Id,
        hit1.ctx.field,
        hit1.ctx.attackerSide,
        hit1.ctx.defenderSide,
        hit1.ctx.hits,
      );
      if (m1Type === resistType && calcNoBerry && calcNoBerry.max > res1.max) {
        nextDef.item = '';
        berryConsumedByHit1 = true;
        events.push(`${defItem} consumida en 1er golpe`);
      }
    }

    // 6. Multiescamas / Guardia Espectro: rotas tras recibir cualquier daño.
    if ((defAbility === 'Multiscale' || defAbility === 'Shadow Shield') && startPct >= 100 && move1DealsDamage) {
      nextDef.curHPPercent = Math.min(99, Math.max(1, Math.round(((startHp - Math.max(1, res1.min)) / maxHp) * 100)));
      events.push(`${defAbility} rota tras 1er golpe`);
    }

    // 7. Banda Aguante: si el 1er golpe puede activar Sash, en el 2º ya no queda Sash.
    if (defItem === 'Focus Sash' && startPct >= 100 && res1.max >= startHp) {
      nextDef.item = '';
    }
  }

  const res2 = hit2.ctx
    ? calcMove(
        hit2.ctx.attacker,
        nextDef,
        hit2.ctx.moveId,
        hit2.ctx.field,
        hit2.ctx.attackerSide,
        nextDefSide,
        hit2.ctx.hits,
      )
    : hit2;

  if (!res2) return null;

  // Combinar las 16 × 16 = 256 tiradas aplicando Banda Aguante y bayas de curación (Zidra / Pinch) por cada tirada.
  const r1s = res1.rolls ?? [res1.min];
  const r2s = res2.rolls ?? [res2.min];
  const isMultiHit2 = (res2.hits ?? 1) > 1;
  const canSashOnHit1 = defItem === 'Focus Sash' && startPct >= 100 && !itemRemovedByHit1 && !isMultiHit1;
  const canSashOnHit2 = defItem === 'Focus Sash' && startPct >= 100 && !itemRemovedByHit1 && !move1DealsDamage && !isMultiHit2;
  const canSitrus = defItem === 'Sitrus Berry' && !itemRemovedByHit1 && !berryConsumedByHit1;
  const canPinch = PINCH_BERRIES.has(defItem) && !itemRemovedByHit1 && !berryConsumedByHit1;
  const sitrusHeal = Math.floor(maxHp / 4);
  const pinchHeal = Math.floor(maxHp / 3);
  const pinchThreshold = defAbility === 'Gluttony' ? Math.floor(maxHp / 2) : Math.floor(maxHp / 4);

  let kos = 0;
  let total = 0;
  let minDmg = Infinity;
  let maxDmg = 0;
  let sashTriggered = false;
  let sitrusTriggered = false;
  let pinchTriggered = false;

  if (defItem === 'Focus Sash' && startPct >= 100 && isMultiHit1 && res1.max >= startHp) {
    events.push('Multigolpe ignora Banda Aguante');
  }

  for (const a of r1s) {
    let afterFirst = startHp - a;
    if (canSashOnHit1 && afterFirst <= 0) {
      afterFirst = 1;
      sashTriggered = true;
    }

    let healed = 0;
    if (afterFirst > 0) {
      if (canSitrus && afterFirst <= Math.floor(maxHp / 2)) {
        healed = sitrusHeal;
        sitrusTriggered = true;
      } else if (canPinch && afterFirst <= pinchThreshold) {
        healed = pinchHeal;
        pinchTriggered = true;
      }
    }

    for (const b of r2s) {
      total++;
      const effFirst = startHp - afterFirst;
      let afterSecond = afterFirst <= 0 ? 0 : afterFirst + healed - b;
      if (afterFirst > 0 && canSashOnHit2 && afterSecond <= 0) {
        afterSecond = 1;
        sashTriggered = true;
      }
      const effSecond = afterFirst <= 0 ? 0 : (afterFirst + healed) - Math.max(0, afterSecond);
      const net = effFirst + effSecond - healed;
      if (net < minDmg) minDmg = net;
      if (net > maxDmg) maxDmg = net;
      if (afterFirst <= 0 || afterSecond <= 0) kos++;
    }
  }

  if (sashTriggered) events.push('Banda Aguante activada en 1er golpe');
  if (sitrusTriggered) events.push('Baya Zidra (+25% HP)');
  if (pinchTriggered) events.push(`${defItem} (+33% HP)`);

  const safeMin = Math.max(0, minDmg);
  const safeMax = Math.max(0, maxDmg);
  return {
    single: false,
    res1,
    res2,
    min: safeMin,
    max: safeMax,
    pctMin: Math.round((safeMin / maxHp) * 1000) / 10,
    pctMax: Math.round((safeMax / maxHp) * 1000) / 10,
    koPct: Math.round((kos / Math.max(1, total)) * 1000) / 10,
    maxHp,
    startHp,
    defenderName: hit1.defenderName,
    defenderId: hit1.defenderId,
    events,
  };
}
