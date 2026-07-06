<script setup lang="ts">
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { getInstrumentInfo } from "@/config/factoryInstrumentInfo";

const containerRef = ref<HTMLElement | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isFirstPersonMode = ref(false);
const selectedInstrument = ref<{
  name: string;
  title: string;
  description: string;
} | null>(null);
const tooltipPosition = ref({ x: 0, y: 0 });

const INSTRUMENT_MODEL = "/models/factory/instrument.glb";
const EYE_HEIGHT = 1.35;
const FPS_MOVE_SPEED = 6;
const FPS_LOOK_SENSITIVITY = 0.002;
const CLICK_THRESHOLD = 5;
const HIGHLIGHT_COLOR = new THREE.Color(0x4488ff);
const HIGHLIGHT_INTENSITY = 0.35;
const WALL_THICKNESS = 0.3;
const WALL_PADDING_RATIO = 0.2;
const WALL_PADDING_MIN = 4;
const WALL_HEIGHT_EXTRA = 4;
const WALL_MIN_HEIGHT = 10;
const ROOF_THICKNESS = 0.25;
const INTERIOR_MARGIN = 0.6;

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let animationId = 0;
let floorMesh: THREE.Mesh | null = null;
let gridHelper: THREE.GridHelper | null = null;
let instrumentModel: THREE.Object3D | null = null;
let enclosureGroup: THREE.Group | null = null;
const walkableMeshes: THREE.Mesh[] = [];
const wallMeshes: THREE.Mesh[] = [];
const instrumentMeshes: THREE.Mesh[] = [];
const highlightedMeshes: THREE.Mesh[] = [];
let instrumentCenter = new THREE.Vector3();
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

const updatePointer = (event: MouseEvent) => {
  updatePointerFromClient(event.clientX, event.clientY);
};

const findInstrumentRoot = (object: THREE.Object3D) => {
  let current: THREE.Object3D | null = object;
  while (
    current?.parent &&
    instrumentModel &&
    current.parent !== instrumentModel &&
    current.parent.name !== "RootNode"
  ) {
    current = current.parent;
  }
  return current ?? object;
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
  selectedInstrument.value = null;
};

const selectInstrument = (root: THREE.Object3D) => {
  const name = root.name || root.uuid;
  const info = getInstrumentInfo(name);
  applyHighlight(root);
  tooltipPosition.value = getObjectScreenPosition(root);
  selectedInstrument.value = {
    name,
    title: info.title,
    description: info.description,
  };
};

const pickInstrument = (clientX: number, clientY: number) => {
  if (!camera || !instrumentMeshes.length) return;

  updatePointerFromClient(clientX, clientY);
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(instrumentMeshes, false);
  if (!hits.length) {
    clearSelection();
    return;
  }

  selectInstrument(findInstrumentRoot(hits[0].object));
};

const updateTooltipPosition = () => {
  if (!selectedInstrument.value || !instrumentModel) return;

  const root = instrumentModel.getObjectByName(selectedInstrument.value.name);
  if (!root) return;

  tooltipPosition.value = getObjectScreenPosition(root);
};

const applyFpsRotation = () => {
  if (!camera) return;
  camera.rotation.order = "YXZ";
  camera.rotation.set(fpsPitch, fpsYaw, 0, "YXZ");
};

const computeWalkableAreaFromBounds = (
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  floorY: number,
  wallHeight: number
) => {
  const bounds = new THREE.Box3(
    new THREE.Vector3(minX + INTERIOR_MARGIN, floorY, minZ + INTERIOR_MARGIN),
    new THREE.Vector3(maxX - INTERIOR_MARGIN, floorY + wallHeight, maxZ - INTERIOR_MARGIN)
  );

  walkableArea = {
    bounds,
    center: bounds.getCenter(new THREE.Vector3()),
  };
};

const disposeEnclosure = () => {
  if (!enclosureGroup || !scene) return;

  scene.remove(enclosureGroup);
  enclosureGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((material) => material.dispose());
    } else {
      child.material.dispose();
    }
  });
  enclosureGroup = null;
};

