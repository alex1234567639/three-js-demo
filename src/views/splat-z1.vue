<script setup lang="ts">
import { useSplatViewer } from "@/composables/useSplatViewer";

const MODEL_URL = "/models/nmh_360/z1_metric.splat";
const FLOOR_URL = "/models/nmh_360/nav/nav_floor.glb";

const containerRef = ref<HTMLElement | null>(null);
const {
  isLoading,
  loadError,
  splatCount,
  loadProgress,
  floorMeshCount,
  init,
  dispose,
} = useSplatViewer(containerRef, {
  modelUrl: MODEL_URL,
  flipX: false,
  floorUrl: FLOOR_URL,
  showNavMeshes: true,
  enableWalk: false,
  enableRightClickMove: true,
});

onMounted(() => {
  init();
});

onBeforeUnmount(() => {
  dispose();
});
</script>

<template>
  <div class="splat-page">
    <div ref="containerRef" class="splat-page__canvas" />

    <div v-if="isLoading" class="splat-page__overlay">
      <div class="splat-page__spinner" />
      <p>載入 z1_metric.splat + nav_floor…</p>
      <p class="splat-page__hint">
        Three.js + Spark ·
        {{ loadProgress > 0 ? `${Math.round(loadProgress * 100)}%` : "準備中" }}
      </p>
    </div>

    <div
      v-else-if="loadError"
      class="splat-page__overlay splat-page__overlay--error"
    >
      <p>載入失敗</p>
      <p class="splat-page__hint">{{ loadError }}</p>
    </div>

    <div v-else class="splat-page__hud">
      <div class="splat-page__badge">
        <strong>NMH z1 · Spark</strong>
        <span>{{ splatCount.toLocaleString() }} splats</span>
        <span class="splat-page__legend">
          <i class="splat-page__swatch" />
          nav_floor · {{ floorMeshCount }} mesh（半透明綠）
        </span>
      </div>
      <p class="splat-page__controls">
        左鍵旋轉 · 滾輪縮放 · 右鍵點地板移動視角
      </p>
    </div>
  </div>
</template>

<style scoped>
.splat-page {
  position: relative;
  width: 100%;
  height: 100%;
  background: #0e1218;
  color: #fff;
}

.splat-page__canvas {
  width: 100%;
  height: 100%;
}

.splat-page__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: rgba(8, 12, 18, 0.72);
  backdrop-filter: blur(6px);
  z-index: 10;
}

.splat-page__overlay--error {
  color: #ffb4b4;
}

.splat-page__spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255, 255, 255, 0.18);
  border-top-color: #6eb6fa;
  border-radius: 50%;
  animation: splat-spin 0.8s linear infinite;
}

.splat-page__hint {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
}

.splat-page__hud {
  position: absolute;
  left: 16px;
  bottom: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
  z-index: 5;
}

.splat-page__badge {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(8px);
}

.splat-page__badge strong {
  font-size: 14px;
}

.splat-page__badge span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
}

.splat-page__legend {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.splat-page__swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: rgba(129, 199, 132, 0.85);
}

.splat-page__controls {
  margin: 0;
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.4);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}

@keyframes splat-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
