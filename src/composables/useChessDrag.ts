import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  applyMove,
  colorLabel,
  createInitialState,
  findLegalMovesToSquare,
  getLegalMoves,
  isCheckmate,
  isInCheck,
  isStalemate,
  parsePieceName,
  pieceTypeLabel,
  squareKey,
  squareLabel,
  stateToOccupancy,
  type ChessState,
  type Color,
  type Move,
  type PieceType,
} from "@/utils/chessEngine";
import {
  clearMoveHighlights,
  showMoveHighlights,
} from "./useChessBoardHighlights";
import {
  applyPromotionVisual,
  resetAllPromotionVisuals,
} from "@/utils/chessPromotionVisual";
import {
  AI_DEPTH_BY_DIFFICULTY,
  findBestMove,
  type AiDifficulty,
} from "@/utils/chessAi";

export type GameMode = "pvp" | "ai";

export interface ChessGameOptions {
  mode: Ref<GameMode>;
  playerColor: Ref<Color>;
  aiDifficulty: Ref<AiDifficulty>;
}

const BOARD_NAME = "Chessboard";
const CAPTURE_TRAY_GAP = 0.07;
const CAPTURE_TRAY_COLUMN_SIZE = 8;

/** 依 Chess.glb 模型實際棋格位置校準 */
const CALIBRATED_FILE_CENTERS = [
  -0.219, -0.157, -0.094, -0.031, 0.031, 0.094, 0.156, 0.219,
];
const CALIBRATED_RANK_CENTERS = [
  -0.22, -0.156, -0.094, -0.031, 0.031, 0.094, 0.156, 0.22,
];

export interface PendingPromotion {
  pieceName: string;
  from: { file: number; rank: number };
  to: { file: number; rank: number };
  moves: Move[];
}

export interface BoardGrid {
  fileCenters: number[];
  rankCenters: number[];
  topY: number;
}

export function getPieceRoot(
  object: THREE.Object3D,
  modelRoot: THREE.Object3D
): THREE.Object3D | null {
  let current: THREE.Object3D | null = object;
  while (current && current.parent !== modelRoot) {
    current = current.parent;
  }
  if (!current || current.name === BOARD_NAME) return null;
  return current;
}

export function getDraggablePieces(model: THREE.Object3D): THREE.Object3D[] {
  return model.children.filter((child) => child.name !== BOARD_NAME);
}

function getBoardLocalBox(
  board: THREE.Object3D,
  model: THREE.Object3D
): THREE.Box3 {
  model.updateWorldMatrix(true, true);
  const worldBox = new THREE.Box3().setFromObject(board);
  const inverse = model.matrixWorld.clone().invert();
  const localBox = new THREE.Box3();
  const point = new THREE.Vector3();

  for (const x of [worldBox.min.x, worldBox.max.x]) {
    for (const y of [worldBox.min.y, worldBox.max.y]) {
      for (const z of [worldBox.min.z, worldBox.max.z]) {
        point.set(x, y, z).applyMatrix4(inverse);
        localBox.expandByPoint(point);
      }
    }
  }

  return localBox;
}

function nearestIndex(value: number, centers: number[]): number {
  let bestIndex = 0;
  let bestDistance = Infinity;

  centers.forEach((center, index) => {
    const distance = Math.abs(value - center);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });

  return bestIndex;
}

export function buildBoardGrid(model: THREE.Object3D): BoardGrid | null {
  const board = model.getObjectByName(BOARD_NAME);
  if (!board) return null;

  const box = getBoardLocalBox(board, model);

  return {
    fileCenters: [...CALIBRATED_FILE_CENTERS],
    rankCenters: [...CALIBRATED_RANK_CENTERS],
    topY: box.max.y,
  };
}

