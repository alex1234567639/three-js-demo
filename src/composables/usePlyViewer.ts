import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";

export interface PlyViewerOptions {
  modelUrl?: string;
  backgroundColor?: number;
  pointSize?: number;
  /** 是否顯示地面平面，預設 true */
  showGround?: boolean;
  /** 地面相對模型最大邊長的倍率，預設 2.2 */
  groundSizeRatio?: number;
}

function fitCameraToObject(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  controls: OrbitControls
) {
  const box = new THREE.Box3().setFromObject(object);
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

function createPlyObject(
  geometry: THREE.BufferGeometry,
  pointSize: number
): THREE.Object3D {
  const hasColor = geometry.hasAttribute("color");

  // 有面索引 → Mesh；純點雲（如 forest.ply）→ Points
  if (geometry.index) {
    if (!geometry.hasAttribute("normal")) {
      geometry.computeVertexNormals();
    }
    const material = new THREE.MeshStandardMaterial({
      color: hasColor ? 0xffffff : 0xb7c4b0,
      vertexColors: hasColor,
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    return new THREE.Mesh(geometry, material);
  }

  const material = new THREE.PointsMaterial({
    size: pointSize,
    sizeAttenuation: true,
    vertexColors: hasColor,
    color: hasColor ? 0xffffff : 0xb7c4b0,
  });
  return new THREE.Points(geometry, material);
}

export function usePlyViewer(
  container: Ref<HTMLElement | null>,
  options: PlyViewerOptions = {}
) {
  const isLoading = ref(true);
  const loadError = ref<string | null>(null);
  const pointCount = ref(0);

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let controls: OrbitControls | null = null;
  let model: THREE.Object3D | null = null;
  let ground: THREE.Mesh | null = null;
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;

  const createGround = (size: number) => {
    const geometry = new THREE.PlaneGeometry(size, size);
    const material = new THREE.MeshStandardMaterial({
      color: 0x1a222c,
      roughness: 0.95,
      metalness: 0.05,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0;
    mesh.receiveShadow = true;
    return mesh;
  };

  const init = async () => {
    const el = container.value;
    if (!el) return;

    const width = el.clientWidth || 1;
    const height = el.clientHeight || 1;
    const modelUrl = options.modelUrl ?? "/models/forest.ply";
    const pointSize = options.pointSize ?? 0.03;
    const showGround = options.showGround !== false;
    const groundSizeRatio = options.groundSizeRatio ?? 2.2;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(options.backgroundColor ?? 0x0e1218);

    camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 5000);
    camera.position.set(8, 5, 10);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.55;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xddeeff, 0x334422, 0.9);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1.4);
    sunLight.position.set(20, 40, 15);
    scene.add(sunLight);

    try {
      const loader = new PLYLoader();
      const geometry = await loader.loadAsync(modelUrl);
      pointCount.value = geometry.getAttribute("position")?.count ?? 0;

      // XZ 置中，底部貼齊 y=0，讓模型站在地面上
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      if (box) {
        const center = box.getCenter(new THREE.Vector3());
        geometry.translate(-center.x, -box.min.y, -center.z);
      }

      model = createPlyObject(geometry, pointSize);
      scene.add(model);

      if (showGround) {
        const modelBox = new THREE.Box3().setFromObject(model);
        const modelSize = modelBox.getSize(new THREE.Vector3());
        const groundSize =
          Math.max(modelSize.x, modelSize.z, 1) * groundSizeRatio;
        ground = createGround(groundSize);
        scene.add(ground);
      }

      fitCameraToObject(camera, model, controls);
    } catch (error) {
      loadError.value =
        error instanceof Error ? error.message : "PLY 模型載入失敗";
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
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(el);
  };

  const dispose = () => {
    cancelAnimationFrame(animationId);
    resizeObserver?.disconnect();
    controls?.dispose();

    if (model) {
      model.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Points) {
          child.geometry.dispose();
          const materials = Array.isArray(child.material)
            ? child.material
            : [child.material];
          materials.forEach((material) => material.dispose());
        }
      });
      scene?.remove(model);
      model = null;
    }

    if (ground) {
      ground.geometry.dispose();
      const materials = Array.isArray(ground.material)
        ? ground.material
        : [ground.material];
      materials.forEach((material) => material.dispose());
      scene?.remove(ground);
      ground = null;
    }

    renderer?.dispose();
    if (renderer?.domElement.parentElement) {
      renderer.domElement.parentElement.removeChild(renderer.domElement);
    }

    renderer = null;
    scene = null;
    camera = null;
    controls = null;
  };

  return {
    isLoading,
    loadError,
    pointCount,
    init,
    dispose,
  };
}
