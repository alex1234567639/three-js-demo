import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

export interface SplatViewerOptions {
  modelUrl?: string;
  backgroundColor?: number;
  /**
   * Spark 範例常用的 X 軸 180° 翻轉（修正常見座標系顛倒）。
   * 預設 true。
   */
  flipX?: boolean;
  /** 牆／障礙碰撞 mesh（GLB） */
  collisionUrl?: string;
  /** 可走地面 mesh（GLB） */
  floorUrl?: string;
  /** 是否以半透明顏色顯示 nav mesh，預設有 URL 時為 true */
  showNavMeshes?: boolean;
  /** 是否啟用 WASD + 點擊鎖定滑鼠的行走碰撞，預設 false */
  enableWalk?: boolean;
  /** 右鍵點地板移動視角（貼 eyeHeight），預設 false */
  enableRightClickMove?: boolean;
  eyeHeight?: number;
  moveSpeed?: number;
  playerRadius?: number;
}

function fitCameraToBox(
  camera: THREE.PerspectiveCamera,
  box: THREE.Box3,
  controls: OrbitControls
) {
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const fov = camera.fov * (Math.PI / 180);
  const distance = (maxDim / 2 / Math.tan(fov / 2)) * 1.6;

  camera.position.set(
    center.x + distance * 0.6,
    center.y + distance * 0.35,
    center.z + distance * 0.8
  );
  camera.near = Math.max(maxDim / 200, 0.01);
  camera.far = maxDim * 20;
  camera.updateProjectionMatrix();

  controls.target.copy(center);
  controls.minDistance = maxDim * 0.05;
  controls.maxDistance = maxDim * 8;
  controls.update();
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => material?.dispose());
    }
  });
}

function applyTransparentMaterial(
  root: THREE.Object3D,
  color: number,
  opacity: number,
  { alwaysOnTop = false }: { alwaysOnTop?: boolean } = {}
) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.material && !Array.isArray(child.material)) {
        child.material.dispose();
      } else if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      }
      child.material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthTest: !alwaysOnTop,
        depthWrite: false,
      });
      child.renderOrder = alwaysOnTop ? 999 : 2;
      child.frustumCulled = false;
    }
  });
}

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      meshes.push(child);
    }
  });
  return meshes;
}

