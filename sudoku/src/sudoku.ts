import { APP_CONFIG, type Difficulty } from "./config";

export type Cell = {
  value: number;
  given: boolean;
  valid: boolean;
  groupError: boolean;
};

export type Game = {
  size: number;
  boxSize: number;
  difficulty: Difficulty | null;
  blank: boolean;
  cells: Cell[];
  selected: number | null;
  startedAt: number;
};

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function shuffledGroupOrder(size: number, boxSize: number): number[] {
  const groups = shuffled(Array.from({ length: boxSize }, (_, index) => index));
  return groups.flatMap((group) =>
    shuffled(Array.from({ length: boxSize }, (_, index) => index)).map(
      (withinGroup) => group * boxSize + withinGroup,
    ),
  ).slice(0, size);
}

function createSolution(size: number, boxSize: number): number[] {
  const rows = shuffledGroupOrder(size, boxSize);
  const columns = shuffledGroupOrder(size, boxSize);
  const symbols = shuffled(Array.from({ length: size }, (_, index) => index + 1));
  const pattern = (row: number, column: number) =>
    (Math.floor(row / boxSize) + (row % boxSize) * boxSize + column) % size;

  return rows.flatMap((row) =>
    columns.map((column) => symbols[pattern(row, column)]),
  );
}

export function createGame(
  size: number,
  difficulty: Difficulty | null,
  blank: boolean,
): Game {
  const boardConfig = APP_CONFIG.boardSizes.find((board) => board.size === size);
  if (!boardConfig) throw new RangeError(`Unsupported Sudoku board size: ${size}`);

  const solution = blank ? [] : createSolution(size, boardConfig.boxSize);
  const values = blank ? Array(size * size).fill(0) : [...solution];

  if (!blank && difficulty) {
    const desiredClues = Math.max(
      size,
      Math.floor(size * size * APP_CONFIG.difficultyClueRatios[difficulty]),
    );
    const toRemove = size * size - desiredClues;
    for (const index of shuffled(Array.from({ length: values.length }, (_, i) => i)).slice(0, toRemove)) {
      values[index] = 0;
    }
  }

  return {
    size,
    boxSize: boardConfig.boxSize,
    difficulty: blank ? null : difficulty,
    blank,
    cells: values.map((value) => ({
      value,
      given: value !== 0,
      valid: true,
      groupError: false,
    })),
    selected: null,
    startedAt: Date.now(),
  };
}

export function validateGame(game: Game): void {
  for (const cell of game.cells) {
    cell.groupError = false;
    cell.valid = true;
  }

  for (let index = 0; index < game.cells.length; index++) {
    const cell = game.cells[index];
    if (cell.value === 0) continue;

    const row = Math.floor(index / game.size);
    const column = index % game.size;
    const blockRow = Math.floor(row / game.boxSize);
    const blockColumn = Math.floor(column / game.boxSize);

    for (let otherIndex = index + 1; otherIndex < game.cells.length; otherIndex++) {
      const other = game.cells[otherIndex];
      if (other.value !== cell.value) continue;

      const otherRow = Math.floor(otherIndex / game.size);
      const otherColumn = otherIndex % game.size;
      const sameRow = row === otherRow;
      const sameColumn = column === otherColumn;
      const sameBlock =
        blockRow === Math.floor(otherRow / game.boxSize) &&
        blockColumn === Math.floor(otherColumn / game.boxSize);

      if (sameRow || sameColumn || sameBlock) {
        cell.valid = false;
        other.valid = false;
        cell.groupError = true;
        other.groupError = true;
      }
    }
  }
}

export function isGameComplete(game: Game): boolean {
  return game.cells.every((cell) => cell.value !== 0 && cell.valid);
}

export function formatValue(value: number): string {
  return value <= 9 ? String(value) : String.fromCharCode(55 + value);
}

export function parseValue(key: string, size: number): number | null {
  const normalized = key.toUpperCase();
  const value = /^[1-9]$/.test(normalized)
    ? Number(normalized)
    : /^[A-G]$/.test(normalized)
      ? normalized.charCodeAt(0) - 55
      : null;
  return value !== null && value <= size ? value : null;
}
