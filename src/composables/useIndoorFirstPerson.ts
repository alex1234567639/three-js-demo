import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

const SCENE_BACKGROUND = 0x141820;
const EYE_HEIGHT = 1.35;
const FPS_MOVE_SPEED = 12;
const FPS_WALK_SPEED = 9;
const FPS_LOOK_SENSITIVITY = 0.002;
const WALL_COLLISION_RADIUS = 0.35;
const WALL_NORMAL_MAX_Y = 0.6;
const HORIZONTAL_NORMAL_THRESHOLD = 0.7;
const FLOOR_STEP_UP = 0.6;
const FLOOR_STEP_DOWN = 2.5;
const INTERIOR_MARGIN = 0.6;

/**
 * 簡化版第一人稱室內漫遊（自 museum.vue 抽出核心：載入 GLB、WASD、滑鼠視角、簡易碰撞）。
 */
export function useIndoorFirstPerson(container: Ref<HTMLElement | null>) {
  const isLoading = ref(false);
  const loadError = ref<string | null>(null);
  const isActive = ref(false);
  const modelName = ref<string | null>(null);
  const controlsEnabled = ref(true);

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;
  let indoorModel: THREE.Object3D | null = null;
  let entranceAnimation: {
    start: THREE.Vector3;
    end: THREE.Vector3;
    startYaw: number;
    endYaw: number;
    startPitch: number;
    endPitch: number;
    elapsed: number;
    duration: number;
    resolve: () => void;
  } | null = null;

  const walkableMeshes: THREE.Mesh[] = [];
  const raycaster = new THREE.Raycaster();
  const clock = new THREE.Clock();
  const pressedKeys = new Set<string>();

  let fpsYaw = 0;
  let fpsPitch = 0;
  let isLooking = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let walkableBounds: THREE.Box3 | null = null;
  let modelCenter = new THREE.Vector3();

  const disposeObject = (object: THREE.Object3D) => {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];
        materials.forEach((material) => material?.dispose());
      }
    });
  };

  const applyFpsRotation = () => {
    if (!camera) return;
    camera.rotation.set(fpsPitch, fpsYaw, 0);
  };

  const isHorizontalSurface = (hit: THREE.Intersection) => {
    if (!hit.face) return false;
    const normal = hit.face.normal
      .clone()
      .transformDirection(hit.object.matrixWorld);
    return Math.abs(normal.y) >= HORIZONTAL_NORMAL_THRESHOLD;
  };

  const getWorldFaceNormal = (hit: THREE.Intersection) => {
    if (!hit.face) return null;
    return hit.face.normal
      .clone()
      .transformDirection(hit.object.matrixWorld)
      .normalize();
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

  const getFloorHeightAt = (x: number, z: number, referenceY?: number) => {
    if (!walkableMeshes.length) return null;

    const refY = referenceY ?? camera?.position.y ?? EYE_HEIGHT;
    const feetY = refY - EYE_HEIGHT;
    const preferLowest = referenceY === undefined;
    const origin = new THREE.Vector3(x, refY + 80, z);

    raycaster.set(origin, new THREE.Vector3(0, -1, 0));
    raycaster.far = 300;
    const hits = raycaster.intersectObjects(walkableMeshes, false);
    return pickHorizontalFloorHit(hits, feetY, preferLowest)?.point.y ?? null;
  };

  const clampToWalkableArea = (position: THREE.Vector3) => {
    if (!walkableBounds) return position;
    position.x = THREE.MathUtils.clamp(
      position.x,
      walkableBounds.min.x,
      walkableBounds.max.x
    );
    position.z = THREE.MathUtils.clamp(
      position.z,
      walkableBounds.min.z,
      walkableBounds.max.z
    );
    return position;
  };

  const isWallBlocked = (from: THREE.Vector3, to: THREE.Vector3) => {
    if (!walkableMeshes.length) return false;

    const direction = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
    const distance = direction.length();
    if (distance < 1e-6) return false;
    direction.divideScalar(distance);

    const feetY = from.y - EYE_HEIGHT;
    for (const y of [feetY + 0.5, feetY + 1.1]) {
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

  const tryMove = (from: THREE.Vector3, to: THREE.Vector3) => {
    clampToWalkableArea(to);
    if (isWallBlocked(from, to)) return from.clone();

    const floorY = getFloorHeightAt(to.x, to.z, from.y);
    if (floorY === null) return from.clone();

    to.y = floorY + EYE_HEIGHT;
    return to;
  };

  const setSpawnAtCenter = () => {
    if (!camera) return;

    const spawn = modelCenter.clone();
    const floorY = getFloorHeightAt(spawn.x, spawn.z);
    const spawnY = floorY !== null ? floorY + EYE_HEIGHT : EYE_HEIGHT;
    camera.position.set(spawn.x, spawnY, spawn.z);
    camera.lookAt(spawn.x, spawnY, spawn.z - 1);
    camera.rotation.reorder("YXZ");
    fpsYaw = camera.rotation.y;
    fpsPitch = camera.rotation.x;
    applyFpsRotation();
  };

  const collectWalkable = (root: THREE.Object3D) => {
    walkableMeshes.length = 0;
    root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.receiveShadow = true;
        child.castShadow = true;
        walkableMeshes.push(child);
      }
    });

    const bounds = new THREE.Box3().setFromObject(root);
    bounds.min.x += INTERIOR_MARGIN;
    bounds.min.z += INTERIOR_MARGIN;
    bounds.max.x -= INTERIOR_MARGIN;
    bounds.max.z -= INTERIOR_MARGIN;
    walkableBounds = bounds;
    modelCenter = bounds.getCenter(new THREE.Vector3());
  };

  const clearModel = () => {
    if (scene && indoorModel) {
      scene.remove(indoorModel);
      disposeObject(indoorModel);
    }
    indoorModel = null;
    walkableMeshes.length = 0;
    walkableBounds = null;
    modelName.value = null;
  };

  const loadModel = async (url: string, name: string) => {
    if (!scene) {
      throw new Error("室內場景尚未初始化");
    }

    isLoading.value = true;
    loadError.value = null;
    clearModel();

    const loader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(
      "https://www.gstatic.com/draco/versioned/decoders/1.5.6/"
    );
    loader.setDRACOLoader(dracoLoader);

    try {
      const gltf = await loader.loadAsync(url);
      if (!scene) {
        disposeObject(gltf.scene);
        return;
      }

      const object = gltf.scene;
      const box = new THREE.Box3().setFromObject(object);
      object.position.y = -box.min.y;

      collectWalkable(object);
      scene.add(object);
      indoorModel = object;
      modelName.value = name;
      setSpawnAtCenter();
    } catch (error) {
      loadError.value =
        error instanceof Error ? error.message : "室內模型載入失敗";
      throw error;
    } finally {
      dracoLoader.dispose();
      isLoading.value = false;
    }
  };

  const onResize = () => {
    if (!container.value || !renderer || !camera) return;
    const width = container.value.clientWidth;
    const height = container.value.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isActive.value || !controlsEnabled.value) return;
    const key = event.key.toLowerCase();
    if (key === "w" || key === "a" || key === "s" || key === "d") {
      pressedKeys.add(key);
      event.preventDefault();
    }
  };

  const onKeyUp = (event: KeyboardEvent) => {
    pressedKeys.delete(event.key.toLowerCase());
  };

  const onPointerDown = (event: PointerEvent) => {
    if (
      !isActive.value ||
      !controlsEnabled.value ||
      event.button !== 0 ||
      !renderer
    ) {
      return;
    }
    event.preventDefault();
    isLooking = true;
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!isActive.value || !isLooking) return;
    event.preventDefault();
    fpsYaw += (event.clientX - lastMouseX) * FPS_LOOK_SENSITIVITY;
    fpsPitch += (event.clientY - lastMouseY) * FPS_LOOK_SENSITIVITY;
    fpsPitch = Math.max(
      -Math.PI / 2 + 0.05,
      Math.min(Math.PI / 2 - 0.05, fpsPitch)
    );
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
    applyFpsRotation();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (event.button !== 0 || !renderer) return;
    isLooking = false;
    if (renderer.domElement.hasPointerCapture(event.pointerId)) {
      renderer.domElement.releasePointerCapture(event.pointerId);
    }
  };

  const updateMovement = (delta: number) => {
    if (!camera || !pressedKeys.size || !controlsEnabled.value) return;

    const forward = new THREE.Vector3(
      -Math.sin(fpsYaw),
      0,
      -Math.cos(fpsYaw)
    ).normalize();
    const right = new THREE.Vector3(Math.cos(fpsYaw), 0, -Math.sin(fpsYaw));

    const wish = new THREE.Vector3();
    if (pressedKeys.has("w")) wish.add(forward);
    if (pressedKeys.has("s")) wish.sub(forward);
    if (pressedKeys.has("d")) wish.add(right);
    if (pressedKeys.has("a")) wish.sub(right);
    if (wish.lengthSq() < 1e-6) return;
    wish.normalize();

    const distance = FPS_WALK_SPEED * delta;
    const next = camera.position
      .clone()
      .addScaledVector(wish, distance);
    const moved = tryMove(camera.position, next);
    const step = 1 - Math.exp(-FPS_MOVE_SPEED * delta);
    camera.position.lerp(moved, step);
  };

  const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const updateEntranceAnimation = (delta: number) => {
    if (!camera || !entranceAnimation) return;

    entranceAnimation.elapsed += delta;
    const t = Math.min(
      1,
      entranceAnimation.elapsed / entranceAnimation.duration
    );
    const eased = easeInOutCubic(t);

    camera.position.lerpVectors(
      entranceAnimation.start,
      entranceAnimation.end,
      eased
    );
    fpsYaw = THREE.MathUtils.lerp(
      entranceAnimation.startYaw,
      entranceAnimation.endYaw,
      eased
    );
    fpsPitch = THREE.MathUtils.lerp(
      entranceAnimation.startPitch,
      entranceAnimation.endPitch,
      eased
    );
    applyFpsRotation();

    if (t >= 1) {
      const { resolve } = entranceAnimation;
      entranceAnimation = null;
      controlsEnabled.value = true;
      resolve();
    }
  };

  const animate = () => {
    animationId = requestAnimationFrame(animate);
    if (!renderer || !scene || !camera || !isActive.value) return;
    const delta = clock.getDelta();
    if (entranceAnimation) {
      updateEntranceAnimation(delta);
    } else {
      updateMovement(delta);
    }
    renderer.render(scene, camera);
  };

  const init = () => {
    if (!container.value || renderer) return;

    const width = container.value.clientWidth || 1;
    const height = container.value.clientHeight || 1;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(SCENE_BACKGROUND);

    camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 2000);
    camera.position.set(0, EYE_HEIGHT, 5);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.value.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x444466, 1.1);
    hemi.position.set(0, 20, 0);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(8, 18, 6);
    dir.castShadow = true;
    scene.add(dir);

    resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container.value);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    clock.start();
    animate();
  };

  const playEntranceAnimation = (duration = 1.8) => {
    if (!camera) {
      return Promise.resolve();
    }

    controlsEnabled.value = false;
    pressedKeys.clear();
    isLooking = false;

    const end = camera.position.clone();
    const endYaw = fpsYaw;
    const endPitch = fpsPitch;

    const start = end.clone();
    start.z += 9;
    start.y += 1.2;
    const floorY = getFloorHeightAt(start.x, start.z, end.y);
    if (floorY !== null) {
      start.y = floorY + EYE_HEIGHT + 0.35;
    }

    camera.position.copy(start);
    fpsYaw = endYaw;
    fpsPitch = Math.min(endPitch + 0.12, Math.PI / 2 - 0.08);
    applyFpsRotation();

    return new Promise<void>((resolve) => {
      entranceAnimation = {
        start: start.clone(),
        end,
        startYaw: fpsYaw,
        endYaw,
        startPitch: fpsPitch,
        endPitch,
        elapsed: 0,
        duration,
        resolve,
      };
    });
  };

  /** 初始化並載入模型；載完後先不持續渲染，避免干擾 Cesium 飛入 */
  const prepare = async (url: string, name: string) => {
    init();
    isActive.value = true;
    controlsEnabled.value = false;
    await loadModel(url, name);
    onResize();
    // 強制渲染一幀，把 mesh／貼圖送上 GPU，之後暫停
    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
    isActive.value = false;
    controlsEnabled.value = false;
  };

  const resume = () => {
    isActive.value = true;
    controlsEnabled.value = true;
    onResize();
  };

  const enter = async (
    url: string,
    name: string,
    options?: { animateEntrance?: boolean }
  ) => {
    await prepare(url, name);
    resume();

    if (options?.animateEntrance ?? true) {
      await playEntranceAnimation();
    }
  };

  const exit = () => {
    isActive.value = false;
    controlsEnabled.value = true;
    pressedKeys.clear();
    isLooking = false;
    if (entranceAnimation) {
      entranceAnimation.resolve();
      entranceAnimation = null;
    }
    clearModel();
    loadError.value = null;
  };

  const dispose = () => {
    exit();

    if (animationId) {
      cancelAnimationFrame(animationId);
      animationId = 0;
    }

    resizeObserver?.disconnect();
    resizeObserver = null;

    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);

    if (renderer) {
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.dispose();
      renderer.domElement.remove();
      renderer = null;
    }

    scene = null;
    camera = null;
  };

  return {
    isLoading,
    loadError,
    isActive,
    modelName,
    prepare,
    resume,
    playEntranceAnimation,
    enter,
    exit,
    dispose,
  };
}
