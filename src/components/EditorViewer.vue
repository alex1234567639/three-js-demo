<script setup lang="ts">
import {
  isEditorSceneExport,
  useEditorViewer,
} from "@/composables/useEditorViewer";

const containerRef = ref<HTMLElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const jsonInputRef = ref<HTMLInputElement | null>(null);

const {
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
} = useEditorViewer(containerRef);

const SCALE_MIN = 0.1;
const SCALE_MAX = 10;
const SCALE_STEP = 0.05;

const selectedModel = computed(() =>
  models.value.find((item) => item.id === selectedModelId.value) ?? null
);

const acceptTypes = ".glb,.gltf";

const openFilePicker = () => {
  fileInputRef.value?.click();
};

const openJsonPicker = () => {
  jsonInputRef.value?.click();
};

const onFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files;
  if (!files?.length) return;

  for (const file of Array.from(files)) {
    await importModel(file);
  }

  input.value = "";
};

const onPositionInput = (axis: "x" | "y" | "z", event: Event) => {
  if (!selectedModelId.value) return;
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isNaN(value)) return;
  updateModelPosition(selectedModelId.value, axis, value);
};

const onRotationInput = (axis: "x" | "y" | "z", event: Event) => {
  if (!selectedModelId.value) return;
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isNaN(value)) return;
  updateModelRotation(selectedModelId.value, axis, value);
};

const onScaleSlider = (event: Event) => {
  if (!selectedModelId.value) return;
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isNaN(value)) return;
  updateModelScale(selectedModelId.value, value);
};

