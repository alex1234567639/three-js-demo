import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const BOARD_NAME = "Chessboard";

/** 依 Chess.glb 模型實際棋格位置校準 */
const CALIBRATED_FILE_CENTERS = [
  -0.219, -0.157, -0.094, -0.031, 0.031, 0.094, 0.156, 0.219,
];
const CALIBRATED_RANK_CENTERS = [
  -0.22, -0.156, -0.094, -0.031, 0.031, 0.094, 0.156, 0.22,
];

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
    if (type === "Castle") return { file: index === 1 ? (side === "W" ? 7 : 0) : side === "W" ? 0 : 7, rank };
    if (type === "Knight") return { file: index === 1 ? (side === "W" ? 6 : 1) : side === "W" ? 1 : 6, rank };
    return { file: index === 1 ? (side === "W" ? 5 : 2) : side === "W" ? 2 : 5, rank };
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

export function squareKey(file: number, rank: number): string {
  return `${file},${rank}`;
}

export function getSquareLabel(file: number, rank: number): string {
  const files = "abcdefgh";
  return `${files[file]}${rank + 1}`;
}

function getBoardBounds(grid: BoardGrid) {
  const fileHalf =
    Math.abs(grid.fileCenters[1] - grid.fileCenters[0]) / 2;
  const rankHalf =
    Math.abs(grid.rankCenters[1] - grid.rankCenters[0]) / 2;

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

export function useChessDrag(
  container: Ref<HTMLElement | null>,
  getModel: () => THREE.Object3D | null,
  getCamera: () => THREE.PerspectiveCamera | null,
  getControls: () => OrbitControls | null,
  getGrid: () => BoardGrid | null
) {
  const selectedPiece = ref<string | null>(null);
  const statusText = ref("拖曳棋子移動");

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const planeHit = new THREE.Vector3();
  const dragOffset = new THREE.Vector3();
  const startPosition = new THREE.Vector3();
  const occupancy = new Map<string, string>();
  const initialPositions = new Map<string, THREE.Vector3>();

  let draggedPiece: THREE.Object3D | null = null;
  let controlsEnabled = true;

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
    selectedPiece.value = null;
    statusText.value = "已重新開始棋局";

    getDraggablePieces(model).forEach((piece) => {
      const initial = initialPositions.get(piece.name);
      if (initial) piece.position.copy(initial);
    });

    syncOccupancy();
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

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;

    const piece = pickPiece(event.clientX, event.clientY);
    if (!piece) return;

    const controls = getControls();
    if (controls) {
      controlsEnabled = controls.enabled;
      controls.enabled = false;
    }

    draggedPiece = piece;
    selectedPiece.value = piece.name;
    startPosition.copy(piece.position);
    setDragPlaneFromPiece(piece);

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
    draggedPiece = null;

    const controls = getControls();
    if (controls) controls.enabled = controlsEnabled;

    const el = container.value;
    if (el) el.style.cursor = "default";

    if (!piece || !grid) return;

    const previousKey = [...occupancy.entries()].find(
      ([, name]) => name === piece.name
    )?.[0];

    const dropX = piece.position.x;
    const dropZ = piece.position.z;

    if (!isPositionOnBoard(dropX, dropZ, grid)) {
      if (previousKey) occupancy.delete(previousKey);
      statusText.value = `${piece.name} → 棋盤外`;
      return;
    }

    const { file, rank } = applySnapToGrid(piece, grid);
    const targetKey = squareKey(file, rank);
    const occupant = occupancy.get(targetKey);

    if (occupant && occupant !== piece.name) {
      piece.position.copy(startPosition);
      statusText.value = "該格已有棋子";
      if (previousKey) occupancy.set(previousKey, piece.name);
      return;
    }

    if (previousKey && previousKey !== targetKey) {
      occupancy.delete(previousKey);
    }
    occupancy.set(targetKey, piece.name);
    statusText.value = `${piece.name} → ${getSquareLabel(file, rank)}`;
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

  return {
    selectedPiece,
    statusText,
    syncOccupancy,
    captureInitialPositions,
    resetGame,
    bindEvents,
    unbindEvents,
  };
}
