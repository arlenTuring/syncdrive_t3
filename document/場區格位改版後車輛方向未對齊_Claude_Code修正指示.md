# 場區格位改版後車輛方向未對齊：查核結果與 Claude Code 修正指示

日期：2026-10-28。此次要求先查清原因並提供修正指示，不直接修改運行中的車隊。

## 1. 結論與修改方向

這次不是模擬器漏下載新版圖資，也沒有證據顯示使用者少按了一個同步步驟。

問題出在「圖面停車格變橫向，但場域格位仍縱向」時，圖台沒有把真實車頭方向轉成圖面方向。停車中心、格位識別及後軸錨點也必須一併驗證，不能只在畫面把所有車輛旋轉 90°。

使用者先前已明確指定這是版面升級，沒有改變實際道路、站點及調度資料。因此本次預設解法是修正產品圖台的場區顯示映射，保留模擬器使用真實場域座標及方向的行為。不能為了讓橫向示意格好看，修改模擬器的真實 heading、實際位置、碰撞模型或格位公尺範圍。

## 2. 已查核證據

以下為查核時的資料快照，後續車輛可能繼續移動：

- 產品發布圖與模擬器 `data/map.json` 均為 `map-1789194688160-bu1e5q6`、名稱「地圖_20261005」、更新時間 `2026-10-27T16:09:08.756Z`（台灣時間 10/28 00:09）。
- 模擬器 `GET /api/state` 回報圖資 fingerprint `5d57a08a`，與使用者截圖相符。
- H1：圖面 `areaSizePx = { w: 91, h: 47.09 }`、rotationDeg 0，是橫格；場域 x 範圍 -898.10～-890.70（寬 7.40m），y 範圍 -358.07～-343.72（高 14.35m），仍是縱格。
- H2、H5 的場域也約 7.40×14.35m；M3、M4 約 10.40×19.51m，仍縱向。
- E1 場域約 18.17×2.54m，本來就是橫向，不能拿 H/M 的修正把它反轉。
- 查核時 PMS05、PMS06、PMS09、PMS10、PMS11 均回報 heading `1.5707963267948966`（90°）。PMS09／PMS10 是 M3／M4 的整備 service 狀態，速度 0，符合目前場域縱格資料。
- 使用模擬器現有 `collectYardSlots()` 純函式讀取新版圖，H1/H2/H5/M3/M4 得到縱向尺寸、預期停車軸 90°；E1 得到橫向尺寸、預期停車軸 0°。此查核沒有修改圖、重啟車隊或移動車輛。

## 3. 原因鏈與程式入口

### 模擬器：目前依場域資料停車

位置：`/Users/arlen/Desktop/development/syncdrive_t3_simulator`。

- `server.js::syncMapFromTarget()`：以圖資內容 fingerprint 比對，存檔後清除快取並重建 MapSource／TrackGraph；不是只比 mapId。
- `src/mapSource.js::fieldPosition()`：以 `refFieldXM/refFieldYM` 或 `refField*MinM/*MaxM` 範圍中心作為真實座標，刻意不使用圖面 positionMeters。
- `src/mapGeometry.js::collectYardSlots()`：取格位的場域中心及 xMin/xMax/yMin/yMax。
- `src/vehicle.js::parkPose()`、`alignHeadingToSlot()`：依真實格位長邊決定停車方向；parkPose 另處理車身中心與後軸座標偏移。
- `src/fleet.js::assignHomes()`、`savedPoses()`：啟動分格及舊姿態恢復。這次證據不支持把原因直接歸咎舊 runtime；不要刪存檔碰運氣。

### 產品圖台：場區方向映射缺口

位置：`/Users/arlen/Desktop/development/syncdrive_t3`。

- `frontend/src/features/map-editor/vehicles/MapAreaVehicleOverlay.tsx`：已有道路的 drawnDirectionAtField／drawnRotateWithSwingDeg 轉換；場區格位沒有這個轉換，最後退回 `mapVehiclePivotRotateDeg(headingRad, landscape, steeringRad)`，直接按真實 heading 旋轉。結果真實縱向的車，畫在圖面橫格上仍然縱向。
- `frontend/src/features/map-editor/utils/zonePartition.ts`：`zoneLocalField`、`zoneLocalRectToAbsolute()` 處理分區位置與範圍，但真實場域比例與圖面比例可不同。圖面橫格不保證其對應場域也是橫格。
- `frontend/src/features/map-editor/vehicles/parkedVehicleGeometry.spec.tsx`：舊測試有「H/M 格位比車短，允許車身上下突出」的預期，無法證明這次橫格顯示正確，應補新版實際圖資案例。

