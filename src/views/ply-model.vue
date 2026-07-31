<script setup lang="ts">
import { usePlyViewer } from "@/composables/usePlyViewer";

const MODEL_URL = "/models/nmh_360/z1_metric.ply";

const containerRef = ref<HTMLElement | null>(null);
const { isLoading, loadError, pointCount, init, dispose } = usePlyViewer(
  containerRef,
  {
    modelUrl: MODEL_URL,
    pointSize: 0.025,
  }
);

onMounted(() => {
  init();
});

onBeforeUnmount(() => {
  dispose();
});
</script>

<template>
  <div class="ply-page">
    <div ref="containerRef" class="ply-page__canvas" />

    <div v-if="isLoading" class="ply-page__overlay">
      <div class="ply-page__spinner" />
      <p>載入 z1_metric.ply 中…</p>
      <p class="ply-page__hint">檔案較大，首次載入可能需要一些時間</p>
    </div>

    <div
      v-else-if="loadError"
      class="ply-page__overlay ply-page__overlay--error"
    >
      <p>載入失敗</p>
      <p class="ply-page__hint">{{ loadError }}</p>
    </div>

    <div v-else class="ply-page__hud">
      <div class="ply-page__badge">
        <strong>NMH z1 PLY</strong>
        <span>{{ pointCount.toLocaleString() }} points</span>
      </div>
      <p class="ply-page__controls">左鍵旋轉 · 右鍵平移 · 滾輪縮放</p>
    </div>
  </div>
</template>

<style scoped>
.ply-page {
  position: relative;
  width: 100%;
  height: 100%;
  background: #0e1218;
  color: #fff;
}

.ply-page__canvas {
  width: 100%;
  height: 100%;
}

.ply-page__overlay {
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

.ply-page__overlay--error {
  color: #ffb4b4;
}

.ply-page__spinner {
  width: 36px;
  height: 36px;
  border: 3px solid rgba(255, 255, 255, 0.18);
  border-top-color: #6eb6fa;
  border-radius: 50%;
  animation: ply-spin 0.8s linear infinite;
}

.ply-page__hint {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
}

.ply-page__hud {
  position: absolute;
  left: 16px;
  bottom: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
  z-index: 5;
}

.ply-page__badge {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(8px);
}

.ply-page__badge strong {
  font-size: 14px;
}

.ply-page__badge span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
}

.ply-page__controls {
  margin: 0;
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.4);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}

@keyframes ply-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
