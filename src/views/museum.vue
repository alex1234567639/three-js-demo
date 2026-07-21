<script setup lang="ts">
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

const MUSEUM_MODEL = encodeURI("/models/科博館數位展間.glb");
const SCENE_BACKGROUND = 0x141820;
const EYE_HEIGHT = 1.35;
const HORIZONTAL_NORMAL_THRESHOLD = 0.7;
const FLOOR_STEP_UP = 0.6;
const FLOOR_STEP_DOWN = 2.5;
const FPS_MOVE_SPEED = 6;
const FPS_LOOK_SENSITIVITY = 0.002;
const CLICK_THRESHOLD = 5;
const HIGHLIGHT_COLOR = new THREE.Color(0x4488ff);
const HIGHLIGHT_INTENSITY = 0.35;
const INTERIOR_MARGIN = 0.6;
const MINIMAP_MAX_SIZE = 340;
const MINIMAP_MARGIN = 16;
const MINIMAP_LAYER = 1;
const MINIMAP_SLICE_ABOVE_FEET = 2.1;

const containerRef = ref<HTMLElement | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isFirstPersonMode = ref(false);
const selectedArtwork = ref<{
  name: string;
  title: string;
  description: string;
} | null>(null);
const tooltipPosition = ref({ x: 0, y: 0 });

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let museumModel: THREE.Object3D | null = null;
let animationId = 0;
let resizeObserver: ResizeObserver | null = null;

const walkableMeshes: THREE.Mesh[] = [];
const artworkMeshes: THREE.Mesh[] = [];
const highlightedMeshes: THREE.Mesh[] = [];
let modelCenter = new THREE.Vector3();

let minimapCamera: THREE.OrthographicCamera | null = null;
let playerMarker: THREE.Group | null = null;
let minimapBounds: THREE.Box3 | null = null;
const minimapViewport = ref({ width: MINIMAP_MAX_SIZE, height: MINIMAP_MAX_SIZE });

interface WalkableArea {
  bounds: THREE.Box3;
  center: THREE.Vector3;
}
let walkableArea: WalkableArea | null = null;
let orbitCameraState: {
  position: THREE.Vector3;
  target: THREE.Vector3;
} | null = null;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const moveTarget = new THREE.Vector3();
let hasMoveTarget = false;
let fpsYaw = 0;
let fpsPitch = 0;
let isLooking = false;
let lastMouseX = 0;
let lastMouseY = 0;
let pointerDownX = 0;
let pointerDownY = 0;
let hasPointerDragged = false;

const tooltipStyle = computed(() => ({
  left: `${tooltipPosition.value.x + 24}px`,
  top: `${tooltipPosition.value.y - 24}px`,
}));

const updatePointerFromClient = (clientX: number, clientY: number) => {
  if (!containerRef.value) return;
  const rect = containerRef.value.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
};

const formatArtworkName = (name: string) =>
  name.replace(/_/g, " ").replace(/\./g, " ").replace(/\s+/g, " ").trim();

const getArtworkInfo = (name: string) => {
  const match = name.match(/ArtWork[_\s]*(\d+)/i);
  const title = match ? `展品 ${match[1]}` : formatArtworkName(name);
  return {
    title,
    description: `科博館數位展間中的展示作品「${formatArtworkName(name)}」。`,
  };
};

const getObjectScreenPosition = (object: THREE.Object3D) => {
  if (!camera || !containerRef.value) return { x: 0, y: 0 };

  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  center.project(camera);

  const rect = containerRef.value.getBoundingClientRect();
  return {
    x: ((center.x + 1) / 2) * rect.width,
    y: ((-center.y + 1) / 2) * rect.height,
  };
};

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

const clearSelection = () => {
  clearHighlight();
  selectedArtwork.value = null;
};

const selectArtwork = (root: THREE.Object3D) => {
  const name = root.name || root.uuid;
  const info = getArtworkInfo(name);
  applyHighlight(root);
  tooltipPosition.value = getObjectScreenPosition(root);
  selectedArtwork.value = {
    name,
    title: info.title,
    description: info.description,
  };
};