const buildEnclosureAroundInstrument = (model: THREE.Object3D) => {
  if (!scene) return;

  disposeEnclosure();
  walkableMeshes.length = 0;
  wallMeshes.length = 0;

  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());

  const padX = Math.max(WALL_PADDING_MIN, size.x * WALL_PADDING_RATIO);
  const padZ = Math.max(WALL_PADDING_MIN, size.z * WALL_PADDING_RATIO);
  const wallHeight = Math.max(size.y + WALL_HEIGHT_EXTRA, WALL_MIN_HEIGHT);

  const minX = box.min.x - padX;
  const maxX = box.max.x + padX;
  const minZ = box.min.z - padZ;
  const maxZ = box.max.z + padZ;
  const floorY = 0;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;

  computeWalkableAreaFromBounds(minX, maxX, minZ, maxZ, floorY, wallHeight);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x7a8494,
    roughness: 0.85,
    metalness: 0.08,
  });

  const roofMaterial = new THREE.MeshStandardMaterial({
    color: 0x8b95a5,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const floorMaterial = new THREE.MeshStandardMaterial({
    color: 0x4a5568,
    roughness: 0.8,
    metalness: 0.2,
  });

  const group = new THREE.Group();
  group.name = "instrument-enclosure";

  const enclosureFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    floorMaterial
  );
  enclosureFloor.rotation.x = -Math.PI / 2;
  enclosureFloor.position.set(centerX, floorY, centerZ);
  enclosureFloor.receiveShadow = true;
  enclosureFloor.name = "enclosure_floor";
  group.add(enclosureFloor);
  walkableMeshes.push(enclosureFloor);

  const wallSpecs = [
    { w: width, x: centerX, z: maxZ + WALL_THICKNESS / 2, rotY: 0 },
    { w: width, x: centerX, z: minZ - WALL_THICKNESS / 2, rotY: 0 },
    { w: depth, x: maxX + WALL_THICKNESS / 2, z: centerZ, rotY: Math.PI / 2 },
    { w: depth, x: minX - WALL_THICKNESS / 2, z: centerZ, rotY: Math.PI / 2 },
  ];

  wallSpecs.forEach((spec, index) => {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(spec.w, wallHeight, WALL_THICKNESS),
      wallMaterial.clone()
    );
    wall.position.set(spec.x, floorY + wallHeight / 2, spec.z);
    wall.rotation.y = spec.rotY;
    wall.castShadow = true;
    wall.receiveShadow = true;
    wall.name = `enclosure_wall_${index}`;
    group.add(wall);
    wallMeshes.push(wall);
  });

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width, ROOF_THICKNESS, depth),
    roofMaterial
  );
  roof.position.set(centerX, floorY + wallHeight + ROOF_THICKNESS / 2, centerZ);
  roof.castShadow = true;
  roof.receiveShadow = true;
  roof.name = "enclosure_roof";
  group.add(roof);

  enclosureGroup = group;
  scene.add(group);

  if (floorMesh) {
    floorMesh.visible = false;
  }
  if (gridHelper) {
    gridHelper.visible = false;
  }
};

const setupWalkableSurfaces = (model: THREE.Object3D) => {
  buildEnclosureAroundInstrument(model);
};

const getFloorHeightAt = (x: number, z: number) => {
  const hit = getWalkableHitAt(x, z);
  return hit?.point.y ?? null;
};

const getWalkableHitAt = (x: number, z: number) => {
  if (!walkableMeshes.length) return null;

  const origin = new THREE.Vector3(x, 200, z);
  const down = new THREE.Vector3(0, -1, 0);
  raycaster.set(origin, down);
  raycaster.far = 300;

  const hits = raycaster.intersectObjects(walkableMeshes, false);
  return hits.length > 0 ? hits[0] : null;
};

const isWalkablePosition = (x: number, z: number) => getWalkableHitAt(x, z) !== null;

const clampToWalkableArea = (position: THREE.Vector3) => {
  if (!walkableArea) return position;

  const { bounds } = walkableArea;
  position.x = THREE.MathUtils.clamp(position.x, bounds.min.x, bounds.max.x);
  position.z = THREE.MathUtils.clamp(position.z, bounds.min.z, bounds.max.z);
  return position;
};

