<script setup lang="ts">
import { useBuildingViewer } from "@/composables/useBuildingViewer";
import { CAR_PARTS, type CarPartInfo } from "@/config/carPartInfo";

const props = withDefaults(
  defineProps<{
    modelUrl?: string;
    autoRotate?: boolean;
    parts?: CarPartInfo[];
    autoGenerateParts?: boolean;
    showFallbackModel?: boolean;
  }>(),
  {
    autoRotate: false,
    autoGenerateParts: false,
    showFallbackModel: true,
  }
);

const containerRef = ref<HTMLElement | null>(null);
const {
  isLoading,
  loadError,
  parts: partList,
  selectedPart,
  clearSelection,
  selectPart,
  explodeAmount,
  setExplodeAmount,
  isExploded,
  toggleExplode,
  init,
  dispose,
} = useBuildingViewer(containerRef, {
  modelUrl: props.modelUrl,
  autoRotate: props.autoRotate,
  parts: props.autoGenerateParts ? undefined : (props.parts ?? CAR_PARTS),
  autoGenerateParts: props.autoGenerateParts,
  showFallbackModel: props.showFallbackModel,
});

onMounted(() => {
  init();
});

onBeforeUnmount(() => {
  dispose();
});

const tooltipStyle = computed(() => {
  if (!selectedPart.value) return {};
  const offset = 24;
  return {
    left: `${selectedPart.value.screenX + offset}px`,
    top: `${selectedPart.value.screenY - offset}px`,
  };
});

const onSelectFromList = (partId: string) => {
  const part = partList.value.find((item) => item.id === partId);
  if (part) selectPart(part);
};
</script>

<template>
  <div class="building-viewer">
    <aside class="building-viewer__sidebar">
      <div class="building-viewer__sidebar-header">
        <h2>零件列表</h2>
        <p>點選項目檢視說明</p>
      </div>
      <ul v-if="partList.length" class="building-viewer__part-list scroll">
        <li
          v-for="part in partList"
          :key="part.id"
          class="building-viewer__part-item"
          :class="{
            'building-viewer__part-item--active':
              selectedPart?.part.id === part.id,
          }"
        >
          <button type="button" @click="onSelectFromList(part.id)">
            {{ part.title }}
          </button>
        </li>
      </ul>
      <p v-else class="building-viewer__part-empty">尚無可互動零件</p>
      <div class="building-viewer__sidebar-footer">
        <div class="building-viewer__explode-control">
          <div class="building-viewer__explode-label">
            <span>爆裂程度</span>
            <span class="building-viewer__explode-value">{{ explodeAmount }}</span>
          </div>
          <input
            class="building-viewer__explode-slider"
            type="range"
            min="0"
            max="100"
            step="1"
            :value="explodeAmount"
            @input="setExplodeAmount(Number(($event.target as HTMLInputElement).value))"
          />
        </div>
        <button
          type="button"
          class="building-viewer__explode-btn"
          :class="{ 'building-viewer__explode-btn--active': isExploded }"
          @click="toggleExplode"
        >
          {{ isExploded ? "收合零件" : "爆裂展示" }}
        </button>
      </div>
    </aside>

    <div class="building-viewer__main">
      <div ref="containerRef" class="building-viewer__canvas" />

      <div v-if="isLoading" class="building-viewer__overlay">
        <div class="building-viewer__spinner" />
        <p>載入模型中…</p>
      </div>

      <div v-if="loadError" class="building-viewer__error">
        {{ loadError }}
      </div>

      <div
        v-if="selectedPart"
        class="building-viewer__tooltip"
        :style="tooltipStyle"
      >
        <button
          class="building-viewer__tooltip-close"
          type="button"
          aria-label="關閉"
          @click="clearSelection"
        >
          ×
        </button>
        <h3>{{ selectedPart.part.title }}</h3>
        <p>{{ selectedPart.part.description }}</p>
      </div>

      <div class="building-viewer__hint">
        <span>點擊零件查看說明</span>
        <span class="building-viewer__hint-divider">|</span>
        <span>拖曳環視 360°</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.building-viewer {
  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #000;
}

