<script setup lang="ts">
import { useChessViewer } from "../composables/useChessViewer";

const props = withDefaults(
  defineProps<{
    modelUrl?: string;
  }>(),
  {
    modelUrl: "/models/Chess.glb",
  }
);

const containerRef = ref<HTMLElement | null>(null);
const { isLoading, loadError, selectedPiece, statusText, resetGame, init, dispose } =
  useChessViewer(containerRef, {
    modelUrl: props.modelUrl,
  });

onMounted(() => {
  init();
});

onBeforeUnmount(() => {
  dispose();
});
</script>

<template>
  <div class="chess-viewer">
    <div ref="containerRef" class="chess-viewer__canvas" />

    <div v-if="isLoading" class="chess-viewer__overlay">
      <div class="chess-viewer__spinner" />
      <p>載入棋局中…</p>
    </div>

    <div v-if="loadError" class="chess-viewer__error">{{ loadError }}</div>

    <div class="chess-viewer__hud">
      <div class="chess-viewer__title">西洋棋</div>
      <div v-if="selectedPiece" class="chess-viewer__selected">
        選取：{{ selectedPiece }}
      </div>
      <div class="chess-viewer__status">{{ statusText }}</div>
      <button
        type="button"
        class="chess-viewer__reset-btn"
        :disabled="isLoading || !!loadError"
        @click="resetGame"
      >
        重新開始
      </button>
    </div>

    <div class="chess-viewer__hint">
      拖曳棋子移動 · 可將被吃棋子移至棋盤外 · 空白處拖曳環視 360° · 滾輪縮放
    </div>
  </div>
</template>

<style scoped>
.chess-viewer {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #000;
}

.chess-viewer__canvas {
  width: 100%;
  height: 100%;
}

.chess-viewer__canvas :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
}

.chess-viewer__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: rgba(0, 0, 0, 0.85);
  color: #fff;
  font-size: 14px;
  z-index: 10;
}

.chess-viewer__spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.chess-viewer__error {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 16px;
  background: rgba(220, 53, 69, 0.9);
  color: #fff;
  border-radius: 6px;
  font-size: 13px;
  z-index: 20;
}

.chess-viewer__hud {
  position: absolute;
  top: 20px;
  left: 20px;
  z-index: 5;
  padding: 14px 18px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  color: #fff;
}

.chess-viewer__title {
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.06em;
}

.chess-viewer__selected {
  margin-top: 8px;
  font-size: 13px;
  color: #c9a96e;
}

.chess-viewer__status {
  margin-top: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
}

.chess-viewer__reset-btn {
  margin-top: 12px;
  width: 100%;
  padding: 8px 12px;
  border: 1px solid rgba(201, 169, 110, 0.45);
  border-radius: 8px;
  background: rgba(201, 169, 110, 0.12);
  color: #e8d2a6;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.chess-viewer__reset-btn:hover:not(:disabled) {
  background: rgba(201, 169, 110, 0.22);
  border-color: rgba(201, 169, 110, 0.7);
}

.chess-viewer__reset-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.chess-viewer__hint {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 20px;
  border-radius: 24px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  pointer-events: none;
  white-space: nowrap;
  z-index: 5;
}
</style>
