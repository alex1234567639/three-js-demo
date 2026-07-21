<script setup lang="ts">
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

const MUSEUM_MODEL = encodeURI("/models/科博館數位展間.glb");
const SCENE_BACKGROUND = 0x141820;
const EYE_HEIGHT = 1.35;
const HORIZONTAL_NORMAL_THRESHOLD = 0.7;
const FLOOR_STEP_UP = 0.6;
const FLOOR_STEP_DOWN = 2.5;
const FPS_MOVE_SPEED = 6;
const FPS_WALK_SPEED = 4;
const FPS_LOOK_SENSITIVITY = 0.002;
const WALL_COLLISION_RADIUS = 0.35;
const WALL_NORMAL_MAX_Y = 0.6;
const CLICK_THRESHOLD = 5;
const HIGHLIGHT_COLOR = new THREE.Color(0x4488ff);
const HIGHLIGHT_INTENSITY = 0.35;
const INTERIOR_MARGIN = 0.6;
const MINIMAP_MAX_SIZE = 340;
const MINIMAP_MARGIN = 16;
const MINIMAP_LAYER = 1;
const MINIMAP_SLICE_ABOVE_FEET = 2.1;
const WEAPON_LAYER = 2;
const WEAPON_BASE_POSITION = new THREE.Vector3(0.24, -0.22, -0.5);
const BULLET_SPEED = 40;
const BULLET_MAX_DISTANCE = 80;
const BULLET_RADIUS = 0.035;
const FIRE_COOLDOWN_MS = 160;
const BULLET_HOLE_SIZE = 0.09;
const MAX_BULLET_HOLES = 150;
const GRENADE_RADIUS = 0.09;
const GRENADE_THROW_SPEED = 8;
const GRENADE_UPWARD_SPEED = 3.5;
const GRENADE_FUSE_SECONDS = 2.5;
const GRENADE_GRAVITY = 9.8;
const GRENADE_BOUNCE = 0.45;
const EXPLOSION_DURATION = 0.45;
const EXPLOSION_MAX_RADIUS = 2.5;
const ZOMBIE_SPAWN_DELAY = 5;
const ZOMBIE_FLASH_DURATION = 0.25;
const ZOMBIE_SPEED = 0.8;
const ZOMBIE_STOP_DISTANCE = 1.4;
const ZOMBIE_SPAWN_DISTANCE = 12;
const ZOMBIE_SPAWN_DISTANCE_JITTER = 6;
const ZOMBIE_HEALTH = 3;
const ZOMBIE_KILL_EXPLOSION_RADIUS = 3;
const MAX_ZOMBIES = 15;

const containerRef = ref<HTMLElement | null>(null);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isFirstPersonMode = ref(false);
const isGunMode = ref(false);
const zombieKills = ref(0);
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
const minimapViewport = ref({
  width: MINIMAP_MAX_SIZE,
  height: MINIMAP_MAX_SIZE,
});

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
// 殭屍身體位於 WEAPON_LAYER，需讓射線也能命中該 layer
raycaster.layers.enable(WEAPON_LAYER);
const pointer = new THREE.Vector2();
const moveTarget = new THREE.Vector3();
let hasMoveTarget = false;
const pressedKeys = new Set<string>();
let fpsYaw = 0;
let fpsPitch = 0;
let isLooking = false;
let lastMouseX = 0;
let lastMouseY = 0;
let pointerDownX = 0;
let pointerDownY = 0;
let hasPointerDragged = false;