## 4. 修正前的必要追查

1. 遵守 repository 的 CLAUDE.md／AGENTS.md，先用 Graphify 查詢，再追查場區分類、格位選擇、定位、車身繪製及 replay 的相關 caller。
2. 確認 `yardDecision.slotId`、placement、場區判定真的指向 H1/H2/H5/M3/M4。分開記錄：真實 pose、車身中心、選中格位、圖面中心與最終角度。不能因截圖車身跨界就直接推論停錯格。
3. 比較產品目前啟用圖、發布圖、模擬器載入圖的 ID、updatedAt、fingerprint；發現目標不同才先處理同步。
4. 保存代表案例的最小 fixture：只含必要圖資及去識別化測試姿態，不提交憑證、完整 API state 或車隊 runtime。

## 5. 場區車輛顯示的實作要求

### 5.0 自動映射是必要功能，不是單次修圖

使用者的要求是：往後修改圖面格位、場區位置、大小或方向，儲存並讓畫面載入新版圖資後，車輛必須自動依新版圖資重新映射位置與顯示方向。不能只把目前 H1／M3 等幾個格子的車調好。

- 自動讀取格位及父分區的當前幾何資料與真實場域對應，推導顯示位置、角度及車身中心／後軸錨點；不要求使用者逐格輸入映射角、修改程式或調整每台車。
- 不以固定車號、固定格位名稱、寫死座標或特定地圖版本作映射規則。使用者新增的有效格位也應沿用相同機制。
- 圖資內容變更時，即使 mapId 不變，也必須使相關定位／角度／格位幾何快取失效並重算。請查核 memo、placement cache、圖資事件與版本依賴，不能只依 mapId 或車輛下一筆位置變更才更新。
- 車輛停著、MQTT pose 未改變時，只要產品已載入新版圖資，顯示也要更新；不能等待車輛開出去再停一次。
- 自動化只針對新版圖資的顯示映射，不等於自動發布草稿、不等於允許運行中的模擬器任意換圖，也不把實際位置／heading 改成圖面值。原有發布與安全換圖流程保留。
- 無效或缺少必要對應資料時，提供具體診斷並安全保留原姿態；不能宣稱自動完成卻靜默套用猜測座標。
- 必須加入連續修改測試：同一 mapId，格位縱→橫→縱、移位、縮放、父分區調整；車輛 pose 保持不變，每次新版圖載入後都自動正確映射。另測新增有效格位，不能依賴開發者再加一條特例。

### 5.1 明確分開三種座標／角度

- 真實場域 pose：來源 MQTT，不因版面換色、縮放、格子變橫直而修改。
- 圖面格位：使用當前地圖的實際 layout、areaSizePx、rotation 與父分區轉換。
- 車輛素材自身的正向／後軸錨點：使用現有車輛定義與 helper，不能假設每個素材的 0° 都相同。

### 5.2 已確認停妥的格位顯示

對已可靠識別格位、非行駛、非道路排隊的停妥車輛，計算：

1. 真實格位長軸角 `fieldAxis`，目前無旋轉的 AABB：寬大於高為 0；高大於寬為 π/2。若資料已有可靠的明確場域姿態則使用它，不從圖面 rotation 猜真實場域角。
2. 圖面格位長軸角 `drawAxis`，包含格位與父層實際顯示旋轉；依現有圖面 Y 向下、場域 Y 向上的轉換處理符號。
3. 將真實 heading 相對 fieldAxis 的正反方向映射到 drawAxis。真實正向／反向差 180°，圖面也必須保留正反，不能所有停車車頭一律朝右。
4. 用既有車輛素材角度 helper 得到最終 container rotation，避免兩次補償 90°。
5. 車身中心映射到格位中心，再按新顯示角度套正確後軸／素材錨點。不能轉完車身仍沿舊後軸偏移，造成中心跑掉。

此處只提供數學語意，請按現有 helper 的坐標慣例實作與測試，不能把 `heading + π/2` 硬貼所有車輛。

### 5.3 行駛及狀態邊界

- 不能把「速度 0」當成已停妥：故障、紅燈、交通阻塞、進格途中也可能為 0。
- 使用既有 yard classification、格位識別及任務狀態，必要時做最小修補；避免引入另一套不一致的格位判定。
- 尚在進出格位、道路、交叉區的車輛沿用行駛位置／方向，不直接吸附格位中心或翻轉。
- H/M 適用映射，E/W 也由同一算法自然算出；不按 PMS 車號或格位字首硬編角度。
- 無法確定格位或資料不足時，保留原始真實姿態及診斷，不硬吸到最近一格。
- 正向、反向、正方形格、缺 heading、格位旋轉、格位重疊邊界須有確定性 fallback，說明採用依據。

