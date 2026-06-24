---
name: design-system
description: 設計系統規則。當需要產出或修改 UI(Button、Input 等元件)時套用,確保顏色、圓角、間距、字級與各狀態用色一致,並遵守命名與無障礙規則。使用者提到設計系統、元件、token、UI 實作時觸發。
---

# 設計系統

實作 UI 時遵守本文件。所有視覺值一律用對應 token,不可寫死色碼。

## 設計 token

### 色彩 · 基礎中性 系統/Basic(base,跨案共用)

系統/Basic/100 #F2F2F2 · 系統/Basic/200 #E6E6E6 · 系統/Basic/300 #CCCCCC · 系統/Basic/400 #A6A6A6 · 系統/Basic/500 #808080 · 系統/Basic/600 #666666 · 系統/Basic/700 #4D4D4D · 系統/Basic/800 #2B2B2B · 系統/Basic/900 #000000 · 系統/Basic/000 #FFFFFF

### 色彩 · 主要顏色 Primary(隨案換,可多個,每個 淺/主/深)

Primary/Blue/淺 #92c8fb · 主 #6eb6fa · 深 #4876a3

### 色彩 · 語義 Semantic

Semantic/Info #49A8FF · Semantic/Success #27AE60 · Semantic/Warning #F59E0B · Semantic/Danger #E53E3E

### 間距 Spacing(Float, GAP)

Spacing/4 · Spacing/6 · Spacing/8 · Spacing/12 · Spacing/16 · Spacing/20 · Spacing/24 · Spacing/32

### 圓角 Radius(Float, CORNER_RADIUS)

Radius/10 · Radius/16 · Radius/20 · Radius/40

### 文字 Text Styles(Noto Sans TC)

TC/Display/L Black 36 (ls 4%)
TC/Display/M Black 24 (ls 4%)
TC/Title/L Bold 20 (ls 4%)
TC/Title/M Bold 18 (ls 4%)
TC/Title/S Bold 16 (ls 4%)
TC/Btn/L Medium 18 (ls 4%)
TC/Btn/M Medium 16 (ls 4%)
TC/Body/M Regular 18 (ls 4%)
TC/Body/S Regular 16 (ls 4%)
TC/Lable/L Medium 14 (ls 0)
TC/Lable/M Medium 12 (ls 0)
TC/Lable/S Medium 11 (ls 0)

### 紀律

- 中性色一律用 系統/Basic/000–900。
- 主色隨案換,結構固定「淺/主/深」;一案可多主色。
- 間距只用 Spacing scale、圓角只用 Radius scale。
- 字級一律套 Text Style。
- 一律用變數名,不寫死色碼。

## 元件規格

### Button

屬性:theme(Basic|Outline)、type(Primary|Secondary)、icon(None|Left|Right)、state(Default|Pressed|Disabled)
尺寸:高 44 ・ 圓角 10px ・ 水平內距 20 ・ icon 24 ・ icon 文字間距 6
用色:Primary 預設 底 Primary/Blue/主 / 字 onAction ・ Pressed 底 Primary/Blue/深 ・ Disabled 底action.disabled/字onAction.disabled ・ Secondary 底surface/字onSurface ・ Outline 外框border(Disabled時border.default)

### Btn_Feature

屬性:size(S|M|L,方塊 56/60/66,圓角 15px,圖示在上、文字在下)

### Btn_Radio box

屬性:state(Default 空心圓 | Selected 環+中心點,用 Primary/Blue/主 色 | Disable 灰)

### Input

屬性:state(Default|Typing|Text|Disabled|Error)、label(Off|On)、icon(Both|Left|Right|None)
尺寸:框高 48 ・ 圓角 8 ・ 水平內距 16 ・ 輸入字 18
各狀態:Default 框border.default/placeholder ・ Typing 框 Primary/Blue/主(聚焦) ・ Text 框border.default/字onSurface ・ Disabled 底disabled.surface/字#888 ・ Error 框 Semantic/Danger + 下方紅色訊息14

## Layout 規則(兩種版型)

共用:螢幕邊距 20 ・ 區塊間距用間距階層 ・ 卡片內距 16–20 ・ 列表間距 12–14
一般:內文 16 / 標題 18 / 圖示 24 / 按鈕高 50 / Nav 44 / Tabbar 83
無障礙:內文 20 / 標題 26 / 圖示 36 / 按鈕高 67 / Nav 59 / Tabbar 137(邊距不變)
規則:元件間距一律用間距 token,不可硬填數字;依目標版型套用對應 layout;無障礙模式同時放大字級、圖示、按鈕與觸控目標,螢幕邊距維持不變。

## 交互規則(團隊已對齊)

- 點按按鈕 → 按下時有視覺回饋(壓下態/變色),放開才觸發動作(送出類動作:點擊後短暫禁用,避免連點重複送出)
- 點進輸入框 → 邊框變主色(Typing 態)、顯示游標(鍵盤聚焦也要有可見的 focus 外框(無障礙))
- 輸入框失焦且內容不符規則 → 顯示 Error:紅框 + 下方紅色錯誤訊息(訊息要說明哪裡錯、怎麼改,不只說「錯誤」)
- 元件為不可用(disabled) → 視覺降低(灰)、不可點、不觸發任何動作(disabled 不該有按下/聚焦回饋)

## 規則(動手時遵守)

1. 一律用上方 token,不可寫死色碼。
2. 需要的 token 或元件不存在時,先停下來問,不要自創或硬塞。
3. Error 的紅色是語意色(Semantic/Danger),不隨品牌主色變。
4. 無障礙:觸控目標 ≥ 44(KIOSK 放大),文字對比達 WCAG AA。
5. 命名以本文件為準(注意:Input 的 label 屬性,Figma 舊稿誤拼為 Lable,正確為 Label)。
