import "./style.css";
// TODO: Change selected cell to Cell type instead of HTMLParagraphElement DONE
// TODO: Remove set and use value is Cell to determine whether a cell is set

type Cell = {
  value: number;
  given: boolean;
  valid: boolean;
  row_pos: number;
  col_pos: number;
  group_error: boolean;
};

// NOTE: Row Major
type Board = {
  rows: number; // NOTE: Do not mix it up, this is how many rows there are, not how many blocks are in 1 row
  cols: number; // NOTE: Same thing here.
  width: number;
  height: number;
  cells: Cell[]; // rows * cols
  selected_cell: [number, number] | null;
};
/**
 * @param row - Number of rows available not number of cells in a row
 * @param col - Number of cols available not number of cells in a col
 * @param width - Width of the board
 * @param height - Height of the board
 **/
function create_board(
  row: number,
  col: number,
  width: number,
  height: number,
): Board {
  const board: Board = {
    rows: row,
    cols: col,
    width: width,
    height: height,
    cells: [],
    selected_cell: null,
  };

  for (let ro = 0; ro < row; ro++) {
    for (let co = 0; co < col; co++) {
      const cell: Cell = {
        value: 0,
        valid: true,
        given: false, // For puzzle generation and stuffs. Give it special color
        group_error: false,
        row_pos: ro,
        col_pos: co,
      };
      board.cells.push(cell);
    }
  }

  return board;
}

function get_info_from_cell(
  p: HTMLParagraphElement,
): [row_pos: number, col_pos: number] | null {
  const row_pos = parseInt(p.dataset.row_pos ?? "-1");
  const col_pos = parseInt(p.dataset.col_pos ?? "-1");
  if (row_pos < 0 || col_pos < 0) return null;
  return [row_pos, col_pos];
}

function get_cell(board: Board, row_pos: number, col_pos: number): Cell | null {
  if (
    row_pos < 0 ||
    col_pos < 0 ||
    row_pos >= board.rows ||
    col_pos >= board.cols
  )
    return null;
  return board.cells[row_pos * board.cols + col_pos];
}

function get_cell_element(
  board: Board,
  canvas: HTMLDivElement,
  row_pos: number,
  col_pos: number,
): HTMLParagraphElement | null {
  if (
    row_pos < 0 ||
    col_pos < 0 ||
    row_pos >= board.rows ||
    col_pos >= board.cols
  )
    return null;
  return canvas.children.item(
    row_pos * board.cols + col_pos,
  ) as HTMLParagraphElement;
}

// Number of blocks = rows/3 * cols/3
// Theory: Truncated Division can help a lot
// Row_Pos / 3 truncated will give what box in the rows it is part of.
// Col_Pos / 3 truncated will give what box in the columns it is part of.
function get_block(board: Board, cell: Cell): Cell[] {
  const block_pos = [
    Math.trunc(cell.row_pos / 3),
    Math.trunc(cell.col_pos / 3),
  ];
  const block: Cell[] = [];

  for (const cell of board.cells) {
    const cell_block_pos = [
      Math.trunc(cell.row_pos / 3),
      Math.trunc(cell.col_pos / 3),
    ];
    if (
      block_pos[0] === cell_block_pos[0] &&
      block_pos[1] === cell_block_pos[1]
    )
      block.push(cell);
  }

  return block;
}

function get_column(board: Board, cell: Cell): Cell[] {
  const column: Cell[] = [];

  for (const cel of board.cells) {
    if (cel.col_pos === cell.col_pos) column.push(cel);
  }

  return column;
}

function get_row(board: Board, cell: Cell): Cell[] {
  const row: Cell[] = [];

  for (const cel of board.cells) {
    if (cel.row_pos === cell.row_pos) row.push(cel);
  }

  return row;
}

function populate_html_board(board: Board, canvas: HTMLDivElement) {
  canvas.style.width = `${board.width + 4}px`;
  canvas.style.height = `${board.height + 4}px`;
  for (const cell of board.cells) {
    const p = document.createElement("p");
    p.style.width = `${board.width / board.cols}px`;
    p.style.height = `${board.height / board.rows}px`;
    p.style.fontSize = "3.5rem";
    p.style.textAlign = "center";
    p.style.alignContent = "center";
    p.style.border = "1px solid #afafaf";
    p.style.cursor = "cell";
    p.dataset.col_pos = cell.col_pos.toString();
    p.dataset.row_pos = cell.row_pos.toString();

    if ((cell.row_pos + 1) % 3 === 0) p.style.borderRight = "1px solid black";
    if ((cell.row_pos + 1) % 3 === 1) p.style.borderLeft = "1px solid black";
    if ((cell.col_pos + 1) % 3 === 0) p.style.borderBottom = "1px solid black";
    if ((cell.col_pos + 1) % 3 === 1) p.style.borderTop = "1px solid black";

    canvas.appendChild(p);
  }
}