function getInitialSquareByName(
  pieceName: string
): { file: number; rank: number } | null {
  const majorPattern = /^(Castle|Knight|Bishop)_(W|B)([12])$/;
  const pawnPattern = /^Pawn_Body_(W|B)([1-8])$/;
  const kingQueenPattern = /^(King|Queen)_(W|B)$/;

  const majorMatch = pieceName.match(majorPattern);
  if (majorMatch) {
    const type = majorMatch[1];
    const side = majorMatch[2];
    const index = Number(majorMatch[3]);
    const rank = side === "W" ? 0 : 7;
    if (type === "Castle")
      return {
        file: index === 1 ? (side === "W" ? 7 : 0) : side === "W" ? 0 : 7,
        rank,
      };
    if (type === "Knight")
      return {
        file: index === 1 ? (side === "W" ? 6 : 1) : side === "W" ? 1 : 6,
        rank,
      };
    return {
      file: index === 1 ? (side === "W" ? 5 : 2) : side === "W" ? 2 : 5,
      rank,
    };
  }

  const kingQueenMatch = pieceName.match(kingQueenPattern);
  if (kingQueenMatch) {
    const type = kingQueenMatch[1];
    const side = kingQueenMatch[2];
    const rank = side === "W" ? 0 : 7;
    if (type === "Queen") return { file: 4, rank };
    return { file: 3, rank };
  }

  const pawnMatch = pieceName.match(pawnPattern);
  if (pawnMatch) {
    const side = pawnMatch[1];
    const index = Number(pawnMatch[2]);
    const rank = side === "W" ? 1 : 6;
    const file = side === "W" ? 8 - index : index - 1;
    return { file, rank };
  }

  return null;
}

export function alignPiecesToGrid(model: THREE.Object3D, grid: BoardGrid) {
  getDraggablePieces(model).forEach((piece) => {
    const initialSquare = getInitialSquareByName(piece.name);
    if (initialSquare) {
      piece.position.set(
        grid.fileCenters[initialSquare.file],
        piece.position.y,
        grid.rankCenters[initialSquare.rank]
      );
      return;
    }
    applySnapToGrid(piece, grid);
  });
}

export function getSquareFromPosition(
  piece: THREE.Object3D,
  grid: BoardGrid
): { file: number; rank: number } {
  return {
    file: nearestIndex(piece.position.x, grid.fileCenters),
    rank: nearestIndex(piece.position.z, grid.rankCenters),
  };
}

export function applySnapToGrid(
  piece: THREE.Object3D,
  grid: BoardGrid
): { file: number; rank: number } {
  const { file, rank } = getSquareFromPosition(piece, grid);
  piece.position.set(
    grid.fileCenters[file],
    piece.position.y,
    grid.rankCenters[rank]
  );
  return { file, rank };
}

export { squareKey };

export function getSquareLabel(file: number, rank: number): string {
  return squareLabel(file, rank);
}

function getBoardBounds(grid: BoardGrid) {
  const fileHalf = Math.abs(grid.fileCenters[1] - grid.fileCenters[0]) / 2;
  const rankHalf = Math.abs(grid.rankCenters[1] - grid.rankCenters[0]) / 2;

  return {
    minX: grid.fileCenters[0] - fileHalf,
    maxX: grid.fileCenters[7] + fileHalf,
    minZ: grid.rankCenters[0] - rankHalf,
    maxZ: grid.rankCenters[7] + rankHalf,
  };
}

export function isPositionOnBoard(
  x: number,
  z: number,
  grid: BoardGrid
): boolean {
  const bounds = getBoardBounds(grid);
  return (
    x >= bounds.minX &&
    x <= bounds.maxX &&
    z >= bounds.minZ &&
    z <= bounds.maxZ
  );
}

function getCaptureTrayPosition(
  grid: BoardGrid,
  tray: "white-side" | "black-side",
  index: number
): { x: number; z: number } {
  const bounds = getBoardBounds(grid);
  const fileSpacing = Math.abs(grid.fileCenters[1] - grid.fileCenters[0]);
  const rankSpacing = Math.abs(grid.rankCenters[1] - grid.rankCenters[0]);
  const column = Math.floor(index / CAPTURE_TRAY_COLUMN_SIZE);
  const row = index % CAPTURE_TRAY_COLUMN_SIZE;

  if (tray === "white-side") {
    return {
      x: bounds.maxX + CAPTURE_TRAY_GAP + column * fileSpacing,
      z: bounds.minZ + row * rankSpacing,
    };
  }

  return {
    x: bounds.minX - CAPTURE_TRAY_GAP - column * fileSpacing,
    z: bounds.maxZ - row * rankSpacing,
  };
}

