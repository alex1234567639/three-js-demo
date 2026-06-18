import * as THREE from "three";
import type { Color, PieceType } from "@/utils/chessEngine";

const PROMOTION_VISUAL_NAME = "__promotion_visual__";

export function getPromotionTemplateName(
  type: PieceType,
  color: Color
): string | null {
  const side = color === "w" ? "W" : "B";
  switch (type) {
    case "q":
      return `Queen_${side}`;
    case "r":
      return `Castle_${side}1`;
    case "n":
      return `Knight_${side}1`;
    case "b":
      return `Bishop_${side}1`;
    default:
      return null;
  }
}

function isInsidePromotionVisual(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name === PROMOTION_VISUAL_NAME) return true;
    current = current.parent;
  }
  return false;
}

function cloneMaterials(mesh: THREE.Mesh) {
  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map((material) => material.clone());
  } else {
    mesh.material = mesh.material.clone();
  }
}

function countMeshes(object: THREE.Object3D): number {
  let count = 0;
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) count += 1;
  });
  return count;
}

function disposeOwnedObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    materials.forEach((material) => material.dispose());
  });
}

function hideOriginalMeshes(piece: THREE.Object3D) {
  if (piece instanceof THREE.Mesh && !isInsidePromotionVisual(piece)) {
    if (!piece.userData.__promotionOriginalMaterial) {
      piece.userData.__promotionOriginalMaterial = piece.material;
    }
    piece.material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
  }

  piece.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (child === piece) return;
    if (isInsidePromotionVisual(child)) return;
    child.userData.__promotionWasVisible = child.visible;
    child.visible = false;
  });

  piece.visible = true;
}

function showOriginalMeshes(piece: THREE.Object3D) {
  if (
    piece instanceof THREE.Mesh &&
    piece.userData.__promotionOriginalMaterial
  ) {
    const hiddenMaterial = piece.material;
    piece.material = piece.userData.__promotionOriginalMaterial;
    delete piece.userData.__promotionOriginalMaterial;
    if (hiddenMaterial instanceof THREE.Material) hiddenMaterial.dispose();
    else if (Array.isArray(hiddenMaterial)) {
      hiddenMaterial.forEach((material) => material.dispose());
    }
  }

  piece.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (child === piece) return;
    if (isInsidePromotionVisual(child)) return;
    if (child.userData.__promotionWasVisible !== undefined) {
      child.visible = child.userData.__promotionWasVisible;
      delete child.userData.__promotionWasVisible;
    } else {
      child.visible = true;
    }
  });
}

function removePromotionVisual(piece: THREE.Object3D) {
  const existing = piece.getObjectByName(PROMOTION_VISUAL_NAME);
  if (!existing) return;
  disposeOwnedObject(existing);
  piece.remove(existing);
}

function getPieceFootY(piece: THREE.Object3D): number | null {
  const box = new THREE.Box3();
  let hasMesh = false;

  piece.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (isInsidePromotionVisual(child)) return;
    if (child.material instanceof THREE.MeshBasicMaterial && child.material.opacity === 0) {
      return;
    }
    box.expandByObject(child);
    hasMesh = true;
  });

  if (!hasMesh || box.isEmpty()) return null;
  return box.min.y;
}

function buildPromotionVisual(template: THREE.Object3D): THREE.Object3D {
  const visual = template.clone(true);
  visual.name = PROMOTION_VISUAL_NAME;
  visual.position.set(0, 0, 0);
  visual.rotation.set(0, 0, 0);
  visual.scale.set(1, 1, 1);
  visual.visible = true;
  visual.updateMatrix();

  visual.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.visible = true;
    cloneMaterials(child);
  });

  return visual;
}

function alignVisualToPiece(piece: THREE.Object3D, visual: THREE.Object3D) {
  piece.add(visual);
  piece.updateWorldMatrix(true, true);
  visual.updateMatrixWorld(true);

  const footY = getPieceFootY(piece);
  if (footY === null) return;

  const visualBox = new THREE.Box3().setFromObject(visual);
  if (visualBox.isEmpty()) return;

  visual.position.y += footY - visualBox.min.y;
}

export function applyPromotionVisual(
  piece: THREE.Object3D,
  promotion: PieceType,
  color: Color,
  model: THREE.Object3D
) {
  const templateName = getPromotionTemplateName(promotion, color);
  if (!templateName) return;

  const template = model.getObjectByName(templateName);
  if (!template || countMeshes(template) === 0) return;

  removePromotionVisual(piece);

  const visual = buildPromotionVisual(template);
  if (countMeshes(visual) === 0) return;

  alignVisualToPiece(piece, visual);
  hideOriginalMeshes(piece);
}

export function resetPromotionVisual(piece: THREE.Object3D) {
  removePromotionVisual(piece);
  showOriginalMeshes(piece);
}

export function resetAllPromotionVisuals(model: THREE.Object3D) {
  model.children.forEach((child) => {
    if (child.name === "Chessboard") return;
    resetPromotionVisual(child);
  });
}
