import * as THREE from "three";

import { getExplodeRoot } from "../utils/modelParts";

interface ExplodeEntry {
  node: THREE.Object3D;
  originalPosition: THREE.Vector3;
  offsetLocal: THREE.Vector3;
}

function getExplodeTargets(model: THREE.Object3D): THREE.Object3D[] {
  const root = getExplodeRoot(model);
  return [...root.children];
}

function computeLocalOffset(
  node: THREE.Object3D,
  direction: THREE.Vector3,
  distance: number
): THREE.Vector3 {
  const parent = node.parent;
  if (!parent) return direction.multiplyScalar(distance);

  const worldPos = new THREE.Vector3();
  node.getWorldPosition(worldPos);

  const worldEnd = worldPos.clone().add(direction.clone().multiplyScalar(distance));
  const localStart = parent.worldToLocal(worldPos.clone());
  const localEnd = parent.worldToLocal(worldEnd);

  return localEnd.sub(localStart);
}

export function useModelExplode(getModel: () => THREE.Object3D | null) {
  const explodeAmount = ref(0);

  let entries: ExplodeEntry[] = [];
  let currentProgress = 0;
  let targetProgress = 0;

  const setup = (model: THREE.Object3D) => {
    entries = [];
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const explodeDistance = Math.max(size.x, size.y, size.z) * 0.4;

    getExplodeTargets(model).forEach((node) => {
      const partBox = new THREE.Box3().setFromObject(node);
      const partCenter = partBox.getCenter(new THREE.Vector3());
      const direction = partCenter.clone().sub(center);

      if (direction.lengthSq() < 0.0001) {
        direction.set(0, 1, 0);
      } else {
        direction.normalize();
      }

      entries.push({
        node,
        originalPosition: node.position.clone(),
        offsetLocal: computeLocalOffset(node, direction, explodeDistance),
      });
    });

    currentProgress = 0;
    targetProgress = 0;
    explodeAmount.value = 0;
    applyProgress(0);
  };

  const applyProgress = (progress: number) => {
    entries.forEach(({ node, originalPosition, offsetLocal }) => {
      node.position
        .copy(originalPosition)
        .addScaledVector(offsetLocal, progress);
    });
  };

  const setExplodeAmount = (amount: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(amount)));
    explodeAmount.value = clamped;
    targetProgress = clamped / 100;
  };

  const isExploded = computed(() => explodeAmount.value > 0);

  const toggleExplode = () => {
    setExplodeAmount(explodeAmount.value > 0 ? 0 : 100);
  };

  const update = (delta: number) => {
    if (Math.abs(currentProgress - targetProgress) < 0.001) {
      currentProgress = targetProgress;
      applyProgress(currentProgress);
      return;
    }

    currentProgress +=
      (targetProgress - currentProgress) * Math.min(1, delta * 4);
    applyProgress(currentProgress);
  };

  const reset = () => {
    explodeAmount.value = 0;
    targetProgress = 0;
    currentProgress = 0;
    applyProgress(0);
    entries = [];
  };

  return {
    explodeAmount,
    isExploded,
    setup,
    setExplodeAmount,
    toggleExplode,
    update,
    reset,
  };
}
