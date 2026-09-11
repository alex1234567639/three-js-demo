<script setup lang="ts">
import type { CampusBuilding } from "@/config/campusBuildings";
import { CAMPUS_BUILDINGS } from "@/config/campusBuildings";
import { useCesiumCampusMap } from "@/composables/useCesiumCampusMap";
import { useIndoorFirstPerson } from "@/composables/useIndoorFirstPerson";

type ViewMode = "map" | "indoor";

const cesiumRef = ref<HTMLElement | null>(null);
const indoorRef = ref<HTMLElement | null>(null);
const mode = ref<ViewMode>("map");
const activeBuilding = ref<CampusBuilding | null>(null);
const isEntering = ref(false);
const isLeaving = ref(false);
const enterError = ref<string | null>(null);
const transitionOpacity = ref(0);
const transitionLabel = ref("");

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

const fadeTo = async (opacity: number, label = "") => {
  transitionLabel.value = label;
  transitionOpacity.value = opacity;
  await sleep(420);
};

const {
  isLoading: indoorLoading,
  loadError: indoorLoadError,
  prepare: prepareIndoorScene,
  resume: resumeIndoorScene,
  exit: exitIndoorScene,
  dispose: disposeIndoor,
} = useIndoorFirstPerson(indoorRef);

let enterIndoor: (building: CampusBuilding) => Promise<void> = async () => {};

const cesiumMap = useCesiumCampusMap(cesiumRef, {
  onBuildingSelect: (building) => {
    void enterIndoor(building);
  },
});

enterIndoor = async (building: CampusBuilding) => {
  if (isEntering.value || isLeaving.value || mode.value === "indoor") return;

  isEntering.value = true;
  enterError.value = null;
  activeBuilding.value = building;

  try {
    // 解析 GLB + 建 mesh／上傳 GPU 都在這個階段完成
    transitionLabel.value = "載入室內模型中…";
    await nextTick();
    await prepareIndoorScene(building.interiorModelUrl, building.name);

    transitionLabel.value = "飛往建物…";
    await cesiumMap.flyIntoBuilding(building);

    // 僅形式上的轉場提示（約 1 秒）
    await fadeTo(1, "建立室內場景中…");
    await sleep(1000);

    resumeIndoorScene();
    mode.value = "indoor";
    cesiumMap.setPaused(true);
    await nextTick();
    await fadeTo(0);
  } catch (error) {
    console.error(error);
    enterError.value =
      error instanceof Error ? error.message : "進入室內失敗";
    exitIndoorScene();
    mode.value = "map";
    transitionOpacity.value = 0;
    cesiumMap.setPaused(false);
  } finally {
    isEntering.value = false;
    transitionLabel.value = "";
  }
};

const returnToMap = async () => {
  if (isEntering.value || isLeaving.value || mode.value !== "indoor") return;

  isLeaving.value = true;
  const building = activeBuilding.value;

  try {
    await fadeTo(1, "離開室內…");
    exitIndoorScene();
    mode.value = "map";
    await nextTick();
    cesiumMap.setPaused(false);

    // 顯示地圖後立刻對準建物，避免沿用「飛入內部」後的偏掉相機
    if (building) {
      await cesiumMap.setBuildingFocusedView(building);
    }

    await fadeTo(0);

    if (building) {
      await cesiumMap.focusBuilding(building, 0.85);
    } else {
      cesiumMap.flyToCampus();
    }
  } finally {
    isLeaving.value = false;
    enterError.value = null;
    transitionLabel.value = "";
  }
};

const enterFromList = (building: CampusBuilding) => {
  cesiumMap.selectedBuildingId.value = building.id;
  void enterIndoor(building);
};

onMounted(() => {
  cesiumMap.init();
});

onBeforeUnmount(() => {
  disposeIndoor();
  cesiumMap.dispose();
});
</script>