### 5.4 車身尺寸與圖面留白

- 不改真實車長／車寬或碰撞體積來配合圖面。
- 若圖面以固定車輛符號呈現，沿用既有一致的符號尺度；不得只把 H/M 的車壓扁或任意縮小而充電格不一致。
- 先驗證新版 91×47.09 格位在正確方向下是否容納既有符號。只有仍確實無法容納時，才說明是符號尺度或留白問題，不以真實場域「縱格高」當作圖面溢出的合理化。

## 6. 模擬器是否需要修改

本次既有證據顯示模擬器的場域姿態與地圖 refField 一致，先修產品圖台。不要先改模擬器 heading。

若追查發現以下獨立缺陷才做最小模擬器修正，且在交付分開列出：

- 同步後 MapSource／yardSlots 仍是舊圖；
- 真實格位 refField 已改變，但 parkPose／恢復姿態仍使用舊位置；
- 訂單指定 M3 卻停到別格，或後軸換算造成車身中心不在真實格中心；
- 既有協議有可靠 slot ID 但回報錯誤。

不可為本次純顯示修正新增 MQTT 欄位、虛構 slot identity、修改導航點、重寫所有 route-paths 或刪舊訂單。如果真的缺契約再提出具體缺口與相容方案。

## 7. 測試與驗收

1. 以目前新版圖資 H1/H2/H5/M3/M4 作回歸：field 長軸縱向、draw 長軸橫向、真實 heading ±90°，畫面車身長軸必須橫向，車身中心在正確格中心。
2. E1 作對照：真實及圖面皆橫向，既有正常方向不應被再次轉 90°。
3. 每例驗證正反兩個車頭方向，不能只驗證外接框。
4. DOM／幾何測試包含真正車輛素材、後軸偏移及旋轉後 bounding box；不能只測某函式回 0°。
5. 父分區調尺寸、格位旋轉、非等比場區圖面、100%／300% 縮放、缺 heading 與方格 fallback。
6. 進出格位、停紅燈、故障停路上案例不被吸附或強制轉向；道路車輛顯示不退步。
7. 真實 MQTT pose、模擬器 heading 與交通碰撞體在修改前後不因圖面改版改變。
8. 測試場景內修改圖面格子尺寸、儲存／發布並同步後，可見車輛映射更新；測試 fixture 可驗證，不為截圖改線上車隊位置。
9. 現有 `parkedVehicleGeometry.spec.tsx` 與其他 caller 的有效中心／尺度測試保留；只更新與新圖面語意不符的舊期望。
10. 執行相關幾何／車輛渲染測試、型別檢查及 build；若模擬器有改才跑對應 slot／parkPose／startup 測試。
11. 提供同圖同縮放前後截圖，標示實際格位 ID、真實 heading、映射後圖面角、車身中心偏差；不得只用靜態示意 HTML 驗收。

## 8. 使用者正常操作流程與交付

純版面變更應是：編輯圖面 → 儲存並發布／啟用正確圖資 → 產品載入新版 → 模擬器在允許換圖的停止狀態同步 → 啟動時使用新版圖。現有模擬器禁止車隊運行或重播執行期間換圖，是既有一致性保護，不要移除此限制。

此案例已確認新版圖確實載入，所以不要求使用者反覆同步、清庫、重新登入或刪 runtime。

若實際停車場物理格位也從縱向改成橫向，那是另外的真實圖資變更，需要明確更新場域尺寸／停車方向及進出路徑，不是只調畫布矩形即可。本次不預設使用者做了這件事，也不修改實際場域資料。

完成後追加交付記錄：根因、修改檔案、哪些是顯示層、模擬器是否有改及理由、測試結果、真實畫面證據、未驗證部分與回復方式。遵守 Graphify 更新規則。不自動部署 GCP、重啟車隊或 commit／push；保留其他尚未提交變更。

## 9. 修正交付（2026-10-28）

### 根因
圖台 `MapAreaVehicleOverlay.tsx` 只有道路方塊會依「圖面畫出來的方向」轉車頭；停在格位裡的車退回 `mapVehiclePivotRotateDeg(heading)`，直接照真實 heading 轉。H1–H5、M1–M4 圖面改成橫格（91×47.09）、場域仍是縱格，車就直立地橫跨在橫格上。模擬器、圖資同步、格位判定都正常（查核時車的 `data-yard-slot` 與格位一致、真實 heading 90°）。

