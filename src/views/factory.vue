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
const showWallHighlight = ref(false);

const SCENE_MODEL = "/models/factory/boomerang_hill_pool_or_theater_duel.glb";
const INSTRUMENTS_MODEL = "/models/factory/instrument.glb";
const MODEL_TARGET_MAX_SIZE = 60;
const INSTRUMENTS_TARGET_MAX_SIZE = 14;
const PLACEMENT_RADIUS_RATIO = 0.3;
const PLACEMENT_ANGLE = Math.PI / 4;
const PLACEMENT_LEFT_OFFSET_RATIO = 0.2;
const PLACEMENT_UP_OFFSET_RATIO = 0.5;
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
const AREA_PADDING_RATIO = 0.2;
const AREA_PADDING_MIN = 4;
const INTERIOR_MARGIN = 0.6;
const WALL_VERTICAL_NORMAL_MAX = 0.3;
const WALL_TRIANGLE_RATIO_MIN = 0.08;

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let animationId = 0;
let environmentModel: THREE.Object3D | null = null;
let instrumentsModel: THREE.Object3D | null = null;
const walkableMeshes: THREE.Mesh[] = [];
const environmentMeshes: THREE.Mesh[] = [];
const instrumentMeshes: THREE.Mesh[] = [];
const wallMarkedMeshes: THREE.Mesh[] = [];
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

const findSelectableRoot = (object: THREE.Object3D) => {
  const parent = object.parent;
  if (
    object instanceof THREE.Mesh &&
    parent &&
    instrumentsModel &&
    parent !== instrumentsModel
  ) {
    const meshSiblings = parent.children.filter(
      (child) => child instanceof THREE.Mesh
    ).length;
    if (meshSiblings > 5) {
      return object;
    }
  }

  let current: THREE.Object3D | null = object;
  while (
    current?.parent &&
    instrumentsModel &&
    current.parent !== instrumentsModel &&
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

  selectInstrument(findSelectableRoot(hits[0].object));
};

const updateTooltipPosition = () => {
  if (!selectedInstrument.value || !instrumentsModel) return;

  const root = instrumentsModel.getObjectByName(selectedInstrument.value.name);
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
  maxY: number
) => {
  const bounds = new THREE.Box3(
    new THREE.Vector3(minX + INTERIOR_MARGIN, floorY, minZ + INTERIOR_MARGIN),
    new THREE.Vector3(maxX - INTERIOR_MARGIN, maxY, maxZ - INTERIOR_MARGIN)
  );

  walkableArea = {
    bounds,
    center: bounds.getCenter(new THREE.Vector3()),
  };
};

const setupWalkableArea = (model: THREE.Object3D) => {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());

  const padX = Math.max(AREA_PADDING_MIN, size.x * AREA_PADDING_RATIO);
  const padZ = Math.max(AREA_PADDING_MIN, size.z * AREA_PADDING_RATIO);

  computeWalkableAreaFromBounds(
    box.min.x - padX,
    box.max.x + padX,
    box.min.z - padZ,
    box.max.z + padZ,
    box.min.y,
    box.max.y
  );

  walkableMeshes.length = 0;
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      walkableMeshes.push(child);
    }
  });
};

const setupWalkableSurfaces = (root: THREE.Object3D) => {
  setupWalkableArea(root);
};

const scaleModelToMaxSize = (
  model: THREE.Object3D,
  targetMaxSize: number,
  alwaysScale = false
) => {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 0 && (alwaysScale || maxDim > targetMaxSize)) {
    model.scale.setScalar(targetMaxSize / maxDim);
  }
};

const collectMeshes = (model: THREE.Object3D, target: THREE.Mesh[]) => {
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      target.push(child);
    }
  });
};

const enforceFrontFaceRendering = (model: THREE.Object3D) => {
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;

    const applyFrontSide = (material: THREE.Material) => {
      material.side = THREE.FrontSide;
    };

    if (Array.isArray(child.material)) {
      child.material.forEach(applyFrontSide);
    } else {
      applyFrontSide(child.material);
    }
  });
};

