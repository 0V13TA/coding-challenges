import "./style.css";
import {
  APP_CONFIG,
  loadSettings,
  saveSettings,
  type BoardStyle,
  type ColorScheme,
  type Difficulty,
  type Settings,
} from "./config";
import {
  createGame,
  formatValue,
  isGameComplete,
  parseValue,
  validateGame,
  type Game,
} from "./sudoku";

type Screen = "home" | "settings" | "game" | "win";
type GameHistoryEntry = {
  id: string;
  size: number;
  difficulty: Difficulty | null;
  blank: boolean;
  durationMs: number;
  completedAt: number;
};
type AppState = {
  screen: Screen;
  settings: Settings;
  game: Game | null;
  lastWin: GameHistoryEntry | null;
  lastWinSaved: boolean;
  setup: {
    size: number;
    difficulty: Difficulty;
    blank: boolean;
  };
};

const root = document.getElementById("app");
if (!root) throw new Error("Missing #app application root.");

const state: AppState = {
  screen: "home",
  settings: loadSettings(),
  game: null,
  lastWin: null,
  lastWinSaved: true,
  setup: { ...APP_CONFIG.defaultGameSetup },
};

const heroArtNumbers = new Map([
  [1, 1], [3, 2], [5, 3], [6, 4], [8, 5], [10, 6], [11, 7], [14, 8],
  [16, 9], [17, 1], [21, 2], [22, 3], [24, 4], [26, 5], [29, 6],
  [30, 7], [32, 8], [34, 9],
]);
let audioContext: AudioContext | null = null;
const backgroundMusic = new Audio("/yurisa%20in%20forest.mp3");
backgroundMusic.loop = true;
backgroundMusic.preload = "metadata";

function syncBackgroundMusic(): void {
  backgroundMusic.volume = state.settings.musicVolume / 100;
  if (state.screen !== "game" || !state.settings.musicEnabled) {
    backgroundMusic.pause();
    return;
  }
  if (!backgroundMusic.paused) return;
  void backgroundMusic.play().catch((error: unknown) => {
    console.error("Could not play Sudoku background music.", error);
  });
}

function playFeedback(value: number): void {
  if (state.settings.volume === 0 || typeof AudioContext === "undefined") return;
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended") {
      void audioContext.resume().catch((error: unknown) => {
        console.error("Could not resume Sudoku feedback audio.", error);
      });
    }
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.value = 360 + value * 24;
    gain.gain.setValueAtTime((state.settings.volume / 100) * 0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.075);
  } catch (error) {
    console.error("Could not play Sudoku feedback audio.", error);
  }
  syncBackgroundMusic();
}

function readSavedGame(): Game | null {
  try {
    const stored = localStorage.getItem(APP_CONFIG.storageKeys.savedGame);
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null) return null;
    const candidate = parsed as Partial<Game>;
    const board = APP_CONFIG.boardSizes.find(
      (option) => option.size === candidate.size,
    );
    if (
      !board ||
      candidate.boxSize !== board.boxSize ||
      typeof candidate.blank !== "boolean" ||
      !Array.isArray(candidate.cells) ||
      candidate.cells.length !== board.size * board.size
    ) {
      return null;
    }

    const cells = candidate.cells.filter(
      (cell) =>
        typeof cell === "object" &&
        cell !== null &&
        Number.isInteger(cell.value) &&
        cell.value >= 0 &&
        cell.value <= board.size &&
        typeof cell.given === "boolean",
    );
    if (cells.length !== candidate.cells.length) return null;

    const game: Game = {
      size: board.size,
      boxSize: board.boxSize,
      difficulty:
        candidate.difficulty &&
        APP_CONFIG.difficulties.includes(candidate.difficulty)
          ? candidate.difficulty
          : null,
      blank: candidate.blank,
      cells: cells.map((cell) => ({
        value: cell.value,
        given: cell.given,
        valid: true,
        groupError: false,
      })),
      selected:
        Number.isInteger(candidate.selected) &&
        candidate.selected! >= 0 &&
        candidate.selected! < board.size * board.size
          ? candidate.selected!
          : null,
      startedAt:
        typeof candidate.startedAt === "number" &&
        Number.isFinite(candidate.startedAt) &&
        candidate.startedAt > 0
          ? candidate.startedAt
          : Date.now(),
    };
    validateGame(game);
    return game;
  } catch (error) {
    console.error("Could not load the saved Sudoku game.", error);
    return null;
  }
}

