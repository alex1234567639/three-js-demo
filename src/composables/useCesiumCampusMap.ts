import {
  Cartesian2,
  Cartesian3,
  Color,
  Entity,
  HeadingPitchRange,
  HeightReference,
  HorizontalOrigin,
  LabelStyle,
  Math as CesiumMath,
  OpenStreetMapImageryProvider,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  VerticalOrigin,
  Viewer,
  defined,
} from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import {
  CAMPUS_BUILDINGS,
  type CampusBuilding,
} from "@/config/campusBuildings";

export function useCesiumCampusMap(
  container: Ref<HTMLElement | null>,
  options: {
    onBuildingSelect: (building: CampusBuilding) => void;
  }
) {
  const isReady = ref(false);
  const selectedBuildingId = ref<string | null>(null);
  const hoverBuildingId = ref<string | null>(null);

  let viewer: Viewer | null = null;
  let handler: ScreenSpaceEventHandler | null = null;
  const buildingByEntityId = new Map<string, CampusBuilding>();

  const findBuildingFromPick = (picked: unknown): CampusBuilding | null => {
    if (!defined(picked) || typeof picked !== "object") return null;
    const entity = (picked as { id?: Entity }).id;
    if (!entity?.id) return null;
    return buildingByEntityId.get(String(entity.id)) ?? null;
  };

  const addBuildings = () => {
    if (!viewer) return;

    CAMPUS_BUILDINGS.forEach((building) => {
      const position = Cartesian3.fromDegrees(
        building.longitude,
        building.latitude,
        building.height + building.dimensions.height / 2
      );

      const entity = viewer!.entities.add({
        id: `building-${building.id}`,
        name: building.name,
        position,
        box: {
          dimensions: new Cartesian3(
            building.dimensions.width,
            building.dimensions.depth,
            building.dimensions.height
          ),
          material: Color.fromCssColorString(building.color).withAlpha(0.88),
          outline: true,
          outlineColor: Color.WHITE.withAlpha(0.9),
          heightReference: HeightReference.NONE,
        },
        label: {
          text: building.name,
          font: "16px sans-serif",
          fillColor: Color.WHITE,
          outlineColor: Color.BLACK,
          outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: VerticalOrigin.BOTTOM,
          horizontalOrigin: HorizontalOrigin.CENTER,
          pixelOffset: new Cartesian2(0, -12),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          showBackground: true,
          backgroundColor: Color.fromCssColorString("#0f172a").withAlpha(0.72),
          backgroundPadding: new Cartesian2(8, 5),
          heightReference: HeightReference.NONE,
          eyeOffset: new Cartesian3(0, building.dimensions.height * 0.55, 0),
        },
      });

      buildingByEntityId.set(String(entity.id), building);
    });
  };

  const flyToCampus = () => {
    if (!viewer || !CAMPUS_BUILDINGS.length) return;
    // 初始／回總覽都以數位展間為地圖中心
    setBuildingFocusedView(CAMPUS_BUILDINGS[0]);
  };

  const flyToAsync = (options: {
    destination: Cartesian3;
    orientation?: {
      heading: number;
      pitch: number;
      roll: number;
    };
    duration?: number;
  }) =>
    new Promise<void>((resolve) => {
      if (!viewer) {
        resolve();
        return;
      }

      viewer.camera.flyTo({
        ...options,
        complete: () => resolve(),
        cancel: () => resolve(),
      });
    });

  const getBuildingEntity = (buildingId: string) => {
    if (!viewer) return null;
    return viewer.entities.getById(`building-${buildingId}`) ?? null;
  };

  const buildingFocusOffset = (building: CampusBuilding) => {
    const range =
      Math.max(building.dimensions.width, building.dimensions.depth) * 5.2;
    return new HeadingPitchRange(
      CesiumMath.toRadians(8),
      CesiumMath.toRadians(-35),
      Math.max(range, 180)
    );
  };

  /** 立刻把視角對準建物中心（不動畫，避免退出時中心跑掉） */
  const setBuildingFocusedView = async (building: CampusBuilding) => {
    if (!viewer) return;
    const entity = getBuildingEntity(building.id);
    if (!entity) return;
    await viewer.zoomTo(entity, buildingFocusOffset(building));
  };

  /** 動畫飛到以建物為中心的外觀視角 */
  const focusBuilding = async (building: CampusBuilding, duration = 1.35) => {
    if (!viewer) return;
    const entity = getBuildingEntity(building.id);
    if (!entity) return;

    await viewer.flyTo(entity, {
      duration,
      offset: buildingFocusOffset(building),
    });
  };

  const flyToBuilding = (building: CampusBuilding) => {
    void focusBuilding(building, 1.1);
  };

  /** 攝影機直接飛入建物內部（約 2 秒）；會先確保外觀起點再飛 */
  const flyIntoBuilding = async (building: CampusBuilding) => {
    if (!viewer) return;

    // 先對準外觀，避免第一次從地球預設視角「瞬移」或飛行動畫被吃掉
    await setBuildingFocusedView(building);
    viewer.resize();
    viewer.scene.requestRender();

    const eyeHeight = 2.2;

    await flyToAsync({
      destination: Cartesian3.fromDegrees(
        building.longitude,
        building.latitude,
        eyeHeight
      ),
      orientation: {
        heading: CesiumMath.toRadians(0),
        pitch: CesiumMath.toRadians(-6),
        roll: 0,
      },
      duration: 2,
    });
  };

  /** 從目前視角回到以建物為中心的外觀 */
  const flyOutOfBuilding = async (building: CampusBuilding) => {
    await focusBuilding(building, 1.4);
  };

  const setPaused = (paused: boolean) => {
    if (!viewer) return;
    viewer.useDefaultRenderLoop = !paused;
    if (!paused) {
      viewer.resize();
      viewer.scene.requestRender();
    }
  };

  const init = () => {
    if (!container.value || viewer) return;

    viewer = new Viewer(container.value, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      baseLayer: false,
      requestRenderMode: false,
    });

    viewer.imageryLayers.removeAll();
    viewer.imageryLayers.addImageryProvider(
      new OpenStreetMapImageryProvider({
        url: "https://tile.openstreetmap.org/",
      })
    );

    viewer.scene.globe.depthTestAgainstTerrain = false;
    viewer.scene.fog.enabled = false;

    addBuildings();
    if (CAMPUS_BUILDINGS.length) {
      selectedBuildingId.value = CAMPUS_BUILDINGS[0].id;
    }
    flyToCampus();

    handler = new ScreenSpaceEventHandler(viewer.scene.canvas);

    handler.setInputAction((movement: { endPosition: Cartesian2 }) => {
      if (!viewer) return;
      const picked = viewer.scene.pick(movement.endPosition);
      const building = findBuildingFromPick(picked);
      hoverBuildingId.value = building?.id ?? null;
      viewer.canvas.style.cursor = building ? "pointer" : "default";
    }, ScreenSpaceEventType.MOUSE_MOVE);

    handler.setInputAction((movement: { position: Cartesian2 }) => {
      if (!viewer) return;
      const picked = viewer.scene.pick(movement.position);
      const building = findBuildingFromPick(picked);
      if (!building) return;

      selectedBuildingId.value = building.id;
      options.onBuildingSelect(building);
    }, ScreenSpaceEventType.LEFT_CLICK);

    isReady.value = true;
  };

  const dispose = () => {
    handler?.destroy();
    handler = null;
    buildingByEntityId.clear();

    if (viewer && !viewer.isDestroyed()) {
      viewer.destroy();
    }
    viewer = null;
    isReady.value = false;
  };

  return {
    isReady,
    selectedBuildingId,
    hoverBuildingId,
    init,
    dispose,
    setPaused,
    flyToCampus,
    flyToBuilding,
    flyIntoBuilding,
    flyOutOfBuilding,
    setBuildingFocusedView,
    focusBuilding,
  };
}