function placePieceOnSquare(
  piece: THREE.Object3D,
  file: number,
  rank: number,
  grid: BoardGrid
) {
  piece.position.set(
    grid.fileCenters[file],
    piece.position.y,
    grid.rankCenters[rank]
  );
}

function layoutCapturedPieces(
  model: THREE.Object3D,
  grid: BoardGrid,
  capturedByWhite: string[],
  capturedByBlack: string[]
) {
  capturedByWhite.forEach((pieceId, index) => {
    const piece = model.getObjectByName(pieceId);
    if (!piece) return;
    const { x, z } = getCaptureTrayPosition(grid, "white-side", index);
    piece.position.set(x, piece.position.y, z);
  });

  capturedByBlack.forEach((pieceId, index) => {
    const piece = model.getObjectByName(pieceId);
    if (!piece) return;
    const { x, z } = getCaptureTrayPosition(grid, "black-side", index);
    piece.position.set(x, piece.position.y, z);
  });
}

function getStatusAfterMove(state: ChessState, move: Move): string {
  const mover = state.turn === "w" ? "b" : "w";
  const label = squareLabel(move.to.file, move.to.rank);

  if (isCheckmate(state, state.turn)) {
    return `${colorLabel(mover)} ${label} 將死，${colorLabel(mover)}獲勝`;
  }
  if (isStalemate(state, state.turn)) {
    return `${colorLabel(mover)} ${label}，和棋（逼和）`;
  }
  if (isInCheck(state.board, state.turn)) {
    return `${colorLabel(mover)} → ${label}，${colorLabel(state.turn)}被將軍`;
  }
  return `${colorLabel(mover)} → ${label}，輪到${colorLabel(state.turn)}`;
}