function saveGame(): void {
  if (!state.game) return;
  try {
    localStorage.setItem(
      APP_CONFIG.storageKeys.savedGame,
      JSON.stringify(state.game),
    );
  } catch (error) {
    console.error("Could not save the Sudoku game.", error);
  }
}

function readGameHistory(): GameHistoryEntry[] {
  try {
    const stored = localStorage.getItem(APP_CONFIG.storageKeys.gameHistory);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((entry): entry is GameHistoryEntry => {
      if (typeof entry !== "object" || entry === null) return false;
      const candidate = entry as Partial<GameHistoryEntry>;
      return (
        typeof candidate.id === "string" &&
        candidate.id.length > 0 &&
        Number.isInteger(candidate.size) &&
        APP_CONFIG.boardSizes.some((board) => board.size === candidate.size) &&
        typeof candidate.blank === "boolean" &&
        (candidate.blank
          ? candidate.difficulty === null
          : typeof candidate.difficulty === "string" &&
            APP_CONFIG.difficulties.includes(candidate.difficulty)) &&
        typeof candidate.durationMs === "number" &&
        Number.isFinite(candidate.durationMs) &&
        candidate.durationMs >= 0 &&
        typeof candidate.completedAt === "number" &&
        Number.isFinite(candidate.completedAt) &&
        candidate.completedAt > 0 &&
        Number.isFinite(new Date(candidate.completedAt).getTime())
      );
    });
  } catch (error) {
    console.error("Could not load Sudoku game history.", error);
    return [];
  }
}

function saveGameHistory(history: GameHistoryEntry[]): boolean {
  try {
    localStorage.setItem(
      APP_CONFIG.storageKeys.gameHistory,
      JSON.stringify(history),
    );
    return true;
  } catch (error) {
    console.error("Could not save Sudoku game history.", error);
    return false;
  }
}

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.floor(durationMs / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes >= 60) {
    return `${Math.floor(totalMinutes / 60)}h ${String(totalMinutes % 60).padStart(2, "0")}m`;
  }
  return `${totalMinutes}:${String(seconds).padStart(2, "0")}`;
}

function finishGame(): void {
  const game = state.game;
  if (!game || !isGameComplete(game)) return;

  const entry: GameHistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    size: game.size,
    difficulty: game.difficulty,
    blank: game.blank,
    durationMs: Math.max(0, Date.now() - game.startedAt),
    completedAt: Date.now(),
  };
  const history = readGameHistory();
  history.unshift(entry);
  state.lastWinSaved = saveGameHistory(history);
  state.lastWin = entry;
  state.screen = "win";
  try {
    localStorage.removeItem(APP_CONFIG.storageKeys.savedGame);
  } catch (error) {
    console.error("Could not clear the completed Sudoku game.", error);
  }
}

function applySettings(): void {
  root!.dataset.scheme = state.settings.colorScheme;
  root!.dataset.boardStyle = state.settings.boardStyle;
}

function button(
  label: string,
  action: string,
  className = "button button-secondary",
): string {
  return `<button type="button" class="${className}" data-action="${action}">${label}</button>`;
}