### 修改（全部是顯示層，模擬器未改）
- 新增 `frontend/src/features/map-editor/vehicles/yardSlotDisplayHeading.ts`：`mapYardSlotHeading(slot, heading)`。
  - fieldAxis：格位 refField AABB 寬>高為 0、高>寬為 π/2。
  - drawAxis：格位 areaSizePx 長軸，加上格位自己的 rotation（CSS 順時針 → 區域座標取負號）。
  - delta = drawAxis − fieldAxis，取在 (−π/2, π/2]，剛好 90° 固定取 +π/2；顯示 heading = 真實 heading + delta。正反車頭仍差 180°，格內小偏角保留。
  - 正方形（長寬差 ≤ 2%）、缺場域範圍、缺圖面尺寸、缺 heading：不換，回原 heading 與原因。
- `MapAreaVehicleOverlay.tsx`：只對已由中心端判定在格位（`location_kind: FACILITY`＋格位代號，既有 yardClassification，不看速度）的車套用；顯示 heading 再交給既有 `mapVehiclePivotRotateDeg`（含 landscape 處理），車身中心照舊用 `computeRearAxleAreaLocalForBodyCenterAt` 以新角度回推後軸，置中在格位中心。道路、進出格、出廠排隊的車不變。DOM 新增診斷 `data-yard-heading="原因:真實heading>delta"`。
- 每次 render 都從當前圖資算；換圖資（同 mapId 內容變更）時 areas 物件換新、placement 快取的 mapKey 也換新，車停著不動畫面也會重算。沒有寫死車號、格位代號或座標。
- `frontend/src/features/map-editor/utils/auditMapData.ts`：拿掉「場域長邊要跟圖面長邊同方向」這條檢查（現在由圖台換算，不再是錯誤）；`publishedMapHealth.spec.ts` 測試名稱同步。其他檢查（超出分區、重疊、zoneLocalField 一致）照舊。

### 測試
- `yardSlotDisplayHeading.spec.ts`（6）：直→橫轉 90°、正反相反、方向一致不轉、小偏角保留、格位旋轉、正方形與缺資料 fallback、90° 平手規則。
- `parkedVehicleGeometry.spec.tsx` 新增 4（真實車輛模型、後軸偏移、最終 DOM 四角）：fixture `__fixtures__/yard-slots-20261028-landscape.json`（發布圖只留分區與格位）。
  - H1/H2/H5/M3/M4 × heading ±90°：車身 88×26.4 橫向、中心在格中心（誤差 < 0.05 px）、上下不超出格子；正反車頭差 180°。
  - E1 × heading 0/180°：delta 0，維持原方向。
  - 同一份圖連續修改（車不動）：橫→直→移位縮放→格位旋轉 90°→回橫，每次都重新映射並置中；新增有效格位 H9 自動套用。
  - 缺 heading 置中不換；未被中心端判定的車不套用。
  - 舊 2026-10-15 fixture 的 8 個測試不變全過。
- vehicles 目錄 vitest 全過（含 publishedMapHealth）；`tsc -b` 通過；`vite build` 通過；新檔 eslint 乾淨（MapAreaVehicleOverlay 既有 11 個 lint 錯誤與修改前相同）。
- 全套：node:test 7 個、vitest `RunHistoryPage「此刻」` 1 個失敗，皆為修改前既有、與本次無關。

### 真實畫面
本機即時圖台（同圖同縮放，擋掉所有非 GET 請求，只讀）：
- 修改前：PMS05@H1、PMS11@H5、PMS09@M3、PMS10@M4 rotate 90°（直立跨格）；PMS03@E3、PMS04@E4 rotate −180°。
- 修改後：H/M 四台 rotate 0°（`mapped:90.0>90.0`，橫向置中），E3/E4 仍 −180°（`mapped:0.0>0.0`）；格位中心座標（data-placement）前後完全相同。
- 截圖：`.dev/backups/20261028-hm-label-color/yard-before-after.png`（上：修改前，下：修改後）。
- 真實 MQTT pose、模擬器 heading、碰撞體未動；沒有重啟車隊或模擬器。

### 未驗證
- 300% 縮放與父分區旋轉（目前圖資分區沒有旋轉欄位在用）只以幾何測試涵蓋，未截圖。
- 回放頁（replay）共用同一個 overlay，未另外截圖。

### 回復方式
還原 `MapAreaVehicleOverlay.tsx` 的 `yardHeading`／`displayHeadingRad` 一段並刪 `yardSlotDisplayHeading.ts` 即回到照真實 heading 畫；`auditMapData.ts` 的長邊檢查可從 git 還原。
