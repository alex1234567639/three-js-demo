import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

export interface EditorModel {
  id: string;
  name: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: number;
}

export interface EditorModelParams {
  position: { x: number; y: number; z: number };
  rotation?: { x: number; y: number; z: number };
  scale: number;
}

export interface EditorSceneExport {
  version: 1;
  exportedAt: string;
  models: Record<string, EditorModelParams>;
}

interface EditorModelInternal extends EditorModel {
  object: THREE.Object3D;
  url: string;
  urlIsBlob: boolean;
}

const PUBLIC_MODELS_BASE = "/models/";
const BACKGROUND_MODEL_URL = "/models/rti.glb";
const MIN_MODEL_Y = 0;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const DEFAULT_ROTATION = { x: 0, y: 0, z: 0 };

let nextModelId = 1;

function createId() {
  return `model-${nextModelId++}`;
}

function parseModelFileName(key: string) {
  const hashIndex = key.lastIndexOf("#");
  if (hashIndex > 0 && /#\d+$/.test(key.slice(hashIndex))) {
    return key.slice(0, hashIndex);
  }
  return key;
}

export function isEditorSceneExport(value: unknown): value is EditorSceneExport {
  if (!value || typeof value !== "object") return false;
  const data = value as EditorSceneExport;
  if (data.version !== 1 || typeof data.exportedAt !== "string") return false;
  if (!data.models || typeof data.models !== "object") return false;

  return Object.values(data.models).every((params) => {
    if (!params || typeof params !== "object") return false;
    if (typeof params.scale !== "number") return false;
    const { position, rotation } = params;
    if (
      !position ||
      typeof position.x !== "number" ||
      typeof position.y !== "number" ||
      typeof position.z !== "number"
    ) {
      return false;
    }
    if (rotation === undefined) return true;
    return (
      typeof rotation.x === "number" &&
      typeof rotation.y === "number" &&
      typeof rotation.z === "number"
    );
  });
}