const pickArtwork = (clientX: number, clientY: number) => {
  if (!camera || !artworkMeshes.length) return;

  updatePointerFromClient(clientX, clientY);
  raycaster.setFromCamera(pointer, camera);
  raycaster.far = Infinity;

  const hits = raycaster.intersectObjects(artworkMeshes, false);
  if (!hits.length) {
    clearSelection();
    return;
  }

  selectArtwork(hits[0].object);
};

const updateTooltipPosition = () => {
  if (!selectedArtwork.value || !museumModel) return;

  const root = museumModel.getObjectByName(selectedArtwork.value.name);
  if (!root) return;

  tooltipPosition.value = getObjectScreenPosition(root);
};

const applyFpsRotation = () => {
  if (!camera) return;
  camera.rotation.order = "YXZ";
  camera.rotation.set(fpsPitch, fpsYaw, 0, "YXZ");
};

const setupWalkableArea = (model: THREE.Object3D) => {
  const box = new THREE.Box3().setFromObject(model);

  const bounds = new THREE.Box3(
    new THREE.Vector3(
      box.min.x + INTERIOR_MARGIN,
      box.min.y,
      box.min.z + INTERIOR_MARGIN
    ),
    new THREE.Vector3(
      box.max.x - INTERIOR_MARGIN,
      box.max.y,
      box.max.z - INTERIOR_MARGIN
    )
  );

  walkableArea = {
    bounds,
    center: bounds.getCenter(new THREE.Vector3()),
  };

  walkableMeshes.length = 0;
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      walkableMeshes.push(child);
    }
  });
};

const setupMinimap = () => {
  if (!scene || !walkableArea) return;

  const bounds = walkableArea.bounds;
  minimapBounds = bounds;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const halfW = (size.x * 1.05) / 2;
  const halfD = (size.z * 1.05) / 2;

  minimapCamera = new THREE.OrthographicCamera(
    -halfW,
    halfW,
    halfD,
    -halfD,
    0.1,
    500
  );
  minimapCamera.position.set(center.x, bounds.max.y + 20, center.z);
  minimapCamera.up.set(0, 0, -1);
  minimapCamera.lookAt(center.x, bounds.min.y, center.z);
  minimapCamera.layers.enable(MINIMAP_LAYER);

  const aspect = size.x / size.z;
  minimapViewport.value =
    aspect >= 1
      ? {
          width: MINIMAP_MAX_SIZE,
          height: Math.round(MINIMAP_MAX_SIZE / aspect),
        }
      : {
          width: Math.round(MINIMAP_MAX_SIZE * aspect),
          height: MINIMAP_MAX_SIZE,
        };

  const maxDim = Math.max(size.x, size.z);
  const dotRadius = maxDim * 0.014;
  const fanRadius = maxDim * 0.035;
  const fanAngle = THREE.MathUtils.degToRad(70);

  const createFlatMarkerMesh = (
    geometry: THREE.BufferGeometry,
    color: number,
    opacity: number,
    order: number
  ) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
        depthTest: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = order;
    return mesh;
  };

  // 朝向扇形（Google Maps 風格視野範圍）
  const headingFan = createFlatMarkerMesh(
    new THREE.CircleGeometry(
      fanRadius,
      24,
      Math.PI / 2 - fanAngle / 2,
      fanAngle
    ),
    0x4285f4,
    0.35,
    996
  );

  const dotBorder = createFlatMarkerMesh(
    new THREE.CircleGeometry(dotRadius * 1.45, 24),
    0xffffff,
    1,
    997
  );

  const dot = createFlatMarkerMesh(
    new THREE.CircleGeometry(dotRadius, 24),
    0x4285f4,
    1,
    998
  );

  playerMarker = new THREE.Group();
  playerMarker.name = "minimap-player-marker";
  playerMarker.add(headingFan, dotBorder, dot);
  playerMarker.traverse((child) => child.layers.set(MINIMAP_LAYER));
  playerMarker.visible = false;
  scene.add(playerMarker);
};

