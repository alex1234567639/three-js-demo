<script setup lang="ts">
const modelUrl = ref<string | null>(null);
const fileName = ref("");
const fileError = ref<string | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

const acceptTypes = ".glb,.gltf";

const onFileChange = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  fileError.value = null;

  if (!file) return;

  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith(".glb") && !lowerName.endsWith(".gltf")) {
    fileError.value = "請選擇 .glb 或 .gltf 檔案";
    return;
  }

  if (modelUrl.value) {
    URL.revokeObjectURL(modelUrl.value);
  }

  modelUrl.value = URL.createObjectURL(file);
  fileName.value = file.name;
};

const openFilePicker = () => {
  fileInputRef.value?.click();
};

const resetFile = () => {
  if (modelUrl.value) {
    URL.revokeObjectURL(modelUrl.value);
  }
  modelUrl.value = null;
  fileName.value = "";
  fileError.value = null;
  if (fileInputRef.value) {
    fileInputRef.value.value = "";
  }
};

onBeforeUnmount(() => {
  if (modelUrl.value) {
    URL.revokeObjectURL(modelUrl.value);
  }
});
</script>

<template>
  <div class="import-page">
    <input
      ref="fileInputRef"
      class="import-page__file-input"
      type="file"
      :accept="acceptTypes"
      @change="onFileChange"
    />

    <BuildingViewer
      v-if="modelUrl"
      :key="modelUrl"
      :model-url="modelUrl"
      auto-generate-parts
      :show-fallback-model="false"
    />

    <div v-else class="import-page__upload">
      <div class="import-page__card">
        <h1>匯入 GLB 模型</h1>
        <p>上傳 .glb 或 .gltf 檔案，即可進行 360° 環視、零件點擊與爆裂展示</p>

        <button type="button" class="import-page__btn" @click="openFilePicker">
          選擇檔案
        </button>

        <p v-if="fileError" class="import-page__error">{{ fileError }}</p>

        <p class="import-page__hint">
          建議模型具備命名節點與分層結構，詳見
          <code>docs/GLB-MODEL-REQUIREMENTS.md</code>
        </p>

        <router-link class="import-page__link" to="/">
          返回預設展示頁
        </router-link>
      </div>
    </div>

    <button
      v-if="modelUrl"
      type="button"
      class="import-page__reset"
      @click="resetFile"
    >
      重新匯入
    </button>
  </div>
</template>

<style scoped>
.import-page {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #000;
}

.import-page__file-input {
  display: none;
}

.import-page__upload {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 24px;
}

.import-page__card {
  width: min(480px, 100%);
  padding: 40px 32px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  background: rgba(10, 10, 20, 0.9);
  text-align: center;
  color: #fff;
}

.import-page__card h1 {
  margin: 0 0 12px;
  font-size: 22px;
  font-weight: 500;
}

.import-page__card p {
  margin: 0 0 24px;
  font-size: 14px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.65);
}

.import-page__btn {
  padding: 12px 28px;
  border: 1px solid rgba(68, 136, 255, 0.5);
  border-radius: 8px;
  background: rgba(68, 136, 255, 0.15);
  color: #88bbff;
  font-size: 14px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.import-page__btn:hover {
  background: rgba(68, 136, 255, 0.25);
  border-color: #4488ff;
}

.import-page__error {
  margin: 16px 0 0 !important;
  color: #ff6b7a !important;
  font-size: 13px !important;
}

.import-page__hint {
  margin-top: 24px !important;
  margin-bottom: 16px !important;
  font-size: 12px !important;
  color: rgba(255, 255, 255, 0.4) !important;
}

.import-page__hint code {
  font-size: 11px;
  color: rgba(136, 187, 255, 0.8);
}

.import-page__link {
  font-size: 13px;
  color: #88bbff;
  text-decoration: none;
}

.import-page__link:hover {
  text-decoration: underline;
}

.import-page__reset {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 40;
  padding: 8px 16px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(8px);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}

.import-page__reset:hover {
  background: rgba(255, 255, 255, 0.1);
}
</style>
