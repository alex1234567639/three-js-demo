import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CarPartInfo } from "@/config/carPartInfo";

export interface SelectedPartState {
  part: CarPartInfo;
  screenX: number;
  screenY: number;
}

const HIGHLIGHT_COLOR = new THREE.Color(0x4488ff);
const HIGHLIGHT_INTENSITY = 0.55;

function findPartRoot(
  object: THREE.Object3D,
  partMap: Map<string, CarPartInfo>
): THREE.Object3D | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name && partMap.has(current.name)) {
      return current;
    }
    current = current.parent;
  }
  return null;
}

function getPartScreenPosition(
  root: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  container: HTMLElement
): { x: number; y: number } {
  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  const projected = center.clone().project(camera);
  const rect = container.getBoundingClientRect();

  return {
    x: rect.left + ((projected.x + 1) / 2) * rect.width,
    y: rect.top + ((-projected.y + 1) / 2) * rect.height,
  };
}

export function useModelInteraction(
  container: Ref<HTMLElement | null>,
  getScene: () => THREE.Scene | null,
  getCamera: () => THREE.PerspectiveCamera | null,
  getModel: () => THREE.Object3D | null,
  getControls: () => OrbitControls | null,
  parts: Ref<CarPartInfo[]>
) {
  const getPartMap = () =>
    new Map(parts.value.map((part) => [part.rootName, part]));
  const selectedPart = ref<SelectedPartState | null>(null);
  const hoveredPart = ref<CarPartInfo | null>(null);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pointerStart = new THREE.Vector2();

  const highlightedMeshes: THREE.Mesh[] = [];

  const clearHighlight = () => {
    highlightedMeshes.forEach((mesh) => {
      if (mesh.userData.originalMaterial) {
        mesh.material = mesh.userData.originalMaterial;
        delete mesh.userData.originalMaterial;
      }
    });
    highlightedMeshes.length = 0;
  };

  const applyHighlight = (root: THREE.Object3D) => {
    clearHighlight();

    root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      const highlightedMaterials = materials.map((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) {
          return material;
        }
        const clone = material.clone();
        clone.emissive = HIGHLIGHT_COLOR;
        clone.emissiveIntensity = HIGHLIGHT_INTENSITY;
        return clone;
      });

      child.userData.originalMaterial = child.material;
      child.material =
        highlightedMaterials.length === 1
          ? highlightedMaterials[0]
          : highlightedMaterials;
      highlightedMeshes.push(child);
    });
  };

  const getIntersectableMeshes = (): THREE.Object3D[] => {
    const model = getModel();
    if (!model) return [];
    const meshes: THREE.Object3D[] = [];
    model.traverse((child) => {
      if (child instanceof THREE.Mesh) meshes.push(child);
    });
    return meshes;
  };

  const pickPart = (clientX: number, clientY: number): CarPartInfo | null => {
    const el = container.value;
    const camera = getCamera();
    if (!el || !camera) return null;

    const rect = el.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getIntersectableMeshes(), false);
    if (!hits.length) return null;

    const partRoot = findPartRoot(hits[0].object, getPartMap());
    if (!partRoot?.name) return null;

    return getPartMap().get(partRoot.name) ?? null;
  };

  const selectPart = (part: CarPartInfo) => {
    const model = getModel();
    const camera = getCamera();
    const el = container.value;
    if (!model || !camera || !el) return;

    const root = model.getObjectByName(part.rootName);
    if (!root) return;

    applyHighlight(root);
    const { x, y } = getPartScreenPosition(root, camera, el);
    selectedPart.value = { part, screenX: x, screenY: y };
  };

  const clearSelection = () => {
    clearHighlight();
    selectedPart.value = null;
  };

  const updateTooltipPosition = () => {
    const state = selectedPart.value;
    const model = getModel();
    const camera = getCamera();
    const el = container.value;
    if (!state || !model || !camera || !el) return;

    const root = model.getObjectByName(state.part.rootName);
    if (!root) return;

    const { x, y } = getPartScreenPosition(root, camera, el);
    selectedPart.value = { ...state, screenX: x, screenY: y };
  };

  const onPointerDown = (event: PointerEvent) => {
    pointerStart.set(event.clientX, event.clientY);
  };

  const onPointerUp = (event: PointerEvent) => {
    const moved = pointerStart.distanceTo(
      new THREE.Vector2(event.clientX, event.clientY)
    );
    if (moved > 6) return;

    const part = pickPart(event.clientX, event.clientY);
    if (part) {
      selectPart(part);
    } else {
      clearSelection();
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const el = container.value;
    if (!el) return;

    const part = pickPart(event.clientX, event.clientY);
    hoveredPart.value = part;
    el.style.cursor = part ? "pointer" : "grab";
    updateTooltipPosition();
  };

  const bindEvents = () => {
    const el = container.value;
    if (!el) return;

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointermove", onPointerMove);

    const controls = getControls();
    controls?.addEventListener("change", updateTooltipPosition);
  };

  const unbindEvents = () => {
    const el = container.value;
    if (!el) return;

    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("pointerup", onPointerUp);
    el.removeEventListener("pointermove", onPointerMove);

    const controls = getControls();
    controls?.removeEventListener("change", updateTooltipPosition);
  };

  return {
    selectedPart,
    hoveredPart,
    selectPart,
    bindEvents,
    unbindEvents,
    clearSelection,
    clearHighlight,
  };
}
