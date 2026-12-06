import "./style.css";

export const canvas = document.createElement("div");

type Cell = {
  set: boolean;
  row_pos: number;
  col_pos: number;
  valid: boolean;
  selected: boolean;
}

// NOTE: Row Major
type Board = {
  rows: number; // NOTE: Do not mix it up, this is how many rows there are, not how many blocks are in 1 row
  cols: number; // NOTE: Same thing here.
  width: number;
  height: number;
  cells: Cell[]; // rows * cols
}

// Number of blocks = rows/3 * cols/3

/**
 * @param row - Number of rows available not number of cells in a row
 * @param col - Number of cols available not number of cells in a col
 * @param width - Width of the board
 * @param height - Height of the board
**/
export function create_board(row: number, col: number, width: number, height: number): Board {
  const board: Board = {
    rows: row,
    cols: col,
    width: width,
    height: height,
    cells: [],
  }

  for (let ro = 0; ro < row; ro++) {
    for (let co = 0; co < col; co++) {
      const cell: Cell = {
        set: false,
        valid: true,
        selected: false,
        row_pos: ro,
        col_pos: co,
      }
      board.cells.push(cell)
    }
  }

  return board;
}

export function getCell(board: Board, row_pos: number, col_pos: number): Cell | null {
  if (row_pos < 0 || col_pos < 0 || row_pos >= board.rows || col_pos >= board.rows) return null;
  return board.cells[row_pos * board.cols + col_pos];
}

const board = create_board(9, 9, 700, 600);
console.log(
  board.cells.map((cell, index) => [index, [cell.row_pos, cell.col_pos]])
)
console.log(getCell(board, 3, 8));

