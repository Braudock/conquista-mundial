export type Difficulty = "recruta" | "oficial" | "general" | "marechal";
export type NeighborKind = "terra" | "mar" | "mais-proximo";

export interface CountryDef {
  id: string;
  name: string;
  continent: string;
  isoNumeric: string | null;
  lon: number;
  lat: number;
  population: number;
  populationYear: number;
  gdpUsd: number;
  gdpYear: number;
  areaKm2: number;
  gdpGrowth: number;
  forestPct: number;
  activeForces: number;
  forcesYear: number;
  forcesEstimated: boolean;
  militarySpendUsd: number;
  spendYear: number;
  spendEstimated: boolean;
  hasLandBorder: boolean;
}

export interface NeighborLink {
  id: string;
  km: number;
  kind: NeighborKind;
}

export interface Territory {
  id: string;
  owner: string;
  troops: number;
  morale: number;
  resistance: number;
  capturedOnTurn: number | null;
}

export interface LogEntry {
  turn: number;
  text: string;
  tone: "info" | "good" | "bad" | "war";
}

export interface GameState {
  version: 1;
  seed: number;
  rngState: number;
  turn: number;
  playerId: string;
  difficulty: Difficulty;
  victoryPct: number;
  territories: Record<string, Territory>;
  log: LogEntry[];
  status: "playing" | "victory" | "defeat";
  attacksThisTurn: number;
}

export interface BattleReport {
  attackerId: string;
  fromId: string;
  targetId: string;
  won: boolean;
  attackPower: number;
  defensePower: number;
  attackerLosses: number;
  defenderLosses: number;
  committed: number;
  text: string;
}

export interface WorldData {
  countries: CountryDef[];
  neighbors: Record<string, NeighborLink[]>;
}