const renderMinimap = () => {
  if (
    !renderer ||
    !scene ||
    !camera ||
    !minimapCamera ||
    !minimapBounds ||
    !playerMarker ||
    !containerRef.value
  ) {
    return;
  }

  const feetY = camera.position.y - EYE_HEIGHT;
  playerMarker.position.set(
    camera.position.x,
    feetY + MINIMAP_SLICE_ABOVE_FEET - 0.4,
    camera.position.z
  );
  playerMarker.rotation.y = fpsYaw;

  minimapCamera.near =
    minimapCamera.position.y - (feetY + MINIMAP_SLICE_ABOVE_FEET);
  minimapCamera.far = minimapCamera.position.y - (minimapBounds.min.y - 2);
  minimapCamera.updateProjectionMatrix();

  const { width: mw, height: mh } = minimapViewport.value;
  renderer.setScissorTest(true);
  renderer.setScissor(MINIMAP_MARGIN, MINIMAP_MARGIN, mw, mh);
  renderer.setViewport(MINIMAP_MARGIN, MINIMAP_MARGIN, mw, mh);
  renderer.render(scene, minimapCamera);
  renderer.setScissorTest(false);
  renderer.setViewport(
    0,
    0,
    containerRef.value.clientWidth,
    containerRef.value.clientHeight
  );
};

const getWorldFaceNormal = (hit: THREE.Intersection) => {
  if (!hit.face) return null;
  const normal = hit.face.normal.clone();
  (hit.object as THREE.Mesh).updateWorldMatrix(true, false);
  normal.transformDirection((hit.object as THREE.Mesh).matrixWorld);
  return normal;
};

const isHorizontalSurface = (hit: THREE.Intersection) => {
  const normal = getWorldFaceNormal(hit);
  return normal !== null && normal.y >= HORIZONTAL_NORMAL_THRESHOLD;
};

const pickHorizontalFloorHit = (
  hits: THREE.Intersection[],
  referenceFeetY: number,
  preferLowest = false
) => {
  const horizontal = hits.filter(isHorizontalSurface);
  if (!horizontal.length) return null;

  if (preferLowest) {
    return horizontal.reduce((best, hit) =>
      hit.point.y < best.point.y ? hit : best
    );
  }

  const nearFeet = horizontal.filter(
    (hit) =>
      hit.point.y <= referenceFeetY + FLOOR_STEP_UP &&
      hit.point.y >= referenceFeetY - FLOOR_STEP_DOWN
  );

  if (!nearFeet.length) return null;

  return nearFeet.reduce((best, hit) =>
    Math.abs(hit.point.y - referenceFeetY) <
    Math.abs(best.point.y - referenceFeetY)
      ? hit
      : best
  );
};

const getWalkableHitAt = (x: number, z: number, referenceY?: number) => {
  if (!walkableMeshes.length) return null;

  const refY = referenceY ?? camera?.position.y ?? EYE_HEIGHT;
  const feetY = refY - EYE_HEIGHT;
  const preferLowest = referenceY === undefined;

  const origin = new THREE.Vector3(x, refY + 80, z);
  const down = new THREE.Vector3(0, -1, 0);
  raycaster.set(origin, down);
  raycaster.far = 300;

  const hits = raycaster.intersectObjects(walkableMeshes, false);
  return pickHorizontalFloorHit(hits, feetY, preferLowest);
};

const getFloorHeightAt = (x: number, z: number, referenceY?: number) => {
  const hit = getWalkableHitAt(x, z, referenceY);
  return hit?.point.y ?? null;
};

const clampToWalkableArea = (position: THREE.Vector3) => {
  if (!walkableArea) return position;

  const { bounds } = walkableArea;
  position.x = THREE.MathUtils.clamp(position.x, bounds.min.x, bounds.max.x);
  position.z = THREE.MathUtils.clamp(position.z, bounds.min.z, bounds.max.z);
  return position;
};

const resolveMoveTarget = (from: THREE.Vector3, point: THREE.Vector3) => {
  const floorHit = getWalkableHitAt(point.x, point.z, from.y);
  if (!floorHit) return from.clone();

  const target = new THREE.Vector3(floorHit.point.x, from.y, floorHit.point.z);
  clampToWalkableArea(target);

  const floorY = getFloorHeightAt(target.x, target.z, from.y);
  if (floorY === null) return from.clone();

  target.y = floorY + EYE_HEIGHT;
  return target;
};

const setFpsCameraAtCenter = () => {
  if (!camera) return;

  const spawnCenter = walkableArea?.center ?? modelCenter;
  const floorY = getFloorHeightAt(spawnCenter.x, spawnCenter.z);
  const spawnY = floorY !== null ? floorY + EYE_HEIGHT : EYE_HEIGHT;

  camera.position.set(spawnCenter.x, spawnY, spawnCenter.z);

  const lookTarget = new THREE.Vector3(
    spawnCenter.x,
    spawnY,
    spawnCenter.z - 1
  );
  camera.lookAt(lookTarget);
  camera.rotation.reorder("YXZ");
  fpsYaw = camera.rotation.y;
  fpsPitch = camera.rotation.x;
  applyFpsRotation();
};

