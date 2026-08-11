<script setup lang="ts">
const CONTENT_URL = "/models/nmh_360/merged_metric_viewer.sog";
// floor-fill + carve 重產，避免 external-fill 把可走區填實、進 Walk 卡在地下
const COLLISION_URL = "/models/nmh_360/nav/nmh_walk.voxel.json";
const SETTINGS_URL = "/models/nmh_360/nav/viewer-settings.json";

const VIEWER_URL = `/supersplat/index.html?content=${encodeURIComponent(
  CONTENT_URL
)}&collision=${encodeURIComponent(
  COLLISION_URL
)}&settings=${encodeURIComponent(SETTINGS_URL)}&lang=zh-TW`;
</script>

<template>
  <div class="splat-page">
    <div class="splat-page__hud">
      <strong>NMH 360 · merged SOG + Voxel</strong>
      <span>{{ CONTENT_URL }}</span>
      <span class="splat-page__floor">
        <i class="splat-page__swatch" />
        collision: {{ COLLISION_URL }}
      </span>
      <span class="splat-page__hint">
        按 V 顯示 voxel · 3 切換走路（起始約 x80,y1.7）
      </span>
      <span class="splat-page__hint">
        若仍卡地下：先飛到空曠處再按 3，或回報現象
      </span>
    </div>

    <iframe
      class="splat-page__frame"
      :src="VIEWER_URL"
      allow="xr-spatial-tracking; fullscreen; vr; ar"
    />
  </div>
</template>

<style scoped>
.splat-page {
  position: relative;
  width: 100%;
  height: 100%;
  background: #07090c;
}

.splat-page__frame {
  width: 100%;
  height: 100%;
  border: 0;
  display: block;
}

.splat-page__hud {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.42);
  color: #fff;
  pointer-events: none;
  max-width: min(420px, calc(100% - 32px));
}

.splat-page__hud strong {
  font-size: 13px;
}

.splat-page__hud span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
}

.splat-page__floor {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.splat-page__swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: rgba(105, 240, 174, 0.9);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.25);
}

.splat-page__hint {
  margin-top: 2px;
  color: rgba(255, 255, 255, 0.55) !important;
  line-height: 1.35;
}
</style>