function update_html_board(board: Board, canvas: HTMLDivElement) {
  for (let i = 0; i < board.cells.length; i++) {
    const cell = board.cells[i];
    const p = canvas.children.item(i) as HTMLParagraphElement | null;
    if (p) p.textContent = cell.value === 0 ? "" : cell.value.toString();

    if (p) {
      p.style.background = "";
      p.style.border = "1px solid #afafaf";
      if ((cell.row_pos + 1) % 3 === 0) p.style.borderRight = "1px solid black";
      if ((cell.row_pos + 1) % 3 === 1) p.style.borderLeft = "1px solid black";
      if ((cell.col_pos + 1) % 3 === 0)
        p.style.borderBottom = "1px solid black";
      if ((cell.col_pos + 1) % 3 === 1) p.style.borderTop = "1px solid black";
    }

    if (cell.group_error && p) p.style.background = "#ffaaaa";
    if (!cell.valid && p) p.style.background = "#ff0000"; // So it can override things, stupid boi you were using an else, both states can exist at the same time
  }

  if (board.selected_cell) {
    const p = get_cell_element(
      board,
      canvas,
      board.selected_cell[0],
      board.selected_cell[1],
    );
    if (p) {
      p.style.border = "1px solid rgb(255, 48, 0)";
      const cell = get_cell(board, ...board.selected_cell);
      if (cell?.valid) p.style.background = "#ff8600";
    }
  }
}

const canvas = document.createElement("div");
canvas.setAttribute("id", "canvas");
document.getElementById("app")?.appendChild(canvas);

const board = create_board(9, 9, 500, 500);
populate_html_board(board, canvas);
update_html_board(board, canvas);

canvas.addEventListener(
  "click",
  (e) => {
    const p = e.target as HTMLParagraphElement | null;
    if (!(p instanceof HTMLParagraphElement)) return;

    board.selected_cell = get_info_from_cell(p);
    update_html_board(board, canvas);
  },
  true,
);

function validate(board: Board) {
  for (const cell of board.cells) {
    cell.group_error = false;
    cell.valid = true;
  }

  for (const cell of board.cells) {
    if (cell.value === 0) continue;

    for (const group of [
      get_row(board, cell),
      get_column(board, cell),
      get_block(board, cell),
    ]) {
      if (group.some((other) => other !== cell && other.value === cell.value)) {
        cell.valid = false;
        group.forEach((c) => (c.group_error = true));
      }
    }
  }
}

addEventListener("keyup", (e) => {
  if (
    e.key === "ArrowRight" ||
    e.key === "ArrowLeft" ||
    e.key === "ArrowUp" ||
    e.key === "ArrowDown"
  ) {
    if (!board.selected_cell) board.selected_cell = [0, 0];
    const selected_cell = board.selected_cell;

    // Movement
    switch (e.key) {
      case "ArrowRight":
        if (selected_cell![0] + 1 >= board.rows) break;
        board.selected_cell = [selected_cell![0] + 1, selected_cell![1]];
        break;
      case "ArrowLeft":
        if (selected_cell![0] - 1 < 0) break;
        board.selected_cell = [selected_cell![0] - 1, selected_cell![1]];
        break;
      case "ArrowDown":
        if (selected_cell![1] + 1 >= board.cols) break;
        board.selected_cell = [selected_cell![0], selected_cell![1] + 1];
        break;
      case "ArrowUp":
        if (selected_cell![1] - 1 < 0) break;
        board.selected_cell = [selected_cell![0], selected_cell![1] - 1];
        break;
    }
  }

  if (e.key.match(/^[1-9]$/) && board.selected_cell) {
    const cell = get_cell_element(board, canvas, ...board.selected_cell);

    if (cell && board.selected_cell)
      get_cell(board, board.selected_cell![0], board.selected_cell![1])!.value =
        parseInt(e.key);
  }

  if ((e.key === "Backspace" || e.key === "Delete") && board.selected_cell) {
    get_cell(board, ...board.selected_cell)!.value = 0;
  }
  validate(board);
  update_html_board(board, canvas);
});
