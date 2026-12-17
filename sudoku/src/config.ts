export type BoardSize = {
  size: number;
  boxSize: number;
  label: string;
};

export type Difficulty = "Easy" | "Medium" | "Hard" | "Expert";
export type BoardStyle = "classic" | "paper" | "glass";
export type ColorScheme = "light" | "dark" | "sage";

export type Settings = {
  volume: number;
  musicVolume: number;
  musicEnabled: boolean;
  boardStyle: BoardStyle;
  colorScheme: ColorScheme;
};

export const APP_CONFIG = {
  storageKeys: {
    settings: "sudoku.settings",
    savedGame: "sudoku.savedGame",
    gameHistory: "sudoku.gameHistory",
  },
  boardSizes: [
    { size: 4, boxSize: 2, label: "4 × 4" },
    { size: 9, boxSize: 3, label: "9 × 9" },
    { size: 16, boxSize: 4, label: "16 × 16" },
  ] satisfies BoardSize[],
  difficulties: ["Easy", "Medium", "Hard", "Expert"] satisfies Difficulty[],
  difficultyClueRatios: {
    Easy: 0.62,
    Medium: 0.5,
    Hard: 0.4,
    Expert: 0.32,
  } satisfies Record<Difficulty, number>,
  defaultGameSetup: {
    size: 9,
    difficulty: "Easy",
    blank: false,
  } satisfies { size: number; difficulty: Difficulty; blank: boolean },
  boardStyles: [
    { id: "classic", name: "Classic", description: "Crisp lines and a calm, balanced grid." },
    { id: "paper", name: "Paper", description: "Warm stationery tones with softly inset cells." },
    { id: "glass", name: "Glass", description: "Layered tiles, luminous accents and a modern finish." },
  ] satisfies { id: BoardStyle; name: string; description: string }[],
  colorSchemes: [
    { id: "light", name: "Daylight" },
    { id: "dark", name: "Midnight" },
    { id: "sage", name: "Sage" },
  ] satisfies { id: ColorScheme; name: string }[],
  defaultSettings: {
    volume: 60,
    musicVolume: 35,
    musicEnabled: true,
    boardStyle: "classic",
    colorScheme: "light",
  } satisfies Settings,
  credits: {
    developer: "0V13TA",
    links: [{ label: "GitHub", href: "https://github.com/0V13TA" }],
  },
} as const;

export function loadSettings(): Settings {
  try {
    const stored = localStorage.getItem(APP_CONFIG.storageKeys.settings);
    if (!stored) return { ...APP_CONFIG.defaultSettings };
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null) {
      return { ...APP_CONFIG.defaultSettings };
    }

    const value = parsed as Partial<Settings>;
    return {
      volume:
        typeof value.volume === "number" && value.volume >= 0 && value.volume <= 100
          ? value.volume
          : APP_CONFIG.defaultSettings.volume,
      musicVolume:
        typeof value.musicVolume === "number" &&
        value.musicVolume >= 0 &&
        value.musicVolume <= 100
          ? value.musicVolume
          : APP_CONFIG.defaultSettings.musicVolume,
      musicEnabled:
        typeof value.musicEnabled === "boolean"
          ? value.musicEnabled
          : APP_CONFIG.defaultSettings.musicEnabled,
      boardStyle: APP_CONFIG.boardStyles.some((style) => style.id === value.boardStyle)
        ? (value.boardStyle as BoardStyle)
        : APP_CONFIG.defaultSettings.boardStyle,
      colorScheme: APP_CONFIG.colorSchemes.some((scheme) => scheme.id === value.colorScheme)
        ? (value.colorScheme as ColorScheme)
        : APP_CONFIG.defaultSettings.colorScheme,
    };
  } catch (error) {
    console.error("Could not load Sudoku settings.", error);
    return { ...APP_CONFIG.defaultSettings };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(APP_CONFIG.storageKeys.settings, JSON.stringify(settings));
  } catch (error) {
    console.error("Could not save Sudoku settings.", error);
  }
}