export function useEditorViewer(container: Ref<HTMLElement | null>) {
  const models = ref<EditorModel[]>([]);
  const selectedModelId = ref<string | null>(null);
  const isLoading = ref(false);
  const loadError = ref<string | null>(null);
  const transformMode = ref<"translate" | "rotate">("translate");

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let orbitControls: OrbitControls | null = null;
  let transformControls: TransformControls | null = null;
  let backgroundModel: THREE.Object3D | null = null;
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;

  const modelMap = new Map<string, EditorModelInternal>();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const selectableObjects: THREE.Object3D[] = [];

  const createGltfLoader = () => {
    const loader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(
      "https://www.gstatic.com/draco/versioned/decoders/1.5.6/"
    );
    loader.setDRACOLoader(dracoLoader);
    return { loader, dracoLoader };
  };

  const syncModelFromObject = (entry: EditorModelInternal) => {
    entry.position = {
      x: round(entry.object.position.x),
      y: round(entry.object.position.y),
      z: round(entry.object.position.z),
    };
    entry.rotation = {
      x: round(entry.object.rotation.x * RAD2DEG),
      y: round(entry.object.rotation.y * RAD2DEG),
      z: round(entry.object.rotation.z * RAD2DEG),
    };
    entry.scale = round(entry.object.scale.x);
    const index = models.value.findIndex((item) => item.id === entry.id);
    if (index !== -1) {
      models.value[index] = {
        id: entry.id,
        name: entry.name,
        position: { ...entry.position },
        rotation: { ...entry.rotation },
        scale: entry.scale,
      };
    }
  };

  const syncModelsList = () => {
    models.value = Array.from(modelMap.values()).map((entry) => ({
      id: entry.id,
      name: entry.name,
      position: { ...entry.position },
      rotation: { ...entry.rotation },
      scale: entry.scale,
    }));
  };

  const getSelectedEntry = () => {
    if (!selectedModelId.value) return null;
    return modelMap.get(selectedModelId.value) ?? null;
  };

  const attachTransformControls = (entry: EditorModelInternal | null) => {
    if (!transformControls || !scene) return;
    if (entry) {
      transformControls.attach(entry.object);
      transformControls.setMode(transformMode.value);
    } else {
      transformControls.detach();
    }
  };

  const selectModel = (id: string | null) => {
    selectedModelId.value = id;
    attachTransformControls(id ? (modelMap.get(id) ?? null) : null);
  };

  const setTransformMode = (mode: "translate" | "rotate") => {
    transformMode.value = mode;
    transformControls?.setMode(mode);
  };

  const clampModelAboveGround = (object: THREE.Object3D) => {
    if (object.position.y < MIN_MODEL_Y) {
      object.position.y = MIN_MODEL_Y;
    }
  };

  const updateModelPosition = (
    id: string,
    axis: "x" | "y" | "z",
    value: number
  ) => {
    const entry = modelMap.get(id);
    if (!entry) return;
    entry.object.position[axis] =
      axis === "y" ? Math.max(value, MIN_MODEL_Y) : value;
    syncModelFromObject(entry);
  };

  const updateModelRotation = (
    id: string,
    axis: "x" | "y" | "z",
    value: number
  ) => {
    const entry = modelMap.get(id);
    if (!entry) return;
    entry.object.rotation[axis] = value * DEG2RAD;
    syncModelFromObject(entry);
  };

  const updateModelScale = (id: string, value: number) => {
    const entry = modelMap.get(id);
    if (!entry) return;
    const safeValue = Math.max(value, 0.001);
    entry.object.scale.set(safeValue, safeValue, safeValue);
    syncModelFromObject(entry);
  };

  const exportSceneConfig = (): EditorSceneExport => {
    modelMap.forEach((entry) => syncModelFromObject(entry));

    const modelsRecord: Record<string, EditorModelParams> = {};
    const nameUsage = new Map<string, number>();

    for (const entry of modelMap.values()) {
      const usage = nameUsage.get(entry.name) ?? 0;
      nameUsage.set(entry.name, usage + 1);
      const key = usage === 0 ? entry.name : `${entry.name}#${usage + 1}`;
      modelsRecord[key] = {
        position: { ...entry.position },
        rotation: { ...entry.rotation },
        scale: entry.scale,
      };
    }

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      models: modelsRecord,
    };
  };

  const disposeObject = (object: THREE.Object3D) => {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];
        materials.forEach((material) => material.dispose());
      }
    });
  };

  const removeModel = (id: string) => {
    const entry = modelMap.get(id);
    if (!entry || !scene) return;

    if (selectedModelId.value === id) {
      selectModel(null);
    }

    scene.remove(entry.object);
    disposeObject(entry.object);
    if (entry.urlIsBlob) {
      URL.revokeObjectURL(entry.url);
    }

    const selectableIndex = selectableObjects.indexOf(entry.object);
    if (selectableIndex !== -1) {
      selectableObjects.splice(selectableIndex, 1);
    }

    modelMap.delete(id);
    syncModelsList();
  };

  const clearAllModels = () => {
    selectModel(null);
    Array.from(modelMap.keys()).forEach((id) => removeModel(id));
  };

  const loadBackgroundModel = async () => {
    if (!scene) return;

    const { loader, dracoLoader } = createGltfLoader();

    try {
      const gltf = await loader.loadAsync(BACKGROUND_MODEL_URL);
      if (!scene) {
        disposeObject(gltf.scene);
        return;
      }

      const object = gltf.scene;
      object.name = "editor-background";
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          // 背景不可點選編輯
          child.raycast = () => {};
        }
      });

      if (backgroundModel) {
        scene.remove(backgroundModel);
        disposeObject(backgroundModel);
      }

      backgroundModel = object;
      scene.add(object);
    } catch (error) {
      console.error("背景模型載入失敗:", error);
    } finally {
      dracoLoader.dispose();
    }
  };

  const addModelToScene = async (
    url: string,
    name: string,
    params?: EditorModelParams,
    urlIsBlob = false
  ) => {
    if (!scene) {
      throw new Error("場景尚未初始化");
    }

    const { loader, dracoLoader } = createGltfLoader();

    try {
      const gltf = await loader.loadAsync(url);
      const object = gltf.scene;

      const position = params?.position ?? { x: 0, y: 0, z: 0 };
      const rotation = params?.rotation ?? DEFAULT_ROTATION;
      const scale = Math.max(params?.scale ?? 1, 0.001);
      const clampedY = Math.max(position.y, MIN_MODEL_Y);

      object.position.set(position.x, clampedY, position.z);
      object.rotation.set(
        rotation.x * DEG2RAD,
        rotation.y * DEG2RAD,
        rotation.z * DEG2RAD
      );
      object.scale.set(scale, scale, scale);

      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      const id = createId();
      const entry: EditorModelInternal = {
        id,
        name,
        object,
        url,
        urlIsBlob,
        position: {
          x: round(position.x),
          y: round(clampedY),
          z: round(position.z),
        },
        rotation: {
          x: round(rotation.x),
          y: round(rotation.y),
          z: round(rotation.z),
        },
        scale: round(scale),
      };

      scene.add(object);
      modelMap.set(id, entry);
      selectableObjects.push(object);
      return entry;
    } finally {
      dracoLoader.dispose();
    }
  };

  const importModel = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".glb") && !lowerName.endsWith(".gltf")) {
      loadError.value = "請選擇 .glb 或 .gltf 檔案";
      return;
    }

    if (!scene) return;

    isLoading.value = true;
    loadError.value = null;

    const url = URL.createObjectURL(file);

    try {
      await addModelToScene(url, file.name, undefined, true);
      syncModelsList();
      selectModel(Array.from(modelMap.keys()).at(-1) ?? null);
    } catch (error) {
      URL.revokeObjectURL(url);
      loadError.value =
        error instanceof Error ? error.message : "模型載入失敗";
    } finally {
      isLoading.value = false;
    }
  };

  const importSceneConfig = async (config: EditorSceneExport) => {
    if (!scene) return;

    isLoading.value = true;
    loadError.value = null;
    clearAllModels();

    const failedModels: string[] = [];
    let firstLoadedId: string | null = null;

    for (const [key, params] of Object.entries(config.models)) {
      const fileName = parseModelFileName(key);
      const url = `${PUBLIC_MODELS_BASE}${fileName}`;

      try {
        const entry = await addModelToScene(url, fileName, params, false);
        if (!firstLoadedId) {
          firstLoadedId = entry.id;
        }
      } catch {
        failedModels.push(fileName);
      }
    }

    syncModelsList();

    if (firstLoadedId) {
      selectModel(firstLoadedId);
    }

    if (failedModels.length) {
      loadError.value = `以下模型載入失敗：${failedModels.join("、")}`;
    } else if (!modelMap.size) {
      loadError.value = "JSON 中沒有可載入的模型";
    }

    isLoading.value = false;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!container.value || !camera || !scene) return;
    if (transformControls?.dragging) return;

    const rect = container.value.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(selectableObjects, true);

    if (hits.length === 0) {
      selectModel(null);
      return;
    }

    let target: THREE.Object3D | null = hits[0].object;
    while (target && !selectableObjects.includes(target)) {
      target = target.parent;
    }

    if (!target) return;

    const entry = Array.from(modelMap.values()).find(
      (item) => item.object === target
    );
    if (entry) {
      selectModel(entry.id);
    }
  };

  const init = () => {
    const el = container.value;
    if (!el) return;

    const width = el.clientWidth;
    const height = el.clientHeight;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a24);

    camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.set(8, 6, 8);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.6;
    el.appendChild(renderer.domElement);

    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.05;
    orbitControls.target.set(0, 0, 0);

    const grid = new THREE.GridHelper(20, 20, 0x555577, 0x333344);
    scene.add(grid);

    const axes = new THREE.AxesHelper(5);
    scene.add(axes);

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x666688, 1.0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.2);
    dirLight.position.set(10, 15, 8);
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xccddee, 1.4);
    fillLight.position.set(-12, 8, -10);
    scene.add(fillLight);

    const frontLight = new THREE.DirectionalLight(0xffffff, 1.6);
    frontLight.position.set(0, 6, 14);
    scene.add(frontLight);

    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode("translate");
    transformControls.addEventListener("dragging-changed", (event) => {
      if (orbitControls) {
        orbitControls.enabled = !event.value;
      }
    });
    transformControls.addEventListener("objectChange", () => {
      const entry = getSelectedEntry();
      if (entry) {
        clampModelAboveGround(entry.object);
        syncModelFromObject(entry);
      }
    });
    scene.add(transformControls.getHelper());

    renderer.domElement.addEventListener("pointerdown", onPointerDown);

    void loadBackgroundModel();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      orbitControls?.update();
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
    renderer?.domElement.removeEventListener("pointerdown", onPointerDown);

    modelMap.forEach((entry) => {
      if (entry.urlIsBlob) {
        URL.revokeObjectURL(entry.url);
      }
      disposeObject(entry.object);
    });
    modelMap.clear();
    selectableObjects.length = 0;

    if (backgroundModel) {
      disposeObject(backgroundModel);
      backgroundModel = null;
    }

    transformControls?.dispose();
    orbitControls?.dispose();
    renderer?.dispose();

    if (renderer?.domElement.parentElement) {
      renderer.domElement.parentElement.removeChild(renderer.domElement);
    }

    renderer = null;
    scene = null;
    camera = null;
    orbitControls = null;
    transformControls = null;
    models.value = [];
    selectedModelId.value = null;
  };

  return {
    models,
    selectedModelId,
    isLoading,
    loadError,
    transformMode,
    init,
    dispose,
    importModel,
    importSceneConfig,
    removeModel,
    selectModel,
    setTransformMode,
    updateModelPosition,
    updateModelRotation,
    updateModelScale,
    exportSceneConfig,
  };
}

function round(value: number, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
