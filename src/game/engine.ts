import { roll } from "./rng";
import type {
  BattleReport,
  CountryDef,
  Difficulty,
  GameState,
  NeighborLink,
  Territory,
  WorldData,
} from "./types";

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  recruta: "Recruta",
  oficial: "Oficial",
  general: "General",
  marechal: "Marechal",
};

const PLAYER_ATTACK: Record<Difficulty, number> = {
  recruta: 1.18,
  oficial: 1,
  general: 0.92,
  marechal: 0.84,
};

const AI_ATTACK: Record<Difficulty, number> = {
  recruta: 0.86,
  oficial: 1,
  general: 1.08,
  marechal: 1.16,
};

const AI_THRESHOLD: Record<Difficulty, number> = {
  recruta: 2.35,
  oficial: 1.95,
  general: 1.7,
  marechal: 1.45,
};

const AI_ATTACK_CAP: Record<Difficulty, number> = {
  recruta: 1,
  oficial: 1,
  general: 2,
  marechal: 2,
};

export function countryMap(world: WorldData): Map<string, CountryDef> {
  return new Map(world.countries.map((country) => [country.id, country]));
}

export function ownedIds(state: GameState, owner: string): string[] {
  return Object.values(state.territories)
    .filter((territory) => territory.owner === owner)
    .map((territory) => territory.id);
}

export function factionCount(state: GameState): number {
  return new Set(Object.values(state.territories).map((territory) => territory.owner)).size;
}

function securityFloor(country: CountryDef): number {
  if (country.activeForces > 0) return country.activeForces;
  // Piso de jogo para Estados sem força de combate publicada: guarda interna.
  return Math.max(120, Math.round(country.population * 0.00035));
}

export function qualityOf(country: CountryDef): number {
  const troops = Math.max(1, country.activeForces);
  const perSoldier = country.militarySpendUsd / troops;
  const quality = 0.62 + Math.log10(perSoldier + 10) / 5.2;
  return Math.min(2.15, Math.max(0.55, quality));
}

export function terrainDefense(country: CountryDef): number {
  const forest = Math.min(90, Math.max(0, country.forestPct)) / 160;
  const vast = country.areaKm2 > 1_000_000 ? 0.12 : country.areaKm2 > 400_000 ? 0.06 : 0;
  const island = country.hasLandBorder ? 0 : 0.08;
  return 1 + forest + vast + island;
}

function pushLog(state: GameState, text: string, tone: GameState["log"][number]["tone"]): void {
  state.log.unshift({ turn: state.turn, text, tone });
  if (state.log.length > 80) state.log.length = 80;
}

export function createGame(
  world: WorldData,
  playerId: string,
  difficulty: Difficulty,
  victoryPct: number,
  seed = Date.now() >>> 0,
): GameState {
  const territories: Record<string, Territory> = {};
  for (const country of world.countries) {
    territories[country.id] = {
      id: country.id,
      owner: country.id,
      troops: securityFloor(country),
      morale: 72,
      resistance: 0,
      capturedOnTurn: null,
    };
  }
  const state: GameState = {
    version: 1,
    seed,
    rngState: seed || 1,
    turn: 1,
    playerId,
    difficulty,
    victoryPct,
    territories,
    log: [],
    status: "playing",
    attacksThisTurn: 0,
  };
  const player = world.countries.find((country) => country.id === playerId);
  pushLog(
    state,
    `${player?.name ?? playerId} entra na disputa. O objetivo é controlar ${victoryPct}% dos 196 territórios.`,
    "info",
  );
  return state;
}

export function attackSources(
  state: GameState,
  world: WorldData,
  owner: string,
  targetId: string,
): string[] {
  const links = world.neighbors[targetId] ?? [];
  const neighborIds = new Set(links.map((link) => link.id));
  return ownedIds(state, owner).filter((id) => {
    if (!neighborIds.has(id)) return false;
    const territory = state.territories[id];
    if (territory.resistance >= 55) return false;
    if (territory.capturedOnTurn === state.turn) return false;
    return territory.troops >= 40;
  });
}

