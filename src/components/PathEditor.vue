<script setup lang="ts">
import {
  isPathEditorExport,
  usePathEditor,
  type EditMode,
} from "@/composables/usePathEditor";

const containerRef = ref<HTMLElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const jsonInputRef = ref<HTMLInputElement | null>(null);
const newPlaneName = ref("");

const {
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
  removePoint,
  removeConnection,
  addPlane,
  removePlane,
  selectPoint,
  selectConnection,
  selectPlane,
  clearAll,
  setEditMode,
  exportPathConfig,
  importPathConfig,
} = usePathEditor(containerRef);

const selectedPoint = computed(
  () =>
    pathPoints.value.find((item) => item.id === selectedPointId.value) ?? null
);

const selectedConnection = computed(
  () =>
    connections.value.find((item) => item.id === selectedConnectionId.value) ??
    null
);

const selectedPlane = computed(
  () => planes.value.find((item) => item.id === selectedPlaneId.value) ?? null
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
  const file = input.files?.[0];
  if (!file) return;

  await importVenueModel(file);
  input.value = "";
};

const onJsonFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text) as unknown;

    if (!isPathEditorExport(data)) {
      loadError.value = "JSON 格式不正確";
      return;
    }

    importPathConfig(data);
  } catch {
    loadError.value = "JSON 解析失敗";
  } finally {
    input.value = "";
  }
};