interface Bullet {
  mesh: THREE.Mesh;
  direction: THREE.Vector3;
  traveled: number;
}
interface Grenade {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  fuse: number;
}
interface Explosion {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  elapsed: number;
}
interface Zombie {
  group: THREE.Group;
  health: number;
  marker: THREE.Mesh;
  flash: number;
}
let weaponRig: THREE.Group | null = null;
let weaponGroup: THREE.Group | null = null;
let muzzlePoint: THREE.Object3D | null = null;
let bulletsGroup: THREE.Group | null = null;
const bullets: Bullet[] = [];
let weaponRecoil = 0;
let lastFireTime = 0;
const bulletGeometry = new THREE.SphereGeometry(BULLET_RADIUS, 8, 8);
const bulletMaterial = new THREE.MeshBasicMaterial({
  color: 0xffdd66,
  toneMapped: false,
});
const bulletHoleMaterial = new THREE.MeshBasicMaterial({
  color: 0x080808,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  toneMapped: false,
});
const bulletHoles: THREE.Mesh[] = [];
let bulletHolesGroup: THREE.Group | null = null;
const grenades: Grenade[] = [];
const explosions: Explosion[] = [];
let grenadesGroup: THREE.Group | null = null;
const grenadeGeometry = new THREE.SphereGeometry(GRENADE_RADIUS, 14, 10);
const grenadeMaterial = new THREE.MeshStandardMaterial({
  color: 0x31402b,
  metalness: 0.65,
  roughness: 0.55,
});
const explosionGeometry = new THREE.SphereGeometry(1, 20, 14);
const zombies: Zombie[] = [];
const zombieColliders: THREE.Mesh[] = [];
let zombiesGroup: THREE.Group | null = null;
let zombieSpawnTimer = 0;
let zombieDotRadius = 0.3;
const ZOMBIE_DOT_COLOR = 0x33dd55;
const ZOMBIE_HIT_COLOR = new THREE.Color(0xff2a2a);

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
  zombieDotRadius = maxDim * 0.02;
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

const onKeyDown = (event: KeyboardEvent) => {
  if (!isFirstPersonMode.value) return;

  const key = event.key.toLowerCase();
  if (key === "f" && isGunMode.value && !event.repeat) {
    throwGrenade();
    event.preventDefault();
    return;
  }

  if (key === "w" || key === "a" || key === "s" || key === "d") {
    pressedKeys.add(key);
    // 鍵盤移動時取消右鍵設定的目標點，避免互相拉扯
    hasMoveTarget = false;
    event.preventDefault();
  }
};

const onKeyUp = (event: KeyboardEvent) => {
  pressedKeys.delete(event.key.toLowerCase());
};

/** 檢查 from 到 to 的水平路徑上是否有牆面（近乎垂直的面）擋住 */
const isWallBlocked = (from: THREE.Vector3, to: THREE.Vector3) => {
  if (!walkableMeshes.length) return false;

  const direction = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
  const distance = direction.length();
  if (distance < 1e-6) return false;
  direction.divideScalar(distance);

  // 從膝蓋與胸口兩個高度各射一條水平射線，避免矮牆或半高障礙被漏掉
  const feetY = from.y - EYE_HEIGHT;
  const sampleHeights = [feetY + 0.5, feetY + 1.1];

  for (const y of sampleHeights) {
    raycaster.set(new THREE.Vector3(from.x, y, from.z), direction);
    raycaster.far = distance + WALL_COLLISION_RADIUS;

    const hits = raycaster.intersectObjects(walkableMeshes, false);
    for (const hit of hits) {
      const normal = getWorldFaceNormal(hit);
      if (normal && Math.abs(normal.y) < WALL_NORMAL_MAX_Y) {
        return true;
      }
    }
  }
  return false;
};

/** 嘗試往 (dx, dz) 移動一步，成功回傳 true；會同時檢查牆面與地板 */
const attemptStep = (dx: number, dz: number) => {
  if (!camera) return false;

  const next = new THREE.Vector3(
    camera.position.x + dx,
    camera.position.y,
    camera.position.z + dz
  );
  clampToWalkableArea(next);

  if (isWallBlocked(camera.position, next)) return false;

  const floorY = getFloorHeightAt(next.x, next.z, camera.position.y);
  if (floorY === null) return false;

  next.y = floorY + EYE_HEIGHT;
  camera.position.copy(next);
  return true;
};