const enterFirstPersonMode = () => {
  if (!camera || !controls || isFirstPersonMode.value) return;

  orbitCameraState = {
    position: camera.position.clone(),
    target: controls.target.clone(),
  };

  controls.enabled = false;
  isFirstPersonMode.value = true;
  hasMoveTarget = false;
  isLooking = false;
  setFpsCameraAtCenter();
  if (playerMarker) {
    playerMarker.visible = true;
  }
};

const exitFirstPersonMode = () => {
  if (!camera || !controls || !isFirstPersonMode.value) return;

  if (orbitCameraState) {
    camera.position.copy(orbitCameraState.position);
    controls.target.copy(orbitCameraState.target);
    camera.lookAt(controls.target);
  }

  camera.rotation.order = "XYZ";
  camera.rotation.set(0, 0, 0);
  controls.enabled = true;
  controls.update();
  isFirstPersonMode.value = false;
  isLooking = false;
  hasMoveTarget = false;
  if (playerMarker) {
    playerMarker.visible = false;
  }
};

const toggleFirstPersonMode = () => {
  if (isFirstPersonMode.value) {
    exitFirstPersonMode();
  } else {
    enterFirstPersonMode();
  }
};

const onPointerDown = (event: PointerEvent) => {
  if (event.button !== 0) return;

  pointerDownX = event.clientX;
  pointerDownY = event.clientY;
  hasPointerDragged = false;

  if (!isFirstPersonMode.value) return;

  event.preventDefault();
  event.stopPropagation();
  isLooking = true;
  lastMouseX = event.clientX;
  lastMouseY = event.clientY;
  renderer?.domElement.setPointerCapture(event.pointerId);
};

const onPointerMove = (event: PointerEvent) => {
  if (
    Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) >
    CLICK_THRESHOLD
  ) {
    hasPointerDragged = true;
  }

  if (!isFirstPersonMode.value || !isLooking) return;

  event.preventDefault();

  const deltaX = event.clientX - lastMouseX;
  const deltaY = event.clientY - lastMouseY;
  lastMouseX = event.clientX;
  lastMouseY = event.clientY;

  fpsYaw += deltaX * FPS_LOOK_SENSITIVITY;
  fpsPitch += deltaY * FPS_LOOK_SENSITIVITY;
  fpsPitch = Math.max(
    -Math.PI / 2 + 0.05,
    Math.min(Math.PI / 2 - 0.05, fpsPitch)
  );
  applyFpsRotation();
};

const onPointerUp = (event: PointerEvent) => {
  if (event.button !== 0) return;

  const shouldPick = !hasPointerDragged;

  if (isFirstPersonMode.value) {
    isLooking = false;
    if (renderer?.domElement.hasPointerCapture(event.pointerId)) {
      renderer.domElement.releasePointerCapture(event.pointerId);
    }
  }

  if (shouldPick) {
    pickArtwork(event.clientX, event.clientY);
  }
};

const onContextMenu = (event: MouseEvent) => {
  if (!isFirstPersonMode.value || !camera || !walkableMeshes.length) return;

  event.preventDefault();
  updatePointerFromClient(event.clientX, event.clientY);
  raycaster.setFromCamera(pointer, camera);
  raycaster.far = Infinity;

  const hits = raycaster.intersectObjects(walkableMeshes, false);
  if (!hits.length) return;

  const feetY = camera.position.y - EYE_HEIGHT;
  const floorHit = pickHorizontalFloorHit(hits, feetY);
  if (!floorHit) return;

  const target = resolveMoveTarget(camera.position, floorHit.point);
  if (target.distanceToSquared(camera.position) < 0.0001) return;

  moveTarget.copy(target);
  hasMoveTarget = true;
};

