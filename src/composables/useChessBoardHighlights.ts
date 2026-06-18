import * as THREE from "three";
import type { Move } from "@/utils/chessEngine";
import { squareKey } from "@/utils/chessEngine";

interface BoardGrid {
  fileCenters: number[];
  rankCenters: number[];
  topY: number;
}

const HIGHLIGHT_GROUP_NAME = "__chess_highlights__";

export function clearMoveHighlights(model: THREE.Object3D) {
  const group = model.getObjectByName(HIGHLIGHT_GROUP_NAME);
  if (!group) return;

  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => material.dispose());
    }
  });
  model.remove(group);
}

export function showMoveHighlights(
  model: THREE.Object3D,
  grid: BoardGrid,
  moves: Move[],
  occupancy: Map<string, string>
) {
  clearMoveHighlights(model);

  const group = new THREE.Group();
  group.name = HIGHLIGHT_GROUP_NAME;
  model.add(group);

  const fileSpacing = Math.abs(grid.fileCenters[1] - grid.fileCenters[0]);
  const radius = fileSpacing * 0.42;
  const geometry = new THREE.CircleGeometry(radius, 24);

  const squares = new Map<
    string,
    { file: number; rank: number; isCapture: boolean }
  >();

  moves.forEach((move) => {
    const key = squareKey(move.to.file, move.to.rank);
    const isCapture =
      !!move.capturedId || !!occupancy.get(key);
    squares.set(key, {
      file: move.to.file,
      rank: move.to.rank,
      isCapture,
    });
  });

  squares.forEach(({ file, rank, isCapture }) => {
    const material = new THREE.MeshBasicMaterial({
      color: isCapture ? 0xff6644 : 0x44cc88,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry.clone(), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(
      grid.fileCenters[file],
      grid.topY + 0.003,
      grid.rankCenters[rank]
    );
    mesh.renderOrder = 2;
    group.add(mesh);
  });

  geometry.dispose();
}