const onExport = () => {
  if (!models.value.length) return;

  const data = exportSceneConfig();
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `scene-config-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

const onJsonFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text) as unknown;

    if (!isEditorSceneExport(data)) {
      loadError.value = "JSON 格式不正確";
      return;
    }

    await importSceneConfig(data);
  } catch {
    loadError.value = "JSON 解析失敗";
  } finally {
    input.value = "";
  }
};

onMounted(() => {
  init();
});

onBeforeUnmount(() => {
  dispose();
});
</script>

<template>
  <div class="editor-viewer">
    <input
      ref="fileInputRef"
      class="editor-viewer__file-input"
      type="file"
      :accept="acceptTypes"
      multiple
      @change="onFileChange"
    />
    <input
      ref="jsonInputRef"
      class="editor-viewer__file-input"
      type="file"
      accept=".json,application/json"
      @change="onJsonFileChange"
    />

    <aside class="editor-viewer__sidebar dark-panel-scroll">
      <div class="editor-viewer__sidebar-header">
        <h2>3D 編輯器</h2>
        <p>固定背景 rti.glb；匯入 GLB 並調整位置、旋轉與縮放</p>
      </div>

      <div class="editor-viewer__actions">
        <button
          type="button"
          class="editor-viewer__import-btn"
          :disabled="isLoading"
          @click="openFilePicker"
        >
          {{ isLoading ? "載入中…" : "匯入 GLB" }}
        </button>
        <button
          type="button"
          class="editor-viewer__export-btn"
          :disabled="!models.length"
          @click="onExport"
        >
          匯出 JSON
        </button>
        <button
          type="button"
          class="editor-viewer__export-btn"
          :disabled="isLoading"
          @click="openJsonPicker"
        >
          匯入 JSON
        </button>
      </div>

      <div class="editor-viewer__section">
        <h3>模型列表 ({{ models.length }})</h3>
        <ul v-if="models.length" class="editor-viewer__model-list dark-panel-scroll">
          <li
            v-for="model in models"
            :key="model.id"
            class="editor-viewer__model-item"
            :class="{
              'editor-viewer__model-item--active':
                selectedModelId === model.id,
            }"
          >
            <button
              type="button"
              class="editor-viewer__model-select"
              @click="selectModel(model.id)"
            >
              {{ model.name }}
            </button>
            <button
              type="button"
              class="editor-viewer__model-remove"
              aria-label="移除模型"
              @click.stop="removeModel(model.id)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="editor-viewer__empty">尚未匯入模型</p>
      </div>

      <div v-if="selectedModel" class="editor-viewer__section">
        <h3>變換工具</h3>

        <div class="editor-viewer__mode-toggle">
          <button
            type="button"
            :class="{
              'editor-viewer__mode-btn--active': transformMode === 'translate',
            }"
            @click="setTransformMode('translate')"
          >
            移動
          </button>
          <button
            type="button"
            :class="{
              'editor-viewer__mode-btn--active': transformMode === 'rotate',
            }"
            @click="setTransformMode('rotate')"
          >
            旋轉
          </button>
        </div>

        <div class="editor-viewer__field-group">
          <label>位置</label>
          <div class="editor-viewer__axis-inputs">
            <div class="editor-viewer__axis-field">
              <span>X</span>
              <input
                type="number"
                step="0.1"
                :value="selectedModel.position.x"
                @input="onPositionInput('x', $event)"
              />
            </div>
            <div class="editor-viewer__axis-field">
              <span>Y</span>
              <input
                type="number"
                step="0.1"
                min="0"
                :value="selectedModel.position.y"
                @input="onPositionInput('y', $event)"
              />
            </div>
            <div class="editor-viewer__axis-field">
              <span>Z</span>
              <input
                type="number"
                step="0.1"
                :value="selectedModel.position.z"
                @input="onPositionInput('z', $event)"
              />
            </div>
          </div>
        </div>

        <div class="editor-viewer__field-group">
          <label>旋轉（度）</label>
          <div class="editor-viewer__axis-inputs">
            <div class="editor-viewer__axis-field">
              <span>X</span>
              <input
                type="number"
                step="1"
                :value="selectedModel.rotation.x"
                @input="onRotationInput('x', $event)"
              />
            </div>
            <div class="editor-viewer__axis-field">
              <span>Y</span>
              <input
                type="number"
                step="1"
                :value="selectedModel.rotation.y"
                @input="onRotationInput('y', $event)"
              />
            </div>
            <div class="editor-viewer__axis-field">
              <span>Z</span>
              <input
                type="number"
                step="1"
                :value="selectedModel.rotation.z"
                @input="onRotationInput('z', $event)"
              />
            </div>
          </div>
        </div>

        <div class="editor-viewer__field-group">
          <div class="editor-viewer__scale-label">
            <label>整體縮放</label>
            <span class="editor-viewer__scale-value">{{ selectedModel.scale }}</span>
          </div>
          <input
            class="editor-viewer__scale-slider"
            type="range"
            :min="SCALE_MIN"
            :max="SCALE_MAX"
            :step="SCALE_STEP"
            :value="selectedModel.scale"
            @input="onScaleSlider"
          />
        </div>
      </div>
    </aside>

    <div class="editor-viewer__main">
      <div ref="containerRef" class="editor-viewer__canvas" />

      <div v-if="loadError" class="editor-viewer__error">
        {{ loadError }}
      </div>

      <div class="editor-viewer__hint">
        <span>拖曳環視</span>
        <span class="editor-viewer__hint-divider">|</span>
        <span>點擊模型選取</span>
        <span class="editor-viewer__hint-divider">|</span>
        <span>使用 Gizmo 移動/旋轉或滑桿縮放</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-viewer {
  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #1a1a24;
}

.editor-viewer__file-input {
  display: none;
}

.editor-viewer__sidebar {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  width: calc(280px + var(--dark-panel-scrollbar-size, 6px));
  height: 100%;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(10, 10, 20, 0.95);
  z-index: 15;
}

.editor-viewer__sidebar-header {
  flex-shrink: 0;
  padding: 20px 16px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.editor-viewer__sidebar-header h2 {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 500;
  color: #fff;
}

.editor-viewer__sidebar-header p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.editor-viewer__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.editor-viewer__import-btn {
  width: 100%;
  padding: 10px 16px;
  border: 1px solid rgba(68, 136, 255, 0.5);
  border-radius: 8px;
  background: rgba(68, 136, 255, 0.15);
  color: #88bbff;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.editor-viewer__import-btn:hover:not(:disabled) {
  background: rgba(68, 136, 255, 0.25);
  border-color: #4488ff;
}

.editor-viewer__import-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.editor-viewer__export-btn {
  width: 100%;
  padding: 10px 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.editor-viewer__export-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.35);
}

.editor-viewer__export-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.editor-viewer__section {
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.editor-viewer__section h3 {
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.55);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.editor-viewer__model-list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 200px;
}

.editor-viewer__model-item {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}

.editor-viewer__model-select {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.8);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background 0.15s;
}

.editor-viewer__model-select:hover {
  background: rgba(255, 255, 255, 0.06);
}

.editor-viewer__model-item--active .editor-viewer__model-select {
  background: rgba(68, 136, 255, 0.2);
  color: #88bbff;
}

.editor-viewer__model-remove {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.4);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.editor-viewer__model-remove:hover {
  background: rgba(220, 53, 69, 0.2);
  color: #ff6b7a;
}

.editor-viewer__empty {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

.editor-viewer__mode-toggle {
  display: flex;
  gap: 8px;
  margin-bottom: 14px;
}

.editor-viewer__mode-toggle button {
  flex: 1;
  padding: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  cursor: pointer;
}

.editor-viewer__mode-btn--active {
  border-color: rgba(68, 136, 255, 0.6) !important;
  background: rgba(68, 136, 255, 0.15) !important;
  color: #88bbff !important;
}

.editor-viewer__scale-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.editor-viewer__scale-label label {
  margin-bottom: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}

.editor-viewer__scale-value {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: #88bbff;
}

.editor-viewer__scale-slider {
  width: 100%;
  height: 4px;
  margin: 0;
  accent-color: #4488ff;
  cursor: pointer;
}

.editor-viewer__field-group {
  margin-bottom: 14px;
}

.editor-viewer__field-group label {
  display: block;
  margin-bottom: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}

.editor-viewer__axis-inputs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.editor-viewer__axis-field {
  display: flex;
  align-items: center;
  gap: 8px;
}

.editor-viewer__axis-field span {
  width: 14px;
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.4);
}

.editor-viewer__axis-field input {
  flex: 1;
  padding: 6px 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.3);
  color: #fff;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.editor-viewer__axis-field input:focus {
  outline: none;
  border-color: rgba(68, 136, 255, 0.6);
}

.editor-viewer__main {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
}

.editor-viewer__canvas {
  width: 100%;
  height: 100%;
}

.editor-viewer__canvas :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
}

.editor-viewer__error {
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

.editor-viewer__hint {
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
  pointer-events: none;
  z-index: 5;
  white-space: nowrap;
}

.editor-viewer__hint-divider {
  opacity: 0.4;
}

@media (max-width: 768px) {
  .editor-viewer__sidebar {
    width: calc(220px + var(--dark-panel-scrollbar-size, 6px));
  }

  .editor-viewer__hint {
    bottom: 16px;
    font-size: 11px;
    padding: 8px 12px;
    gap: 8px;
    white-space: normal;
    text-align: center;
    max-width: calc(100% - 32px);
  }
}
</style>
