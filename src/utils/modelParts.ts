import * as THREE from "three";
import type { CarPartInfo } from "../config/carPartInfo";

export function getExplodeRoot(model: THREE.Object3D): THREE.Object3D {
  return model.getObjectByName("BodyUnderside") ?? model;
}

function nodeHasMesh(node: THREE.Object3D): boolean {
  let hasMesh = false;
  node.traverse((child) => {
    if (child instanceof THREE.Mesh) hasMesh = true;
  });
  return hasMesh;
}

export function generatePartsFromModel(model: THREE.Object3D): CarPartInfo[] {
  const root = getExplodeRoot(model);
  const namedChildren = root.children.filter(
    (child) => child.name && nodeHasMesh(child)
  );

  if (namedChildren.length > 0) {
    return namedChildren.map((child) => ({
      id: child.name,
      rootName: child.name,
      title: child.name,
      description: `模型零件：${child.name}`,
    }));
  }

  const parts: CarPartInfo[] = [];
  const seen = new Set<string>();

  model.traverse((node) => {
    if (!node.name || seen.has(node.name) || node === model) return;
    if (!nodeHasMesh(node)) return;

    seen.add(node.name);
    parts.push({
      id: node.name,
      rootName: node.name,
      title: node.name,
      description: `模型零件：${node.name}`,
    });
  });

  return parts;
}