export function attackableFrom(
  state: GameState,
  world: WorldData,
  owner: string,
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const fromId of ownedIds(state, owner)) {
    const territory = state.territories[fromId];
    if (territory.resistance >= 55 || territory.capturedOnTurn === state.turn || territory.troops < 40) {
      continue;
    }
    for (const link of world.neighbors[fromId] ?? []) {
      const target = state.territories[link.id];
      if (!target || target.owner === owner) continue;
      const list = result.get(link.id) ?? [];
      list.push(fromId);
      result.set(link.id, list);
    }
  }
  return result;
}

function linkBetween(world: WorldData, a: string, b: string): NeighborLink | undefined {
  return (world.neighbors[a] ?? []).find((link) => link.id === b);
}

function resolveBattle(
  state: GameState,
  world: WorldData,
  byId: Map<string, CountryDef>,
  attackerOwner: string,
  targetId: string,
  sourceIds: string[],
): BattleReport {
  const target = state.territories[targetId];
  const defenderOwner = target.owner;
  const targetDef = byId.get(targetId)!;
  const sources = sourceIds
    .map((id) => state.territories[id])
    .filter((territory) => territory.owner === attackerOwner && territory.troops >= 40);

  let committed = 0;
  let weightedQuality = 0;
  let weightedMorale = 0;
  for (const source of sources) {
    const send = Math.floor(source.troops * 0.58);
    if (send <= 0) continue;
    source.troops -= send;
    committed += send;
    const def = byId.get(source.id)!;
    weightedQuality += qualityOf(def) * send;
    weightedMorale += source.morale * send;
  }

  const attackQuality = committed > 0 ? weightedQuality / committed : 0.6;
  const attackMorale = committed > 0 ? weightedMorale / committed : 40;
  const link = sources.length ? linkBetween(world, sources[0].id, targetId) : undefined;
  const seaPenalty = link && link.kind !== "terra" ? 0.9 : 1;
  const distancePenalty = link ? Math.max(0.78, 1 - Math.max(0, link.km - 80) / 2500) : 1;

  const atkRoll = roll(state.rngState, 0.88, 1.12);
  state.rngState = atkRoll.state;
  const defRoll = roll(state.rngState, 0.88, 1.12);
  state.rngState = defRoll.state;

  const attackerBonus = attackerOwner === state.playerId ? PLAYER_ATTACK[state.difficulty] : AI_ATTACK[state.difficulty];
  const defenderBonus = defenderOwner === state.playerId ? 1 / Math.sqrt(PLAYER_ATTACK[state.difficulty]) : 1;

  const attackPower =
    committed *
    attackQuality *
    (attackMorale / 100) *
    seaPenalty *
    distancePenalty *
    atkRoll.value *
    attackerBonus;

  const defensePower =
    target.troops *
    qualityOf(targetDef) *
    (target.morale / 100) *
    terrainDefense(targetDef) *
    (1 + target.resistance / 130) *
    defRoll.value *
    defenderBonus;

  const won = committed > 0 && attackPower > defensePower * 1.03;
  const ratio = defensePower <= 0 ? 2 : attackPower / defensePower;

  let attackerLosses = 0;
  let defenderLosses = 0;
  if (won) {
    attackerLosses = Math.round(committed * Math.min(0.42, 0.16 + 0.12 / Math.max(ratio, 0.4)));
    defenderLosses = target.troops;
    const survivors = Math.max(0, committed - attackerLosses);
    target.owner = attackerOwner;
    target.troops = Math.max(30, Math.round(survivors * 0.72));
    target.morale = 48;
    target.resistance = Math.round(38 + targetDef.forestPct / 8 + (targetDef.hasLandBorder ? 8 : 14));
    target.resistance = Math.min(88, target.resistance);
    target.capturedOnTurn = state.turn;
    // sobreviventes que não ficaram de guarnição voltam ao maior ponto de partida
    const returned = Math.max(0, survivors - target.troops);
    if (returned > 0 && sources.length) {
      const home = sources.reduce((best, item) => (item.troops > best.troops ? item : best), sources[0]);
      home.troops += returned;
    }
  } else {
    attackerLosses = Math.round(committed * Math.min(0.72, 0.38 + 0.2 / Math.max(ratio, 0.25)));
    defenderLosses = Math.round(target.troops * Math.min(0.45, 0.12 + ratio * 0.16));
    target.troops = Math.max(0, target.troops - defenderLosses);
    target.morale = Math.max(25, target.morale - 4);
    const survivors = Math.max(0, committed - attackerLosses);
    if (survivors > 0 && sources.length) {
      const home = sources[0];
      home.troops += survivors;
      home.morale = Math.max(30, home.morale - 3);
    }
  }

  const attackerName = byId.get(attackerOwner)?.name ?? attackerOwner;
  const targetName = targetDef.name;
  const defenderName = byId.get(defenderOwner)?.name ?? defenderOwner;
  const text = won
    ? `${attackerName} conquistou ${targetName}. Baixas: ${fmt(attackerLosses)} atacantes e ${fmt(defenderLosses)} defensores.`
    : `${attackerName} atacou ${targetName}, defendido por ${defenderName}, e foi repelido. Baixas: ${fmt(attackerLosses)} contra ${fmt(defenderLosses)}.`;

  return {
    attackerId: attackerOwner,
    fromId: sources[0]?.id ?? "",
    targetId,
    won,
    attackPower,
    defensePower,
    attackerLosses,
    defenderLosses,
    committed,
    text,
  };
}