const resolveMoveTarget = (from: THREE.Vector3, point: THREE.Vector3) => {
  const target = new THREE.Vector3(point.x, from.y, point.z);

  if (!isWalkablePosition(target.x, target.z)) {
    return from.clone();
  }

  clampToWalkableArea(target);

  const direction = new THREE.Vector3().subVectors(target, from);
  const distance = direction.length();
  if (distance > 0.001 && wallMeshes.length > 0) {
    direction.normalize();
    const rayOrigin = from.clone().setY(from.y + 0.5);
    raycaster.set(rayOrigin, direction);
    raycaster.far = distance + 0.5;
    const wallHits = raycaster.intersectObjects(wallMeshes, false);
    if (wallHits.length > 0) {
      target.copy(wallHits[0].point);
      target.addScaledVector(direction, -0.6);
      clampToWalkableArea(target);
    }
  }

  if (!isWalkablePosition(target.x, target.z)) {
    return from.clone();
  }

  const floorY = getFloorHeightAt(target.x, target.z);
  target.y = floorY !== null ? floorY + EYE_HEIGHT : from.y;
  return target;
};

const setFpsCameraAtInstrumentCenter = () => {
  if (!camera) return;

  const spawnCenter = walkableArea?.center ?? instrumentCenter;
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
  setFpsCameraAtInstrumentCenter();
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
  fpsPitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, fpsPitch));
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
    pickInstrument(event.clientX, event.clientY);
  }
};

const onContextMenu = (event: MouseEvent) => {
  if (!isFirstPersonMode.value || !camera || !walkableMeshes.length) return;

  event.preventDefault();
  updatePointer(event);
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(walkableMeshes, false);
  if (!hits.length) return;

  const target = resolveMoveTarget(
    camera.position,
    hits[0].point
  );
  moveTarget.copy(target);
  hasMoveTarget = true;
};

const init = () => {
  if (!containerRef.value) return;

  const width = containerRef.value.clientWidth;
  const height = containerRef.value.clientHeight;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);

  camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
  camera.position.set(15, 12, 15);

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
  controls.minDistance = 2;
  controls.maxDistance = 200;

  const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
  dirLight.position.set(10, 30, 10);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 150;
  dirLight.shadow.camera.left = -50;
  dirLight.shadow.camera.right = 50;
  dirLight.shadow.camera.top = 50;
  dirLight.shadow.camera.bottom = -50;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0x88ccff, 1.0);
  fillLight.position.set(-15, 20, -15);
  scene.add(fillLight);

  const backLight = new THREE.DirectionalLight(0xffffee, 0.8);
  backLight.position.set(0, 15, -20);
  scene.add(backLight);

  const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8);
  scene.add(hemisphereLight);

  const floorGeometry = new THREE.PlaneGeometry(200, 200);
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: 0x4a5568,
    roughness: 0.8,
    metalness: 0.2,
  });
  floorMesh = new THREE.Mesh(floorGeometry, floorMaterial);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.01;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  gridHelper = new THREE.GridHelper(200, 40, 0x718096, 0x5a6778);
  gridHelper.position.y = 0.01;
  scene.add(gridHelper);

  renderer.domElement.addEventListener("pointerdown", onPointerDown, true);
  renderer.domElement.addEventListener("pointermove", onPointerMove, true);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointerleave", onPointerUp);
  renderer.domElement.addEventListener("contextmenu", onContextMenu);

  const resizeObserver = new ResizeObserver(() => {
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
    }
  };
  animate();
};

const loadModels = async () => {
  if (!scene) return;

  isLoading.value = true;
  loadError.value = null;

  const loader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.6/");
  loader.setDRACOLoader(dracoLoader);

  try {
    const instrumentGltf = await loader.loadAsync(INSTRUMENT_MODEL);

    instrumentModel = instrumentGltf.scene;
    instrumentModel.name = "instrument";
    instrumentMeshes.length = 0;
    instrumentModel.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        instrumentMeshes.push(child);
      }
    });
    scene.add(instrumentModel);

    const instrumentBox = new THREE.Box3().setFromObject(instrumentModel);
    instrumentCenter = instrumentBox.getCenter(new THREE.Vector3());
    setupWalkableSurfaces(instrumentModel);

    const sceneSize = instrumentBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(sceneSize.x, sceneSize.y, sceneSize.z);
    const distance = maxDim * 1.5;

    if (camera) {
      camera.position.set(
        instrumentCenter.x + distance,
        instrumentCenter.y + distance * 0.6,
        instrumentCenter.z + distance
      );
      camera.lookAt(instrumentCenter);
    }
    if (controls) {
      controls.target.copy(instrumentCenter);
      controls.update();
    }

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
  await loadModels();
});