function renderHome(): string {
  const resume = readSavedGame();
  return `
    <main class="page home-page">
      <header class="topbar">
        <a class="wordmark" href="#" data-action="home" aria-label="Sudoku home"><span class="brand-mark">S</span><span>Sudoku<span class="brand-period">.</span></span></a>
        ${button("Settings", "settings", "button button-quiet")}
      </header>
      <section class="hero">
        <div class="hero-copy">
          <p class="eyebrow">A little space to think</p>
          <h1>Find your<br /><span>focus.</span></h1>
          <p class="hero-description">A thoughtful Sudoku for a clearer mind. Pick a puzzle, take your time, and enjoy the quiet.</p>
          <div class="hero-actions">
            ${resume ? button("Resume game <span aria-hidden=\"true\">↗</span>", "resume", "button button-primary") : ""}
            <a class="text-link" href="#new-game">Start a new game <span aria-hidden="true">↓</span></a>
          </div>
          <div class="hero-note"><span class="note-dot"></span> No timer. No pressure. Just you and the grid.</div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <div class="art-glow"></div>
          <div class="art-board">${Array.from({ length: 36 }, (_, index) => {
              const value = heroArtNumbers.get(index) ?? "";
              return `<span class="${[8, 16, 25, 30].includes(index) ? "art-highlight" : ""}">${value}</span>`;
            }).join("")}</div>
          <div class="art-caption"><span class="caption-line"></span><span>One move at a time</span></div>
          <span class="art-spark spark-one">✳</span><span class="art-spark spark-two">✳</span>
        </div>
      </section>
      <section class="setup-section" id="new-game">
        <div class="section-heading">
          <div><p class="eyebrow">Make it yours</p><h2>Start a new game</h2></div>
          <span class="section-index">01 / YOUR PUZZLE</span>
        </div>
        <div class="setup-card">
          <div class="setup-options">
            <label class="field-label" for="board-size">Board size</label>
            <select id="board-size" name="size">
              ${APP_CONFIG.boardSizes.map((option) => `<option value="${option.size}" ${state.setup.size === option.size ? "selected" : ""}>${option.label}</option>`).join("")}
            </select>
            <div class="size-hint">Choose how much of a challenge fits your moment.</div>
          </div>
          <div class="setup-options difficulty-option" ${state.setup.blank ? "hidden" : ""}>
            <label class="field-label" for="difficulty">Puzzle difficulty</label>
            <select id="difficulty" name="difficulty" ${state.setup.blank ? "disabled" : ""}>
              ${APP_CONFIG.difficulties.map((difficulty) => `<option value="${difficulty}" ${state.setup.difficulty === difficulty ? "selected" : ""}>${difficulty}</option>`).join("")}
            </select>
            <div class="size-hint">From a gentle warm-up to a deeper challenge.</div>
          </div>
          <div class="setup-options blank-option">
            <label class="blank-choice" for="blank-board">
              <span class="check-wrap"><input id="blank-board" type="checkbox" name="blank" ${state.setup.blank ? "checked" : ""} /><span class="custom-check" aria-hidden="true">✓</span></span>
              <span><strong>Blank board</strong><small>Start fresh and create your own puzzle.</small></span>
            </label>
          </div>
          <button type="button" class="button button-primary start-button" data-action="start">Begin puzzle <span aria-hidden="true">↗</span></button>
        </div>
      </section>
      <footer class="home-footer"><span>Made for a moment of calm.</span><span>Sudoku, at your pace.</span></footer>
    </main>`;
}

function stylePreview(style: BoardStyle): string {
  return `<div class="style-preview preview-${style}" aria-hidden="true">${Array.from({ length: 16 }, (_, index) => `<span class="${[5, 6, 9].includes(index) ? "preview-number" : ""} ${index % 2 === 0 ? "preview-alt" : ""} ${index % 2 === 1 ? "preview-block-right" : ""} ${Math.floor(index / 4) % 2 === 1 ? "preview-block-bottom" : ""}">${[1, 6, 12].includes(index) ? [1, 6, 12].indexOf(index) + 2 : ""}</span>`).join("")}</div>`;
}

