import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useModelInteraction } from "@/composables/useModelInteraction";
import { useModelExplode } from "@/composables/useModelExplode";

import { generatePartsFromModel } from "../utils/modelParts";
import type { CarPartInfo } from "@/config/carPartInfo";

export interface BuildingViewerOptions {
  modelUrl?: string;
  parts?: CarPartInfo[];
  autoGenerateParts?: boolean;
  showFallbackModel?: boolean;
  backgroundColor?: number;
  autoRotate?: boolean;
}

function createDemoBuilding(): THREE.Group {
  const group = new THREE.Group();

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0xe8e4dc,
    roughness: 0.85,
    metalness: 0.05,
  });
  const roofMaterial = new THREE.MeshStandardMaterial({
    color: 0x4a5568,
    roughness: 0.7,
    metalness: 0.2,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x7eb8da,
    roughness: 0.1,
    metalness: 0.6,
    transparent: true,
    opacity: 0.65,
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: 0xc9a96e,
    roughness: 0.5,
    metalness: 0.3,
  });

  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(12, 6, 8),
    wallMaterial
  );
  mainBody.position.y = 3;
  group.add(mainBody);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(13, 0.5, 9), roofMaterial);
  roof.position.y = 6.25;
  group.add(roof);

  const tower = new THREE.Mesh(new THREE.BoxGeometry(4, 10, 4), wallMaterial);
  tower.position.set(-5, 5, 0);
  group.add(tower);

  const towerRoof = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 2.5, 4),
    roofMaterial
  );
  towerRoof.position.set(-5, 11.25, 0);
  towerRoof.rotation.y = Math.PI / 4;
  group.add(towerRoof);

  const entrance = new THREE.Mesh(
    new THREE.BoxGeometry(3, 4, 0.3),
    glassMaterial
  );
  entrance.position.set(0, 2, 4.15);
  group.add(entrance);

  const columns = [-4, -2, 2, 4];
  columns.forEach((x) => {
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.3, 5, 12),
      accentMaterial
    );
    column.position.set(x, 2.5, 4.5);
    group.add(column);
  });

  const steps = new THREE.Mesh(
    new THREE.BoxGeometry(6, 0.4, 2),
    new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.9 })
  );
  steps.position.set(0, 0.2, 5);
  group.add(steps);

  return group;
}

function fitCameraToObject(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  controls: OrbitControls
) {
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const fov = camera.fov * (Math.PI / 180);
  const distance = (maxDim / 2 / Math.tan(fov / 2)) * 1.6;

  camera.position.set(
    center.x + distance * 0.6,
    center.y + distance * 0.35,
    center.z + distance * 0.8
  );
  controls.target.copy(center);
  controls.minDistance = maxDim * 0.4;
  controls.maxDistance = maxDim * 3;
  controls.update();
}

export function useBuildingViewer(
  container: Ref<HTMLElement | null>,
  options: BuildingViewerOptions = {}
) {
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);
  const parts = ref<CarPartInfo[]>(options.parts ?? []);

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let controls: OrbitControls | null = null;
  let model: THREE.Object3D | null = null;
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;
  const clock = new THREE.Clock();

  const { explodeAmount, isExploded, setup: setupExplode, setExplodeAmount, toggleExplode, update: updateExplode, reset: resetExplode } =
    useModelExplode(() => model);

  const {
    selectedPart,
    bindEvents,
    unbindEvents,
    clearHighlight,
    clearSelection,
    selectPart,
  } = useModelInteraction(
    container,
    () => scene,
    () => camera,
    () => model,
    () => controls,
    parts
  );

  const loadModel = async (url: string): Promise<THREE.Group> => {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    return gltf.scene;
  };

  const init = async () => {
    const el = container.value;
    if (!el) return;

    const width = el.clientWidth;
    const height = el.clientHeight;

    scene = new THREE.Scene();
    const bgColor = options.backgroundColor ?? 0x000000;
    scene.background = new THREE.Color(bgColor);

    camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 500);
    camera.position.set(15, 8, 15);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 2.4;
    el.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.rotateSpeed = 0.6;
    controls.enablePan = false;
    controls.autoRotate = options.autoRotate ?? false;
    controls.autoRotateSpeed = 0.8;
    controls.minPolarAngle = Math.PI * 0.15;
    controls.maxPolarAngle = Math.PI * 0.85;

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444466, 1.2);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 2.5);
    sunLight.position.set(20, 30, 15);
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0xccddee, 1.6);
    fillLight.position.set(-15, 10, -10);
    scene.add(fillLight);

    const frontLight = new THREE.DirectionalLight(0xffffff, 2.0);
    frontLight.position.set(0, 6, 18);
    scene.add(frontLight);

    const topLight = new THREE.DirectionalLight(0xffffff, 1.5);
    topLight.position.set(0, 25, 0);
    scene.add(topLight);

    const rimLight = new THREE.SpotLight(0xffffff, 8, 100, Math.PI / 3, 0.2);
    rimLight.position.set(-10, 14, 10);
    rimLight.target.position.set(0, 0, 0);
    scene.add(rimLight);
    scene.add(rimLight.target);

    const backRimLight = new THREE.SpotLight(0xaaccff, 5, 80, Math.PI / 4, 0.3);
    backRimLight.position.set(10, 8, -12);
    backRimLight.target.position.set(0, 0, 0);
    scene.add(backRimLight);
    scene.add(backRimLight.target);

    const pointLightFront = new THREE.PointLight(0xffffff, 4, 80);
    pointLightFront.position.set(5, 4, 8);
    scene.add(pointLightFront);

    const pointLightBack = new THREE.PointLight(0xffffff, 3, 80);
    pointLightBack.position.set(-5, 5, -8);
    scene.add(pointLightBack);

    try {
      const loadedModel = options.modelUrl
        ? await loadModel(options.modelUrl)
        : createDemoBuilding();

      loadedModel.traverse((child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      model = loadedModel;
      scene.add(model);

      if (options.autoGenerateParts) {
        parts.value = generatePartsFromModel(loadedModel);
      }

      clearSelection();
      setupExplode(model);
      fitCameraToObject(camera, model, controls);
      bindEvents();
    } catch (error) {
      loadError.value =
        error instanceof Error ? error.message : "模型載入失敗";

      if (options.showFallbackModel !== false) {
        const fallback = createDemoBuilding();
        model = fallback;
        scene.add(model);

        if (options.autoGenerateParts) {
          parts.value = generatePartsFromModel(fallback);
        }

        clearSelection();
        setupExplode(model);
        fitCameraToObject(camera, model, controls);
        bindEvents();
      }
    } finally {
      isLoading.value = false;
    }

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      updateExplode(delta);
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
    clearHighlight();
    resetExplode();
    controls?.dispose();
    renderer?.dispose();
    if (renderer?.domElement.parentElement) {
      renderer.domElement.parentElement.removeChild(renderer.domElement);
    }
    scene?.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];
        materials.forEach((material: THREE.Material) => material.dispose());
      }
    });
    renderer = null;
    scene = null;
    camera = null;
    controls = null;
    model = null;
  };

  return {
    isLoading,
    loadError,
    parts,
    selectedPart,
    clearSelection,
    selectPart,
    explodeAmount,
    setExplodeAmount,
    isExploded,
    toggleExplode,
    init,
    dispose,
  };
}