function fmt(value: number): string {
  return Math.round(value).toLocaleString("pt-BR");
}

function checkEnd(state: GameState, world: WorldData): void {
  const owned = ownedIds(state, state.playerId).length;
  if (owned === 0) {
    state.status = "defeat";
    pushLog(state, "Seu último território caiu. A campanha terminou em derrota.", "bad");
    return;
  }
  const pct = (owned / world.countries.length) * 100;
  if (pct + 1e-9 >= state.victoryPct) {
    state.status = "victory";
    pushLog(
      state,
      `Vitória: ${owned} de ${world.countries.length} territórios sob seu controle (${pct.toFixed(1).replace(".", ",")}%).`,
      "good",
    );
  }
}

export function playerAttack(
  state: GameState,
  world: WorldData,
  targetId: string,
): BattleReport | null {
  if (state.status !== "playing") return null;
  const sources = attackSources(state, world, state.playerId, targetId);
  if (!sources.length) return null;
  const byId = countryMap(world);
  const report = resolveBattle(state, world, byId, state.playerId, targetId, sources);
  state.attacksThisTurn += 1;
  pushLog(state, report.text, report.won ? "good" : "bad");
  checkEnd(state, world);
  return report;
}

function economyTick(state: GameState, byId: Map<string, CountryDef>): void {
  const owners = new Map<string, string[]>();
  for (const territory of Object.values(state.territories)) {
    const list = owners.get(territory.owner) ?? [];
    list.push(territory.id);
    owners.set(territory.owner, list);
  }

  for (const ids of owners.values()) {
    let gdp = 0;
    let population = 0;
    let growthWeight = 0;
    for (const id of ids) {
      const country = byId.get(id)!;
      const localGdp = country.gdpUsd * (state.territories[id].owner === id ? 1 : 0.72);
      gdp += localGdp;
      population += country.population;
      growthWeight += country.gdpGrowth * country.gdpUsd;
    }
    const growth = gdp > 0 ? growthWeight / Math.max(1, ids.reduce((sum, id) => sum + byId.get(id)!.gdpUsd, 0)) : 2;
    const quarterly = Math.max(-0.04, Math.min(0.04, growth / 100 / 4));
    const incomeFactor = 1 + quarterly;
    const gdpPerCapita = population > 0 ? gdp / population : 1000;
    const wealth = Math.min(1.7, Math.max(0.55, Math.log10(gdpPerCapita + 10) / 2.4));

    for (const id of ids) {
      const territory = state.territories[id];
      const country = byId.get(id)!;
      const recruitBase = country.population * 0.00011 * wealth * (0.45 + territory.morale / 180);
      const recruit = Math.round(recruitBase * incomeFactor * (territory.resistance > 40 ? 0.45 : 1));
      territory.troops += Math.max(0, recruit);

      if (territory.owner === id) {
        territory.morale = Math.min(92, territory.morale + 2);
        territory.resistance = Math.max(0, territory.resistance - 3);
      } else {
        const garrisonNeed = Math.max(80, country.population * 0.00025);
        if (territory.troops >= garrisonNeed) {
          territory.resistance = Math.max(0, territory.resistance - 7);
          territory.morale = Math.min(80, territory.morale + 1);
        } else {
          territory.resistance = Math.min(100, territory.resistance + 6);
          territory.morale = Math.max(18, territory.morale - 3);
        }
      }

      if (territory.resistance >= 90 && territory.owner !== id) {
        const uprising = roll(state.rngState, 0, 1);
        state.rngState = uprising.state;
        if (uprising.value > 0.62) {
          territory.owner = id;
          territory.troops = Math.max(securityFloor(country), Math.round(territory.troops * 0.35));
          territory.resistance = 20;
          territory.morale = 64;
          territory.capturedOnTurn = null;
          pushLog(state, `Levante em ${country.name}: o território voltou a se governar.`, "war");
        }
      }
    }
  }
}

