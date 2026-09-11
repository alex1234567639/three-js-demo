# AGENTS.md — AI / 跨裝置開發導覽

給 Cursor 或其他 AI 接續本專案時的入口。詳細功能說明見 `README.md`。

## 這是什麼專案

`Vue 3 + Vite + TypeScript + Three.js` 的 3D 互動展示／工具集合（package name: `fgsbm-front`）。  
各功能多為獨立 demo 頁，共用部分 composable 與路徑別名 `@/` → `src/`。

## 開始前必讀

| 文件                             | 用途                          |
| -------------------------------- | ----------------------------- |
| `README.md`                      | 功能清單、路由、啟動方式      |
| `docs/GLB-MODEL-REQUIREMENTS.md` | GLB 命名／結構規範            |
| `DesignSystem.md`                | UI token、元件狀態、無障礙    |
| `.cursor/rules/`                 | Cursor 專案規則（慣例與約束） |

## 目錄速覽

```
src/
  views/          # 路由頁面（薄包裝或完整場景）
  components/     # 3D Viewer / Editor UI
  composables/    # Three.js 邏輯主體（優先複用）
  config/         # 零件／儀器等靜態說明資料
  utils/          # 棋盤、模型零件等工具
  router/         # 路由定義
public/models/    # 靜態 GLB 等資源
```

## 路由 → 實作

| Path           | View                    | 主要邏輯                                                                           |
| -------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| `/`            | `views/index.vue`       | `BuildingViewer` + `useBuildingViewer` / `useModelInteraction` / `useModelExplode` |
| `/import`      | `views/import.vue`      | 同上，可上傳 GLB/GLTF                                                              |
| `/chess`       | `views/chess.vue`       | `ChessViewer` + `useChessViewer` / `useChessDrag` / `chessEngine` / `chessAi`      |
| `/editor`      | `views/editor.vue`      | `EditorViewer` + `useEditorViewer`（擺放／Transform／JSON 匯出入）                 |
| `/path-editor` | `views/path-editor.vue` | `PathEditor` + `usePathEditor`（路徑點、連線、樓層平面）                           |
| `/factory`     | `views/factory.vue`     | 場景內邏輯較集中（第一人稱、儀器點選）；資料 `config/factoryInstrumentInfo`        |
| `/museum`      | `views/museum.vue`      | 大型單檔場景（導覽 FPS、小地圖、展品、槍戰／殭屍模式等）                           |
| `/cesium-indoor` | `views/cesium-indoor.vue` | Cesium 點建物 → 同頁切換 Three 室內（`useCesiumCampusMap` / `useIndoorFirstPerson`） |
| `/ply-model`       | `views/ply-model.vue`       | `usePlyViewer` 載入 PLY 點雲 |
| `/splat-home-scan` | `views/splat-home-scan.vue` | SuperSplat iframe：`merged_metric_viewer.sog` + `nav_collision_viewer.glb`（`collision=`） |
| `/splat-z1`        | `views/splat-z1.vue`        | `useSplatViewer`（Three.js + Spark）載入 `z1_metric.splat` |

未知路由會 redirect 到 `/`。

## 架構慣例（改 code 時遵守）

1. **邏輯放 composable**：可複用的 Three 生命週期（init / animate / dispose）、互動、匯出格式，優先寫在 `src/composables/`，不要在多個 view 複製。
2. **Viewer 組件包 UI**：側欄、按鈕、檔案選擇與 3D canvas 放在 `components/*Viewer.vue` 或對應 Editor 元件。
3. **路徑別名**：TypeScript 用 `paths`（`@/*` → `./src/*`）；Vite 在 `vite.config.ts` 的 `resolve.alias` 也要對齊。勿再加已棄用的 `baseUrl`。
4. **資源**：公開模型放 `public/models/`；中文檔名需注意 URL encode（museum 已有範例）。
5. **場景釋放**：離開頁面務必 dispose renderer、geometry、material、controls、animation frame、blob URL，避免 WebGL context 洩漏。
6. **UI**：有表單／按鈕／狀態色時對齊 `DesignSystem.md` token，避免硬編碼色碼（既有深色 3D overlay 可維持現狀，新增表單元件請跟設計系統）。

## 技術注意

- 套件管理：**只能用 pnpm**（`preinstall`: `only-allow pnpm`）。
- Node：建議 `>= 20`；本機若用 nvm，勿在過舊 Node（如 16）跑 Vite 6 / 新版 pnpm。
- Auto-import：`unplugin-auto-import` 會產生 `auto-imports.d.ts`；元件自動註冊產生 `components.d.ts`。兩者已列入 `tsconfig.json` `include`。
- DRACO：多處用 `DRACOLoader` 載入壓縮 GLB，改載入流程時保持一致。

## 改動時建議優先看的檔

- 加新 3D 頁：先參考 `useBuildingViewer` 或較單純的 Viewer；超複雜互動再考慮單檔 view（如 museum）。
- 棋：規則在 `utils/chessEngine.ts`，AI 在 `utils/chessAi.ts`，3D 拖曳在 `useChessDrag.ts`。
- 場景 JSON 格式：`EditorSceneExport` / `PathEditorExport` 的 `version` 欄位，變更格式要向後相容或 bump version。

## 不需要做的事

- 不要為了「紀錄進度」另開個人本機 Skill；跨裝置以本檔 + README + git 為準。
- 不要在未要求時大幅重構 `museum.vue`；該檔功能密集，改動應小步、可驗證。
