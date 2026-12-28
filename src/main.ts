import "./style.css";
import { WorldMap, ownerColor } from "./map/worldMap";
import {
  DIFFICULTY_LABEL,
  attackSources,
  attackableFrom,
  createGame,
  endTurn,
  ownedIds,
  playerAttack,
  playerShare,
  qualityOf,
  terrainDefense,
  totalTroops,
} from "./game/engine";
import { clearSave, hasSave, loadGame, saveGame } from "./game/save";
import type { CountryDef, Difficulty, GameState, NeighborLink, WorldData } from "./game/types";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App root ausente");

const state = {
  world: null as WorldData | null,
  owners: [] as Array<string | null>,
  game: null as GameState | null,
  selected: null as string | null,
  map: null as WorldMap | null,
  screen: "menu" as "menu" | "select" | "game",
  difficulty: "oficial" as Difficulty,
  victoryPct: 100,
  query: "",
  continent: "Todos",
  cameraLocked: false,
  camera: null as { scale: number; panX: number; panY: number } | null,
};

const fmt = new Intl.NumberFormat("pt-BR");
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function countryById(id: string): CountryDef {
  const found = state.world?.countries.find((country) => country.id === id);
  if (!found) throw new Error(`País ausente: ${id}`);
  return found;
}

function kindLabel(kind: NeighborLink["kind"]): string {
  if (kind === "terra") return "fronteira terrestre";
  if (kind === "mar") return "vizinho marítimo";
  return "mais próximo";
}

async function boot(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const [countriesPayload, adjacencyPayload, mapIndex] = await Promise.all([
    fetch(`${base}data/countries.json`).then((response) => response.json()),
    fetch(`${base}data/adjacency.json`).then((response) => response.json()),
    fetch(`${base}data/map-index.json`).then((response) => response.json()),
  ]);
  state.world = {
    countries: countriesPayload.countries,
    neighbors: adjacencyPayload.neighbors,
  };
  state.owners = mapIndex.owners;
  render();
}

function render(): void {
  if (!state.world) {
    app!.innerHTML = `<main class="menu"><section class="menu-card"><p class="lead">Carregando o atlas…</p></section></main>`;
    return;
  }
  if (state.screen === "menu") renderMenu();
  else if (state.screen === "select") renderSelect();
  else renderGame();
}