const updateKeyboardMovement = (delta: number) => {
  if (!camera || !pressedKeys.size) return;

  const forwardInput =
    (pressedKeys.has("w") ? 1 : 0) - (pressedKeys.has("s") ? 1 : 0);
  const rightInput =
    (pressedKeys.has("d") ? 1 : 0) - (pressedKeys.has("a") ? 1 : 0);
  if (!forwardInput && !rightInput) return;

  // 以 yaw 求得地面上的前方與右方向量（忽略俯仰）
  const sin = Math.sin(fpsYaw);
  const cos = Math.cos(fpsYaw);
  const moveX = -sin * forwardInput + cos * rightInput;
  const moveZ = -cos * forwardInput - sin * rightInput;

  const length = Math.hypot(moveX, moveZ);
  const distance = FPS_WALK_SPEED * delta;
  const stepX = (moveX / length) * distance;
  const stepZ = (moveZ / length) * distance;

  // 被牆擋住時改嘗試單軸移動，做出沿牆滑行的效果
  if (attemptStep(stepX, stepZ)) return;
  if (attemptStep(stepX, 0)) return;
  attemptStep(0, stepZ);
};

/** 讓武器骨架跟隨相機位置與朝向（武器不能掛在相機下，因為相機不在場景圖中） */
const syncWeaponRig = () => {
  if (!weaponRig || !camera) return;
  weaponRig.position.copy(camera.position);
  weaponRig.quaternion.copy(camera.quaternion);
};

const createWeaponRig = () => {
  if (!scene || !camera) return;

  const metalMaterial = new THREE.MeshStandardMaterial({
    color: 0x2b2f36,
    metalness: 0.7,
    roughness: 0.35,
  });
  const gripMaterial = new THREE.MeshStandardMaterial({
    color: 0x1c1c22,
    metalness: 0.2,
    roughness: 0.8,
  });

  weaponGroup = new THREE.Group();

  const slide = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.07, 0.3),
    metalMaterial
  );
  slide.position.set(0, 0.03, -0.08);

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.05, 0.24),
    metalMaterial
  );
  frame.position.set(0, -0.02, -0.05);

  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.16, 0.08),
    gripMaterial
  );
  grip.position.set(0, -0.11, 0.03);
  grip.rotation.x = -0.3;

  const muzzleTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.05, 12),
    metalMaterial
  );
  muzzleTip.rotation.x = Math.PI / 2;
  muzzleTip.position.set(0, 0.03, -0.25);

  const frontSight = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.02, 0.012),
    metalMaterial
  );
  frontSight.position.set(0, 0.075, -0.2);

  const rearSight = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.018, 0.012),
    metalMaterial
  );
  rearSight.position.set(0, 0.074, 0.05);

  muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.03, -0.3);

  weaponGroup.add(
    slide,
    frame,
    grip,
    muzzleTip,
    frontSight,
    rearSight,
    muzzlePoint
  );
  weaponGroup.position.copy(WEAPON_BASE_POSITION);

  weaponRig = new THREE.Group();
  weaponRig.name = "fps-weapon-rig";
  weaponRig.add(weaponGroup);
  // 武器與子彈放在專用 layer，避免出現在小地圖上
  weaponRig.traverse((child) => child.layers.set(WEAPON_LAYER));

  bulletsGroup = new THREE.Group();
  bulletsGroup.name = "fps-bullets";

  scene.add(weaponRig);
  scene.add(bulletsGroup);
  syncWeaponRig();
};

const clearBullets = () => {
  bullets.forEach((bullet) => bulletsGroup?.remove(bullet.mesh));
  bullets.length = 0;
};

const createBulletHole = (hit: THREE.Intersection) => {
  if (!scene || !(hit.object instanceof THREE.Mesh) || !hit.face) {
    return;
  }

  if (!bulletHolesGroup) {
    bulletHolesGroup = new THREE.Group();
    bulletHolesGroup.name = "bullet-holes";
    scene.add(bulletHolesGroup);
  }

  const normal = hit.face.normal.clone();
  hit.object.updateWorldMatrix(true, false);
  normal.transformDirection(hit.object.matrixWorld);

  // 稍微往表面外側偏移，避免彈孔與原模型閃爍。
  const position = hit.point.clone().addScaledVector(normal, 0.002);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    normal
  );
  const orientation = new THREE.Euler().setFromQuaternion(quaternion);
  // 尺寸略微隨機，避免所有彈孔看起來完全相同。
  const randomScale = THREE.MathUtils.randFloat(0.8, 1.2);
  const size = new THREE.Vector3(
    BULLET_HOLE_SIZE * randomScale,
    BULLET_HOLE_SIZE * randomScale,
    BULLET_HOLE_SIZE * 0.5
  );

  const hole = new THREE.Mesh(
    new DecalGeometry(hit.object, position, orientation, size),
    bulletHoleMaterial
  );
  hole.renderOrder = 10;
  bulletHolesGroup.add(hole);
  bulletHoles.push(hole);

  if (bulletHoles.length > MAX_BULLET_HOLES) {
    const oldest = bulletHoles.shift();
    if (oldest) {
      bulletHolesGroup.remove(oldest);
      oldest.geometry.dispose();
    }
  }
};

