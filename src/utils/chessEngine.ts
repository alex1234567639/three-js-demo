export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";

export interface Piece {
  type: PieceType;
  color: Color;
  id: string;
}

export interface Square {
  file: number;
  rank: number;
}

export interface CastlingRights {
  whiteKingSide: boolean;
  whiteQueenSide: boolean;
  blackKingSide: boolean;
  blackQueenSide: boolean;
}

export interface Move {
  from: Square;
  to: Square;
  promotion?: PieceType;
  isCastle?: boolean;
  isEnPassant?: boolean;
  capturedId?: string;
}

export interface ChessState {
  board: (Piece | null)[][];
  turn: Color;
  enPassantTarget: Square | null;
  castling: CastlingRights;
}

const FILES = "abcdefgh";

export function squareKey(file: number, rank: number): string {
  return `${file},${rank}`;
}

export function squareLabel(file: number, rank: number): string {
  return `${FILES[file]}${rank + 1}`;
}

export function parsePieceName(name: string): { type: PieceType; color: Color } | null {
  const pawnMatch = name.match(/^Pawn_Body_(W|B)/);
  if (pawnMatch) {
    return { type: "p", color: pawnMatch[1] === "W" ? "w" : "b" };
  }

  const match = name.match(/^(King|Queen|Castle|Knight|Bishop)_(W|B)/);
  if (!match) return null;

  const typeMap: Record<string, PieceType> = {
    King: "k",
    Queen: "q",
    Castle: "r",
    Knight: "n",
    Bishop: "b",
  };

  return {
    type: typeMap[match[1]],
    color: match[2] === "W" ? "w" : "b",
  };
}

export function createInitialState(
  occupancy: Map<string, string>
): ChessState {
  const board: (Piece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null)
  );

  occupancy.forEach((pieceId, key) => {
    const [file, rank] = key.split(",").map(Number);
    const parsed = parsePieceName(pieceId);
    if (!parsed) return;
    board[rank][file] = { ...parsed, id: pieceId };
  });

  return {
    board,
    turn: "w",
    enPassantTarget: null,
    castling: {
      whiteKingSide: true,
      whiteQueenSide: true,
      blackKingSide: true,
      blackQueenSide: true,
    },
  };
}

function inBounds(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

function cloneBoard(board: (Piece | null)[][]): (Piece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function getPiece(board: (Piece | null)[][], square: Square): Piece | null {
  if (!inBounds(square.file, square.rank)) return null;
  return board[square.rank][square.file];
}

function setPiece(
  board: (Piece | null)[][],
  square: Square,
  piece: Piece | null
) {
  board[square.rank][square.file] = piece;
}

function opponent(color: Color): Color {
  return color === "w" ? "b" : "w";
}

function findKingSquare(board: (Piece | null)[][], color: Color): Square | null {
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = board[rank][file];
      if (piece?.type === "k" && piece.color === color) {
        return { file, rank };
      }
    }
  }
  return null;
}

function directionAttacks(
  board: (Piece | null)[][],
  from: Square,
  deltas: Array<[number, number]>,
  attackerColor: Color,
  slidingTypes: PieceType[]
): boolean {
  for (const [df, dr] of deltas) {
    let file = from.file + df;
    let rank = from.rank + dr;

    while (inBounds(file, rank)) {
      const piece = board[rank][file];
      if (piece) {
        if (piece.color === attackerColor && slidingTypes.includes(piece.type)) {
          return true;
        }
        break;
      }
      file += df;
      rank += dr;
    }
  }
  return false;
}

