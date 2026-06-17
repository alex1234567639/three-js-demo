# threeJS-demo

以 `Vue 3 + Vite + Three.js` 打造的 3D 互動展示專案，包含：

- 跑車模型 360° 檢視與零件互動說明
- GLB/GLTF 模型匯入與自動零件清單
- 3D 西洋棋拖曳操作與棋局重置

## 主要功能

### 1) 跑車展示頁 (`/`)

- 載入預設模型 `CarConcept.glb`
- 支援滑鼠拖曳進行 360° 環視、滾輪縮放
- 點擊模型零件可高亮並顯示說明 tooltip
- 左側提供零件列表，可直接點選零件
- 提供「爆裂程度」滑桿（0-100）與「爆裂展示 / 收合零件」按鈕

### 2) 模型匯入頁 (`/import`)

- 可上傳 `.glb` / `.gltf` 檔案
- 匯入後沿用同一套 3D 互動能力（環視、零件選取、爆裂）
- 可依模型節點自動產生零件列表
- 提供重新匯入流程

> 模型命名與結構建議請參考：`docs/GLB-MODEL-REQUIREMENTS.md`

### 3) 西洋棋頁 (`/chess`)

- 載入 `Chess.glb`，可拖曳棋子移動
- 放開時會在棋盤內自動吸附至最近棋格
- 可將「被吃掉」棋子拖到棋盤外暫放
- 提供「重新開始」按鈕，恢復至標準開局位置
- 空白區可拖曳環視 360°，避免與棋子拖曳衝突

## 路由

- `/`：跑車展示頁
- `/import`：GLB/GLTF 匯入頁
- `/chess`：西洋棋互動頁

## 技術棧

- `Vue 3`
- `Vite`
- `TypeScript`
- `Three.js`
- `Vue Router`

## 專案啟動

### 需求

- Node.js `>= 20.15.1`
- `pnpm`

### 安裝與開發

```bash
pnpm install
pnpm dev
```

## 可用指令

- `pnpm dev`：啟動開發伺服器
- `pnpm build:stage`：Stage 模式建置（含 lint/format/tsc）
- `pnpm build:prod`：Production 模式建置（含 lint/format/tsc）
- `pnpm preview`：預覽建置結果
- `pnpm lint`：執行 ESLint
- `pnpm format`：執行 Prettier 格式化

## 其他文件

- `docs/GLB-MODEL-REQUIREMENTS.md`：GLB 模型製作與命名建議
- `scripts/inspect-glb.mjs`：GLB 結構檢查腳本（可用於節點/材質檢視）