const clearBulletHoles = () => {
  bulletHoles.forEach((hole) => {
    bulletHolesGroup?.remove(hole);
    hole.geometry.dispose();
  });
  bulletHoles.length = 0;

  if (scene && bulletHolesGroup) {
    scene.remove(bulletHolesGroup);
  }
  bulletHolesGroup = null;
};

const ensureGrenadesGroup = () => {
  if (!scene || grenadesGroup) return;
  grenadesGroup = new THREE.Group();
  grenadesGroup.name = "grenades-and-explosions";
  scene.add(grenadesGroup);
};

const throwGrenade = () => {
  if (!camera || !scene || !isGunMode.value) return;
  ensureGrenadesGroup();
  if (!grenadesGroup) return;

  const direction = camera.getWorldDirection(new THREE.Vector3()).normalize();
  const mesh = new THREE.Mesh(grenadeGeometry, grenadeMaterial);
  mesh.position
    .copy(camera.position)
    .addScaledVector(direction, 0.45)
    .add(new THREE.Vector3(0, -0.12, 0));
  mesh.castShadow = true;
  grenadesGroup.add(mesh);

  const velocity = direction
    .multiplyScalar(GRENADE_THROW_SPEED)
    .add(new THREE.Vector3(0, GRENADE_UPWARD_SPEED, 0));
  grenades.push({ mesh, velocity, fuse: GRENADE_FUSE_SECONDS });
};