export function isSquareAttacked(
  board: (Piece | null)[][],
  square: Square,
  byColor: Color
): boolean {
  const knightMoves: Array<[number, number]> = [
    [1, 2],
    [2, 1],
    [2, -1],
    [1, -2],
    [-1, -2],
    [-2, -1],
    [-2, 1],
    [-1, 2],
  ];

  for (const [df, dr] of knightMoves) {
    const file = square.file + df;
    const rank = square.rank + dr;
    if (!inBounds(file, rank)) continue;
    const piece = board[rank][file];
    if (piece?.color === byColor && piece.type === "n") return true;
  }

  const pawnDir = byColor === "w" ? 1 : -1;
  for (const df of [-1, 1]) {
    const file = square.file + df;
    const rank = square.rank + pawnDir;
    if (!inBounds(file, rank)) continue;
    const piece = board[rank][file];
    if (piece?.color === byColor && piece.type === "p") return true;
  }

  const kingMoves: Array<[number, number]> = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  for (const [df, dr] of kingMoves) {
    const file = square.file + df;
    const rank = square.rank + dr;
    if (!inBounds(file, rank)) continue;
    const piece = board[rank][file];
    if (piece?.color === byColor && piece.type === "k") return true;
  }

  if (
    directionAttacks(
      board,
      square,
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ],
      byColor,
      ["r", "q"]
    )
  ) {
    return true;
  }

  if (
    directionAttacks(
      board,
      square,
      [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ],
      byColor,
      ["b", "q"]
    )
  ) {
    return true;
  }

  return false;
}

export function isInCheck(board: (Piece | null)[][], color: Color): boolean {
  const kingSquare = findKingSquare(board, color);
  if (!kingSquare) return false;
  return isSquareAttacked(board, kingSquare, opponent(color));
}

function canCastle(
  state: ChessState,
  color: Color,
  kingSide: boolean
): boolean {
  const rank = color === "w" ? 0 : 7;
  const kingFile = 4;
  const rookFile = kingSide ? 7 : 0;
  const step = kingSide ? 1 : -1;

  const canKingSide = color === "w" ? state.castling.whiteKingSide : state.castling.blackKingSide;
  const canQueenSide = color === "w" ? state.castling.whiteQueenSide : state.castling.blackQueenSide;
  if (kingSide ? !canKingSide : !canQueenSide) return false;

  const king = getPiece(state.board, { file: kingFile, rank });
  const rook = getPiece(state.board, { file: rookFile, rank });
  if (king?.type !== "k" || king.color !== color) return false;
  if (rook?.type !== "r" || rook.color !== color) return false;

  for (let file = kingFile + step; file !== rookFile; file += step) {
    if (getPiece(state.board, { file, rank })) return false;
  }

  for (let file = kingFile; kingSide ? file <= kingFile + 2 : file >= kingFile - 2; file += step) {
    if (isSquareAttacked(state.board, { file, rank }, opponent(color))) {
      return false;
    }
  }

  return true;
}