const init = () => {
  if (!containerRef.value) return;

  const width = containerRef.value.clientWidth;
  const height = containerRef.value.clientHeight;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(SCENE_BACKGROUND);

  camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 2000);
  camera.position.set(10, 8, 10);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  containerRef.value.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;

  const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
  dirLight.position.set(10, 30, 10);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0x88ccff, 0.8);
  fillLight.position.set(-15, 20, -15);
  scene.add(fillLight);

  const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  scene.add(hemisphereLight);

  renderer.domElement.addEventListener("pointerdown", onPointerDown, true);
  renderer.domElement.addEventListener("pointermove", onPointerMove, true);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointerleave", onPointerUp);
  renderer.domElement.addEventListener("contextmenu", onContextMenu);

  resizeObserver = new ResizeObserver(() => {
    if (!containerRef.value || !renderer || !camera) return;
    const w = containerRef.value.clientWidth;
    const h = containerRef.value.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resizeObserver.observe(containerRef.value);

  let lastFrameTime = performance.now();

  const animate = () => {
    animationId = requestAnimationFrame(animate);

    const now = performance.now();
    const delta = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;

    if (isFirstPersonMode.value && camera) {
      if (hasMoveTarget) {
        const step = 1 - Math.exp(-FPS_MOVE_SPEED * delta);
        camera.position.lerp(moveTarget, step);
        clampToWalkableArea(camera.position);

        if (camera.position.distanceTo(moveTarget) < 0.05) {
          camera.position.copy(moveTarget);
          hasMoveTarget = false;
        }
      }
      applyFpsRotation();
    } else {
      controls?.update();
    }

    updateTooltipPosition();

    if (renderer && scene && camera) {
      renderer.render(scene, camera);
      if (isFirstPersonMode.value) {
        renderMinimap();
      }
    }
  };
  animate();
};

const fitCameraToModel = (model: THREE.Object3D) => {
  if (!camera || !controls) return;

  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const distance = maxDim * 1.2;

  camera.position.set(
    center.x + distance,
    center.y + distance * 0.6,
    center.z + distance
  );
  camera.lookAt(center);

  controls.target.copy(center);
  controls.minDistance = maxDim * 0.05;
  controls.maxDistance = maxDim * 5;
  controls.update();
};

const loadModel = async () => {
  if (!scene) return;

  isLoading.value = true;
  loadError.value = null;

  const loader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(
    "https://www.gstatic.com/draco/versioned/decoders/1.5.6/"
  );
  loader.setDRACOLoader(dracoLoader);

  try {
    const gltf = await loader.loadAsync(MUSEUM_MODEL);

    museumModel = gltf.scene;
    museumModel.name = "museum";

    artworkMeshes.length = 0;
    museumModel.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = true;
      if (/^ArtWork/i.test(child.name)) {
        artworkMeshes.push(child);
      }
    });
    scene.add(museumModel);

    const box = new THREE.Box3().setFromObject(museumModel);
    modelCenter = box.getCenter(new THREE.Vector3());
    setupWalkableArea(museumModel);
    setupMinimap();
    fitCameraToModel(museumModel);

    dracoLoader.dispose();
  } catch (error) {
    console.error("模型載入失敗:", error);
    loadError.value = error instanceof Error ? error.message : "模型載入失敗";
  } finally {
    isLoading.value = false;
  }
};

onMounted(async () => {
  init();
  await loadModel();
});

onBeforeUnmount(() => {
  cancelAnimationFrame(animationId);
  resizeObserver?.disconnect();
  clearHighlight();

  renderer?.domElement.removeEventListener("pointerdown", onPointerDown, true);
  renderer?.domElement.removeEventListener("pointermove", onPointerMove, true);
  renderer?.domElement.removeEventListener("pointerup", onPointerUp);
  renderer?.domElement.removeEventListener("pointerleave", onPointerUp);
  renderer?.domElement.removeEventListener("contextmenu", onContextMenu);

  if (playerMarker && scene) {
    scene.remove(playerMarker);
    playerMarker.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
    playerMarker = null;
  }
  minimapCamera = null;
  minimapBounds = null;

  if (museumModel && scene) {
    scene.remove(museumModel);
    museumModel.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => material.dispose());
    });
  }

  controls?.dispose();
  renderer?.dispose();
});
</script>