const createExplosion = (position: THREE.Vector3) => {
  ensureGrenadesGroup();
  if (!grenadesGroup) return;

  const material = new THREE.MeshBasicMaterial({
    color: 0xff8a20,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(explosionGeometry, material);
  mesh.position.copy(position);
  mesh.scale.setScalar(0.05);
  mesh.renderOrder = 20;

  const light = new THREE.PointLight(0xff6a18, 8, 8, 2);
  light.position.copy(position);

  grenadesGroup.add(mesh, light);
  explosions.push({ mesh, light, elapsed: 0 });
};

const explodeGrenade = (index: number) => {
  const grenade = grenades[index];
  const blastCenter = grenade.mesh.position.clone();
  createExplosion(blastCenter);
  grenadesGroup?.remove(grenade.mesh);
  grenades.splice(index, 1);

  // 爆炸範圍內的殭屍一律消滅
  const doomed = zombies.filter((zombie) => {
    const center = zombie.group.position
      .clone()
      .add(new THREE.Vector3(0, 1, 0));
    return center.distanceTo(blastCenter) <= ZOMBIE_KILL_EXPLOSION_RADIUS;
  });
  doomed.forEach(killZombie);
};

const updateGrenades = (delta: number) => {
  for (let i = grenades.length - 1; i >= 0; i--) {
    const grenade = grenades[i];
    grenade.fuse -= delta;
    if (grenade.fuse <= 0) {
      explodeGrenade(i);
      continue;
    }

    grenade.velocity.y -= GRENADE_GRAVITY * delta;
    const displacement = grenade.velocity.clone().multiplyScalar(delta);
    const distance = displacement.length();

    if (distance > 0) {
      const direction = displacement.clone().divideScalar(distance);
      raycaster.set(grenade.mesh.position, direction);
      raycaster.far = distance + GRENADE_RADIUS;
      const hits = raycaster.intersectObjects(walkableMeshes, false);

      if (hits.length) {
        const hit = hits[0];
        const normal = getWorldFaceNormal(hit);
        if (normal) {
          grenade.mesh.position
            .copy(hit.point)
            .addScaledVector(normal, GRENADE_RADIUS + 0.005);
          grenade.velocity.reflect(normal).multiplyScalar(GRENADE_BOUNCE);

          // 落地後逐漸停止水平滾動，避免永久彈跳。
          if (normal.y > 0.65) {
            grenade.velocity.x *= 0.8;
            grenade.velocity.z *= 0.8;
            if (Math.abs(grenade.velocity.y) < 0.5) grenade.velocity.y = 0;
          }
        }
      } else {
        grenade.mesh.position.add(displacement);
      }
    }

    grenade.mesh.rotation.x += delta * 8;
    grenade.mesh.rotation.z += delta * 5;
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    const explosion = explosions[i];
    explosion.elapsed += delta;
    const progress = Math.min(explosion.elapsed / EXPLOSION_DURATION, 1);
    const radius = THREE.MathUtils.lerp(0.05, EXPLOSION_MAX_RADIUS, progress);
    explosion.mesh.scale.setScalar(radius);
    (explosion.mesh.material as THREE.MeshBasicMaterial).opacity =
      (1 - progress) * 0.9;
    explosion.light.intensity = (1 - progress) * 8;

    if (progress >= 1) {
      grenadesGroup?.remove(explosion.mesh, explosion.light);
      (explosion.mesh.material as THREE.Material).dispose();
      explosions.splice(i, 1);
    }
  }
};

const clearGrenades = () => {
  grenades.forEach((grenade) => grenadesGroup?.remove(grenade.mesh));
  grenades.length = 0;

  explosions.forEach((explosion) => {
    grenadesGroup?.remove(explosion.mesh, explosion.light);
    (explosion.mesh.material as THREE.Material).dispose();
  });
  explosions.length = 0;

  if (scene && grenadesGroup) {
    scene.remove(grenadesGroup);
  }
  grenadesGroup = null;
};

const createZombie = () => {
  const group = new THREE.Group();

  const skinMaterial = new THREE.MeshStandardMaterial({
    color: 0x6b8f4e,
    roughness: 0.85,
  });
  const clothMaterial = new THREE.MeshStandardMaterial({
    color: 0x394150,
    roughness: 0.9,
  });

  const addPart = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.userData.zombie = group;
    // 身體放在武器 layer：主相機看得到，但不會出現在小地圖上
    mesh.layers.set(WEAPON_LAYER);
    group.add(mesh);
    zombieColliders.push(mesh);
    return mesh;
  };

  // 原點在腳底，模型往上堆疊（面朝 -Z）
  addPart(
    new THREE.BoxGeometry(0.18, 0.7, 0.22),
    clothMaterial,
    -0.16,
    0.35,
    0
  );
  addPart(new THREE.BoxGeometry(0.18, 0.7, 0.22), clothMaterial, 0.16, 0.35, 0);
  addPart(new THREE.BoxGeometry(0.55, 0.6, 0.3), clothMaterial, 0, 1.0, 0);
  addPart(new THREE.BoxGeometry(0.34, 0.34, 0.32), skinMaterial, 0, 1.52, 0);
  // 雙臂向前伸（殭屍姿勢）
  const armGeometry = new THREE.BoxGeometry(0.16, 0.16, 0.6);
  addPart(armGeometry, skinMaterial, -0.28, 1.15, -0.32);
  addPart(armGeometry, skinMaterial, 0.28, 1.15, -0.32);

  // 小地圖綠點：僅小地圖相機看得到
  const marker = new THREE.Mesh(
    new THREE.CircleGeometry(zombieDotRadius, 20),
    new THREE.MeshBasicMaterial({
      color: ZOMBIE_DOT_COLOR,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 1;
  marker.renderOrder = 995;
  marker.layers.set(MINIMAP_LAYER);
  group.add(marker);

  group.userData.materials = [skinMaterial, clothMaterial];
  return { group, marker };
};

const spawnZombie = () => {
  if (!camera || !scene) return;
  if (zombies.length >= MAX_ZOMBIES) return;

  if (!zombiesGroup) {
    zombiesGroup = new THREE.Group();
    zombiesGroup.name = "zombies";
    scene.add(zombiesGroup);
  }

  // 隨機方位、隨機距離環繞玩家生成
  const angle = Math.random() * Math.PI * 2;
  const distance =
    ZOMBIE_SPAWN_DISTANCE + Math.random() * ZOMBIE_SPAWN_DISTANCE_JITTER;
  const spawnX = camera.position.x + Math.cos(angle) * distance;
  const spawnZ = camera.position.z + Math.sin(angle) * distance;
  const floorY = getFloorHeightAt(spawnX, spawnZ);
  const feetY = floorY ?? camera.position.y - EYE_HEIGHT;

  const { group, marker } = createZombie();
  group.position.set(spawnX, feetY, spawnZ);
  zombiesGroup.add(group);
  zombies.push({ group, health: ZOMBIE_HEALTH, marker, flash: 0 });
};

const disposeZombie = (zombie: Zombie) => {
  zombiesGroup?.remove(zombie.group);
  zombie.group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    const index = zombieColliders.indexOf(child);
    if (index !== -1) zombieColliders.splice(index, 1);
  });
  (zombie.marker.material as THREE.Material).dispose();
  const materials = zombie.group.userData.materials as THREE.Material[];
  materials?.forEach((material) => material.dispose());
};

const killZombie = (zombie: Zombie) => {
  const index = zombies.indexOf(zombie);
  if (index === -1) return;

  createExplosion(
    zombie.group.position.clone().add(new THREE.Vector3(0, 1, 0))
  );
  disposeZombie(zombie);
  zombies.splice(index, 1);
  zombieKills.value += 1;
};

/** 對子彈命中的 mesh 造成傷害，回傳是否命中殭屍 */
const damageZombieByMesh = (mesh: THREE.Object3D) => {
  const group = mesh.userData.zombie as THREE.Group | undefined;
  if (!group) return false;

  const zombie = zombies.find((z) => z.group === group);
  if (!zombie) return false;

  zombie.health -= 1;
  if (zombie.health <= 0) {
    killZombie(zombie);
    return true;
  }

  // 被擊中但未死亡：觸發一次紅色閃爍
  zombie.flash = ZOMBIE_FLASH_DURATION;
  return true;
};

const updateZombies = (delta: number) => {
  // 固定間隔生成殭屍（不限數量與方位）
  zombieSpawnTimer -= delta;
  if (zombieSpawnTimer <= 0) {
    spawnZombie();
    zombieSpawnTimer = ZOMBIE_SPAWN_DELAY;
  }

  if (!camera) return;

  for (const zombie of zombies) {
    const toPlayer = new THREE.Vector3(
      camera.position.x - zombie.group.position.x,
      0,
      camera.position.z - zombie.group.position.z
    );
    const horizontalDistance = toPlayer.length();

    // 受擊紅色閃爍：以自發光強度淡出，呈現半透明紅光效果
    if (zombie.flash > 0) {
      zombie.flash = Math.max(0, zombie.flash - delta);
      const intensity = zombie.flash / ZOMBIE_FLASH_DURATION;
      const materials = zombie.group.userData.materials as
        | THREE.MeshStandardMaterial[]
        | undefined;
      materials?.forEach((material) => {
        material.emissive.copy(ZOMBIE_HIT_COLOR);
        material.emissiveIntensity = intensity;
      });
    }

    // 面向玩家
    zombie.group.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);

    if (horizontalDistance > ZOMBIE_STOP_DISTANCE) {
      toPlayer.normalize();
      const stepX = zombie.group.position.x + toPlayer.x * ZOMBIE_SPEED * delta;
      const stepZ = zombie.group.position.z + toPlayer.z * ZOMBIE_SPEED * delta;
      const floorY = getFloorHeightAt(
        stepX,
        stepZ,
        zombie.group.position.y + EYE_HEIGHT
      );
      zombie.group.position.set(
        stepX,
        floorY ?? zombie.group.position.y,
        stepZ
      );
    }
  }
};

const clearZombies = () => {
  zombies.forEach(disposeZombie);
  zombies.length = 0;
  zombieColliders.length = 0;

  if (scene && zombiesGroup) {
    scene.remove(zombiesGroup);
  }
  zombiesGroup = null;
  zombieSpawnTimer = 0;
};

const removeWeaponRig = () => {
  clearBullets();

  if (scene && bulletsGroup) {
    scene.remove(bulletsGroup);
  }
  bulletsGroup = null;

  if (scene && weaponRig) {
    scene.remove(weaponRig);
    weaponRig.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
  }
  weaponRig = null;
  weaponGroup = null;
  muzzlePoint = null;
  weaponRecoil = 0;
};

const enableGunMode = () => {
  if (!isFirstPersonMode.value || isGunMode.value) return;
  createWeaponRig();
  clearSelection();
  // 槍戰模式只用 WASD 移動，取消進行中的點地移動
  hasMoveTarget = false;
  zombieKills.value = 0;
  zombieSpawnTimer = ZOMBIE_SPAWN_DELAY;
  isGunMode.value = true;
};

const disableGunMode = () => {
  if (!isGunMode.value) return;
  removeWeaponRig();
  clearBulletHoles();
  clearGrenades();
  clearZombies();
  isGunMode.value = false;
};

const toggleGunMode = () => {
  if (isGunMode.value) {
    disableGunMode();
  } else {
    enableGunMode();
  }
};

const shootBullet = () => {
  if (!camera || !bulletsGroup || !muzzlePoint) return;

  const now = performance.now();
  if (now - lastFireTime < FIRE_COOLDOWN_MS) return;
  lastFireTime = now;
  weaponRecoil = 1;

  syncWeaponRig();
  weaponRig?.updateMatrixWorld(true);

  const origin = muzzlePoint.getWorldPosition(new THREE.Vector3());
  const direction = camera.getWorldDirection(new THREE.Vector3());

  const mesh = new THREE.Mesh(bulletGeometry, bulletMaterial);
  mesh.position.copy(origin);
  mesh.layers.set(WEAPON_LAYER);
  bulletsGroup.add(mesh);
  bullets.push({ mesh, direction, traveled: 0 });
};

const updateWeapon = (delta: number) => {
  if (!weaponRig || !weaponGroup) return;
  syncWeaponRig();

  // 後座力：往後縮並微微上抬，隨時間衰減
  weaponRecoil *= Math.exp(-12 * delta);
  weaponGroup.position.z = WEAPON_BASE_POSITION.z + weaponRecoil * 0.09;
  weaponGroup.rotation.x = weaponRecoil * 0.18;
};

const updateBullets = (delta: number) => {
  if (!bullets.length) return;

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    const stepDistance = BULLET_SPEED * delta;
    bullet.traveled += stepDistance;

    // 先檢查是否命中殭屍
    if (zombieColliders.length) {
      raycaster.set(bullet.mesh.position, bullet.direction);
      raycaster.far = stepDistance + BULLET_RADIUS;
      const zombieHits = raycaster.intersectObjects(zombieColliders, false);
      if (zombieHits.length && damageZombieByMesh(zombieHits[0].object)) {
        bulletsGroup?.remove(bullet.mesh);
        bullets.splice(i, 1);
        continue;
      }
    }

    // 再檢查是否命中場景（產生彈孔）
    raycaster.set(bullet.mesh.position, bullet.direction);
    raycaster.far = stepDistance + BULLET_RADIUS;
    const hits = raycaster.intersectObjects(walkableMeshes, false);

    if (hits.length) {
      createBulletHole(hits[0]);
      bulletsGroup?.remove(bullet.mesh);
      bullets.splice(i, 1);
      continue;
    }

    if (bullet.traveled > BULLET_MAX_DISTANCE) {
      bulletsGroup?.remove(bullet.mesh);
      bullets.splice(i, 1);
      continue;
    }
    bullet.mesh.position.addScaledVector(bullet.direction, stepDistance);
  }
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
  pressedKeys.clear();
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

  disableGunMode();

  camera.rotation.order = "XYZ";
  camera.rotation.set(0, 0, 0);
  controls.enabled = true;
  controls.update();
  isFirstPersonMode.value = false;
  isLooking = false;
  hasMoveTarget = false;
  pressedKeys.clear();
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
  // 槍戰模式下右鍵按下即射擊
  if (event.button === 2 && isFirstPersonMode.value && isGunMode.value) {
    event.preventDefault();
    event.stopPropagation();
    shootBullet();
    return;
  }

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

  // 槍戰模式下不做展品點選
  if (shouldPick && !isGunMode.value) {
    pickArtwork(event.clientX, event.clientY);
  }
};