onBeforeUnmount(() => {
  cancelAnimationFrame(animationId);
  clearHighlight();
  disposeEnclosure();
  renderer?.domElement.removeEventListener("pointerdown", onPointerDown, true);
  renderer?.domElement.removeEventListener("pointermove", onPointerMove, true);
  renderer?.domElement.removeEventListener("pointerup", onPointerUp);
  renderer?.domElement.removeEventListener("pointerleave", onPointerUp);
  renderer?.domElement.removeEventListener("contextmenu", onContextMenu);
  renderer?.dispose();
});
</script>

<template>
  <div class="factory-page">
    <div ref="containerRef" class="factory-page__canvas"></div>

    <div class="factory-page__loading" v-if="isLoading">
      <div class="factory-page__spinner"></div>
      <p>載入工廠模型中...</p>
    </div>

    <div class="factory-page__error-overlay" v-if="loadError && !isLoading">
      <div class="factory-page__error-card">
        <h2>載入失敗</h2>
        <p>{{ loadError }}</p>
        <router-link class="factory-page__action-btn" to="/">
          返回首頁
        </router-link>
      </div>
    </div>

    <div class="factory-page__actions" v-if="!isLoading && !loadError">
      <button
        type="button"
        class="factory-page__action-btn"
        :class="{ 'factory-page__action-btn--active': isFirstPersonMode }"
        @click="toggleFirstPersonMode"
      >
        {{ isFirstPersonMode ? "退出第一人稱" : "進入第一人稱" }}
      </button>
    </div>

    <div
      v-if="selectedInstrument"
      class="factory-page__tooltip"
      :style="tooltipStyle"
    >
      <button
        type="button"
        class="factory-page__tooltip-close"
        aria-label="關閉"
        @click="clearSelection"
      >
        ×
      </button>
      <h3>{{ selectedInstrument.title }}</h3>
      <p>{{ selectedInstrument.description }}</p>
    </div>

    <div class="factory-page__controls-hint" v-if="!isLoading && !loadError">
      <p v-if="isFirstPersonMode">
        🖱️ 左鍵拖曳環視 | 左鍵點擊物件 | 右鍵點擊地板前進
      </p>
      <p v-else>
        🖱️ 左鍵拖曳旋轉 | 左鍵點擊物件 | 右鍵拖曳平移 | 滾輪縮放
      </p>
    </div>
  </div>
</template>

<style scoped>
.factory-page {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #1a1a2e;
}

.factory-page__canvas {
  width: 100%;
  height: 100%;
}

.factory-page__loading {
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

.factory-page__spinner {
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

.factory-page__error-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(26, 26, 46, 0.95);
  z-index: 20;
}

.factory-page__error-card {
  padding: 40px;
  border: 1px solid rgba(255, 100, 100, 0.3);
  border-radius: 16px;
  background: rgba(30, 20, 20, 0.95);
  text-align: center;
  color: #fff;
}

.factory-page__error-card h2 {
  margin: 0 0 12px;
  color: #ff6b7a;
}

.factory-page__error-card p {
  margin: 0 0 24px;
  color: rgba(255, 255, 255, 0.7);
}

.factory-page__actions {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 30;
}

.factory-page__action-btn {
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

.factory-page__action-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.3);
}

.factory-page__action-btn--active {
  background: rgba(68, 136, 255, 0.25);
  border-color: rgba(68, 136, 255, 0.6);
  color: #88bbff;
}

.factory-page__controls-hint {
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

.factory-page__controls-hint p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}

.factory-page__tooltip {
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

.factory-page__tooltip h3 {
  margin: 0 24px 8px 0;
  font-size: 15px;
  font-weight: 600;
  color: #88bbff;
}

.factory-page__tooltip p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.75);
}

.factory-page__tooltip-close {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.5);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.factory-page__tooltip-close:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}
</style>