function renderGameHistory(): string {
  const history = readGameHistory();
  const fastest = history.reduce<GameHistoryEntry | null>(
    (best, entry) =>
      best === null || entry.durationMs < best.durationMs ? entry : best,
    null,
  );
  const niches = APP_CONFIG.boardSizes.flatMap((board) => [
    ...APP_CONFIG.difficulties.map((difficulty) => ({
      size: board.size,
      difficulty,
      blank: false,
      label: `${board.label} · ${difficulty}`,
    })),
    {
      size: board.size,
      difficulty: null,
      blank: true,
      label: `${board.label} · Blank board`,
    },
  ]);
  const nicheRows = niches
    .map((niche) => {
      const wins = history.filter(
        (entry) =>
          entry.size === niche.size &&
          entry.blank === niche.blank &&
          (niche.blank || entry.difficulty === niche.difficulty),
      );
      const fastestWin = wins.reduce<GameHistoryEntry | null>(
        (best, entry) =>
          best === null || entry.durationMs < best.durationMs ? entry : best,
        null,
      );
      return `<tr><th scope="row">${niche.label}</th><td>${wins.length}</td><td>${fastestWin ? formatDuration(fastestWin.durationMs) : "—"}</td></tr>`;
    })
    .join("");
  const recentGames = history.slice(0, 20);
  const historyContent = recentGames.length
    ? `<ol class="history-list">${recentGames
        .map((entry) => {
          const board = APP_CONFIG.boardSizes.find(
            (option) => option.size === entry.size,
          )!;
          const niche = entry.blank
            ? "Blank board"
            : `${entry.difficulty ?? "Puzzle"} difficulty`;
          const date = new Date(entry.completedAt).toLocaleDateString();
          return `<li><div><strong>${board.label} · ${niche}</strong><span>${date}</span></div><strong class="history-time">${formatDuration(entry.durationMs)}</strong></li>`;
        })
        .join("")}</ol>`
    : '<p class="history-empty">Your completed games will appear here.</p>';

  return `
    <section class="settings-section history-section">
    <div class="setting-heading"><div><span class="setting-number">05</span><div><h2>Game history</h2><p>Your wins, times, and best runs on this device.</p></div></div></div>
      <div class="history-summary">
        <article><span>Games won</span><strong>${history.length}</strong></article>
        <article><span>Fastest solve</span><strong>${fastest ? formatDuration(fastest.durationMs) : "—"}</strong></article>
      </div>
      <h3 class="history-subheading">Wins by puzzle type</h3>
      <div class="history-table-wrap"><table class="history-table"><thead><tr><th scope="col">Puzzle type</th><th scope="col">Wins</th><th scope="col">Fastest</th></tr></thead><tbody>${nicheRows}</tbody></table></div>
      <h3 class="history-subheading">Recent completions</h3>
      ${historyContent}
    </section>`;
}

function renderSettings(): string {
  const creditLinks = APP_CONFIG.credits.links
    .map(
      (link) =>
        `<a href="${link.href}" target="_blank" rel="noopener noreferrer">${link.label}<span aria-hidden="true"> ↗</span></a>`,
    )
    .join("");
  return `
    <main class="page settings-page">
      <header class="topbar">
        <a class="wordmark" href="#" data-action="home"><span class="brand-mark">S</span><span>Sudoku<span class="brand-period">.</span></span></a>
        ${button("← Back home", "home", "button button-quiet")}
      </header>
      <section class="settings-intro"><p class="eyebrow">Your space, your way</p><h1>Settings<span class="brand-period">.</span></h1><p>Make yourself at home. Your preferences are saved automatically.</p></section>
      <section class="settings-section">
        <div class="setting-heading"><div><span class="setting-number">01</span><div><h2>Sound</h2><p>Adjust the gentle feedback tone when you enter a number.</p></div></div><span class="volume-value">${state.settings.volume}%</span></div>
        <label class="volume-control"><span class="sr-only">Game volume</span><input type="range" min="0" max="100" step="1" value="${state.settings.volume}" data-setting="volume" style="--range-progress:${state.settings.volume}%" /><span class="volume-ends"><span>Quiet</span><span>Full</span></span></label>
      </section>
      <section class="settings-section">
        <div class="setting-heading"><div><span class="setting-number">02</span><div><h2>Background music</h2><p>Play the music track during your Sudoku games.</p></div></div><div class="music-setting-actions"><button type="button" class="music-toggle ${state.settings.musicEnabled ? "is-on" : ""}" data-action="music-toggle" aria-pressed="${state.settings.musicEnabled}">${state.settings.musicEnabled ? "On" : "Off"}</button><span class="volume-value music-volume-value">${state.settings.musicVolume}%</span></div></div>
        <label class="volume-control"><span class="sr-only">Music volume</span><input type="range" min="0" max="100" step="1" value="${state.settings.musicVolume}" data-setting="music-volume" style="--range-progress:${state.settings.musicVolume}%" /><span class="volume-ends"><span>Quiet</span><span>Full</span></span></label>
      </section>
      <section class="settings-section">
        <div class="setting-heading"><div><span class="setting-number">03</span><div><h2>Board style</h2><p>Choose the feeling of your grid.</p></div></div></div>
        <div class="style-options">
          ${APP_CONFIG.boardStyles.map((style) => `<button type="button" class="style-card ${state.settings.boardStyle === style.id ? "is-selected" : ""}" data-action="board-style" data-value="${style.id}" aria-pressed="${state.settings.boardStyle === style.id}">${stylePreview(style.id)}<span class="style-card-info"><strong>${style.name}</strong><span>${style.description}</span></span><span class="style-selected-mark" aria-hidden="true">✓</span></button>`).join("")}
        </div>
      </section>
      <section class="settings-section">
        <div class="setting-heading"><div><span class="setting-number">04</span><div><h2>Color scheme</h2><p>One palette for the whole application.</p></div></div></div>
        <div class="scheme-options">
          ${APP_CONFIG.colorSchemes.map((scheme) => `<button type="button" class="scheme-card scheme-${scheme.id} ${state.settings.colorScheme === scheme.id ? "is-selected" : ""}" data-action="color-scheme" data-value="${scheme.id}" aria-pressed="${state.settings.colorScheme === scheme.id}"><span class="scheme-swatch"><i></i><i></i><i></i></span><span>${scheme.name}</span>${state.settings.colorScheme === scheme.id ? '<span class="scheme-check" aria-hidden="true">✓</span>' : ""}</button>`).join("")}
        </div>
      </section>
      ${renderGameHistory()}
      <section class="credits-section"><div class="credits-mark" aria-hidden="true">✳</div><div><p class="eyebrow">A small thank you</p><h2>Made with care by ${APP_CONFIG.credits.developer}.</h2><p>Built for curious minds and quiet moments.</p><div class="credit-links">${creditLinks}</div></div></section>
      <footer class="home-footer"><span>Made for a moment of calm.</span><span>Sudoku, at your pace.</span></footer>
    </main>`;
}