const onContextMenu = (event: MouseEvent) => {
  if (!isFirstPersonMode.value || !camera || !walkableMeshes.length) return;

  event.preventDefault();

  // 槍戰模式下右鍵已改為射擊，不做點地移動（移動僅靠 WASD）
  if (isGunMode.value) return;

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
  camera.layers.enable(WEAPON_LAYER);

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
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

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
        const next = camera.position.clone().lerp(moveTarget, step);
        clampToWalkableArea(next);

        // 路徑被牆擋住時停止前進
        if (isWallBlocked(camera.position, next)) {
          hasMoveTarget = false;
        } else {
          camera.position.copy(next);

          if (camera.position.distanceTo(moveTarget) < 0.05) {
            camera.position.copy(moveTarget);
            hasMoveTarget = false;
          }
        }
      }
      updateKeyboardMovement(delta);
      applyFpsRotation();
      updateWeapon(delta);
      updateBullets(delta);
      updateGrenades(delta);
      if (isGunMode.value) {
        updateZombies(delta);
      }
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
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("keyup", onKeyUp);

  removeWeaponRig();
  clearBulletHoles();
  clearGrenades();
  clearZombies();
  bulletGeometry.dispose();
  bulletMaterial.dispose();
  bulletHoleMaterial.dispose();
  grenadeGeometry.dispose();
  grenadeMaterial.dispose();
  explosionGeometry.dispose();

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
        v-if="isFirstPersonMode"
        type="button"
        class="museum-page__action-btn"
        :class="{ 'museum-page__action-btn--gun': isGunMode }"
        @click="toggleGunMode"
      >
        {{ isGunMode ? "收起手槍" : "槍戰模式" }}
      </button>
      <button
        type="button"
        class="museum-page__action-btn"
        :class="{ 'museum-page__action-btn--active': isFirstPersonMode }"
        @click="toggleFirstPersonMode"
      >
        {{ isFirstPersonMode ? "退出第一人稱" : "進入第一人稱" }}
      </button>
    </div>

    <div v-if="isGunMode" class="museum-page__crosshair"></div>

    <div v-if="isGunMode" class="museum-page__kill-count">
      🧟 消滅殭屍：{{ zombieKills }}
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
      <p v-if="isFirstPersonMode && isGunMode">
        🔫 右鍵射擊 | F 投擲手榴彈 | 左鍵拖曳環視 | ⌨️ WASD 移動 | 🧟 小心殭屍！
      </p>
      <p v-else-if="isFirstPersonMode">
        🖱️ 左鍵拖曳環視 | 左鍵點擊展品 | 右鍵點擊地板前進 | ⌨️ WASD 移動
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
  display: flex;
  align-items: center;
  gap: 12px;
  z-index: 30;
}

.museum-page__action-btn--gun {
  background: rgba(255, 120, 60, 0.25);
  border-color: rgba(255, 120, 60, 0.6);
  color: #ffb380;
}

.museum-page__crosshair {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 18px;
  height: 18px;
  transform: translate(-50%, -50%);
  pointer-events: none;
  z-index: 35;
}

.museum-page__crosshair::before,
.museum-page__crosshair::after {
  content: "";
  position: absolute;
  background: rgba(255, 255, 255, 0.85);
}

.museum-page__crosshair::before {
  left: 50%;
  top: 0;
  width: 2px;
  height: 100%;
  transform: translateX(-50%);
}

.museum-page__crosshair::after {
  top: 50%;
  left: 0;
  width: 100%;
  height: 2px;
  transform: translateY(-50%);
}

.museum-page__kill-count {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 16px;
  border: 1px solid rgba(120, 200, 90, 0.5);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  color: #b6e89a;
  font-size: 14px;
  font-weight: 600;
  z-index: 35;
  pointer-events: none;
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