<template>
  <div class="cesium-indoor-page">
    <div
      ref="cesiumRef"
      class="layer cesium-layer"
      :class="{ hidden: mode !== 'map' }"
    />
    <div
      ref="indoorRef"
      class="layer indoor-layer"
      :class="{ hidden: mode !== 'indoor' }"
    />

    <aside v-if="mode === 'map' && !isEntering" class="panel">
      <p class="eyebrow">Demo</p>
      <h1>Cesium → 室內</h1>
      <p class="lead">
        點擊建物後會先載入並建立室內模型，再飛入建築進入第一人稱導覽。
      </p>

      <ul class="building-list">
        <li v-for="building in CAMPUS_BUILDINGS" :key="building.id">
          <button
            type="button"
            class="building-btn"
            :style="{ '--accent': building.color }"
            :disabled="isEntering || isLeaving"
            @click="enterFromList(building)"
          >
            <span class="name">{{ building.name }}</span>
            <span class="desc">{{ building.description }}</span>
          </button>
        </li>
      </ul>

      <p v-if="enterError" class="error">{{ enterError }}</p>
      <p class="hint">也可直接在 3D 地圖上點建物盒。</p>
    </aside>

    <div v-if="mode === 'indoor' && !isEntering" class="indoor-hud">
      <button
        type="button"
        class="back-btn"
        :disabled="isLeaving"
        @click="returnToMap"
      >
        ← 返回地圖
      </button>
      <div class="indoor-meta">
        <strong>{{ activeBuilding?.name ?? "室內" }}</strong>
        <span>WASD 移動 · 滑鼠拖曳環視</span>
      </div>
      <p v-if="indoorLoading" class="status">載入室內模型中…</p>
      <p v-else-if="indoorLoadError" class="error">
        {{ indoorLoadError }}
      </p>
    </div>

    <div
      v-if="isEntering && transitionOpacity === 0"
      class="fly-status"
    >
      {{ transitionLabel || "飛往建物…" }}
    </div>

    <div
      class="transition-mask"
      :class="{ visible: transitionOpacity > 0 }"
      :style="{ opacity: transitionOpacity }"
    >
      <span v-if="transitionLabel">{{ transitionLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.cesium-indoor-page {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0b1220;
  color: #e8eef8;
  font-family: "Segoe UI", "Noto Sans TC", sans-serif;
}

.layer {
  position: absolute;
  inset: 0;
}

.layer.hidden {
  visibility: hidden;
  pointer-events: none;
}

.cesium-layer :deep(.cesium-viewer-bottom),
.cesium-layer :deep(.cesium-viewer-toolbar),
.cesium-layer :deep(.cesium-credit-logoContainer),
.cesium-layer :deep(.cesium-widget-credits) {
  display: none !important;
}

.panel {
  position: absolute;
  top: 20px;
  left: 20px;
  z-index: 5;
  width: min(360px, calc(100vw - 40px));
  padding: 20px 20px 16px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: linear-gradient(
    165deg,
    rgba(15, 23, 42, 0.92),
    rgba(15, 23, 42, 0.78)
  );
  backdrop-filter: blur(10px);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}

.eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #94a3b8;
}

.panel h1 {
  margin: 0 0 10px;
  font-size: 28px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.lead {
  margin: 0 0 16px;
  font-size: 14px;
  line-height: 1.55;
  color: #cbd5e1;
}

.building-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.building-btn {
  width: 100%;
  text-align: left;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-left: 4px solid var(--accent, #3b82f6);
  background: rgba(30, 41, 59, 0.72);
  color: inherit;
  padding: 12px 12px 11px;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.building-btn:hover:not(:disabled) {
  background: rgba(51, 65, 85, 0.9);
  border-color: rgba(226, 232, 240, 0.35);
}

.building-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.building-btn .name {
  display: block;
  font-size: 15px;
  font-weight: 650;
  margin-bottom: 4px;
}

.building-btn .desc {
  display: block;
  font-size: 12px;
  line-height: 1.45;
  color: #94a3b8;
}

.hint {
  margin: 14px 0 0;
  font-size: 12px;
  color: #94a3b8;
}

.indoor-hud {
  position: absolute;
  top: 16px;
  left: 16px;
  right: 16px;
  z-index: 6;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  pointer-events: none;
}

.back-btn,
.indoor-meta,
.status,
.error {
  pointer-events: auto;
}

.back-btn {
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.88);
  color: #f8fafc;
  padding: 10px 14px;
  font-size: 14px;
  cursor: pointer;
}

.back-btn:hover:not(:disabled) {
  background: rgba(30, 41, 59, 0.95);
}

.back-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.indoor-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.28);
}

.indoor-meta strong {
  font-size: 15px;
}

.indoor-meta span,
.status {
  font-size: 12px;
  color: #cbd5e1;
}

.error {
  margin: 10px 0 0;
  color: #fca5a5;
  font-size: 13px;
}

.transition-mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  background: #020617;
  color: #e2e8f0;
  font-size: 18px;
  letter-spacing: 0.04em;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.4s ease;
}

.transition-mask.visible {
  pointer-events: auto;
}

.fly-status {
  position: absolute;
  left: 50%;
  bottom: 36px;
  z-index: 8;
  transform: translateX(-50%);
  padding: 10px 16px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.82);
  font-size: 14px;
  letter-spacing: 0.04em;
  pointer-events: none;
}
</style>
