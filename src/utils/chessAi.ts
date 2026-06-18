import {
  applyMove,
  getAllLegalMoves,
  isCheckmate,
  isStalemate,
  isInCheck,
  type ChessState,
  type Color,
  type Move,
  type PieceType,
} from "@/utils/chessEngine";

const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export type AiDifficulty = 1 | 2 | 3;

export const AI_DEPTH_BY_DIFFICULTY: Record<AiDifficulty, number> = {
  1: 1,
  2: 2,
  3: 3,
};

function moveKey(move: Move): string {
  return `${move.from.file},${move.from.rank}-${move.to.file},${move.to.rank}`;
}

/** 升變走法只保留升后，減少搜尋分支 */
export function simplifyMovesForAi(moves: Move[]): Move[] {
  const bestBySquare = new Map<string, Move>();

  moves.forEach((move) => {
    const key = moveKey(move);
    const existing = bestBySquare.get(key);
    if (!existing) {
      bestBySquare.set(key, move);
      return;
    }
    if (move.promotion === "q") {
      bestBySquare.set(key, move);
    }
  });

  return [...bestBySquare.values()];
}

function evaluate(state: ChessState, aiColor: Color): number {
  if (isCheckmate(state, state.turn)) {
    return state.turn === aiColor ? -100000 : 100000;
  }
  if (isStalemate(state, state.turn)) return 0;

  let score = 0;
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = state.board[rank][file];
      if (!piece) continue;
      const value = PIECE_VALUES[piece.type];
      score += piece.color === aiColor ? value : -value;
    }
  }

  if (isInCheck(state.board, aiColor === "w" ? "b" : "w")) score += 30;
  if (isInCheck(state.board, aiColor)) score -= 30;

  return score;
}

function search(
  state: ChessState,
  depth: number,
  alpha: number,
  beta: number,
  aiColor: Color
): number {
  if (depth === 0) {
    return evaluate(state, aiColor);
  }

  const moves = simplifyMovesForAi(getAllLegalMoves(state, state.turn));
  if (!moves.length) {
    return evaluate(state, aiColor);
  }

  if (state.turn === aiColor) {
    let maxEval = -Infinity;
    for (const move of moves) {
      const score = search(applyMove(state, move), depth - 1, alpha, beta, aiColor);
      maxEval = Math.max(maxEval, score);
      alpha = Math.max(alpha, maxEval);
      if (beta <= alpha) break;
    }
    return maxEval;
  }

  let minEval = Infinity;
  for (const move of moves) {
    const score = search(applyMove(state, move), depth - 1, alpha, beta, aiColor);
    minEval = Math.min(minEval, score);
    beta = Math.min(beta, minEval);
    if (beta <= alpha) break;
  }
  return minEval;
}

export function findBestMove(state: ChessState, depth: number): Move | null {
  const aiColor = state.turn;
  const moves = simplifyMovesForAi(getAllLegalMoves(state, aiColor));
  if (!moves.length) return null;

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    const score = search(applyMove(state, move), depth - 1, -Infinity, Infinity, aiColor);
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}