function renderGame(): string {
  const game = state.game;
  if (!game) return renderHome();
  const cells = game.cells
    .map((cell, index) => {
      const row = Math.floor(index / game.size);
      const column = index % game.size;
      const selectedCell = game.selected === index;
      const selectedValue = game.selected === null ? 0 : game.cells[game.selected].value;
      const related =
        game.selected !== null &&
        !selectedCell &&
        (row === Math.floor(game.selected / game.size) ||
          column === game.selected % game.size ||
          (Math.floor(row / game.boxSize) === Math.floor(game.selected / game.size / game.boxSize) &&
            Math.floor(column / game.boxSize) ===
              Math.floor((game.selected % game.size) / game.boxSize)));
      const classes = [
        "sudoku-cell",
        selectedCell ? "is-selected" : "",
        related ? "is-related" : "",
        cell.value !== 0 && selectedValue === cell.value ? "is-matching" : "",
        cell.groupError ? "has-conflict" : "",
        !cell.valid ? "is-invalid" : "",
        cell.given ? "is-given" : "",
        (column + 1) % game.boxSize === 0 && column + 1 < game.size
          ? "block-right"
          : "",
        (row + 1) % game.boxSize === 0 && row + 1 < game.size
          ? "block-bottom"
          : "",
      ]
        .filter(Boolean)
        .join(" ");
      const value = cell.value ? formatValue(cell.value) : "";
      return `<button type="button" class="${classes}" data-cell="${index}" aria-label="Row ${row + 1}, column ${column + 1}${value ? `, ${value}` : ", empty"}${cell.given ? ", given" : ""}" aria-pressed="${selectedCell}" ${cell.given ? 'data-given="true"' : ""}>${value}</button>`;
    })
    .join("");
  const numbers = Array.from({ length: game.size }, (_, index) => {
    const value = index + 1;
    const counts = game.cells.filter((cell) => cell.value === value).length;
    return `<button type="button" class="number-key" data-value="${value}" aria-label="Enter ${formatValue(value)}">${formatValue(value)}${game.size === 9 ? `<span class="number-count">${Math.max(0, game.size - counts)}</span>` : ""}</button>`;
  }).join("");

  return `
    <main class="page game-page">
      <header class="topbar">
        <a class="wordmark" href="#" data-action="home"><span class="brand-mark">S</span><span>Sudoku<span class="brand-period">.</span></span></a>
        <div class="game-top-actions"><button type="button" class="button button-quiet music-game-toggle" data-action="music-toggle" aria-label="${state.settings.musicEnabled ? "Turn music off" : "Turn music on"}" aria-pressed="${state.settings.musicEnabled}">♫ ${state.settings.musicEnabled ? "On" : "Off"}</button>${button("Settings", "settings", "button button-quiet")}${button("New game", "home", "button button-secondary")}</div>
      </header>
      <section class="game-heading"><div><p class="eyebrow">${game.blank ? "MAKE YOUR OWN" : `${game.difficulty ?? "Puzzle"} PUZZLE`} · ${game.size} × ${game.size}</p><h1>${game.blank ? "Your canvas." : "Take it one move at a time."}</h1></div><span class="game-status"><span class="status-dot"></span><span>${game.blank ? "Blank board" : "In progress"}</span><span class="game-timer" data-started-at="${game.startedAt}">${formatDuration(Date.now() - game.startedAt)}</span></span></section>
      <section class="game-layout">
        <div class="board-wrap"><div class="sudoku-board" style="--board-size:${game.size}" role="grid" aria-label="${game.size} by ${game.size} Sudoku board">${cells}</div></div>
        <aside class="game-tools">
          <div class="tool-heading"><span class="tool-icon">✳</span><div><h2>Your turn</h2><p>Choose a cell, then a number.</p></div></div>
          <div class="number-pad" aria-label="Number keypad">${numbers}</div>
          <div class="tool-actions">${button("Erase entry", "erase", "button button-secondary")}</div>
          <div class="game-tip"><span aria-hidden="true">⌘</span><p><strong>A small tip</strong><br />Use your keyboard to move around and enter numbers. Press <kbd>Delete</kbd> to erase.</p></div>
          <div class="game-legend"><span><i class="legend-given"></i>Starting number</span><span><i class="legend-conflict"></i>Check this entry</span></div>
        </aside>
      </section>
      <footer class="game-footer">${button("← Home", "home", "button button-quiet")}<span>Your progress is saved on this device.</span></footer>
    </main>`;
}