.building-viewer__sidebar {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  width: 240px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(10, 10, 20, 0.95);
  z-index: 15;
}

.building-viewer__sidebar-header {
  flex-shrink: 0;
  padding: 20px 16px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.building-viewer__sidebar-header h2 {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 500;
  color: #fff;
  letter-spacing: 0.04em;
}

.building-viewer__sidebar-header p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.building-viewer__part-list {
  flex: 1;
  margin: 0;
  padding: 8px;
  list-style: none;
  overflow-y: auto;
}

.building-viewer__part-empty {
  flex: 1;
  margin: 0;
  padding: 16px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
  text-align: center;
}

.building-viewer__part-item button {
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.8);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.building-viewer__part-item button:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
}

.building-viewer__part-item--active button {
  background: rgba(68, 136, 255, 0.2);
  color: #88bbff;
}

.building-viewer__sidebar-footer {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.building-viewer__explode-control {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.building-viewer__explode-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}

.building-viewer__explode-value {
  min-width: 28px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: #88bbff;
}

.building-viewer__explode-slider {
  width: 100%;
  height: 4px;
  margin: 0;
  accent-color: #4488ff;
  cursor: pointer;
}

.building-viewer__explode-btn {
  width: 100%;
  padding: 12px 16px;
  border: 1px solid rgba(68, 136, 255, 0.4);
  border-radius: 8px;
  background: rgba(68, 136, 255, 0.1);
  color: #88bbff;
  font-size: 13px;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.building-viewer__explode-btn:hover {
  background: rgba(68, 136, 255, 0.2);
  border-color: rgba(68, 136, 255, 0.6);
  color: #aaccff;
}

.building-viewer__explode-btn--active {
  background: rgba(68, 136, 255, 0.25);
  border-color: #4488ff;
  color: #fff;
}

.building-viewer__main {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
}

.building-viewer__canvas {
  width: 100%;
  height: 100%;
}

.building-viewer__canvas :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
}

.building-viewer__overlay {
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
  letter-spacing: 0.05em;
  z-index: 10;
}

.building-viewer__spinner {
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

.building-viewer__error {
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

.building-viewer__hint {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 20px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  color: rgba(255, 255, 255, 0.9);
  border-radius: 24px;
  font-size: 13px;
  letter-spacing: 0.04em;
  pointer-events: none;
  z-index: 5;
  white-space: nowrap;
}

.building-viewer__hint-divider {
  opacity: 0.4;
}

.building-viewer__tooltip {
  position: fixed;
  z-index: 30;
  width: min(280px, calc(100vw - 32px));
  padding: 16px 20px;
  background: rgba(10, 10, 20, 0.92);
  border: 1px solid rgba(68, 136, 255, 0.5);
  border-radius: 12px;
  color: #fff;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(12px);
  pointer-events: auto;
  transform: translateY(-100%);
}

.building-viewer__tooltip h3 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 500;
  color: #88bbff;
}

.building-viewer__tooltip p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
}

.building-viewer__tooltip-close {
  position: absolute;
  top: 8px;
  right: 10px;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.building-viewer__tooltip-close:hover {
  color: #fff;
}

@media (max-width: 768px) {
  .building-viewer__sidebar {
    width: 180px;
  }

  .building-viewer__sidebar-header {
    padding: 14px 12px 10px;
  }

  .building-viewer__sidebar-header h2 {
    font-size: 13px;
  }

  .building-viewer__part-item button {
    padding: 8px 10px;
    font-size: 12px;
  }

  .building-viewer__hint {
    bottom: 16px;
    font-size: 12px;
    padding: 8px 16px;
    gap: 8px;
  }
}
</style>