export function useSplatViewer(
  container: Ref<HTMLElement | null>,
  options: SplatViewerOptions = {}
) {
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);
  const splatCount = ref(0);
  const loadProgress = ref(0);
  const isWalking = ref(false);
  const floorMeshCount = ref(0);

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let orbitControls: OrbitControls | null = null;
  let pointerControls: PointerLockControls | null = null;
  let spark: SparkRenderer | null = null;
  let splatMesh: SplatMesh | null = null;
  let navRoot: THREE.Group | null = null;
  let collisionMeshes: THREE.Mesh[] = [];
  let floorMeshes: THREE.Mesh[] = [];
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;
  let disposed = false;
  let clock: THREE.Clock | null = null;

  const pressedKeys = new Set<string>();
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const moveForward = new THREE.Vector3();
  const moveRight = new THREE.Vector3();
  const wishDir = new THREE.Vector3();
  const nextPos = new THREE.Vector3();
  const lookDir = new THREE.Vector3();
  const moveCamFrom = new THREE.Vector3();
  const moveCamTo = new THREE.Vector3();
  const moveTargetFrom = new THREE.Vector3();
  const moveTargetTo = new THREE.Vector3();
  let moveAnimT = -1;
  const moveAnimDuration = 0.55;

  const eyeHeight = options.eyeHeight ?? 1.6;
  const moveSpeed = options.moveSpeed ?? 2.2;
  const playerRadius = options.playerRadius ?? 0.28;
  const wallNormalMaxY = 0.45;

  const getWorldFaceNormal = (hit: THREE.Intersection) => {
    if (!hit.face) return null;
    const normal = hit.face.normal.clone();
    if (hit.object instanceof THREE.Mesh) {
      normal.transformDirection(hit.object.matrixWorld);
    }
    return normal.normalize();
  };

  const getFloorY = (x: number, z: number, referenceY: number) => {
    if (!floorMeshes.length) return null;
    raycaster.set(
      new THREE.Vector3(x, referenceY + 40, z),
      new THREE.Vector3(0, -1, 0)
    );
    raycaster.far = 80;
    const hits = raycaster.intersectObjects(floorMeshes, false);
    return hits[0]?.point.y ?? null;
  };

  const isWallBlocked = (from: THREE.Vector3, to: THREE.Vector3) => {
    if (!collisionMeshes.length) return false;

    const direction = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
    const distance = direction.length();
    if (distance < 1e-6) return false;
    direction.divideScalar(distance);

    const feetY = from.y - eyeHeight;
    const sampleHeights = [feetY + 0.45, feetY + 1.15];

    for (const y of sampleHeights) {
      raycaster.set(new THREE.Vector3(from.x, y, from.z), direction);
      raycaster.far = distance + playerRadius;
      const hits = raycaster.intersectObjects(collisionMeshes, false);
      for (const hit of hits) {
        const normal = getWorldFaceNormal(hit);
        if (normal && Math.abs(normal.y) < wallNormalMaxY) {
          return true;
        }
      }
    }
    return false;
  };

  const attemptStep = (dx: number, dz: number) => {
    if (!camera) return;

    nextPos.set(camera.position.x + dx, camera.position.y, camera.position.z + dz);
    if (isWallBlocked(camera.position, nextPos)) return;

    const floorY = getFloorY(nextPos.x, nextPos.z, camera.position.y);
    if (floorY === null) return;

    camera.position.x = nextPos.x;
    camera.position.z = nextPos.z;
    camera.position.y = floorY + eyeHeight;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (["w", "a", "s", "d"].includes(key)) {
      pressedKeys.add(key);
      event.preventDefault();
    }
  };

  const onKeyUp = (event: KeyboardEvent) => {
    pressedKeys.delete(event.key.toLowerCase());
  };

  const onCanvasClick = () => {
    if (!pointerControls || pointerControls.isLocked) return;
    pointerControls.lock();
  };

  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 2) return;
    if (!camera || !renderer || !floorMeshes.length) return;

    event.preventDefault();
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointerNdc, camera);
    raycaster.far = 5000;
    const hits = raycaster.intersectObjects(floorMeshes, false);
    const hit = hits[0];
    if (!hit || !orbitControls) return;

    camera.getWorldDirection(lookDir);
    lookDir.y = 0;
    if (lookDir.lengthSq() < 1e-6) {
      lookDir.set(0, 0, -1);
    } else {
      lookDir.normalize();
    }

    moveCamFrom.copy(camera.position);
    moveCamTo.set(hit.point.x, hit.point.y + eyeHeight, hit.point.z);
    moveTargetFrom.copy(orbitControls.target);
    moveTargetTo
      .copy(moveCamTo)
      .addScaledVector(lookDir, 2.5);
    moveAnimT = 0;
  };

  const placeCameraOnFloor = (x: number, z: number, fallbackY: number) => {
    if (!camera) return;
    const floorY = getFloorY(x, z, fallbackY);
    camera.position.set(x, (floorY ?? fallbackY - eyeHeight) + eyeHeight, z);
  };

  const init = async () => {
    const el = container.value;
    if (!el) return;

    disposed = false;
    const width = el.clientWidth || 1;
    const height = el.clientHeight || 1;
    const modelUrl = options.modelUrl ?? "/models/nmh_360/z1_metric.splat";
    const flipX = options.flipX !== false;
    const showNavMeshes = options.showNavMeshes !== false;
    const walkEnabled = options.enableWalk === true;
    const rightClickMoveEnabled =
      options.enableRightClickMove === true && Boolean(options.floorUrl);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(options.backgroundColor ?? 0x0e1218);

    camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 5000);
    camera.position.set(8, 5, 10);

    renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.06;
    orbitControls.rotateSpeed = 0.55;

    if (rightClickMoveEnabled) {
      // 右鍵改為點地移動，關掉 Orbit 預設平移
      orbitControls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: -1 as THREE.MOUSE,
      };
      renderer.domElement.addEventListener("contextmenu", onContextMenu);
      renderer.domElement.addEventListener("pointerdown", onPointerDown);
    }

    if (walkEnabled) {
      pointerControls = new PointerLockControls(camera, renderer.domElement);
      pointerControls.addEventListener("lock", () => {
        isWalking.value = true;
        if (orbitControls) orbitControls.enabled = false;
      });
      pointerControls.addEventListener("unlock", () => {
        isWalking.value = false;
        if (orbitControls) {
          orbitControls.enabled = true;
          orbitControls.target.set(
            camera!.position.x + camera!.getWorldDirection(new THREE.Vector3()).x,
            camera!.position.y,
            camera!.position.z + camera!.getWorldDirection(new THREE.Vector3()).z
          );
          orbitControls.update();
        }
      });
      renderer.domElement.addEventListener("click", onCanvasClick);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
    }

    spark = new SparkRenderer({ renderer });
    scene.add(spark);
    clock = new THREE.Clock();

    const animate = () => {
      if (disposed) return;
      animationId = requestAnimationFrame(animate);
      const delta = clock?.getDelta() ?? 0.016;

      if (moveAnimT >= 0 && camera && orbitControls) {
        moveAnimT += delta / moveAnimDuration;
        const t = Math.min(moveAnimT, 1);
        const eased = t * t * (3 - 2 * t);
        camera.position.lerpVectors(moveCamFrom, moveCamTo, eased);
        orbitControls.target.lerpVectors(moveTargetFrom, moveTargetTo, eased);
        orbitControls.update();
        if (t >= 1) moveAnimT = -1;
      } else if (isWalking.value && camera && pointerControls?.isLocked) {
        wishDir.set(0, 0, 0);
        camera.getWorldDirection(moveForward);
        moveForward.y = 0;
        if (moveForward.lengthSq() > 1e-6) moveForward.normalize();
        moveRight.crossVectors(moveForward, new THREE.Vector3(0, 1, 0)).normalize();

        if (pressedKeys.has("w")) wishDir.add(moveForward);
        if (pressedKeys.has("s")) wishDir.sub(moveForward);
        if (pressedKeys.has("d")) wishDir.add(moveRight);
        if (pressedKeys.has("a")) wishDir.sub(moveRight);

        if (wishDir.lengthSq() > 1e-6) {
          wishDir.normalize().multiplyScalar(moveSpeed * delta);
          attemptStep(wishDir.x, wishDir.z);
        }
      } else {
        orbitControls?.update();
      }

      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    };
    animate();

    resizeObserver = new ResizeObserver(() => {
      if (!el || !camera || !renderer) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(el);

    try {
      const mesh = new SplatMesh({
        url: modelUrl,
        onProgress: (event) => {
          if (event.lengthComputable && event.total > 0) {
            loadProgress.value = event.loaded / event.total;
          }
        },
      });

      if (flipX) {
        mesh.quaternion.set(1, 0, 0, 0);
      }

      splatMesh = mesh;
      scene.add(mesh);
      await mesh.initialized;
      if (disposed) return;

      splatCount.value = mesh.packedSplats?.getNumSplats() ?? 0;

      navRoot = new THREE.Group();
      navRoot.name = "nav-meshes";
      if (flipX) {
        navRoot.quaternion.set(1, 0, 0, 0);
      }
      scene.add(navRoot);

      const gltfLoader = new GLTFLoader();

      if (options.collisionUrl) {
        const gltf = await gltfLoader.loadAsync(options.collisionUrl);
        if (disposed) return;
        if (showNavMeshes) {
          applyTransparentMaterial(gltf.scene, 0x4fc3f7, 0.28);
        } else {
          gltf.scene.visible = false;
        }
        navRoot.add(gltf.scene);
        collisionMeshes = collectMeshes(gltf.scene);
      }

      if (options.floorUrl) {
        const gltf = await gltfLoader.loadAsync(options.floorUrl);
        if (disposed) return;
        if (showNavMeshes) {
          // 對齊除錯：提高透明度並略過深度測試，避免被 splat 遮住看不到
          applyTransparentMaterial(gltf.scene, 0x69f0ae, 0.55, {
            alwaysOnTop: true,
          });
        } else {
          gltf.scene.visible = false;
        }
        navRoot.add(gltf.scene);
        floorMeshes = collectMeshes(gltf.scene);
        floorMeshCount.value = floorMeshes.length;
      }

      const box = new THREE.Box3().setFromObject(mesh);
      if (!box.isEmpty() && camera && orbitControls) {
        fitCameraToBox(camera, box, orbitControls);

        if (walkEnabled && floorMeshes.length) {
          const center = box.getCenter(new THREE.Vector3());
          placeCameraOnFloor(center.x, center.z, camera.position.y);
          orbitControls.target.set(center.x, camera.position.y, center.z + 1);
          orbitControls.update();
        }
      }
    } catch (error) {
      loadError.value =
        error instanceof Error ? error.message : "Splat／碰撞模型載入失敗";
    } finally {
      isLoading.value = false;
    }
  };

  const dispose = () => {
    disposed = true;
    cancelAnimationFrame(animationId);
    resizeObserver?.disconnect();
    resizeObserver = null;

    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    renderer?.domElement.removeEventListener("click", onCanvasClick);
    renderer?.domElement.removeEventListener("contextmenu", onContextMenu);
    renderer?.domElement.removeEventListener("pointerdown", onPointerDown);

    if (pointerControls?.isLocked) {
      pointerControls.unlock();
    }
    pointerControls?.dispose();
    pointerControls = null;

    orbitControls?.dispose();
    orbitControls = null;

    pressedKeys.clear();
    collisionMeshes = [];
    floorMeshes = [];
    isWalking.value = false;
    floorMeshCount.value = 0;
    moveAnimT = -1;

    if (navRoot) {
      disposeObject3D(navRoot);
      scene?.remove(navRoot);
      navRoot = null;
    }

    if (splatMesh) {
      scene?.remove(splatMesh);
      splatMesh.dispose();
      splatMesh = null;
    }

    if (spark) {
      scene?.remove(spark);
      spark.dispose();
      spark = null;
    }

    renderer?.dispose();
    if (renderer?.domElement.parentElement) {
      renderer.domElement.parentElement.removeChild(renderer.domElement);
    }

    renderer = null;
    scene = null;
    camera = null;
    clock = null;
  };

  return {
    isLoading,
    loadError,
    splatCount,
    loadProgress,
    floorMeshCount,
    isWalking,
    init,
    dispose,
  };
}