function renderWin(): string {
  const win = state.lastWin;
  if (!win) return renderHome();
  const board = APP_CONFIG.boardSizes.find((option) => option.size === win.size);
  const puzzleType = win.blank
    ? `${board?.label ?? `${win.size} × ${win.size}`} blank board`
    : `${board?.label ?? `${win.size} × ${win.size}`} · ${win.difficulty ?? "Puzzle"}`;
  return `
    <main class="page win-page">
      <header class="topbar">
        <a class="wordmark" href="#" data-action="home"><span class="brand-mark">S</span><span>Sudoku<span class="brand-period">.</span></span></a>
        ${button("Settings", "settings", "button button-quiet")}
      </header>
      <section class="win-content">
        <div class="win-mark" aria-hidden="true">✓</div>
        <p class="eyebrow">Puzzle complete</p>
        <h1>You did it<span class="brand-period">.</span></h1>
        <p class="win-description">Every number is in its place. Take a moment to enjoy that.</p>
        <div class="win-stats">
          <div><span>Time</span><strong>${formatDuration(win.durationMs)}</strong></div>
          <div><span>Puzzle</span><strong>${puzzleType}</strong></div>
        </div>
        <div class="win-actions">
          ${button("Play again", "start", "button button-primary")}
          ${button("Back to home", "home", "button button-secondary")}
        </div>
        <p class="win-footnote">${state.lastWinSaved ? "Your win has been added to Game history in Settings." : "Your win could not be saved to Game history on this device."}</p>
      </section>
    </main>`;
}

function render(): void {
  applySettings();
  root!.innerHTML =
    state.screen === "settings"
      ? renderSettings()
      : state.screen === "game"
        ? renderGame()
        : state.screen === "win"
          ? renderWin()
          : renderHome();
  if (state.screen === "game") {
    const timer = root!.querySelector<HTMLElement>(".game-timer");
    if (timer && state.game) {
      timer.textContent = formatDuration(Date.now() - state.game.startedAt);
    }
  }
}

window.setInterval(() => {
  if (state.screen !== "game" || !state.game) return;
  const timer = root!.querySelector<HTMLElement>(".game-timer");
  if (timer) {
    timer.textContent = formatDuration(Date.now() - state.game.startedAt);
  }
}, 1000);

function updateSetupFromForm(target: HTMLInputElement | HTMLSelectElement): void {
  if (target.name === "size") state.setup.size = Number(target.value);
  if (target.name === "difficulty") state.setup.difficulty = target.value as Difficulty;
  if (target.name === "blank" && target instanceof HTMLInputElement) {
    state.setup.blank = target.checked;
    render();
  }
}

