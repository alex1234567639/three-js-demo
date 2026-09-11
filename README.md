# threeJS-demo

以 `Vue 3 + Vite + TypeScript + Three.js` 打造的 3D 互動展示與編輯工具集合。

> AI／跨裝置接續開發請先讀 [`AGENTS.md`](./AGENTS.md)。

## 主要功能

### 1) 跑車／建築展示 (`/`)

- 載入預設模型（如 `Car.glb`）或 demo 建築
- 滑鼠拖曳 360° 環視、滾輪縮放
- 點擊零件高亮並顯示說明 tooltip；左側零件列表可點選
- 「爆裂程度」滑桿與「爆裂展示／收合」

### 2) 模型匯入 (`/import`)

- 上傳 `.glb` / `.gltf`
- 沿用環視、零件選取、爆裂等互動
- 可依模型節點自動產生零件列表

> 模型命名與結構建議：[`docs/GLB-MODEL-REQUIREMENTS.md`](./docs/GLB-MODEL-REQUIREMENTS.md)

### 3) 西洋棋 (`/chess`)

- 載入 `Chess.glb`，拖曳棋子；放開後吸附棋格
- 被吃棋子可拖到棋盤外；支援重新開局
- 空白區環視，避免與棋子拖曳衝突
- 含規則引擎與 AI 對弈相關邏輯（`chessEngine` / `chessAi`）

### 4) 場景編輯器 (`/editor`)

- 匯入多個 GLB，調整位置／旋轉／縮放（TransformControls）
- 匯出／匯入場景 JSON（`EditorSceneExport`）

### 5) 路徑編輯器 (`/path-editor`)

- 載入場館模型後編輯路徑點、連線、樓層平面（plane）
- 多種編輯模式：檢視／加點／刪點／連線／刪連線
- 匯出／匯入路徑 JSON（`PathEditorExport`）

### 6) 工廠場景 (`/factory`)

- 載入工廠／場地與儀器模型
- 第一人稱巡覽（WASD）、點選儀器顯示說明
- 儀器文案見 `src/config/factoryInstrumentInfo.ts`

### 7) 博物館展間 (`/museum`)

- 載入科博館數位展間 GLB
- 軌道／第一人稱導覽、點選展品、右鍵點地移動、小地圖
- 另含槍戰模式（射擊、手榴彈、殭屍等實驗性互動）
- 實作集中在 `src/views/museum.vue`（大型單檔）

### 8) Cesium 室外 → 室內 (`/cesium-indoor`)

- Cesium 地圖上放置可點擊建物（OpenStreetMap 底圖，無需 Ion token）
- 點擊建物或側欄後，**同頁切換**到 Three.js 第一人稱室內
- 室內邏輯：`useIndoorFirstPerson`；地圖：`useCesiumCampusMap`
- 建物對應表：`src/config/campusBuildings.ts`

### 9) PLY 點雲 (`/ply-model`)

- 載入 NMH / 其他 PLY 點雲（見頁面 `MODEL_URL`）
- OrbitControls 環視／平移／縮放；模型底部貼齊地面平面
- 邏輯在 `usePlyViewer`（有面則 Mesh，否則 Points）

### 10) SuperSplat SOG (`/splat-home-scan`)

- iframe 載入 `public/supersplat/`，內容為 NMH `merged_metric_viewer.sog`
- `collision=` 接 `nav/nmh_walk.voxel.json`（`floor-fill` + `carve`，由 `merged_metric_viewer.sog` 產出）
- 起始相機見 `nav/viewer-settings.json`（約 x80, y1.7）

### 11) Spark Gaussian Splat (`/splat-z1`)

- Three.js + `@sparkjsdev/spark` 載入 `public/models/nmh_360/z1_metric.splat`
- 邏輯在 `useSplatViewer`

## 路由

| Path              | 說明                 |
| ----------------- | -------------------- |
| `/`               | 跑車／建築展示       |
| `/import`         | GLB/GLTF 匯入        |
| `/chess`          | 西洋棋               |
| `/editor`         | 場景編輯器           |
| `/path-editor`    | 路徑編輯器           |
| `/factory`        | 工廠場景             |
| `/museum`         | 博物館展間           |
| `/cesium-indoor`  | Cesium → 室內同頁切換 |
| `/ply-model`      | PLY 點雲             |
| `/splat-home-scan`| SuperSplat SOG       |
| `/splat-z1`       | Spark `.splat`（z1） |
| 其他              | redirect → `/`       |

## 技術棧

- Vue 3、Vite、TypeScript、Three.js、Vue Router、Cesium
- 另有 Pinia、vue-i18n、axios（依頁面使用）
- 路徑別名：`@/` → `src/`（`tsconfig` paths + Vite alias）
- Cesium 靜態資源由 `vite-plugin-cesium` 處理

## 專案啟動

### 需求

- Node.js `>= 20`（建議）
- 套件管理：**僅 pnpm**

### 安裝與開發

```bash
pnpm install
pnpm dev
```

## 可用指令

- `pnpm dev`：開發伺服器
- `pnpm build:stage`：Stage 建置（含 lint／format／tsc）
- `pnpm build:prod`：Production 建置（含 lint／format／tsc）
- `pnpm preview`：預覽建置結果
- `pnpm lint`：ESLint
- `pnpm format`：Prettier

## 其他文件

- [`AGENTS.md`](./AGENTS.md)：給 AI／接續開發的架構導覽
- [`DesignSystem.md`](./DesignSystem.md)：UI 設計 token 與元件規則
- [`docs/GLB-MODEL-REQUIREMENTS.md`](./docs/GLB-MODEL-REQUIREMENTS.md)：GLB 製作與命名
- `scripts/inspect-glb.mjs`：GLB 結構檢查腳本
- `.cursor/rules/`：Cursor 專案規則