<template>
  <div class="museum-page">
    <div ref="containerRef" class="museum-page__canvas"></div>

    <div class="museum-page__loading" v-if="isLoading">
      <div class="museum-page__spinner"></div>
      <p>載入展間模型中...</p>
    </div>

    <div class="museum-page__error-overlay" v-if="loadError && !isLoading">
      <div class="museum-page__error-card">
        <h2>載入失敗</h2>
        <p>{{ loadError }}</p>
        <router-link class="museum-page__action-btn" to="/">
          返回首頁
        </router-link>
      </div>
    </div>

    <div class="museum-page__actions" v-if="!isLoading && !loadError">
      <button
        type="button"
        class="museum-page__action-btn"
        :class="{ 'museum-page__action-btn--active': isFirstPersonMode }"
        @click="toggleFirstPersonMode"
      >
        {{ isFirstPersonMode ? "退出第一人稱" : "進入第一人稱" }}
      </button>
    </div>

    <div
      v-if="selectedArtwork"
      class="museum-page__tooltip"
      :style="tooltipStyle"
    >
      <button
        type="button"
        class="museum-page__tooltip-close"
        aria-label="關閉"
        @click="clearSelection"
      >
        ×
      </button>
      <h3>{{ selectedArtwork.title }}</h3>
      <p>{{ selectedArtwork.description }}</p>
    </div>

    <div
      v-if="isFirstPersonMode && !isLoading && !loadError"
      class="museum-page__minimap-frame"
      :style="{
        width: `${minimapViewport.width}px`,
        height: `${minimapViewport.height}px`,
      }"
    >
      <span class="museum-page__minimap-label">小地圖</span>
    </div>

    <div class="museum-page__controls-hint" v-if="!isLoading && !loadError">
      <p v-if="isFirstPersonMode">
        🖱️ 左鍵拖曳環視 | 左鍵點擊展品 | 右鍵點擊地板前進
      </p>
      <p v-else>🖱️ 左鍵拖曳旋轉 | 左鍵點擊展品 | 右鍵拖曳平移 | 滾輪縮放</p>
    </div>
  </div>
</template>

<style scoped>
.museum-page {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #1a1a2e;
}

.museum-page__canvas {
  width: 100%;
  height: 100%;
}

.museum-page__loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: rgba(26, 26, 46, 0.9);
  z-index: 20;
  color: #fff;
}

.museum-page__spinner {
  width: 48px;
  height: 48px;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top-color: #4488ff;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.museum-page__error-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(26, 26, 46, 0.95);
  z-index: 20;
}

.museum-page__error-card {
  padding: 40px;
  border: 1px solid rgba(255, 100, 100, 0.3);
  border-radius: 16px;
  background: rgba(30, 20, 20, 0.95);
  text-align: center;
  color: #fff;
}

.museum-page__error-card h2 {
  margin: 0 0 12px;
  color: #ff6b7a;
}

.museum-page__error-card p {
  margin: 0 0 24px;
  color: rgba(255, 255, 255, 0.7);
}

.museum-page__actions {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 30;
}

.museum-page__action-btn {
  display: inline-block;
  padding: 10px 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
  text-decoration: none;
  transition: all 0.15s;
}

.museum-page__action-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.3);
}

.museum-page__action-btn--active {
  background: rgba(68, 136, 255, 0.25);
  border-color: rgba(68, 136, 255, 0.6);
  color: #88bbff;
}

.museum-page__tooltip {
  position: absolute;
  z-index: 40;
  width: min(280px, calc(100vw - 32px));
  padding: 16px 18px 14px;
  border: 1px solid rgba(68, 136, 255, 0.35);
  border-radius: 12px;
  background: rgba(10, 16, 28, 0.92);
  backdrop-filter: blur(10px);
  color: #fff;
  pointer-events: auto;
  transform: translate(0, -100%);
}

.museum-page__tooltip h3 {
  margin: 0 24px 8px 0;
  font-size: 15px;
}

.museum-page__tooltip p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.75);
}

.museum-page__tooltip-close {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.museum-page__tooltip-close:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.museum-page__minimap-frame {
  position: absolute;
  left: 16px;
  bottom: 16px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.4);
  pointer-events: none;
  z-index: 25;
}

.museum-page__minimap-label {
  position: absolute;
  top: -22px;
  left: 0;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.55);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.75);
}

.museum-page__controls-hint {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 20px;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(8px);
  border-radius: 8px;
  z-index: 30;
}

.museum-page__controls-hint p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}
</style>