root.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
  if (target.name === "size" || target.name === "difficulty" || target.name === "blank") {
    updateSetupFromForm(target);
  }
});

root.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.dataset.setting === "music-volume") {
    state.settings.musicVolume = Number(target.value);
    saveSettings(state.settings);
    target.style.setProperty("--range-progress", `${state.settings.musicVolume}%`);
    const value = root!.querySelector(".music-volume-value");
    if (value) value.textContent = `${state.settings.musicVolume}%`;
    syncBackgroundMusic();
    return;
  }
  if (target.dataset.setting !== "volume") return;
  state.settings.volume = Number(target.value);
  saveSettings(state.settings);
  const value = root!.querySelector(".volume-value");
  if (value) value.textContent = `${state.settings.volume}%`;
  target.style.setProperty("--range-progress", `${state.settings.volume}%`);
});

root.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const cellButton = target.closest<HTMLButtonElement>("[data-cell]");
  if (cellButton && state.screen === "game" && state.game) {
    state.game.selected = Number(cellButton.dataset.cell);
    render();
    return;
  }

  const actionButton = target.closest<HTMLElement>("[data-action]");
  if (!actionButton) return;
  const action = actionButton.dataset.action;

  if (action === "home") state.screen = "home";
  if (action === "settings") state.screen = "settings";
  if (action === "music-toggle") {
    state.settings.musicEnabled = !state.settings.musicEnabled;
    saveSettings(state.settings);
    syncBackgroundMusic();
  }
  if (action === "start") {
    state.game = createGame(
      state.setup.size,
      state.setup.difficulty,
      state.setup.blank,
    );
    state.lastWin = null;
    state.lastWinSaved = true;
    state.screen = "game";
    saveGame();
  }
  if (action === "resume") {
    state.game = readSavedGame();
    state.screen = state.game ? "game" : "home";
  }
  if (action === "board-style") {
    const style = actionButton.dataset.value as BoardStyle;
    if (APP_CONFIG.boardStyles.some((option) => option.id === style)) {
      state.settings.boardStyle = style;
      saveSettings(state.settings);
    }
  }
  if (action === "color-scheme") {
    const scheme = actionButton.dataset.value as ColorScheme;
    if (APP_CONFIG.colorSchemes.some((option) => option.id === scheme)) {
      state.settings.colorScheme = scheme;
      saveSettings(state.settings);
    }
  }
  if (action === "erase" && state.game?.selected !== null && state.game) {
    const cell = state.game.cells[state.game.selected!];
    if (!cell.given) {
      cell.value = 0;
      playFeedback(1);
    }
    validateGame(state.game);
    saveGame();
  }
  render();
});

function enterValue(value: number): void {
  const game = state.game;
  if (!game || game.selected === null) return;
  const cell = game.cells[game.selected];
  if (cell.given) return;
  cell.value = value;
  playFeedback(value);
  validateGame(game);
  if (isGameComplete(game)) {
    finishGame();
  } else {
    saveGame();
  }
  render();
}

root.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const keyButton = target.closest<HTMLButtonElement>(".number-key");
  if (keyButton?.dataset.value) enterValue(Number(keyButton.dataset.value));
});

document.addEventListener("keydown", (event) => {
  if (state.screen !== "game" || !state.game) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const game = state.game;
  const selected = game.selected ?? 0;
  const row = Math.floor(selected / game.size);
  const column = selected % game.size;
  let next = selected;

  switch (event.key) {
    case "ArrowRight":
      next = row * game.size + Math.min(game.size - 1, column + 1);
      break;
    case "ArrowLeft":
      next = row * game.size + Math.max(0, column - 1);
      break;
    case "ArrowDown":
      next = Math.min(game.size - 1, row + 1) * game.size + column;
      break;
    case "ArrowUp":
      next = Math.max(0, row - 1) * game.size + column;
      break;
    case "Backspace":
    case "Delete":
      event.preventDefault();
      if (!game.cells[selected].given) game.cells[selected].value = 0;
      validateGame(game);
      saveGame();
      render();
      return;
    default: {
      const value = parseValue(event.key, game.size);
      if (value !== null) {
        event.preventDefault();
        enterValue(value);
        return;
      }
      return;
    }
  }
  event.preventDefault();
  game.selected = next;
  saveGame();
  render();
});

render();
