import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  attackSources,
  createGame,
  endTurn,
  ownedIds,
  playerAttack,
} from "../src/game/engine";
import type { WorldData } from "../src/game/types";

function loadWorld(): WorldData {
  const countries = JSON.parse(readFileSync("public/data/countries.json", "utf8"));
  const adjacency = JSON.parse(readFileSync("public/data/adjacency.json", "utf8"));
  return { countries: countries.countries, neighbors: adjacency.neighbors };
}

describe("dados do mundo", () => {
  const world = loadWorld();

  it("tem exatamente 196 países jogáveis", () => {
    expect(world.countries).toHaveLength(196);
    expect(new Set(world.countries.map((country) => country.id)).size).toBe(196);
    expect(world.countries.some((country) => country.id === "BRA")).toBe(true);
    expect(world.countries.some((country) => country.id === "VAT")).toBe(true);
    expect(world.countries.some((country) => country.id === "PSE")).toBe(true);
    expect(world.countries.some((country) => country.id === "TWN")).toBe(true);
    expect(world.countries.some((country) => country.id === "XKX")).toBe(false);
  });

  it("usa números reais de população, PIB e forças", () => {
    const brazil = world.countries.find((country) => country.id === "BRA")!;
    expect(brazil.population).toBeGreaterThan(200_000_000);
    expect(brazil.gdpUsd).toBeGreaterThan(1_000_000_000_000);
    expect(brazil.activeForces).toBeGreaterThan(100_000);
    expect(brazil.militarySpendUsd).toBeGreaterThan(1_000_000_000);
  });

  it("mantém adjacência simétrica e sem país isolado", () => {
    for (const country of world.countries) {
      const neighbors = world.neighbors[country.id];
      expect(neighbors.length).toBeGreaterThan(0);
      for (const link of neighbors) {
        const back = world.neighbors[link.id].some((item) => item.id === country.id);
        expect(back).toBe(true);
      }
    }
  });

  it("respeita fronteiras conhecidas", () => {
    const brazil = world.neighbors.BRA.map((link) => link.id);
    expect(brazil).toEqual(expect.arrayContaining(["ARG", "URY", "PRY", "BOL", "PER", "COL", "VEN", "GUY", "SUR", "FRA"]));
    expect(brazil).not.toContain("CHL");
    expect(world.neighbors.VAT.map((link) => link.id)).toEqual(["ITA"]);
    expect(world.neighbors.LSO.map((link) => link.id)).toEqual(["ZAF"]);
    expect(world.neighbors.JPN.every((link) => link.kind !== "terra")).toBe(true);
    expect(world.neighbors.JPN.map((link) => link.id)).toEqual(expect.arrayContaining(["KOR", "RUS"]));
    expect(world.neighbors.USA.map((link) => link.id)).toEqual(expect.arrayContaining(["CAN", "MEX", "RUS"]));
  });
});

describe("motor da campanha", () => {
  const world = loadWorld();

  it("começa com o país escolhido e permite atacar um vizinho", () => {
    const game = createGame(world, "BRA", "oficial", 100, 42);
    expect(ownedIds(game, "BRA")).toEqual(["BRA"]);
    expect(attackSources(game, world, "BRA", "URY").length).toBeGreaterThan(0);
    const before = game.territories.URY.owner;
    const report = playerAttack(game, world, "URY");
    expect(report).not.toBeNull();
    expect(report?.targetId).toBe("URY");
    if (report?.won) expect(game.territories.URY.owner).toBe("BRA");
    else expect(game.territories.URY.owner).toBe(before);
  });

  it("avança o turno, a IA age e o estado continua coerente", () => {
    const game = createGame(world, "BRA", "general", 100, 7);
    endTurn(game, world);
    expect(game.turn).toBe(2);
    expect(Object.keys(game.territories)).toHaveLength(196);
    const owners = new Set(Object.values(game.territories).map((territory) => territory.owner));
    expect(owners.size).toBeLessThan(196);
    expect(owners.size).toBeGreaterThan(150);
    expect(game.log.length).toBeGreaterThan(1);
  });

  it("derrota quando o jogador perde o último território", () => {
    const game = createGame(world, "VAT", "marechal", 100, 3);
    game.territories.VAT.owner = "ITA";
    game.territories.VAT.troops = 10;
    endTurn(game, world);
    expect(game.status).toBe("defeat");
  });
});