function renderMenu(): void {
  const save = hasSave();
  app!.innerHTML = `
    <main class="menu">
      <section class="menu-card">
        <p class="eyebrow">Atlas de campanha</p>
        <h1>Conquista Mundial</h1>
        <p class="lead">Escolha um dos 196 países e avance pelo vizinho real: fronteira terrestre, estreito ou, nas ilhas, a costa mais próxima. População, PIB, tropas e terreno entram no combate. Os outros países também atacam.</p>
        <label class="field"><span>Dificuldade</span>
          <select id="difficulty">
            ${Object.entries(DIFFICULTY_LABEL).map(([id, label]) => `<option value="${id}" ${state.difficulty === id ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
        <label class="field"><span>Vitória ao controlar</span>
          <select id="victory">
            <option value="100" ${state.victoryPct === 100 ? "selected" : ""}>100% do mundo</option>
            <option value="75" ${state.victoryPct === 75 ? "selected" : ""}>75% do mundo</option>
            <option value="50" ${state.victoryPct === 50 ? "selected" : ""}>50% do mundo</option>
          </select>
        </label>
        <div class="row">
          <button class="btn primary" id="new-game">Nova campanha</button>
          <button class="btn" id="continue" ${save ? "" : "disabled"}>Continuar</button>
        </div>
      </section>
    </main>
  `;
  app!.querySelector("#difficulty")?.addEventListener("change", (event) => {
    state.difficulty = (event.target as HTMLSelectElement).value as Difficulty;
  });
  app!.querySelector("#victory")?.addEventListener("change", (event) => {
    state.victoryPct = Number((event.target as HTMLSelectElement).value);
  });
  app!.querySelector("#new-game")?.addEventListener("click", () => {
    state.screen = "select";
    state.selected = null;
    state.cameraLocked = false;
    render();
  });
  app!.querySelector("#continue")?.addEventListener("click", () => {
    const saved = loadGame();
    if (!saved) return;
    state.game = saved;
    state.difficulty = saved.difficulty;
    state.victoryPct = saved.victoryPct;
    state.selected = saved.playerId;
    state.screen = "game";
    state.cameraLocked = false;
    render();
  });
}

function filteredCountries(): CountryDef[] {
  const query = state.query.trim().toLocaleLowerCase("pt-BR");
  return (state.world?.countries ?? [])
    .filter((country) => state.continent === "Todos" || country.continent === state.continent)
    .filter((country) => !query || country.name.toLocaleLowerCase("pt-BR").includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function renderSelect(): void {
  const continents = ["Todos", ...new Set(state.world!.countries.map((country) => country.continent).filter(Boolean))];
  const selected = state.selected ? countryById(state.selected) : null;
  app!.innerHTML = `
    <main class="select-layout">
      <header class="topbar">
        <strong>Escolha seu país</strong>
        <button class="btn" id="back">Voltar</button>
      </header>
      <section class="stage">
        <canvas class="map-canvas" id="map"></canvas>
        <div class="picker">
          <input id="search" type="search" placeholder="Buscar país" value="${escapeAttr(state.query)}" />
          <select id="continent">
            ${continents.map((item) => `<option ${item === state.continent ? "selected" : ""}>${item}</option>`).join("")}
          </select>
          <div class="country-list" id="list"></div>
        </div>
      </section>
      <aside class="sheet" id="sheet"></aside>
    </main>
  `;
  fillCountryList();
  renderSelectSheet(selected);
  mountMap("select");
  app!.querySelector("#back")?.addEventListener("click", () => {
    state.screen = "menu";
    render();
  });
  app!.querySelector("#search")?.addEventListener("input", (event) => {
    state.query = (event.target as HTMLInputElement).value;
    fillCountryList();
  });
  app!.querySelector("#continent")?.addEventListener("change", (event) => {
    state.continent = (event.target as HTMLSelectElement).value;
    fillCountryList();
  });
}

function fillCountryList(): void {
  const list = app!.querySelector("#list");
  if (!list) return;
  const rows = filteredCountries();
  list.innerHTML = rows.map((country) => `
    <button data-id="${country.id}">
      ${country.name}<br /><small>${country.continent} · ${fmt.format(country.population)} hab.</small>
    </button>
  `).join("") || `<p class="meta" style="padding:12px">Nenhum país com esse nome.</p>`;
  list.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => selectCountry(button.getAttribute("data-id")));
  });
}

function renderSelectSheet(selected: CountryDef | null): void {
  const sheet = app!.querySelector("#sheet");
  if (!sheet) return;
  if (!selected) {
    sheet.innerHTML = `<p class="eyebrow">196 países</p><h2>Toque no mapa</h2><p class="lead">A lista de 196 junta os 193 membros da ONU, o Vaticano, a Palestina e Taiwan. O Kosovo aparece no mapa junto da Sérvia.</p>`;
    return;
  }
  const neighbors = state.world!.neighbors[selected.id] ?? [];
  sheet.innerHTML = `
    <p class="eyebrow">${selected.continent}</p>
    <h2>${selected.name}</h2>
    <p class="meta">Vizinhos de partida: ${neighbors.length}</p>
    <button class="btn primary block" id="start">Começar com ${selected.name}</button>
    ${statsGrid(selected, null)}
    <div class="chips">
      ${neighbors.map((link) => `<span class="chip">${countryById(link.id).name} · ${kindLabel(link.kind)}${link.km > 0 ? ` · ${fmt.format(link.km)} km` : ""}</span>`).join("")}
    </div>
  `;
  sheet.querySelector("#start")?.addEventListener("click", () => {
    state.game = createGame(state.world!, selected.id, state.difficulty, state.victoryPct);
    state.selected = selected.id;
    state.screen = "game";
    state.cameraLocked = false;
    saveGame(state.game);
    render();
  });
}

function selectCountry(id: string | null): void {
  if (!id) return;
  state.selected = id;
  if (state.screen === "select") {
    renderSelectSheet(countryById(id));
    paintMap();
    const country = countryById(id);
    state.map?.focus(country.lon, country.lat);
  } else {
    paintMap();
    renderGameSheet();
  }
}

function statsGrid(country: CountryDef, territoryTroops: number | null): string {
  return `
    <div class="grid">
      <div class="stat"><span>População (${country.populationYear})</span><b>${fmt.format(country.population)}</b></div>
      <div class="stat"><span>PIB (${country.gdpYear})</span><b>${money.format(country.gdpUsd)}</b></div>
      <div class="stat"><span>Área</span><b>${fmt.format(Math.round(country.areaKm2))} km²</b></div>
      <div class="stat"><span>Forças ativas (${country.forcesYear})</span><b>${fmt.format(country.activeForces)}${country.forcesEstimated ? " *" : ""}</b></div>
      <div class="stat"><span>Gasto militar (${country.spendYear})</span><b>${money.format(country.militarySpendUsd)}${country.spendEstimated ? " *" : ""}</b></div>
      <div class="stat"><span>Qualidade / terreno</span><b>${qualityOf(country).toFixed(2)} / ${terrainDefense(country).toFixed(2)}</b></div>
      ${territoryTroops === null ? "" : `<div class="stat"><span>Tropas no território</span><b>${fmt.format(Math.round(territoryTroops))}</b></div>`}
    </div>
  `;
}

function renderGame(): void {
  if (state.map && state.cameraLocked) state.camera = state.map.camera();
  const game = state.game!;
  const player = countryById(game.playerId);
  app!.innerHTML = `
    <main class="game-layout">
      <header class="topbar">
        <div>
          <strong>${player.name}</strong>
          <div class="stats">
            <span>Turno <b>${game.turn}</b></span>
            <span>Territórios <b>${ownedIds(game, game.playerId).length}/196</b></span>
            <span>Mundo <b>${playerShare(game, state.world!).toFixed(1).replace(".", ",")}%</b></span>
            <span>Tropas <b>${fmt.format(Math.round(totalTroops(game, game.playerId)))}</b></span>
          </div>
        </div>
        <button class="btn" id="menu">Menu</button>
      </header>
      <section class="stage">
        <canvas class="map-canvas" id="map"></canvas>
        ${game.status !== "playing" ? endOverlay(game) : ""}
      </section>
      <aside class="sheet" id="sheet"></aside>
    </main>
  `;
  renderGameSheet();
  mountMap("game");
  app!.querySelector("#menu")?.addEventListener("click", () => {
    if (state.game) saveGame(state.game);
    state.screen = "menu";
    render();
  });
  app!.querySelector("#again")?.addEventListener("click", () => {
    clearSave();
    state.game = null;
    state.screen = "menu";
    render();
  });
}

function endOverlay(game: GameState): string {
  const title = game.status === "victory" ? "O mundo é seu" : "Campanha encerrada";
  const text = game.status === "victory"
    ? "Você atingiu a meta de controle territorial."
    : "Não restou nenhum território sob sua bandeira.";
  return `<div class="overlay"><section class="menu-card"><p class="eyebrow">Fim de jogo</p><h2>${title}</h2><p class="lead">${text}</p><button class="btn primary" id="again">Voltar ao início</button></section></div>`;
}

function renderGameSheet(): void {
  const sheet = app!.querySelector("#sheet");
  const game = state.game;
  if (!sheet || !game || !state.world) return;
  const selectedId = state.selected ?? game.playerId;
  const country = countryById(selectedId);
  const territory = game.territories[selectedId];
  const owner = countryById(territory.owner);
  const attackable = attackableFrom(game, state.world, game.playerId);
  const sources = attackSources(game, state.world, game.playerId, selectedId);
  const neighbors = state.world.neighbors[selectedId] ?? [];
  const canAttack = game.status === "playing" && territory.owner !== game.playerId && sources.length > 0;

  sheet.innerHTML = `
    <p class="eyebrow">${territory.owner === game.playerId ? "Seu território" : `Controlado por ${owner.name}`}</p>
    <h2>${country.name}</h2>
    <p class="meta">Moral ${Math.round(territory.morale)} · Resistência ${Math.round(territory.resistance)} · ${country.hasLandBorder ? "tem fronteira terrestre" : "sem fronteira terrestre"}</p>
    ${game.log[0] ? `<p class="latest ${game.log[0].tone}">T${game.log[0].turn} · ${game.log[0].text}</p>` : ""}
    <div class="row">
      <button class="btn danger" id="attack" ${canAttack ? "" : "disabled"}>${territory.owner === game.playerId ? "Selecione um vizinho" : `Atacar ${country.name}`}</button>
      <button class="btn primary" id="end-turn" ${game.status === "playing" ? "" : "disabled"}>Encerrar turno</button>
    </div>
    <div class="chips">
      ${neighbors.map((link) => {
        const hot = attackable.has(link.id);
        return `<button class="chip ${hot ? "hot" : ""}" data-id="${link.id}">${countryById(link.id).name}</button>`;
      }).join("")}
    </div>
    ${statsGrid(country, territory.troops)}
    <div class="log">
      ${game.log.slice(1, 8).map((entry) => `<p class="${entry.tone}">T${entry.turn} · ${entry.text}</p>`).join("")}
    </div>
    <p class="meta">O ataque sai dos seus territórios vizinhos. Recém-conquistado ou com resistência alta não ataca. * indica estimativa documentada.</p>
  `;
  sheet.querySelectorAll("[data-id]").forEach((button) => {
    button.addEventListener("click", () => selectCountry(button.getAttribute("data-id")));
  });
  sheet.querySelector("#attack")?.addEventListener("click", () => {
    if (!state.game || !state.world || !state.selected) return;
    playerAttack(state.game, state.world, state.selected);
    saveGame(state.game);
    render();
  });
  sheet.querySelector("#end-turn")?.addEventListener("click", () => {
    if (!state.game || !state.world) return;
    endTurn(state.game, state.world);
    saveGame(state.game);
    render();
  });
}

function mountMap(mode: "select" | "game"): void {
  const canvas = app!.querySelector<HTMLCanvasElement>("#map");
  if (!canvas) return;
  const map = new WorldMap(canvas);
  state.map = map;
  map.onPick = (owner) => {
    if (owner) selectCountry(owner);
  };
  void map.load(`${import.meta.env.BASE_URL}data/world-10m.json`, state.owners).then(() => {
    paintMap();
    const focusId = state.selected ?? state.game?.playerId;
    if (mode === "game" && state.cameraLocked && state.camera) {
      map.restoreCamera(state.camera);
    } else if (focusId && mode === "game" && !state.cameraLocked) {
      const country = countryById(focusId);
      map.focus(country.lon, country.lat);
      state.cameraLocked = true;
      state.camera = map.camera();
    }
  });
}

function paintMap(): void {
  const map = state.map;
  if (!map || !state.world) return;
  const game = state.game;
  const highlight = new Set<string>();
  if (game && state.screen === "game") {
    for (const id of attackableFrom(game, state.world, game.playerId).keys()) highlight.add(id);
  }
  map.setPaint({
    selected: state.selected,
    highlight,
    fillFor: (owner) => {
      if (!owner) return "#24343c";
      if (!game || state.screen === "select") {
        return state.selected === owner ? "#d7b56d" : "#8d8474";
      }
      const controller = game.territories[owner]?.owner ?? owner;
      if (controller === game.playerId) return "#1f8a5b";
      if (highlight.has(owner)) return "#a24b45";
      return ownerColor(controller, game.playerId);
    },
  });
}

function escapeAttr(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

void boot();