function aiTurn(state: GameState, world: WorldData, byId: Map<string, CountryDef>): void {
  const factions = [...new Set(Object.values(state.territories).map((territory) => territory.owner))]
    .filter((owner) => owner !== state.playerId)
    .sort();

  let foreignConquests = 0;
  const playerLand = new Set(ownedIds(state, state.playerId));
  for (const owner of factions) {
    if (state.status !== "playing") return;
    if (!ownedIds(state, owner).length) continue;
    const touchesPlayer = ownedIds(state, owner).some((id) =>
      (world.neighbors[id] ?? []).some((link) => playerLand.has(link.id)),
    );
    if (!touchesPlayer && !actsThisTurn(owner, state.turn)) continue;
    let attacks = 0;
    const cap = AI_ATTACK_CAP[state.difficulty];
    while (attacks < cap) {
      const options = attackableFrom(state, world, owner);
      let best: { targetId: string; score: number } | null = null;
      for (const [targetId, sources] of options) {
        const target = state.territories[targetId];
        const committed = sources.reduce((sum, id) => sum + state.territories[id].troops * 0.58, 0);
        const defense = target.troops * terrainDefense(byId.get(targetId)!) * (1 + target.resistance / 130);
        const score = defense <= 0 ? 9 : committed / defense;
        const playerBias = target.owner === state.playerId ? 1.08 : 1;
        const adjusted = score * playerBias;
        if (!best || adjusted > best.score) best = { targetId, score: adjusted };
      }
      if (!best || best.score < AI_THRESHOLD[state.difficulty]) break;
      const sources = attackSources(state, world, owner, best.targetId);
      if (!sources.length) break;
      const previousOwner = state.territories[best.targetId].owner;
      const report = resolveBattle(state, world, byId, owner, best.targetId, sources);
      if (previousOwner === state.playerId) {
        pushLog(state, report.text, report.won ? "bad" : "war");
      } else if (report.won) {
        foreignConquests += 1;
      }
      attacks += 1;
      checkEnd(state, world);
    }
  }
  if (foreignConquests > 0) {
    pushLog(
      state,
      foreignConquests === 1
        ? "Outro país conquistou 1 território neste turno."
        : `Outros países conquistaram ${foreignConquests} territórios neste turno.`,
      "war",
    );
  }
}

export function endTurn(state: GameState, world: WorldData): void {
  if (state.status !== "playing") return;
  const byId = countryMap(world);
  aiTurn(state, world, byId);
  if (state.status !== "playing") return;
  economyTick(state, byId);
  state.turn += 1;
  state.attacksThisTurn = 0;
  pushLog(state, `Começa o turno ${state.turn}. Economias recrutam, guarnições baixam a resistência e revoltas podem estourar.`, "info");
  checkEnd(state, world);
}

function actsThisTurn(owner: string, turn: number): boolean {
  let hash = 0;
  for (let i = 0; i < owner.length; i += 1) hash = (hash * 33 + owner.charCodeAt(i)) >>> 0;
  return (hash + turn) % 3 === 0;
}

export function playerShare(state: GameState, world: WorldData): number {
  return (ownedIds(state, state.playerId).length / world.countries.length) * 100;
}

export function totalTroops(state: GameState, owner: string): number {
  return ownedIds(state, owner).reduce((sum, id) => sum + state.territories[id].troops, 0);
}