const markHeuristicWalls = (model: THREE.Object3D) => {
  const wallTint = new THREE.Color(1.65, 0.5, 0.35);
  const neutral = new THREE.Color(1, 1, 1);
  const faceNormal = new THREE.Vector3();
  const vertexA = new THREE.Vector3();
  const vertexB = new THREE.Vector3();
  const vertexC = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;

    const mesh = child;
    const geometry = mesh.geometry;
    const position = geometry.attributes.position;
    if (!position) return;

    if (!geometry.attributes.normal) {
      geometry.computeVertexNormals();
    }

    const normals = geometry.attributes.normal;
    const index = geometry.index;
    const triangleCount = index ? index.count / 3 : position.count / 3;
    if (triangleCount === 0) return;

    mesh.updateWorldMatrix(true, false);
    normalMatrix.getNormalMatrix(mesh.matrixWorld);

    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      neutral.toArray(colors, i * 3);
    }

    let wallTriangles = 0;

    for (let tri = 0; tri < triangleCount; tri++) {
      const a = index ? index.getX(tri * 3) : tri * 3;
      const b = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
      const c = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;

      faceNormal.fromBufferAttribute(normals, a);
      faceNormal.applyMatrix3(normalMatrix).normalize();

      if (Math.abs(faceNormal.y) > WALL_VERTICAL_NORMAL_MAX) continue;

      vertexA.fromBufferAttribute(position, a).applyMatrix4(mesh.matrixWorld);
      vertexB.fromBufferAttribute(position, b).applyMatrix4(mesh.matrixWorld);
      vertexC.fromBufferAttribute(position, c).applyMatrix4(mesh.matrixWorld);

      const minY = Math.min(vertexA.y, vertexB.y, vertexC.y);
      const maxY = Math.max(vertexA.y, vertexB.y, vertexC.y);
      const ySpan = maxY - minY;
      const xzSpan = Math.max(
        Math.hypot(vertexA.x - vertexB.x, vertexA.z - vertexB.z),
        Math.hypot(vertexB.x - vertexC.x, vertexB.z - vertexC.z),
        Math.hypot(vertexC.x - vertexA.x, vertexC.z - vertexA.z)
      );

      if (ySpan < 0.25 || ySpan < xzSpan * 0.35) continue;

      wallTriangles++;
      for (const vertexIndex of [a, b, c]) {
        wallTint.toArray(colors, vertexIndex * 3);
      }
    }

    if (wallTriangles / triangleCount < WALL_TRIANGLE_RATIO_MIN) return;

    const wallColors = new THREE.BufferAttribute(colors, 3);

    const createHighlightMaterial = (material: THREE.Material) => {
      const clone = material.clone();
      clone.vertexColors = true;
      clone.side = THREE.FrontSide;
      return clone;
    };

    mesh.userData.heuristicWallMarked = true;
    mesh.userData.wallMeshData = {
      originalMaterial: mesh.material,
      highlightMaterial: Array.isArray(mesh.material)
        ? mesh.material.map(createHighlightMaterial)
        : createHighlightMaterial(mesh.material),
      wallColors,
    };
    wallMarkedMeshes.push(mesh);
  });
};

const applyWallHighlightVisibility = (visible: boolean) => {
  for (const mesh of wallMarkedMeshes) {
    const data = mesh.userData.wallMeshData as
      | {
          originalMaterial: THREE.Material | THREE.Material[];
          highlightMaterial: THREE.Material | THREE.Material[];
          wallColors: THREE.BufferAttribute;
        }
      | undefined;
    if (!data) continue;

    if (visible) {
      mesh.geometry.setAttribute("color", data.wallColors.clone());
      mesh.material = data.highlightMaterial;
    } else {
      mesh.geometry.deleteAttribute("color");
      mesh.material = data.originalMaterial;
    }
  }
};

watch(showWallHighlight, (visible) => {
  applyWallHighlightVisibility(visible);
});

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

const raycastSurfaceYAt = (
  meshes: THREE.Mesh[],
  x: number,
  z: number,
  originY: number
) => {
  raycaster.set(new THREE.Vector3(x, originY, z), new THREE.Vector3(0, -1, 0));
  raycaster.far = originY + 100;
  const hits = raycaster.intersectObjects(meshes, false);
  return hits.length > 0 ? hits[0].point.y : null;
};