export function useChessDrag(
  container: Ref<HTMLElement | null>,
  getModel: () => THREE.Object3D | null,
  getCamera: () => THREE.PerspectiveCamera | null,
  getControls: () => OrbitControls | null,
  getGrid: () => BoardGrid | null,
  gameOptions: ChessGameOptions
) {
  const selectedPiece = ref<string | null>(null);
  const statusText = ref("輪到白方");
  const currentTurn = ref<Color>("w");
  const isGameOver = ref(false);
  const isAiThinking = ref(false);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const planeHit = new THREE.Vector3();
  const dragOffset = new THREE.Vector3();
  const startPosition = new THREE.Vector3();
  const occupancy = new Map<string, string>();
  const initialPositions = new Map<string, THREE.Vector3>();
  const capturedByWhite = ref<string[]>([]);
  const capturedByBlack = ref<string[]>([]);
  const pendingPromotion = ref<PendingPromotion | null>(null);

  const promotionOptions = computed(() => {
    if (!pendingPromotion.value) return [];
    const types = new Set<PieceType>();
    pendingPromotion.value.moves.forEach((move) => {
      if (move.promotion) types.add(move.promotion);
    });
    return [...types].map((type) => ({
      type,
      label: pieceTypeLabel(type),
    }));
  });

  let chessState: ChessState | null = null;
  let draggedPiece: THREE.Object3D | null = null;
  let dragFromSquare: { file: number; rank: number } | null = null;
  let controlsEnabled = true;
  let aiMoveTimer = 0;

  const shouldAiPlay = () => {
    if (gameOptions.mode.value !== "ai") return false;
    if (isGameOver.value || pendingPromotion.value) return false;
    return chessState?.turn !== gameOptions.playerColor.value;
  };

  const isHumanTurn = () => {
    if (gameOptions.mode.value === "pvp") return !isGameOver.value;
    if (isGameOver.value || isAiThinking.value) return false;
    return chessState?.turn === gameOptions.playerColor.value;
  };

  const isAiTurn = () => shouldAiPlay() && !isAiThinking.value;

  const resolveMoveForExecution = (
    state: ChessState,
    move: Move
  ): Move | null => {
    const candidates = findLegalMovesToSquare(state, move.from, move.to);
    if (!candidates.length) return null;
    return (
      candidates.find((item) => item.promotion === move.promotion) ??
      candidates.find((item) => item.promotion === "q") ??
      candidates[0]
    );
  };

  const executeMoveByState = (move: Move) => {
    const model = getModel();
    if (!model || !chessState) return false;

    const pieceId = chessState.board[move.from.rank][move.from.file]?.id;
    if (!pieceId) return false;

    const piece = model.getObjectByName(pieceId);
    const resolved = resolveMoveForExecution(chessState, move);
    if (!piece || !resolved) return false;

    executeMove(piece, resolved);
    return true;
  };

  const scheduleAiMove = () => {
    if (!shouldAiPlay() || !chessState) return;

    isAiThinking.value = true;
    statusText.value = "AI 思考中…";
    window.clearTimeout(aiMoveTimer);

    aiMoveTimer = window.setTimeout(() => {
      try {
        if (!chessState || !shouldAiPlay()) {
          statusText.value = chessState
            ? `輪到${colorLabel(chessState.turn)}`
            : "輪到白方";
          return;
        }

        const depth = AI_DEPTH_BY_DIFFICULTY[gameOptions.aiDifficulty.value];
        const move = findBestMove(chessState, depth);

        if (!move) {
          statusText.value = `輪到${colorLabel(chessState.turn)}`;
          return;
        }

        const executed = executeMoveByState(move);
        if (!executed) {
          statusText.value = "AI 走棋失敗";
        }
      } catch (error) {
        console.error("AI move failed:", error);
        statusText.value = "AI 走棋失敗";
      } finally {
        isAiThinking.value = false;
      }
    }, 350);
  };

  const afterTurnChange = () => {
    scheduleAiMove();
  };

  const syncChessStateFromOccupancy = () => {
    chessState = createInitialState(occupancy);
    currentTurn.value = chessState.turn;
  };

  const captureInitialPositions = (model: THREE.Object3D) => {
    initialPositions.clear();
    getDraggablePieces(model).forEach((piece) => {
      initialPositions.set(piece.name, piece.position.clone());
    });
  };

  const resetGame = () => {
    const model = getModel();
    if (!model) return;

    draggedPiece = null;
    dragFromSquare = null;
    selectedPiece.value = null;
    isGameOver.value = false;
    capturedByWhite.value = [];
    capturedByBlack.value = [];
    pendingPromotion.value = null;
    isAiThinking.value = false;
    window.clearTimeout(aiMoveTimer);
    clearMoveHighlights(model);
    resetAllPromotionVisuals(model);

    getDraggablePieces(model).forEach((piece) => {
      const initial = initialPositions.get(piece.name);
      if (initial) piece.position.copy(initial);
    });

    syncOccupancy();
    syncChessStateFromOccupancy();
    statusText.value = `輪到${colorLabel(currentTurn.value)}`;
    afterTurnChange();
  };

  const syncOccupancy = () => {
    const model = getModel();
    const grid = getGrid();
    if (!model || !grid) return;

    occupancy.clear();
    getDraggablePieces(model).forEach((piece) => {
      if (!isPositionOnBoard(piece.position.x, piece.position.z, grid)) {
        return;
      }
      const { file, rank } = getSquareFromPosition(piece, grid);
      occupancy.set(squareKey(file, rank), piece.name);
    });
  };

  const getPieceMeshes = (): THREE.Object3D[] => {
    const model = getModel();
    if (!model) return [];

    const meshes: THREE.Object3D[] = [];
    getDraggablePieces(model).forEach((piece) => {
      piece.traverse((child) => {
        if (child instanceof THREE.Mesh) meshes.push(child);
      });
    });
    return meshes;
  };

  const updatePointer = (clientX: number, clientY: number) => {
    const el = container.value;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  };

  const pickPiece = (clientX: number, clientY: number): THREE.Object3D | null => {
    const camera = getCamera();
    const model = getModel();
    if (!camera || !model) return null;

    updatePointer(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getPieceMeshes(), false);
    if (!hits.length) return null;

    return getPieceRoot(hits[0].object, model);
  };

  const projectToBoard = (clientX: number, clientY: number): THREE.Vector3 | null => {
    const camera = getCamera();
    const model = getModel();
    if (!camera || !model) return null;

    updatePointer(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);

    if (!raycaster.ray.intersectPlane(dragPlane, planeHit)) return null;

    const local = planeHit.clone();
    model.worldToLocal(local);
    return local;
  };

  const setDragPlaneFromPiece = (piece: THREE.Object3D) => {
    const model = getModel();
    if (!model) return;

    model.updateWorldMatrix(true, false);
    const worldPos = new THREE.Vector3();
    piece.getWorldPosition(worldPos);

    const boardUp = new THREE.Vector3(0, 1, 0).transformDirection(
      model.matrixWorld
    );
    dragPlane.setFromNormalAndCoplanarPoint(boardUp, worldPos);
  };

  const revertDrag = (piece: THREE.Object3D) => {
    piece.position.copy(startPosition);
  };

  const executeMove = (piece: THREE.Object3D, move: Move) => {
    const model = getModel();
    const grid = getGrid();
    if (!model || !grid || !chessState) return;

    if (move.capturedId) {
      const captured = model.getObjectByName(move.capturedId);
      const capturedInfo = parsePieceName(move.capturedId);
      if (captured && capturedInfo) {
        if (chessState.turn === "w") {
          capturedByWhite.value = [...capturedByWhite.value, move.capturedId];
        } else {
          capturedByBlack.value = [...capturedByBlack.value, move.capturedId];
        }
        layoutCapturedPieces(
          model,
          grid,
          capturedByWhite.value,
          capturedByBlack.value
        );
      }
    }

    placePieceOnSquare(piece, move.to.file, move.to.rank, grid);

    if (move.promotion) {
      const parsed = parsePieceName(piece.name);
      if (parsed) {
        applyPromotionVisual(piece, move.promotion, parsed.color, model);
      }
    }

    if (move.isCastle) {
      const rank = move.to.rank;
      const rookFromFile = move.to.file === 6 ? 7 : 0;
      const rookToFile = move.to.file === 6 ? 5 : 3;
      const rookId = occupancy.get(squareKey(rookFromFile, rank));
      if (rookId) {
        const rook = model.getObjectByName(rookId);
        if (rook) placePieceOnSquare(rook, rookToFile, rank, grid);
      }
    }

    chessState = applyMove(chessState, move);
    occupancy.clear();
    stateToOccupancy(chessState).forEach((id, key) => occupancy.set(key, id));

    currentTurn.value = chessState.turn;
    statusText.value = getStatusAfterMove(chessState, move);
    isGameOver.value =
      isCheckmate(chessState, chessState.turn) ||
      isStalemate(chessState, chessState.turn);

    clearMoveHighlights(model);
    afterTurnChange();
  };

  const clearSelectionHighlights = () => {
    const model = getModel();
    if (model) clearMoveHighlights(model);
  };

  const updateSelectionHighlights = (
    fromSquare: { file: number; rank: number },
    legalMoves: Move[]
  ) => {
    const model = getModel();
    const grid = getGrid();
    if (!model || !grid) return;
    showMoveHighlights(model, grid, legalMoves, occupancy);
  };

  const selectPromotion = (promotion: PieceType) => {
    const pending = pendingPromotion.value;
    const model = getModel();
    if (!pending || !model) return;

    const piece = model.getObjectByName(pending.pieceName);
    const move =
      pending.moves.find((item) => item.promotion === promotion) ??
      pending.moves[0];
    if (!piece || !move) return;

    pendingPromotion.value = null;
    executeMove(piece, move);
    selectedPiece.value = null;
    // afterTurnChange is called inside executeMove
  };

  const cancelPromotion = () => {
    const pending = pendingPromotion.value;
    const model = getModel();
    if (!pending || !model) return;

    const piece = model.getObjectByName(pending.pieceName);
    if (piece) {
      const grid = getGrid();
      if (grid) {
        placePieceOnSquare(piece, pending.from.file, pending.from.rank, grid);
      }
    }

    pendingPromotion.value = null;
    selectedPiece.value = null;
    clearSelectionHighlights();
    statusText.value = `輪到${colorLabel(chessState?.turn ?? "w")}`;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (
      event.button !== 0 ||
      isGameOver.value ||
      pendingPromotion.value ||
      isAiThinking.value ||
      !isHumanTurn()
    ) {
      return;
    }

    const grid = getGrid();
    const piece = pickPiece(event.clientX, event.clientY);
    if (!piece || !grid || !chessState) return;

    const parsed = parsePieceName(piece.name);
    if (!parsed || parsed.color !== chessState.turn) {
      statusText.value = `輪到${colorLabel(chessState.turn)}`;
      return;
    }

    if (!isPositionOnBoard(piece.position.x, piece.position.z, grid)) {
      return;
    }

    const fromSquare = getSquareFromPosition(piece, grid);
    const legalMoves = getLegalMoves(chessState, fromSquare);
    if (!legalMoves.length) {
      statusText.value = "此棋子目前無合法走法";
      return;
    }

    const controls = getControls();
    if (controls) {
      controlsEnabled = controls.enabled;
      controls.enabled = false;
    }

    draggedPiece = piece;
    dragFromSquare = fromSquare;
    selectedPiece.value = piece.name;
    startPosition.copy(piece.position);
    setDragPlaneFromPiece(piece);
    updateSelectionHighlights(fromSquare, legalMoves);

    const localHit = projectToBoard(event.clientX, event.clientY);
    if (localHit) {
      dragOffset.set(
        piece.position.x - localHit.x,
        0,
        piece.position.z - localHit.z
      );
    } else {
      dragOffset.set(0, 0, 0);
    }

    event.preventDefault();
  };

  const onPointerMove = (event: PointerEvent) => {
    const el = container.value;
    if (!draggedPiece) {
      if (el) {
        const hover = pickPiece(event.clientX, event.clientY);
        el.style.cursor = hover ? "grab" : "default";
      }
      return;
    }

    if (el) el.style.cursor = "grabbing";

    const local = projectToBoard(event.clientX, event.clientY);
    if (!local) return;

    draggedPiece.position.x = local.x + dragOffset.x;
    draggedPiece.position.z = local.z + dragOffset.z;
  };

  const onPointerUp = () => {
    const grid = getGrid();
    const piece = draggedPiece;
    const fromSquare = dragFromSquare;
    draggedPiece = null;
    dragFromSquare = null;

    const controls = getControls();
    if (controls) controls.enabled = controlsEnabled;

    const el = container.value;
    if (el) el.style.cursor = "default";

    if (!piece || !grid || !fromSquare || !chessState || isGameOver.value) {
      clearSelectionHighlights();
      return;
    }

    const dropX = piece.position.x;
    const dropZ = piece.position.z;

    if (!isPositionOnBoard(dropX, dropZ, grid)) {
      revertDrag(piece);
      clearSelectionHighlights();
      statusText.value = "必須走至棋盤內的合法格位";
      return;
    }

    const { file, rank } = applySnapToGrid(piece, grid);
    const candidateMoves = findLegalMovesToSquare(chessState, fromSquare, {
      file,
      rank,
    });

    if (!candidateMoves.length) {
      revertDrag(piece);
      clearSelectionHighlights();
      statusText.value = "非法走法";
      return;
    }

    const needsPromotionChoice = candidateMoves.some((move) => move.promotion);
    if (needsPromotionChoice && candidateMoves.length > 1) {
      pendingPromotion.value = {
        pieceName: piece.name,
        from: fromSquare,
        to: { file, rank },
        moves: candidateMoves,
      };
      statusText.value = `請選擇升變棋子（${squareLabel(file, rank)}）`;
      selectedPiece.value = piece.name;
      return;
    }

    executeMove(piece, candidateMoves[0]);
    selectedPiece.value = null;
    // afterTurnChange is called inside executeMove
  };

  const bindEvents = () => {
    const el = container.value;
    if (!el) return;

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointerleave", onPointerUp);
  };

  const unbindEvents = () => {
    const el = container.value;
    if (!el) return;

    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("pointermove", onPointerMove);
    el.removeEventListener("pointerup", onPointerUp);
    el.removeEventListener("pointerleave", onPointerUp);
  };

  const initGameState = () => {
    syncOccupancy();
    syncChessStateFromOccupancy();
    statusText.value = `輪到${colorLabel(currentTurn.value)}`;
    afterTurnChange();
  };

  const cancelAiMove = () => {
    window.clearTimeout(aiMoveTimer);
    isAiThinking.value = false;
  };

  return {
    selectedPiece,
    statusText,
    currentTurn,
    isGameOver,
    isAiThinking,
    capturedByWhite,
    capturedByBlack,
    pendingPromotion,
    promotionOptions,
    selectPromotion,
    cancelPromotion,
    syncOccupancy,
    captureInitialPositions,
    initGameState,
    resetGame,
    cancelAiMove,
    bindEvents,
    unbindEvents,
  };
}
