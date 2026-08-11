import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

export interface PathPoint {
  id: string;
  position: { x: number; y: number; z: number };
  planeId?: string | null;
}

export interface PathConnection {
  id: string;
  fromPointId: string;
  toPointId: string;
}

export interface PathPlane {
  id: string;
  name: string;
  height: number;
}

export interface PathEditorExport {
  version: 1 | 2 | 3;
  exportedAt: string;
  venueModel: string | null;
  pathPoints: PathPoint[];
  connections?: PathConnection[];
  planes?: PathPlane[];
}

export type EditMode = "view" | "addPoint" | "deletePoint" | "connect" | "deleteConnection";

const DEFAULT_VENUE_URL = "/models/rti.glb";
const DEFAULT_VENUE_NAME = "rti.glb";

let nextPointId = 1;
let nextConnectionId = 1;
let nextPlaneId = 1;

function createPointId() {
  return `point-${nextPointId++}`;
}

function createConnectionId() {
  return `conn-${nextConnectionId++}`;
}

function createPlaneId() {
  return `plane-${nextPlaneId++}`;
}

function round(value: number, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function usePathEditor(container: Ref<HTMLElement | null>) {
  const isLoading = ref(false);
  const loadError = ref<string | null>(null);
  const venueModelName = ref<string | null>(null);
  const venueVisible = ref(true);
  const pathPoints = ref<PathPoint[]>([]);
  const connections = ref<PathConnection[]>([]);
  const planes = ref<PathPlane[]>([]);
  const selectedPointId = ref<string | null>(null);
  const selectedConnectionId = ref<string | null>(null);
  const selectedPlaneId = ref<string | null>(null);
  const connectFromPointId = ref<string | null>(null);
  const editMode = ref<EditMode>("view");
  const isDraggingPlane = ref(false);

  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let orbitControls: OrbitControls | null = null;
  let animationId = 0;
  let resizeObserver: ResizeObserver | null = null;

  let venueObject: THREE.Object3D | null = null;
  let venueUrl: string | null = null;
  let venueUrlIsBlob = false;
  const venueMeshes: THREE.Mesh[] = [];

  const pathGroup = new THREE.Group();
  const planeGroup = new THREE.Group();
  const pointMeshes: THREE.Mesh[] = [];
  const connectionLines: Map<string, Line2> = new Map();
  const planeMeshes: Map<string, THREE.Mesh> = new Map();
  const planeHandles: Map<string, THREE.Mesh> = new Map();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let isZKeyPressed = false;
  let dragStartY = 0;
  let dragPlaneId: string | null = null;
  let dragPlaneStartHeight = 0;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() === "z") {
      isZKeyPressed = true;
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() === "z") {
      isZKeyPressed = false;
    }
  };

  const POINT_RADIUS = 0.2;
  const POINT_COLOR = 0xff4444;
  const POINT_SELECTED_COLOR = 0x44ff44;
  const POINT_CONNECT_FROM_COLOR = 0x44aaff;
  const LINE_COLOR = 0xffaa00;
  const LINE_SELECTED_COLOR = 0x00ffaa;
  const PLANE_COLOR = 0x4488ff;
  const PLANE_SELECTED_COLOR = 0x44ff88;
  const PLANE_SIZE = 30;
  const HANDLE_COLOR = 0xffff44;
  const HANDLE_SIZE = 0.4;

  const pointGeometry = new THREE.SphereGeometry(POINT_RADIUS, 16, 16);
  const pointMaterial = new THREE.MeshStandardMaterial({ color: POINT_COLOR });
  const selectedPointMaterial = new THREE.MeshStandardMaterial({ color: POINT_SELECTED_COLOR });
  const connectFromMaterial = new THREE.MeshStandardMaterial({ color: POINT_CONNECT_FROM_COLOR });
  const handleGeometry = new THREE.BoxGeometry(HANDLE_SIZE, HANDLE_SIZE, HANDLE_SIZE);
  const handleMaterial = new THREE.MeshStandardMaterial({ color: HANDLE_COLOR, emissive: HANDLE_COLOR, emissiveIntensity: 0.5 });

  const createLineMaterial = (color: number) => {
    const material = new LineMaterial({
      color,
      linewidth: 4,
      worldUnits: false,
    });
    material.resolution.set(window.innerWidth, window.innerHeight);
    return material;
  };

  const createPlaneMaterial = (isSelected: boolean) => {
    return new THREE.MeshBasicMaterial({
      color: isSelected ? PLANE_SELECTED_COLOR : PLANE_COLOR,
      transparent: true,
      opacity: isSelected ? 0.25 : 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  };

  const updatePlaneMeshes = () => {
    planeMeshes.forEach((mesh) => {
      planeGroup.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    planeMeshes.clear();

    planeHandles.forEach((mesh) => {
      planeGroup.remove(mesh);
    });
    planeHandles.clear();

    planes.value.forEach((plane) => {
      const geometry = new THREE.PlaneGeometry(PLANE_SIZE, PLANE_SIZE);
      const isSelected = plane.id === selectedPlaneId.value;
      const material = createPlaneMaterial(isSelected);

      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = plane.height;
      mesh.userData.planeId = plane.id;

      planeGroup.add(mesh);
      planeMeshes.set(plane.id, mesh);

      if (isSelected) {
        const handle = new THREE.Mesh(handleGeometry, handleMaterial.clone());
        handle.position.set(PLANE_SIZE / 2 - 1, plane.height + HANDLE_SIZE / 2, 0);
        handle.userData.planeId = plane.id;
        handle.userData.isHandle = true;
        planeGroup.add(handle);
        planeHandles.set(plane.id, handle);
      }
    });
  };

  const updateConnectionLines = () => {
    connectionLines.forEach((line) => {
      pathGroup.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    });
    connectionLines.clear();

    connections.value.forEach((conn) => {
      const fromPoint = pathPoints.value.find((p) => p.id === conn.fromPointId);
      const toPoint = pathPoints.value.find((p) => p.id === conn.toPointId);
      if (!fromPoint || !toPoint) return;

      const positions = [
        fromPoint.position.x, fromPoint.position.y + 0.05, fromPoint.position.z,
        toPoint.position.x, toPoint.position.y + 0.05, toPoint.position.z,
      ];

      const geometry = new LineGeometry();
      geometry.setPositions(positions);

      const isSelected = conn.id === selectedConnectionId.value;
      const material = createLineMaterial(isSelected ? LINE_SELECTED_COLOR : LINE_COLOR);

      const line = new Line2(geometry, material);
      line.computeLineDistances();
      line.userData.connectionId = conn.id;
      pathGroup.add(line);
      connectionLines.set(conn.id, line);
    });
  };

  const updatePointMeshes = () => {
    pointMeshes.forEach((mesh) => {
      pathGroup.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    });
    pointMeshes.length = 0;

    pathPoints.value.forEach((point) => {
      let material: THREE.MeshStandardMaterial;
      if (point.id === connectFromPointId.value) {
        material = connectFromMaterial.clone();
      } else if (point.id === selectedPointId.value) {
        material = selectedPointMaterial.clone();
      } else {
        material = pointMaterial.clone();
      }

      const mesh = new THREE.Mesh(pointGeometry, material);
      mesh.position.set(
        point.position.x,
        point.position.y + POINT_RADIUS,
        point.position.z
      );
      mesh.userData.pointId = point.id;
      pathGroup.add(mesh);
      pointMeshes.push(mesh);
    });
  };

  const refreshPathVisuals = () => {
    updatePointMeshes();
    updateConnectionLines();
    updatePlaneMeshes();
  };

  const addPlane = (name?: string) => {
    const maxHeight = planes.value.length > 0
      ? Math.max(...planes.value.map((p) => p.height))
      : -0.5;
    const newHeight = round(maxHeight + 3);
    const planeName = name?.trim() || `平面 ${planes.value.length + 1}`;

    const plane: PathPlane = {
      id: createPlaneId(),
      name: planeName,
      height: newHeight,
    };
    planes.value = [...planes.value, plane];
    selectedPlaneId.value = plane.id;
    refreshPathVisuals();
    return plane;
  };

  const removePlane = (id: string) => {
    planes.value = planes.value.filter((p) => p.id !== id);
    if (selectedPlaneId.value === id) {
      selectedPlaneId.value = null;
    }
    pathPoints.value = pathPoints.value.map((point) => {
      if (point.planeId === id) {
        return { ...point, planeId: null };
      }
      return point;
    });
    refreshPathVisuals();
  };

  const updatePlaneHeight = (id: string, height: number) => {
    const plane = planes.value.find((p) => p.id === id);
    if (!plane) return;

    const oldHeight = plane.height;
    const newHeight = round(height);
    const heightDiff = newHeight - oldHeight;

    plane.height = newHeight;
    planes.value = [...planes.value];

    pathPoints.value = pathPoints.value.map((point) => {
      if (point.planeId === id) {
        return {
          ...point,
          position: {
            ...point.position,
            y: round(point.position.y + heightDiff),
          },
        };
      }
      return point;
    });

    refreshPathVisuals();
  };

  const selectPlane = (id: string | null) => {
    selectedPlaneId.value = id;
    selectedPointId.value = null;
    selectedConnectionId.value = null;
    refreshPathVisuals();
  };

  const addPoint = (position: { x: number; y: number; z: number }, planeId?: string | null) => {
    const point: PathPoint = {
      id: createPointId(),
      position: {
        x: round(position.x),
        y: round(position.y),
        z: round(position.z),
      },
      planeId: planeId ?? null,
    };
    pathPoints.value = [...pathPoints.value, point];
    refreshPathVisuals();
    return point;
  };

  const removePoint = (id: string) => {
    connections.value = connections.value.filter(
      (c) => c.fromPointId !== id && c.toPointId !== id
    );
    pathPoints.value = pathPoints.value.filter((p) => p.id !== id);
    if (selectedPointId.value === id) {
      selectedPointId.value = null;
    }
    if (connectFromPointId.value === id) {
      connectFromPointId.value = null;
    }
    refreshPathVisuals();
  };

  const addConnection = (fromId: string, toId: string) => {
    if (fromId === toId) return null;
    const exists = connections.value.some(
      (c) =>
        (c.fromPointId === fromId && c.toPointId === toId) ||
        (c.fromPointId === toId && c.toPointId === fromId)
    );
    if (exists) return null;

    const conn: PathConnection = {
      id: createConnectionId(),
      fromPointId: fromId,
      toPointId: toId,
    };
    connections.value = [...connections.value, conn];
    refreshPathVisuals();
    return conn;
  };

  const removeConnection = (id: string) => {
    connections.value = connections.value.filter((c) => c.id !== id);
    if (selectedConnectionId.value === id) {
      selectedConnectionId.value = null;
    }
    refreshPathVisuals();
  };

  const selectPoint = (id: string | null) => {
    selectedPointId.value = id;
    selectedConnectionId.value = null;
    selectedPlaneId.value = null;
    refreshPathVisuals();
  };

  const selectConnection = (id: string | null) => {
    selectedConnectionId.value = id;
    selectedPointId.value = null;
    selectedPlaneId.value = null;
    refreshPathVisuals();
  };

  const clearAll = () => {
    pathPoints.value = [];
    connections.value = [];
    selectedPointId.value = null;
    selectedConnectionId.value = null;
    connectFromPointId.value = null;
    refreshPathVisuals();
  };

  const clearAllPlanes = () => {
    planes.value = [];
    selectedPlaneId.value = null;
    refreshPathVisuals();
  };

  const setEditMode = (mode: EditMode) => {
    editMode.value = mode;
    connectFromPointId.value = null;
    if (mode !== "view") {
      selectPoint(null);
      selectConnection(null);
    }
    refreshPathVisuals();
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

  const syncVenueVisibility = () => {
    if (venueObject) {
      venueObject.visible = venueVisible.value;
    }
  };

  const setVenueVisible = (visible: boolean) => {
    venueVisible.value = visible;
    syncVenueVisibility();
  };

  const clearVenueModel = () => {
    if (!scene || !venueObject) return;

    scene.remove(venueObject);
    disposeObject(venueObject);

    if (venueUrlIsBlob && venueUrl) {
      URL.revokeObjectURL(venueUrl);
    }

    venueObject = null;
    venueUrl = null;
    venueUrlIsBlob = false;
    venueModelName.value = null;
    venueMeshes.length = 0;
  };

  const loadVenueFromUrl = async (
    url: string,
    name: string,
    urlIsBlob = false
  ) => {
    if (!scene) {
      throw new Error("場景尚未初始化");
    }

    clearVenueModel();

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
      const minY = box.min.y;
      object.position.y = -minY;

      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.receiveShadow = true;
          venueMeshes.push(child);
        }
      });

      scene.add(object);
      venueObject = object;
      venueUrl = url;
      venueUrlIsBlob = urlIsBlob;
      venueModelName.value = name;
      syncVenueVisibility();
    } finally {
      dracoLoader.dispose();
    }
  };

  const loadDefaultVenue = async () => {
    if (!scene) return;

    isLoading.value = true;
    loadError.value = null;

    try {
      await loadVenueFromUrl(DEFAULT_VENUE_URL, DEFAULT_VENUE_NAME, false);
    } catch (error) {
      console.error("預設場地模型載入失敗:", error);
    } finally {
      isLoading.value = false;
    }
  };

  const importVenueModel = async (file: File) => {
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
      await loadVenueFromUrl(url, file.name, true);
    } catch (error) {
      URL.revokeObjectURL(url);
      loadError.value =
        error instanceof Error ? error.message : "模型載入失敗";
    } finally {
      isLoading.value = false;
    }
  };

  const removeVenueModel = () => {
    clearVenueModel();
  };

  const exportPathConfig = (): PathEditorExport => {
    return {
      version: 3,
      exportedAt: new Date().toISOString(),
      venueModel: venueModelName.value,
      pathPoints: pathPoints.value.map((p) => ({
        id: p.id,
        position: { ...p.position },
        planeId: p.planeId,
      })),
      connections: connections.value.map((c) => ({
        id: c.id,
        fromPointId: c.fromPointId,
        toPointId: c.toPointId,
      })),
      planes: planes.value.map((p) => ({
        id: p.id,
        name: p.name,
        height: p.height,
      })),
    };
  };

  const importPathConfig = (config: PathEditorExport) => {
    clearAll();
    clearAllPlanes();
    nextPointId = 1;
    nextConnectionId = 1;
    nextPlaneId = 1;

    const planeIdMap = new Map<string, string>();
    if (config.planes) {
      config.planes.forEach((plane) => {
        const newPlane: PathPlane = {
          id: createPlaneId(),
          name: plane.name,
          height: plane.height,
        };
        planeIdMap.set(plane.id, newPlane.id);
        planes.value = [...planes.value, newPlane];
      });
    }

    config.pathPoints.forEach((point) => {
      const newPlaneId = point.planeId ? planeIdMap.get(point.planeId) : null;
      const newPoint: PathPoint = {
        id: createPointId(),
        position: { ...point.position },
        planeId: newPlaneId ?? null,
      };
      pathPoints.value = [...pathPoints.value, newPoint];
    });

    const pointIdMap = new Map<string, string>();
    config.pathPoints.forEach((oldPoint, index) => {
      pointIdMap.set(oldPoint.id, pathPoints.value[index].id);
    });

    if (config.connections) {
      config.connections.forEach((conn) => {
        const fromId = pointIdMap.get(conn.fromPointId);
        const toId = pointIdMap.get(conn.toPointId);
        if (fromId && toId) {
          const newConn: PathConnection = {
            id: createConnectionId(),
            fromPointId: fromId,
            toPointId: toId,
          };
          connections.value = [...connections.value, newConn];
        }
      });
    }

    refreshPathVisuals();
  };

  const findConnectionAtPoint = (x: number, y: number): string | null => {
    if (!camera) return null;

    pointer.x = x;
    pointer.y = y;
    raycaster.setFromCamera(pointer, camera);

    const lineObjects = Array.from(connectionLines.values());
    for (const line of lineObjects) {
      const positions = (line.geometry as LineGeometry).attributes.instanceStart;
      if (!positions) continue;

      const start = new THREE.Vector3(
        positions.getX(0),
        positions.getY(0),
        positions.getZ(0)
      );
      const end = new THREE.Vector3(
        positions.getX(1),
        positions.getY(1),
        positions.getZ(1)
      );

      const lineDir = end.clone().sub(start).normalize();
      const rayOrigin = raycaster.ray.origin.clone();
      const rayDir = raycaster.ray.direction.clone();

      const w0 = rayOrigin.clone().sub(start);
      const a = rayDir.dot(rayDir);
      const b = rayDir.dot(lineDir);
      const c = lineDir.dot(lineDir);
      const d = rayDir.dot(w0);
      const e = lineDir.dot(w0);

      const denom = a * c - b * b;
      if (Math.abs(denom) < 0.0001) continue;

      const sc = (b * e - c * d) / denom;
      const tc = (a * e - b * d) / denom;

      if (tc < 0 || tc > start.distanceTo(end)) continue;

      const closestOnRay = rayOrigin.clone().add(rayDir.clone().multiplyScalar(sc));
      const closestOnLine = start.clone().add(lineDir.clone().multiplyScalar(tc));
      const distance = closestOnRay.distanceTo(closestOnLine);

      if (distance < 0.3 && sc > 0 && sc < 50) {
        return line.userData.connectionId as string;
      }
    }
    return null;
  };

  const getSelectedPlane = () => {
    if (!selectedPlaneId.value) return null;
    return planes.value.find((p) => p.id === selectedPlaneId.value) ?? null;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!container.value || !camera || !scene) return;

    const rect = container.value.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);

    const handleMeshes = Array.from(planeHandles.values());
    const handleHits = raycaster.intersectObjects(handleMeshes, false);
    if (handleHits.length > 0) {
      const hitHandle = handleHits[0].object as THREE.Mesh;
      const planeId = hitHandle.userData.planeId as string;
      const plane = planes.value.find((p) => p.id === planeId);
      if (plane) {
        dragPlaneId = planeId;
        dragStartY = event.clientY;
        dragPlaneStartHeight = plane.height;
        isDraggingPlane.value = true;
        if (orbitControls) {
          orbitControls.enabled = false;
        }
        selectPlane(planeId);
      }
      return;
    }

    if (editMode.value === "addPoint") {
      return;
    }

    const pointHits = raycaster.intersectObjects(pointMeshes, false);

    if (editMode.value === "deletePoint") {
      if (pointHits.length > 0) {
        const hitMesh = pointHits[0].object as THREE.Mesh;
        const pointId = hitMesh.userData.pointId as string;
        removePoint(pointId);
      }
      return;
    }

    if (editMode.value === "connect") {
      if (pointHits.length > 0) {
        const hitMesh = pointHits[0].object as THREE.Mesh;
        const pointId = hitMesh.userData.pointId as string;

        if (!connectFromPointId.value) {
          connectFromPointId.value = pointId;
          refreshPathVisuals();
        } else {
          if (connectFromPointId.value !== pointId) {
            addConnection(connectFromPointId.value, pointId);
          }
          connectFromPointId.value = null;
          refreshPathVisuals();
        }
      }
      return;
    }

    if (editMode.value === "deleteConnection") {
      const connId = findConnectionAtPoint(pointer.x, pointer.y);
      if (connId) {
        removeConnection(connId);
      }
      return;
    }

    if (editMode.value === "view") {
      if (pointHits.length > 0) {
        const hitMesh = pointHits[0].object as THREE.Mesh;
        const pointId = hitMesh.userData.pointId as string;
        selectPoint(pointId);
        return;
      }

      const connId = findConnectionAtPoint(pointer.x, pointer.y);
      if (connId) {
        selectConnection(connId);
        return;
      }

      const planeHits = raycaster.intersectObjects(Array.from(planeMeshes.values()), false);
      if (planeHits.length > 0) {
        const hitPlane = planeHits[0].object as THREE.Mesh;
        const planeId = hitPlane.userData.planeId as string;
        selectPlane(planeId);
        return;
      }

      selectPoint(null);
      selectConnection(null);
    }
  };

  const onDoubleClick = (event: MouseEvent) => {
    if (!container.value || !camera || !scene) return;
    if (editMode.value !== "addPoint") return;
    if (isZKeyPressed) return;

    const rect = container.value.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);

    const selectedPlane = getSelectedPlane();

    if (selectedPlane) {
      const plane = new THREE.Plane(
        new THREE.Vector3(0, 1, 0),
        -selectedPlane.height
      );
      const intersectPoint = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, intersectPoint)) {
        addPoint(
          {
            x: intersectPoint.x,
            y: selectedPlane.height,
            z: intersectPoint.z,
          },
          selectedPlane.id
        );
      }
      return;
    }

    if (venueMeshes.length > 0) {
      const hits = raycaster.intersectObjects(venueMeshes, false);
      if (hits.length > 0) {
        const hit = hits[0];
        addPoint({
          x: hit.point.x,
          y: hit.point.y,
          z: hit.point.z,
        });
        return;
      }
    }

    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const intersectPoint = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, intersectPoint)) {
      addPoint({
        x: intersectPoint.x,
        y: 0,
        z: intersectPoint.z,
      });
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!isDraggingPlane.value || !dragPlaneId) return;

    const deltaY = dragStartY - event.clientY;
    const newHeight = dragPlaneStartHeight + deltaY * 0.05;
    updatePlaneHeight(dragPlaneId, Math.max(0, newHeight));
  };

  const onPointerUp = () => {
    if (isDraggingPlane.value) {
      isDraggingPlane.value = false;
      dragPlaneId = null;
      if (orbitControls) {
        orbitControls.enabled = true;
      }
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
    camera.position.set(15, 12, 15);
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

    const grid = new THREE.GridHelper(40, 40, 0x555577, 0x333344);
    scene.add(grid);

    const axes = new THREE.AxesHelper(5);
    scene.add(axes);

    scene.add(planeGroup);
    scene.add(pathGroup);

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

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointerleave", onPointerUp);
    renderer.domElement.addEventListener("dblclick", onDoubleClick);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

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

      connectionLines.forEach((line) => {
        (line.material as LineMaterial).resolution.set(w, h);
      });
    });
    resizeObserver.observe(el);

    void loadDefaultVenue();
  };

  const dispose = () => {
    cancelAnimationFrame(animationId);
    resizeObserver?.disconnect();
    renderer?.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer?.domElement.removeEventListener("pointermove", onPointerMove);
    renderer?.domElement.removeEventListener("pointerup", onPointerUp);
    renderer?.domElement.removeEventListener("pointerleave", onPointerUp);
    renderer?.domElement.removeEventListener("dblclick", onDoubleClick);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);

    if (venueObject) {
      disposeObject(venueObject);
      if (venueUrlIsBlob && venueUrl) {
        URL.revokeObjectURL(venueUrl);
      }
    }

    pointMeshes.forEach((mesh) => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });

    connectionLines.forEach((line) => {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    });

    planeMeshes.forEach((mesh) => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });

    planeHandles.forEach((mesh) => {
      (mesh.material as THREE.Material).dispose();
    });

    pointGeometry.dispose();
    pointMaterial.dispose();
    selectedPointMaterial.dispose();
    connectFromMaterial.dispose();
    handleGeometry.dispose();
    handleMaterial.dispose();

    orbitControls?.dispose();
    renderer?.dispose();

    if (renderer?.domElement.parentElement) {
      renderer.domElement.parentElement.removeChild(renderer.domElement);
    }

    renderer = null;
    scene = null;
    camera = null;
    orbitControls = null;
    venueObject = null;
    pathPoints.value = [];
    connections.value = [];
    planes.value = [];
    selectedPointId.value = null;
    selectedConnectionId.value = null;
    selectedPlaneId.value = null;
    venueVisible.value = true;
  };

  return {
    isLoading,
    loadError,
    venueModelName,
    venueVisible,
    pathPoints,
    connections,
    planes,
    selectedPointId,
    selectedConnectionId,
    selectedPlaneId,
    connectFromPointId,
    editMode,
    isDraggingPlane,
    init,
    dispose,
    importVenueModel,
    removeVenueModel,
    setVenueVisible,
    addPoint,
    removePoint,
    addConnection,
    removeConnection,
    addPlane,
    removePlane,
    updatePlaneHeight,
    selectPoint,
    selectConnection,
    selectPlane,
    clearAll,
    clearAllPlanes,
    setEditMode,
    exportPathConfig,
    importPathConfig,
  };
}

export function isPathEditorExport(value: unknown): value is PathEditorExport {
  if (!value || typeof value !== "object") return false;
  const data = value as PathEditorExport;
  if ((data.version !== 1 && data.version !== 2 && data.version !== 3) || typeof data.exportedAt !== "string") return false;
  if (!Array.isArray(data.pathPoints)) return false;

  const pointsValid = data.pathPoints.every((point) => {
    if (!point || typeof point !== "object") return false;
    if (typeof point.id !== "string") return false;
    const { position } = point;
    return (
      position &&
      typeof position.x === "number" &&
      typeof position.y === "number" &&
      typeof position.z === "number"
    );
  });

  if (!pointsValid) return false;

  if (data.connections) {
    const connectionsValid = data.connections.every((conn) => {
      return (
        conn &&
        typeof conn.id === "string" &&
        typeof conn.fromPointId === "string" &&
        typeof conn.toPointId === "string"
      );
    });
    if (!connectionsValid) return false;
  }

  if (data.planes) {
    const planesValid = data.planes.every((plane) => {
      return (
        plane &&
        typeof plane.id === "string" &&
        typeof plane.name === "string" &&
        typeof plane.height === "number"
      );
    });
    if (!planesValid) return false;
  }

  return true;
}