const snapInstrumentsToGround = (
  meshes: THREE.Mesh[],
  sceneBox: THREE.Box3
) => {
  if (!instrumentsModel) return;

  instrumentsModel.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(instrumentsModel);
  const originY = sceneBox.max.y + 50;
  const halfW = (box.max.x - box.min.x) * 0.45;
  const halfD = (box.max.z - box.min.z) * 0.45;
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;

  const samplePoints: [number, number][] = [
    [cx, cz],
    [cx + halfW, cz],
    [cx - halfW, cz],
    [cx, cz + halfD],
    [cx, cz - halfD],
  ];

  let supportY = -Infinity;
  for (const [x, z] of samplePoints) {
    const y = raycastSurfaceYAt(meshes, x, z, originY);
    if (y !== null) {
      supportY = Math.max(supportY, y);
    }
  }

  if (!isFinite(supportY)) return;

  instrumentsModel.position.y += supportY - box.min.y;
  instrumentsModel.updateMatrixWorld(true);
};

const placeInstrumentsOnScene = () => {
  if (!instrumentsModel || !environmentMeshes.length || !environmentModel)
    return;

  const sceneBox = new THREE.Box3().setFromObject(environmentModel);
  const instrumentBox = new THREE.Box3().setFromObject(instrumentsModel);
  const center = sceneBox.getCenter(new THREE.Vector3());
  const maxDist = Math.hypot(
    sceneBox.max.x - center.x,
    sceneBox.max.z - center.z
  );
  const radius = maxDist * PLACEMENT_RADIUS_RATIO;
  const leftOffset = maxDist * PLACEMENT_LEFT_OFFSET_RATIO;
  const upOffset = maxDist * PLACEMENT_UP_OFFSET_RATIO;
  const targetX = center.x + Math.cos(PLACEMENT_ANGLE) * radius - leftOffset;
  const targetZ = center.z + Math.sin(PLACEMENT_ANGLE) * radius - upOffset;

  instrumentsModel.position.set(
    targetX - (instrumentBox.min.x + instrumentBox.max.x) / 2,
    sceneBox.min.y - instrumentBox.min.y,
    targetZ - (instrumentBox.min.z + instrumentBox.max.z) / 2
  );
  snapInstrumentsToGround(environmentMeshes, sceneBox);
};

const getFloorHeightAt = (x: number, z: number, referenceY?: number) => {
  const hit = getWalkableHitAt(x, z, referenceY);
  return hit?.point.y ?? null;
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

  const hemisphereLight = new THREE.HemisphereLight(0x3a4458, 0x1a1a22, 0.65);
  scene.add(hemisphereLight);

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
  dracoLoader.setDecoderPath(
    "https://www.gstatic.com/draco/versioned/decoders/1.5.6/"
  );
  loader.setDRACOLoader(dracoLoader);

  try {
    const [sceneGltf, instrumentsGltf] = await Promise.all([
      loader.loadAsync(SCENE_MODEL),
      loader.loadAsync(INSTRUMENTS_MODEL),
    ]);

    environmentModel = sceneGltf.scene;
    environmentModel.name = "environment";
    scaleModelToMaxSize(environmentModel, MODEL_TARGET_MAX_SIZE);
    wallMarkedMeshes.length = 0;
    showWallHighlight.value = false;
    markHeuristicWalls(environmentModel);
    enforceFrontFaceRendering(environmentModel);

    environmentMeshes.length = 0;
    collectMeshes(environmentModel, environmentMeshes);

    instrumentsModel = instrumentsGltf.scene;
    instrumentsModel.name = "instruments";
    scaleModelToMaxSize(instrumentsModel, INSTRUMENTS_TARGET_MAX_SIZE, true);

    instrumentMeshes.length = 0;
    collectMeshes(instrumentsModel, instrumentMeshes);
    placeInstrumentsOnScene();

    const contentGroup = new THREE.Group();
    contentGroup.name = "factory-content";
    contentGroup.add(environmentModel);
    contentGroup.add(instrumentsModel);
    scene.add(contentGroup);

    const combinedBox = new THREE.Box3().setFromObject(contentGroup);
    instrumentCenter = combinedBox.getCenter(new THREE.Vector3());
    setupWalkableSurfaces(contentGroup);

    const sceneSize = combinedBox.getSize(new THREE.Vector3());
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
      <label class="factory-page__wall-toggle">
        <input v-model="showWallHighlight" type="checkbox" />
        <span>顯示牆壁提示</span>
      </label>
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
      <p v-else>🖱️ 左鍵拖曳旋轉 | 左鍵點擊物件 | 右鍵拖曳平移 | 滾輪縮放</p>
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
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.factory-page__wall-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
  user-select: none;
}

.factory-page__wall-toggle input {
  width: 16px;
  height: 16px;
  accent-color: #ff6644;
  cursor: pointer;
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