function generatePseudoMoves(state: ChessState, from: Square): Move[] {
  const piece = getPiece(state.board, from);
  if (!piece) return [];

  const moves: Move[] = [];
  const { board, enPassantTarget } = state;
  const promotionTypes: PieceType[] = ["q", "r", "b", "n"];
  const pushMove = (to: Square, extra: Partial<Move> = {}) => {
    moves.push({ from, to, ...extra });
  };
  const pushPromotionMoves = (to: Square, extra: Partial<Move> = {}) => {
    promotionTypes.forEach((promotion) => {
      pushMove(to, { ...extra, promotion });
    });
  };

  const targetIsEnemyOrEmpty = (to: Square) => {
    const target = getPiece(board, to);
    return !target || target.color !== piece.color;
  };

  const addRay = (df: number, dr: number, canCapture = true) => {
    let file = from.file + df;
    let rank = from.rank + dr;
    while (inBounds(file, rank)) {
      const target = getPiece(board, { file, rank });
      if (!target) {
        pushMove({ file, rank });
      } else {
        if (canCapture && target.color !== piece.color) {
          pushMove({ file, rank }, { capturedId: target.id });
        }
        break;
      }
      file += df;
      rank += dr;
    }
  };

  switch (piece.type) {
    case "p": {
      const dir = piece.color === "w" ? 1 : -1;
      const startRank = piece.color === "w" ? 1 : 6;
      const promoRank = piece.color === "w" ? 7 : 0;

      const oneForward = { file: from.file, rank: from.rank + dir };
      if (inBounds(oneForward.file, oneForward.rank) && !getPiece(board, oneForward)) {
        if (oneForward.rank === promoRank) {
          pushPromotionMoves(oneForward);
        } else {
          pushMove(oneForward);
          const twoForward = { file: from.file, rank: from.rank + dir * 2 };
          if (from.rank === startRank && !getPiece(board, twoForward)) {
            pushMove(twoForward);
          }
        }
      }

      for (const df of [-1, 1]) {
        const captureSquare = { file: from.file + df, rank: from.rank + dir };
        if (!inBounds(captureSquare.file, captureSquare.rank)) continue;

        const target = getPiece(board, captureSquare);
        if (target && target.color !== piece.color) {
          if (captureSquare.rank === promoRank) {
            pushPromotionMoves(captureSquare, { capturedId: target.id });
          } else {
            pushMove(captureSquare, { capturedId: target.id });
          }
        } else if (
          enPassantTarget &&
          enPassantTarget.file === captureSquare.file &&
          enPassantTarget.rank === captureSquare.rank
        ) {
          const capturedPawnRank = from.rank;
          const captured = getPiece(board, {
            file: captureSquare.file,
            rank: capturedPawnRank,
          });
          pushMove(captureSquare, {
            isEnPassant: true,
            capturedId: captured?.id,
          });
        }
      }
      break;
    }
    case "n": {
      const knightMoves: Array<[number, number]> = [
        [1, 2],
        [2, 1],
        [2, -1],
        [1, -2],
        [-1, -2],
        [-2, -1],
        [-2, 1],
        [-1, 2],
      ];
      for (const [df, dr] of knightMoves) {
        const to = { file: from.file + df, rank: from.rank + dr };
        if (!inBounds(to.file, to.rank)) continue;
        if (targetIsEnemyOrEmpty(to)) {
          const target = getPiece(board, to);
          pushMove(to, { capturedId: target?.id });
        }
      }
      break;
    }
    case "b":
      for (const [df, dr] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        addRay(df, dr);
      }
      break;
    case "r":
      for (const [df, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        addRay(df, dr);
      }
      break;
    case "q":
      for (const [df, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        addRay(df, dr);
      }
      break;
    case "k":
      for (const [df, dr] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const to = { file: from.file + df, rank: from.rank + dr };
        if (!inBounds(to.file, to.rank)) continue;
        if (targetIsEnemyOrEmpty(to)) {
          const target = getPiece(board, to);
          pushMove(to, { capturedId: target?.id });
        }
      }

      if (piece.color === "w" && from.file === 4 && from.rank === 0) {
        if (canCastle(state, "w", true)) {
          pushMove({ file: 6, rank: 0 }, { isCastle: true });
        }
        if (canCastle(state, "w", false)) {
          pushMove({ file: 2, rank: 0 }, { isCastle: true });
        }
      }
      if (piece.color === "b" && from.file === 4 && from.rank === 7) {
        if (canCastle(state, "b", true)) {
          pushMove({ file: 6, rank: 7 }, { isCastle: true });
        }
        if (canCastle(state, "b", false)) {
          pushMove({ file: 2, rank: 7 }, { isCastle: true });
        }
      }
      break;
  }

  return moves;
}

function applyMoveOnBoard(
  board: (Piece | null)[][],
  move: Move
): { capturedId?: string; rookMove?: { from: Square; to: Square } } {
  const piece = getPiece(board, move.from);
  if (!piece) return {};

  let capturedId = move.capturedId;
  let rookMove: { from: Square; to: Square } | undefined;

  if (move.isEnPassant) {
    const capturedSquare = {
      file: move.to.file,
      rank: move.from.rank,
    };
    const captured = getPiece(board, capturedSquare);
    capturedId = captured?.id;
    setPiece(board, capturedSquare, null);
  }

  setPiece(board, move.from, null);

  if (move.isCastle && piece.type === "k") {
    const rank = move.to.rank;
    if (move.to.file === 6) {
      const rook = getPiece(board, { file: 7, rank });
      setPiece(board, { file: 7, rank }, null);
      setPiece(board, { file: 5, rank }, rook);
      rookMove = { from: { file: 7, rank }, to: { file: 5, rank } };
    } else if (move.to.file === 2) {
      const rook = getPiece(board, { file: 0, rank });
      setPiece(board, { file: 0, rank }, null);
      setPiece(board, { file: 3, rank }, rook);
      rookMove = { from: { file: 0, rank }, to: { file: 3, rank } };
    }
  }

  const placed: Piece = {
    ...piece,
    type: move.promotion ?? piece.type,
  };
  setPiece(board, move.to, placed);

  return { capturedId, rookMove };
}

function updateCastlingRights(
  castling: CastlingRights,
  move: Move,
  piece: Piece
): CastlingRights {
  const next = { ...castling };

  if (piece.type === "k") {
    if (piece.color === "w") {
      next.whiteKingSide = false;
      next.whiteQueenSide = false;
    } else {
      next.blackKingSide = false;
      next.blackQueenSide = false;
    }
  }

  if (piece.type === "r") {
    if (piece.color === "w" && move.from.rank === 0) {
      if (move.from.file === 0) next.whiteQueenSide = false;
      if (move.from.file === 7) next.whiteKingSide = false;
    }
    if (piece.color === "b" && move.from.rank === 7) {
      if (move.from.file === 0) next.blackQueenSide = false;
      if (move.from.file === 7) next.blackKingSide = false;
    }
  }

  if (move.capturedId) {
    if (move.to.rank === 0 && move.to.file === 0) next.whiteQueenSide = false;
    if (move.to.rank === 0 && move.to.file === 7) next.whiteKingSide = false;
    if (move.to.rank === 7 && move.to.file === 0) next.blackQueenSide = false;
    if (move.to.rank === 7 && move.to.file === 7) next.blackKingSide = false;
  }

  return next;
}

export function applyMove(state: ChessState, move: Move): ChessState {
  const board = cloneBoard(state.board);
  const movingPiece = getPiece(board, move.from);
  if (!movingPiece) return state;

  applyMoveOnBoard(board, move);

  let enPassantTarget: Square | null = null;
  if (movingPiece.type === "p" && Math.abs(move.to.rank - move.from.rank) === 2) {
    enPassantTarget = {
      file: move.from.file,
      rank: (move.from.rank + move.to.rank) / 2,
    };
  }

  return {
    board,
    turn: opponent(state.turn),
    enPassantTarget,
    castling: updateCastlingRights(state.castling, move, movingPiece),
  };
}

export function getLegalMoves(state: ChessState, from: Square): Move[] {
  const piece = getPiece(state.board, from);
  if (!piece || piece.color !== state.turn) return [];

  return generatePseudoMoves(state, from).filter((move) => {
    const nextBoard = cloneBoard(state.board);
    applyMoveOnBoard(nextBoard, move);
    return !isInCheck(nextBoard, state.turn);
  });
}

export function colorLabel(color: Color): string {
  return color === "w" ? "白方" : "黑方";
}

export const PROMOTION_TYPES: PieceType[] = ["q", "r", "b", "n"];

export function pieceTypeLabel(type: PieceType): string {
  const labels: Record<PieceType, string> = {
    q: "后",
    r: "車",
    b: "象",
    n: "馬",
    k: "王",
    p: "兵",
  };
  return labels[type];
}

export function findLegalMovesToSquare(
  state: ChessState,
  from: Square,
  to: Square
): Move[] {
  return getLegalMoves(state, from).filter(
    (move) => move.to.file === to.file && move.to.rank === to.rank
  );
}

export function getAllLegalMoves(state: ChessState, color: Color): Move[] {
  const moves: Move[] = [];
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = state.board[rank][file];
      if (!piece || piece.color !== color) continue;
      moves.push(...getLegalMoves(state, { file, rank }));
    }
  }
  return moves;
}

export function isCheckmate(state: ChessState, color: Color): boolean {
  if (!isInCheck(state.board, color)) return false;
  return getAllLegalMoves(state, color).length === 0;
}

export function isStalemate(state: ChessState, color: Color): boolean {
  if (isInCheck(state.board, color)) return false;
  return getAllLegalMoves(state, color).length === 0;
}

export function stateToOccupancy(state: ChessState): Map<string, string> {
  const occupancy = new Map<string, string>();
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = state.board[rank][file];
      if (piece) occupancy.set(squareKey(file, rank), piece.id);
    }
  }
  return occupancy;
}
