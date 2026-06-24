# GLB 模型製作規範

本文件說明：若要完整使用本專案的 3D 檢視器功能（360° 環視、零件點擊高亮、說明面板、爆裂展示），GLB / GLTF 模型需符合哪些條件。

---

## 功能與模型需求對照

| 功能                | 最低需求               | 建議做法                         |
| ------------------- | ---------------------- | -------------------------------- |
| 載入與 360° 環視    | 任意合法 GLB / GLTF    | 模型比例合理、原點接近物件中心   |
| 點擊零件高亮        | 節點有**唯一名稱**     | 每個可互動零件設獨立節點         |
| 側邊欄零件列表      | 同上，且需在設定檔註冊 | 見 `src/config/carPartInfo.ts`   |
| 說明文字面板        | 同上                   | 在設定檔填寫 title / description |
| 爆裂展示（0～100%） | 具備**分層父子結構**   | 主要零件為同一父節點的直接子物件 |

---

## 1. 檔案格式與放置位置

- **格式**：`.glb`（建議）或 `.gltf` + 貼圖檔
- **放置路徑**：`public/models/你的模型.glb`
- **載入設定**：在 `src/views/index.vue` 設定路徑

```typescript
const modelUrl = "/models/你的模型.glb";
```

### 建議規格

- 單檔 GLB 優先（貼圖內嵌，部署較簡單）
- 檔案大小視需求控制（過大會影響載入速度）
- 使用 **MeshStandardMaterial** 或相容 PBR 材質（專案高亮效果依此材質類型）

---

## 2. 節點命名（點擊 / 列表 / 說明）

點擊辨識依賴 Three.js 的 `object.name`，程式會從被點擊的 Mesh **向上遍歷父節點**，找到第一個在設定檔中註冊的名稱。

### 必要條件

1. **每個可互動零件必須有明確的節點名稱**（不可留空、不可全部叫 `(unnamed)`）
2. 名稱需與 `src/config/carPartInfo.ts` 的 `rootName` **完全一致**（區分大小寫）
3. 子零件（門把、車窗等）可放在父節點下；點擊子零件時，會自動對應到父節點

### 範例階層（Car.glb）

```
BodyUnderside
├── BodyDoorLColor1          ← 點擊左車門區域會對應此節點
│   ├── BodyDoorLWindow
│   ├── BodyDoorLHandle01
│   └── InteriorDoorL01
├── BodyDoorRColor1
├── BodyHood
│   └── BodyHeadlights       ← 也可單獨註冊為可點擊零件
├── Engine
├── WheelFrontL
└── ...
```

### 設定檔範例

```typescript
// src/config/carPartInfo.ts
{
  id: "door-left",
  rootName: "BodyDoorLColor1",  // 必須與 GLB 節點名稱一致
  title: "左側車門",
  description: "說明文字…",
}
```

> 更換模型時，請同步更新 `carPartInfo.ts` 中的 `rootName`、標題與說明。

---

## 3. 階層結構（爆裂展示）

爆裂功能會將零件沿「整車中心 → 零件中心」方向向外推開。

### 程式邏輯

1. 尋找名為 `BodyUnderside` 的節點作為爆裂根節點
2. 若找不到，則使用**模型根節點**
3. 對該根節點的**所有直接子節點**分別計算位移

### 必要條件

- 主要零件（車門、引擎、輪胎、車頂…）應為**同一父節點下的直接子物件**
- 每個子節點需有獨立 `position`，爆裂時才會各自移動
- 零件中心與整車中心不應完全重疊（否則該零件會向上偏移）

### 建議階層

```
Scene
└── BodyUnderside（或你的主車體根節點）
    ├── BodyDoorLColor1
    ├── BodyDoorRColor1
    ├── BodyHood
    ├── Engine
    ├── WheelFrontL
    ├── WheelFrontR
    ├── WheelRearL
    ├── WheelRearR
    └── …
```

### 若使用不同根節點名稱

若模型主節點不叫 `BodyUnderside`，請修改：

```typescript
// src/composables/useModelExplode.ts
const root = model.getObjectByName("你的根節點名稱") ?? model;
```

---

## 4. Mesh 與材質

### 點擊偵測

- 只有 `Mesh` 可被射線點到
- 空節點（Group）本身無法點擊，但其子 Mesh 可以

### 高亮效果

- 使用 `MeshStandardMaterial` 的零件高亮效果最佳
- 高亮會複製材質並調整 `emissive`；其他材質類型可能效果有限

### 貼圖

- 支援標準 PBR 貼圖（Base Color、Normal、Roughness、Metalness 等）
- 貼圖路徑在 GLB 內嵌即可，無需額外設定

---

## 5. 模型原點與比例

### 原點（Origin）

- 建議模型**幾何中心接近世界原點 (0, 0, 0)**
- 載入後相機會依 bounding box 自動取景，但原點偏移過大可能影響環視體驗

### 比例

- 使用**真實或一致的單位**（例如 1 單位 = 1 公尺）
- 過小或過大的模型仍可顯示，但爆裂距離依 bounding box 自動計算（約為最大尺寸的 40%）

---

## 6. 在 Blender 等軟體中的建議流程

1. **分件建模**：車門、引擎蓋、輪胎等分成獨立物件
2. **設定物件名稱**：匯出前確認 Outliner 中名稱清楚、不重複
3. **建立父子關係**：主要零件掛在同一主車體下
4. **套用材質**：使用 Principled BSDF（對應 MeshStandardMaterial）
5. **匯出 GLB**：
   - Format: glTF Binary (.glb)
   - 勾選「Selected Objects」或匯出整個場景
   - 套用 Modifiers
   - 勾選 UVs、Normals、Materials

---

## 7. 檢查模型結構

專案內建檢查腳本，可列出所有節點與 Mesh 名稱：

```bash
node scripts/inspect-glb.mjs
```

輸出包含：

- 場景樹狀結構
- 所有節點名稱
- Mesh 與材質對應

匯入新模型後，建議先執行此腳本，再更新 `carPartInfo.ts`。

---

## 8. 常見問題

### 點擊沒反應

- 節點名稱未設定或與 `carPartInfo.ts` 不符
- 點到的是未註冊的零件
- 該物件不是 Mesh（僅有空 Group）

### 列表有項目但點了沒高亮

- `rootName` 在 GLB 中不存在（名稱拼錯）
- 用 `inspect-glb.mjs` 核對實際節點名稱

### 爆裂時整台車一起動 / 不會散開

- 所有 Mesh 都在同一節點下，沒有分成多個直接子物件
- 需在 DCC 軟體中拆開父子結構

### 爆裂方向怪異

- 某零件中心與整車中心重合
- 零件 bounding box 異常（過大透明外殼等）

### 高亮不明顯

- 材質非 MeshStandardMaterial
- 模型本身 emissive 已很強

---

## 9. 更換模型快速清單

- [ ] 將 `.glb` 放入 `public/models/`
- [ ] 更新 `src/views/index.vue` 的 `modelUrl`
- [ ] 執行 `node scripts/inspect-glb.mjs` 查看節點名稱
- [ ] 更新 `src/config/carPartInfo.ts`（`rootName`、標題、說明）
- [ ] 若根節點不是 `BodyUnderside`，更新 `useModelExplode.ts`
- [ ] 瀏覽器測試：環視、點擊、列表、爆裂滑桿

---

## 參考：目前專案使用的模型

- 檔案：`public/models/Car.glb`
- 結構：101 個節點、97 個 Mesh、29 種材質
- 根節點：`BodyUnderside`
- 可互動零件：14 組（見 `carPartInfo.ts`）
