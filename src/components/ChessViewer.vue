<script setup lang="ts">
import { useChessViewer } from "../composables/useChessViewer";
import type { AiDifficulty } from "@/utils/chessAi";
import type { Color } from "@/utils/chessEngine";

const props = withDefaults(
  defineProps<{
    modelUrl?: string;
  }>(),
  {
    modelUrl: "/models/Chess.glb",
  }
);

const containerRef = ref<HTMLElement | null>(null);
const {
  isLoading,
  loadError,
  selectedPiece,
  statusText,
  currentTurn,
  isGameOver,
  isAiThinking,
  gameMode,
  playerColor,
  aiDifficulty,
  pendingPromotion,
  promotionOptions,
  selectPromotion,
  cancelPromotion,
  resetGame,
  init,
  dispose,
} = useChessViewer(containerRef, {
  modelUrl: props.modelUrl,
});

const onGameModeChange = (mode: "pvp" | "ai") => {
  gameMode.value = mode;
  resetGame();
};

const onPlayerColorChange = (color: Color) => {
  playerColor.value = color;
  resetGame();
};

const onDifficultyChange = (event: Event) => {
  aiDifficulty.value = Number(
    (event.target as HTMLSelectElement).value
  ) as AiDifficulty;
  resetGame();
};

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

      <div class="chess-viewer__mode">
        <button
          type="button"
          class="chess-viewer__mode-btn"
          :class="{ 'chess-viewer__mode-btn--active': gameMode === 'pvp' }"
          :disabled="isLoading || !!loadError || isAiThinking"
          @click="onGameModeChange('pvp')"
        >
          雙人對弈
        </button>
        <button
          type="button"
          class="chess-viewer__mode-btn"
          :class="{ 'chess-viewer__mode-btn--active': gameMode === 'ai' }"
          :disabled="isLoading || !!loadError || isAiThinking"
          @click="onGameModeChange('ai')"
        >
          人機對弈
        </button>
      </div>

      <div v-if="gameMode === 'ai'" class="chess-viewer__ai-settings">
        <label class="chess-viewer__field">
          <span>執棋</span>
          <select
            :value="playerColor"
            :disabled="isLoading || !!loadError || isAiThinking"
            @change="onPlayerColorChange(($event.target as HTMLSelectElement).value as Color)"
          >
            <option value="w">白方（先手）</option>
            <option value="b">黑方（後手）</option>
          </select>
        </label>
        <label class="chess-viewer__field">
          <span>難度</span>
          <select
            :value="aiDifficulty"
            :disabled="isLoading || !!loadError || isAiThinking"
            @change="onDifficultyChange"
          >
            <option :value="1">簡單</option>
            <option :value="2">普通</option>
            <option :value="3">困難</option>
          </select>
        </label>
      </div>

      <div class="chess-viewer__turn">
        目前回合：{{ currentTurn === "w" ? "白方" : "黑方" }}
        <span v-if="isAiThinking" class="chess-viewer__thinking">（AI 思考中）</span>
      </div>
      <div v-if="selectedPiece" class="chess-viewer__selected">
        選取：{{ selectedPiece }}
      </div>
      <div class="chess-viewer__status">{{ statusText }}</div>
      <div v-if="isGameOver" class="chess-viewer__game-over">對局結束</div>
      <button
        type="button"
        class="chess-viewer__reset-btn"
        :disabled="isLoading || !!loadError || isAiThinking"
        @click="resetGame"
      >
        重新開始
      </button>
    </div>

    <div v-if="pendingPromotion" class="chess-viewer__promotion">
      <div class="chess-viewer__promotion-title">兵升變</div>
      <p class="chess-viewer__promotion-desc">請選擇要升變的棋子</p>
      <div class="chess-viewer__promotion-options">
        <button
          v-for="option in promotionOptions"
          :key="option.type"
          type="button"
          class="chess-viewer__promotion-btn"
          @click="selectPromotion(option.type)"
        >
          {{ option.label }}
        </button>
      </div>
      <button
        type="button"
        class="chess-viewer__promotion-cancel"
        @click="cancelPromotion"
      >
        取消
      </button>
    </div>

    <div class="chess-viewer__hint">
      拖曳己方棋子走棋 · 綠色圓點為可走格、橘色為可吃子 · 空白處拖曳環視 360°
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

.chess-viewer__mode {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.chess-viewer__mode-btn {
  flex: 1;
  padding: 7px 8px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.75);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.chess-viewer__mode-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.chess-viewer__mode-btn--active {
  border-color: rgba(201, 169, 110, 0.55);
  background: rgba(201, 169, 110, 0.18);
  color: #e8d2a6;
}

.chess-viewer__mode-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.chess-viewer__ai-settings {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.chess-viewer__field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.75);
}

.chess-viewer__field select {
  flex: 1;
  padding: 6px 8px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.35);
  color: #fff;
  font-size: 12px;
}

.chess-viewer__turn {
  margin-top: 10px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.85);
}

.chess-viewer__thinking {
  color: #88bbff;
}

.chess-viewer__selected {
  margin-top: 6px;
  font-size: 13px;
  color: #c9a96e;
}

.chess-viewer__status {
  margin-top: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
}

.chess-viewer__game-over {
  margin-top: 8px;
  font-size: 12px;
  font-weight: 500;
  color: #ff9f7a;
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

.chess-viewer__promotion {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  min-width: 220px;
  padding: 20px 24px;
  border: 1px solid rgba(201, 169, 110, 0.5);
  border-radius: 14px;
  background: rgba(10, 10, 20, 0.92);
  backdrop-filter: blur(12px);
  color: #fff;
  transform: translate(-50%, -50%);
}

.chess-viewer__promotion-title {
  font-size: 16px;
  font-weight: 500;
  color: #e8d2a6;
}

.chess-viewer__promotion-desc {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
}

.chess-viewer__promotion-options {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  width: 100%;
}

.chess-viewer__promotion-btn {
  padding: 10px 12px;
  border: 1px solid rgba(201, 169, 110, 0.45);
  border-radius: 8px;
  background: rgba(201, 169, 110, 0.15);
  color: #e8d2a6;
  font-size: 14px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.chess-viewer__promotion-btn:hover {
  background: rgba(201, 169, 110, 0.28);
  border-color: rgba(201, 169, 110, 0.75);
}

.chess-viewer__promotion-cancel {
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  font-size: 12px;
  cursor: pointer;
}

.chess-viewer__promotion-cancel:hover {
  color: #fff;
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