const onExport = () => {
  const data = exportPathConfig();
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `path-config-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

const onAddPlane = () => {
  addPlane(newPlaneName.value);
  newPlaneName.value = "";
};

const modes: { id: EditMode; label: string; icon: string }[] = [
  { id: "view", label: "檢視", icon: "👁" },
  { id: "addPoint", label: "新增點", icon: "➕" },
  { id: "connect", label: "連線", icon: "🔗" },
];

const getModeHint = (mode: EditMode) => {
  switch (mode) {
    case "view":
      return "點擊路徑點或連線以選取";
    case "addPoint":
      if (selectedPlaneId.value) {
        const plane = planes.value.find((p) => p.id === selectedPlaneId.value);
        return plane ? `雙擊「${plane.name}」新增點` : "雙擊新增點";
      }
      return "雙擊模型表面或地面新增點";
    case "connect":
      return connectFromPointId.value
        ? "點擊第二個點完成連線"
        : "點擊第一個點開始連線";
    default:
      return "";
  }
};

const getPointLabel = (pointId: string) => {
  const index = pathPoints.value.findIndex((p) => p.id === pointId);
  return index >= 0 ? `點 ${index + 1}` : pointId;
};

const getPointPlaneName = (planeId: string | null | undefined) => {
  if (!planeId) return null;
  const plane = planes.value.find((p) => p.id === planeId);
  return plane?.name ?? null;
};

onMounted(() => {
  init();
});

onBeforeUnmount(() => {
  dispose();
});
</script>

<template>
  <div class="path-editor">
    <input
      ref="fileInputRef"
      class="path-editor__file-input"
      type="file"
      :accept="acceptTypes"
      @change="onFileChange"
    />
    <input
      ref="jsonInputRef"
      class="path-editor__file-input"
      type="file"
      accept=".json,application/json"
      @change="onJsonFileChange"
    />

    <aside class="path-editor__sidebar dark-panel-scroll">
      <div class="path-editor__sidebar-header">
        <h2>路徑編輯器</h2>
        <p>預設場地 rti.glb；可更換並標記路線</p>
      </div>

      <div class="path-editor__section">
        <label class="path-editor__venue-toggle">
          <input
            type="checkbox"
            :checked="venueVisible"
            :disabled="!venueModelName || isLoading"
            @change="
              setVenueVisible(
                ($event.target as HTMLInputElement).checked
              )
            "
          />
          <span class="path-editor__venue-toggle-label">顯示場地模型</span>
          <span v-if="venueModelName" class="path-editor__venue-toggle-name">
            {{ venueModelName }}
          </span>
        </label>
      </div>

      <!-- <div class="path-editor__section">
        <h3>場地模型</h3>
        <div class="path-editor__venue">
          <template v-if="venueModelName">
            <div class="path-editor__venue-info">
              <span class="path-editor__venue-name">{{ venueModelName }}</span>
              <button
                type="button"
                class="path-editor__venue-remove"
                aria-label="移除模型"
                @click="removeVenueModel"
              >
                ×
              </button>
            </div>
          </template>
          <button
            type="button"
            class="path-editor__import-btn"
            :disabled="isLoading"
            @click="openFilePicker"
          >
            {{ isLoading ? "載入中…" : venueModelName ? "更換場地 GLB" : "上傳場地 GLB" }}
          </button>
        </div>
      </div> -->

      <div class="path-editor__section">
        <div class="path-editor__section-header">
          <h3>編輯平面 ({{ planes.length }})</h3>
        </div>
        <div class="path-editor__plane-form">
          <input
            v-model="newPlaneName"
            type="text"
            placeholder="平面名稱（選填）"
            class="path-editor__plane-input"
            @keyup.enter="onAddPlane"
          />
          <button
            type="button"
            class="path-editor__add-plane-btn"
            @click="onAddPlane"
          >
            新增
          </button>
        </div>
        <ul
          v-if="planes.length"
          class="path-editor__plane-list dark-panel-scroll"
        >
          <li
            v-for="plane in planes"
            :key="plane.id"
            class="path-editor__plane-item"
            :class="{
              'path-editor__plane-item--active': selectedPlaneId === plane.id,
            }"
            @click="selectPlane(plane.id)"
          >
            <span class="path-editor__plane-name">{{ plane.name }}</span>
            <span class="path-editor__plane-height"
              >Y: {{ plane.height.toFixed(1) }}</span
            >
            <button
              type="button"
              class="path-editor__plane-remove"
              aria-label="移除平面"
              @click.stop="removePlane(plane.id)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="path-editor__empty">尚未新增平面</p>
        <p v-if="selectedPlane" class="path-editor__plane-hint">
          已選取「{{ selectedPlane.name }}」- 拖曳黃色手柄調整高度
        </p>
        <button
          v-if="selectedPlaneId"
          type="button"
          class="path-editor__plane-deselect"
          @click="selectPlane(null)"
        >
          取消選取平面
        </button>
      </div>

      <div class="path-editor__section">
        <h3>編輯模式</h3>
        <div class="path-editor__mode-grid">
          <button
            v-for="mode in modes"
            :key="mode.id"
            type="button"
            class="path-editor__mode-btn"
            :class="{ 'path-editor__mode-btn--active': editMode === mode.id }"
            @click="setEditMode(mode.id)"
          >
            <span class="path-editor__mode-icon">{{ mode.icon }}</span>
            <span>{{ mode.label }}</span>
          </button>
        </div>
        <p class="path-editor__mode-hint">
          {{ getModeHint(editMode) }}
        </p>
      </div>

      <div class="path-editor__section">
        <div class="path-editor__section-header">
          <h3>路徑點 ({{ pathPoints.length }})</h3>
          <button
            v-if="pathPoints.length > 0"
            type="button"
            class="path-editor__clear-btn"
            @click="clearAll"
          >
            清除全部
          </button>
        </div>
        <ul
          v-if="pathPoints.length"
          class="path-editor__point-list dark-panel-scroll"
        >
          <li
            v-for="(point, index) in pathPoints"
            :key="point.id"
            class="path-editor__point-item"
            :class="{
              'path-editor__point-item--active': selectedPointId === point.id,
              'path-editor__point-item--connecting':
                connectFromPointId === point.id,
            }"
            @click="selectPoint(point.id)"
          >
            <span class="path-editor__point-index">{{ index + 1 }}</span>
            <div class="path-editor__point-info">
              <span class="path-editor__point-coords">
                ({{ point.position.x.toFixed(1) }},
                {{ point.position.y.toFixed(1) }},
                {{ point.position.z.toFixed(1) }})
              </span>
              <span
                v-if="getPointPlaneName(point.planeId)"
                class="path-editor__point-plane"
              >
                {{ getPointPlaneName(point.planeId) }}
              </span>
            </div>
            <button
              type="button"
              class="path-editor__point-remove"
              aria-label="移除點"
              @click.stop="removePoint(point.id)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="path-editor__empty">尚未標記路徑點</p>
      </div>

      <div class="path-editor__section">
        <div class="path-editor__section-header">
          <h3>連線 ({{ connections.length }})</h3>
        </div>
        <ul
          v-if="connections.length"
          class="path-editor__connection-list dark-panel-scroll"
        >
          <li
            v-for="conn in connections"
            :key="conn.id"
            class="path-editor__connection-item"
            :class="{
              'path-editor__connection-item--active':
                selectedConnectionId === conn.id,
            }"
            @click="selectConnection(conn.id)"
          >
            <span class="path-editor__connection-label">
              {{ getPointLabel(conn.fromPointId) }} →
              {{ getPointLabel(conn.toPointId) }}
            </span>
            <button
              type="button"
              class="path-editor__connection-remove"
              aria-label="移除連線"
              @click.stop="removeConnection(conn.id)"
            >
              ×
            </button>
          </li>
        </ul>
        <p v-else class="path-editor__empty">尚未建立連線</p>
      </div>

      <div v-if="selectedPoint" class="path-editor__section">
        <h3>選取的點</h3>
        <div class="path-editor__selected-info">
          <div class="path-editor__coord-row">
            <span>X:</span>
            <span>{{ selectedPoint.position.x.toFixed(3) }}</span>
          </div>
          <div class="path-editor__coord-row">
            <span>Y:</span>
            <span>{{ selectedPoint.position.y.toFixed(3) }}</span>
          </div>
          <div class="path-editor__coord-row">
            <span>Z:</span>
            <span>{{ selectedPoint.position.z.toFixed(3) }}</span>
          </div>
        </div>
      </div>

      <div v-if="selectedConnection" class="path-editor__section">
        <h3>選取的連線</h3>
        <div class="path-editor__selected-info">
          <div class="path-editor__coord-row">
            <span>起點:</span>
            <span>{{ getPointLabel(selectedConnection.fromPointId) }}</span>
          </div>
          <div class="path-editor__coord-row">
            <span>終點:</span>
            <span>{{ getPointLabel(selectedConnection.toPointId) }}</span>
          </div>
        </div>
      </div>

      <div class="path-editor__actions">
        <button
          type="button"
          class="path-editor__export-btn"
          :disabled="pathPoints.length === 0"
          @click="onExport"
        >
          匯出路徑 JSON
        </button>
        <button
          type="button"
          class="path-editor__export-btn"
          @click="openJsonPicker"
        >
          匯入路徑 JSON
        </button>
      </div>
    </aside>

    <div class="path-editor__main">
      <div ref="containerRef" class="path-editor__canvas" />

      <div v-if="loadError" class="path-editor__error">
        {{ loadError }}
      </div>

      <div v-if="isDraggingPlane" class="path-editor__drag-hint">
        上下拖曳調整平面高度
      </div>

      <div class="path-editor__hint">
        <span>拖曳環視</span>
        <span class="path-editor__hint-divider">|</span>
        <span>雙擊新增點</span>
        <span class="path-editor__hint-divider">|</span>
        <span>{{ getModeHint(editMode) }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.path-editor {
  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #1a1a24;
}

.path-editor__file-input {
  display: none;
}

.path-editor__sidebar {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  width: calc(320px + var(--dark-panel-scrollbar-size, 6px));
  height: 100%;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(10, 10, 20, 0.95);
  z-index: 15;
}

.path-editor__sidebar-header {
  flex-shrink: 0;
  padding: 20px 16px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.path-editor__sidebar-header h2 {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 500;
  color: #fff;
}

.path-editor__sidebar-header p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.path-editor__section {
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.path-editor__section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.path-editor__section-header h3 {
  margin: 0;
}

.path-editor__section h3 {
  margin: 0 0 10px;
  font-size: 12px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.55);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.path-editor__venue-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.03);
  cursor: pointer;
  user-select: none;
}

.path-editor__venue-toggle:has(input:disabled) {
  opacity: 0.5;
  cursor: not-allowed;
}

.path-editor__venue-toggle input {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: #4488ff;
  cursor: pointer;
}

.path-editor__venue-toggle:has(input:disabled) input {
  cursor: not-allowed;
}

.path-editor__venue-toggle-label {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.path-editor__venue-toggle-name {
  margin-left: auto;
  max-width: 120px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.path-editor__venue {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.path-editor__venue-info {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: rgba(68, 136, 255, 0.1);
  border-radius: 6px;
}

.path-editor__venue-name {
  flex: 1;
  font-size: 12px;
  color: #88bbff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.path-editor__venue-remove {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.4);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.path-editor__venue-remove:hover {
  background: rgba(220, 53, 69, 0.2);
  color: #ff6b7a;
}

.path-editor__import-btn {
  width: 100%;
  padding: 10px 16px;
  border: 1px solid rgba(68, 136, 255, 0.5);
  border-radius: 8px;
  background: rgba(68, 136, 255, 0.15);
  color: #88bbff;
  font-size: 13px;
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
}

.path-editor__import-btn:hover:not(:disabled) {
  background: rgba(68, 136, 255, 0.25);
  border-color: #4488ff;
}

.path-editor__import-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.path-editor__plane-form {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.path-editor__plane-input {
  flex: 1;
  padding: 8px 10px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.3);
  color: #fff;
  font-size: 12px;
}

.path-editor__plane-input:focus {
  outline: none;
  border-color: rgba(68, 255, 136, 0.5);
}

.path-editor__plane-input::placeholder {
  color: rgba(255, 255, 255, 0.35);
}

.path-editor__add-plane-btn {
  flex-shrink: 0;
  padding: 8px 12px;
  border: 1px solid rgba(68, 255, 136, 0.5);
  border-radius: 6px;
  background: rgba(68, 255, 136, 0.15);
  color: #88ffbb;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
}

.path-editor__add-plane-btn:hover {
  background: rgba(68, 255, 136, 0.25);
}

.path-editor__plane-list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 120px;
}

.path-editor__plane-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 4px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition: background 0.15s;
}

.path-editor__plane-item:hover {
  background: rgba(255, 255, 255, 0.06);
}

.path-editor__plane-item--active {
  background: rgba(68, 255, 136, 0.15) !important;
  border: 1px solid rgba(68, 255, 136, 0.4);
}

.path-editor__plane-name {
  flex: 1;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.path-editor__plane-height {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
  font-variant-numeric: tabular-nums;
}

.path-editor__plane-remove {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.3);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: all 0.15s;
}

.path-editor__plane-item:hover .path-editor__plane-remove {
  opacity: 1;
}

.path-editor__plane-remove:hover {
  background: rgba(220, 53, 69, 0.2);
  color: #ff6b7a;
}

.path-editor__plane-hint {
  margin: 8px 0 0;
  padding: 8px 10px;
  background: rgba(68, 255, 136, 0.1);
  border-radius: 6px;
  font-size: 11px;
  color: #88ffbb;
}

.path-editor__plane-deselect {
  margin-top: 8px;
  width: 100%;
  padding: 6px 12px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
}

.path-editor__plane-deselect:hover {
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.8);
}

.path-editor__mode-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-bottom: 8px;
}

.path-editor__mode-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 6px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
}

.path-editor__mode-btn:hover {
  background: rgba(255, 255, 255, 0.05);
}

.path-editor__mode-btn--active {
  border-color: rgba(68, 136, 255, 0.6) !important;
  background: rgba(68, 136, 255, 0.15) !important;
  color: #88bbff !important;
}

.path-editor__mode-icon {
  font-size: 16px;
}

.path-editor__mode-hint {
  margin: 0;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
  min-height: 16px;
}

.path-editor__clear-btn {
  padding: 4px 8px;
  border: 1px solid rgba(220, 53, 69, 0.4);
  border-radius: 4px;
  background: rgba(220, 53, 69, 0.1);
  color: #ff6b7a;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
}

.path-editor__clear-btn:hover {
  background: rgba(220, 53, 69, 0.2);
  border-color: rgba(220, 53, 69, 0.6);
}

.path-editor__point-list,
.path-editor__connection-list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 150px;
}

.path-editor__point-item,
.path-editor__connection-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  cursor: pointer;
  margin-bottom: 4px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.03);
  transition: background 0.15s;
}

.path-editor__point-item:hover,
.path-editor__connection-item:hover {
  background: rgba(255, 255, 255, 0.06);
}

.path-editor__point-item--active {
  background: rgba(68, 255, 68, 0.1) !important;
  border: 1px solid rgba(68, 255, 68, 0.3);
}

.path-editor__point-item--connecting {
  background: rgba(68, 170, 255, 0.15) !important;
  border: 1px solid rgba(68, 170, 255, 0.4);
}

.path-editor__connection-item--active {
  background: rgba(0, 255, 170, 0.1) !important;
  border: 1px solid rgba(0, 255, 170, 0.3);
}

.path-editor__point-index {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 68, 68, 0.2);
  border-radius: 50%;
  font-size: 11px;
  font-weight: 600;
  color: #ff6666;
}

.path-editor__point-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.path-editor__point-coords {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.7);
}

.path-editor__point-plane {
  font-size: 10px;
  color: rgba(68, 255, 136, 0.8);
}

.path-editor__connection-label {
  flex: 1;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.7);
}

.path-editor__point-remove,
.path-editor__connection-remove {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: rgba(255, 255, 255, 0.3);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition:
    opacity 0.15s,
    background 0.15s,
    color 0.15s;
}

.path-editor__point-item:hover .path-editor__point-remove,
.path-editor__connection-item:hover .path-editor__connection-remove {
  opacity: 1;
}

.path-editor__point-remove:hover,
.path-editor__connection-remove:hover {
  background: rgba(220, 53, 69, 0.2);
  color: #ff6b7a;
}

.path-editor__empty {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

.path-editor__selected-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.path-editor__coord-row {
  display: flex;
  justify-content: space-between;
  padding: 6px 10px;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 4px;
  font-size: 12px;
}

.path-editor__coord-row span:first-child {
  color: rgba(255, 255, 255, 0.5);
  font-weight: 500;
}

.path-editor__coord-row span:last-child {
  color: #88bbff;
  font-variant-numeric: tabular-nums;
}

.path-editor__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
  margin-top: auto;
}

.path-editor__export-btn {
  width: 100%;
  padding: 10px 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
}

.path-editor__export-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.35);
}

.path-editor__export-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.path-editor__main {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
}

.path-editor__canvas {
  width: 100%;
  height: 100%;
}

.path-editor__canvas :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
}

.path-editor__error {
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

.path-editor__drag-hint {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  padding: 12px 24px;
  background: rgba(255, 255, 68, 0.9);
  color: #333;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  z-index: 20;
  pointer-events: none;
}

.path-editor__hint {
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

.path-editor__hint-divider {
  opacity: 0.4;
}

@media (max-width: 768px) {
  .path-editor__sidebar {
    width: calc(260px + var(--dark-panel-scrollbar-size, 6px));
  }

  .path-editor__mode-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .path-editor__hint {
    bottom: 16px;
    font-size: 11px;
    padding: 8px 12px;
    gap: 8px;
  }
}
</style>
