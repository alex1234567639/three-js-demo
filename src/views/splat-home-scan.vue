<script setup lang="ts">
const CONTENT_URL = "/models/nmh_360/merged_metric_viewer.sog";
const VIEWER_URL = `/supersplat/index.html?content=${encodeURIComponent(
  CONTENT_URL
)}&lang=zh-TW`;
</script>

<template>
  <div class="splat-page">
    <div class="splat-page__hud">
      <strong>NMH 360 · merged SOG</strong>
      <span>{{ CONTENT_URL }}</span>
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
}

.splat-page__hud strong {
  font-size: 13px;
}

.splat-page__hud span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
}
</style>
