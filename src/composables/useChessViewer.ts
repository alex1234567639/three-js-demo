import * as THREE from "three";
import { MOUSE } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  alignPiecesToGrid,
  buildBoardGrid,
  type BoardGrid,
  useChessDrag,
} from "./useChessDrag";
import { clearMoveHighlights } from "./useChessBoardHighlights";

export interface ChessViewerOptions {
  modelUrl: string;
}

export function useChessViewer(
  container: Ref<HTMLElement | null>,
  options: ChessViewerOptions
) {
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let controls: OrbitControls | null = null;
  let model: THREE.Object3D | null = null;
  let boardGrid: BoardGrid | null = null;
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;

  const {
    selectedPiece,
    statusText,
    currentTurn,
    isGameOver,
    pendingPromotion,
    promotionOptions,
    selectPromotion,
    cancelPromotion,
    syncOccupancy,
    captureInitialPositions,
    initGameState,
    resetGame,
    bindEvents,
    unbindEvents,
  } = useChessDrag(
    container,
    () => model,
    () => camera,
    () => controls,
    () => boardGrid
  );

  const setupLights = (targetScene: THREE.Scene) => {
    targetScene.add(new THREE.AmbientLight(0xffffff, 0.9));
    targetScene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 0.8));

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(8, 14, 10);
    targetScene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xaabbcc, 1.2);
    fillLight.position.set(-10, 8, -6);
    targetScene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.0);
    rimLight.position.set(0, 10, -12);
    targetScene.add(rimLight);
  };

  const fitCameraToBoard = (
    cam: THREE.PerspectiveCamera,
    object: THREE.Object3D,
    orbitControls: OrbitControls
  ) => {
    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const fov = cam.fov * (Math.PI / 180);
    const distance = (maxDim / 2 / Math.tan(fov / 2)) * 1.35;

    cam.position.set(
      center.x + distance * 0.55,
      center.y + distance * 0.75,
      center.z + distance * 0.55
    );
    orbitControls.target.copy(center);
    orbitControls.minDistance = maxDim * 0.35;
    orbitControls.maxDistance = maxDim * 2.5;
    orbitControls.update();
  };

  const init = async () => {
    const el = container.value;
    if (!el) return;

    const width = el.clientWidth;
    const height = el.clientHeight;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    camera.position.set(4, 6, 6);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 2.0;
    el.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.7;
    controls.enablePan = false;
    controls.mouseButtons = {
      LEFT: MOUSE.ROTATE,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.PAN,
    };
    controls.minPolarAngle = Math.PI * 0.15;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.target.set(0, 0, 0);

    setupLights(scene);

    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(options.modelUrl);
      model = gltf.scene;

      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = false;
        }
      });

      scene.add(model);
      boardGrid = buildBoardGrid(model);

      if (!boardGrid) {
        throw new Error("找不到棋盤 (Chessboard) 節點");
      }

      alignPiecesToGrid(model, boardGrid);
      captureInitialPositions(model);
      initGameState();
      fitCameraToBoard(camera, model, controls);
      bindEvents();
    } catch (error) {
      loadError.value =
        error instanceof Error ? error.message : "西洋棋模型載入失敗";
    } finally {
      isLoading.value = false;
    }

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      controls?.update();
      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    };
    animate();

    resizeObserver = new ResizeObserver(() => {
      if (!el || !camera || !renderer) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(el);
  };

  const dispose = () => {
    cancelAnimationFrame(animationId);
    resizeObserver?.disconnect();
    unbindEvents();
    if (model) clearMoveHighlights(model);
    controls?.dispose();
    renderer?.dispose();
    if (renderer?.domElement.parentElement) {
      renderer.domElement.parentElement.removeChild(renderer.domElement);
    }
    scene?.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];
        materials.forEach((material) => material.dispose());
      }
    });
    renderer = null;
    scene = null;
    camera = null;
    controls = null;
    model = null;
    boardGrid = null;
  };

  return {
    isLoading,
    loadError,
    selectedPiece,
    statusText,
    currentTurn,
    isGameOver,
    pendingPromotion,
    promotionOptions,
    selectPromotion,
    cancelPromotion,
    resetGame,
    init,
    dispose,
  };
}
