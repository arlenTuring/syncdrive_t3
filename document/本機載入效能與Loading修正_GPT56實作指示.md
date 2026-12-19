# 本機載入效能與 Loading 修正：GPT 5.6 實作指示

> **最新追加：第十節為 2026-10-28～29 的本機查核與 Claude Code 修正任務，請優先閱讀。** 使用者已指定重點是「切頁／查清單」與「即時圖台更新、拖拉、縮放」。第九節是先前交付歷史，不代表此次卡頓已解決；本次沿用同一文件，避免重複版本。

本文件是本次效能修正的單一交付版本。請直接完成程式修正與驗證，不只回覆建議；先讀目前程式與專案規範。不得覆蓋其他工作中尚未提交的修改。範圍是載入效能與載入狀態，不重做介面或變更既有業務規則。

## 一、目標與原則

使用者在本機切換頁面、讀取清單時開始明顯看到 Loading。請分開處理：

1. 首次進入網站及頁面，前端程式載入、解析與執行的成本。
2. 真正的 API、資料庫查詢延遲。
3. 已有資料的背景更新，卻讓整張清單重新顯示 Loading 的體感問題。

保留目前網站設計、權限、即時更新、篩選、分頁、影像播放及事件確認流程。不得僅增加延遲後才顯示 Loading，或刪除即時更新來掩蓋問題。沿用既有 React、元件和測試工具，不為本次修正導入新的全站資料框架。

## 二、已確認的診斷基線（2026-10-21，本機單次診斷）

以下是觀測樣本，不是完整壓力測試，也不是瀏覽器完整呈現時間。修改前請重新測量，避免把已變動的環境當成現況。

### 已登入 API 測量

經既有登入 API 驗證成功後，以同一個記憶體 Cookie session、直接連線本機 backend 3000 port，逐項取三次完整 HTTP 回應。沒有列出資料內容或憑證。

| API | 三次耗時（ms） | 結果 |
| --- | --- | --- |
| `/syncdrive-api/auth/me` | 4.1、4.1、3.6 | 200 |
| `/syncdrive-api/video/sources?page=1&pageSize=20` | 10.1、7.3、7.4 | 200 |
| `/syncdrive-api/video/source-tags` | 6.8、4.1、4.2 | 200 |
| `/syncdrive-api/video/storage-status` | 15.5、8.2、13.1 | 200 |
| `/syncdrive-api/events/live?bucket=pending&limit=20` | 284.2、15.3、11.6 | 200 |
| `/syncdrive-api/events/live?bucket=confirmed&limit=20` | 14.4、12.2、12.5 | 200 |
| `/syncdrive-api/events/options` | 14.3、6.3、6.0 | 200 |
| `/syncdrive-api/logs/options` | 5.9、5.1、5.0 | 200 |

待確認事件第一次明顯較慢，尚未由這次測量定位到特定 SQL。必須追查，不可宣稱資料庫是唯一原因。以上未經 Vite proxy、未包括瀏覽器渲染，不能據此宣稱頁面只有 10ms。

先前未登入測量：`http://localhost:5173/` 約首次 45ms、後續 2ms；auth/me 約 3–4ms。Vite 當時監聽 IPv6，`127.0.0.1:5173` 連線失敗，不能因此認定前端服務停止。

瀏覽器連線工具後續不可用，因此本輪沒有取得登入後的 Network waterfall、實際畫面載入時間或影片。請實作者補齊瀏覽器驗證。

### 程式確認

- `frontend/src/App.tsx` 靜態匯入 `ScheduleManagementApp`。
- `frontend/src/features/schedule-management/index.tsx` 靜態匯入地圖編輯器、班表、媒體、影像、事件、日誌、帳號等大量頁面。
- 因此登入前就可能牽涉整個業務模組依賴圖，Vite 開發環境尤其需要量測首次編譯成本。原始碼依賴圖不等於實際下載量，不可用原始碼檔案數冒充 Network 結果。
- `frontend/src/features/video/VideoResourcesPage.tsx` 使用包含 `reload` 的 requestKey，比較 loadedKey 決定 loading；30 秒 interval 和來源 invalidation 都增加 reload，會重新進入 loading。
- 該清單請求失敗分支有 aborted 檢查，成功分支沒有對應檢查。需確保舊回應不覆蓋新查詢。

### 資料庫與主機確認

當時資料庫約 3875MB，`vehicle_history_frames` 約 3363MB。`security_event_logs` 約 317MB，但 live rows 只有 15；`operator_action_logs` 約 100MB，但 live rows 很少。這是資料關聯膨脹的重要線索，精確原因仍需確認。

事件計數條件查詢的 EXPLAIN ANALYZE 曾顯示：掃描 15 rows 卻讀取 10339 個 shared buffer 頁，約 73ms；使用既有待確認索引的 top-N 查詢約 0.289ms。不可用這個結果直接認定目前 live API 全部耗時都來自同一條 SQL，需對照實際執行路徑。

當時 pg_stat_activity 沒有其他長時間活動查詢或鎖等待，Postgres／MediaMTX 健康。沒有執行中的宿主機 FFmpeg，不能指稱轉碼是現行主因。

Mac 當時記憶體使用約 15GB、壓縮約 7GB、swap 使用約 13.5GB，磁碟剩約 30GiB（93% 使用）。這可能增加系統延遲，但 swap 累積量本身不能證明每個請求慢。必須把主機壓力與應用程式問題分開記錄。不得自行停止使用者其他程式、清除資料或重啟 Docker。

## 三、第一優先：修正清單背景更新與請求競態

先修改 `frontend/src/features/video/VideoResourcesPage.tsx`，並追查 `ListState` 的呼叫方式。請先讀共用元件的所有使用者，避免為單一頁面改壞全站。

### 必須實作的行為

1. 分開「資料語意識別」和「重新抓取觸發」。資料識別包含實際已套用的條件、頁碼、必要的使用者與權限範圍；reload 只觸發抓取，不代表另一組查詢資料。
2. 分開 initial loading 與 background refreshing。同一組條件已有成功資料時，30 秒更新、資料失效通知或更新後重新查詢，不得清空表格或用整頁 Loading 取代既有資料。
3. 初次進頁、首次查新條件且沒有該條件資料時，可以顯示目前網站一致的 Loading。不能把上一組篩選結果冒充成新結果；若保留過渡資料，必須清楚表示正在更新，且禁止針對誤認的資料操作。
4. 背景錯誤時保留同條件最後成功資料，提供簡短重試提示；首次失敗則顯示錯誤，不能顯示「無資料」。成功後清除錯誤。
5. AbortController 加上必要的請求代次／有效性判斷，成功與失敗都須防止過期回應寫入。快速改條件、換頁、卸載、帳號切換及權限撤銷均須正確。
6. 相同查詢背景更新期間收到多個 invalidation，合併或排隊最多一次後續更新，避免請求風暴與不斷 abort 導致拿不到結果。手動查詢新條件仍需立即生效。
7. 無列表權限時不得跑列表輪詢。頁面卸載時移除 timer、訂閱與請求。瀏覽器隱藏／恢復的刷新策略遵循現有模式，不新增第二套全域輪詢器。
8. 保留真實狀態即時性與 30 秒保底刷新；不要透過關閉來源狀態通知解決閃爍。

在其他清單頁搜尋相同 loadedKey/requestKey/reload 或「每次 fetch 清空資料」模式，只修正實際存在的同類問題，並逐頁列出。不要全面改寫所有 API hook。事件列表的新事件、確認後移入已確認，以及歷史查詢預設空白的規則都必須維持。

## 四、第二優先：縮小登入與單頁首次載入成本

檢查 `frontend/src/App.tsx`、schedule-management shell 與其間接依賴，使用現有 React.lazy、動態 import、Suspense，建立真正按需載入的頁面邊界。

1. 登入頁不要因 App 的頂層 static import 預先載入所有業務頁。確認 AuthContext／共用元件沒有反向匯入整個 shell。
2. 登入成功才載入 shell；shell 只載入當前使用中的頁面。優先拆開地圖編輯器、影像、媒體、事件、日誌、各班表頁。
3. named export 頁面用正確的 lazy adapter；純型別用 import type。檢查 barrel re-export 或共用 helper 是否把重模組拉回主 bundle。
4. 維持現有導覽、權限檢查、錯誤邊界、CSS、頁面深連結、模組儀表板及影像歷史跳轉。Suspense 放在內容區，不能把側欄與整個外殼反覆卸載。
5. 不要在模組頂層建立 websocket、timer 或讀資料作為補救。既有訂閱的生命週期須保留。
6. 動態 import 自然會快取模組；不要為此把所有頁面同時 mount 隱藏。影像播放器與 worker 不能因隱藏頁面仍持續運作。
7. 若首次操作仍慢，以 waterfall 與主執行緒分析決定是否需要小範圍預載。不要登入後立即 preload 全站，抵消分包效果。
8. 分別測 Vite dev 與 production build/preview；不要用開發模式首次轉換速度代表正式站表現。

## 五、第三優先：追查事件冷查詢與資料庫成本

檢查 `backend/src/event-log/events.service.ts` 的 live、計數、options 與其 SQL，並比對前端單次進頁實際發出哪些 API。

1. 測 pending／confirmed 第一次與後續查詢；拆分權限、SQL、序列化耗時。可用既有 logging 或本機暫時量測，不記錄密碼、session、影像連線認證或完整敏感 payload。
2. 對實際 SQL 使用 EXPLAIN (ANALYZE, BUFFERS)，記錄索引、掃描頁數、執行時間。查驗既有索引及 migration，沒有證據不要再加重複索引。
3. 確認列表是有界分頁／游標，沒有逐列查詢、重複取 options 或無條件掃描所有 detail。獨立請求在不改語意時可並行，不得移除必要的真實總數。
4. 對膨脹關聯提出具體維護方案：列出 heap/index 大小、估計 live/dead tuples、autovacuum 設定、最近 vacuum/analyze 與批次測試資料清理路徑。
5. 一般 VACUUM (ANALYZE) 可改善可見性與統計，但不保證縮小實體檔案；VACUUM FULL 會重寫資料並需強鎖。不得把 VACUUM FULL／REINDEX／刪資料加入啟動流程、自動部署或未經安排直接執行。
6. 若仍需重寫或重建索引，先完成程式修正，另外交付針對實際表名的維護命令、備份／鎖影響／可用空間／驗證方案。不要為了測試另造大量事件再刪除，讓資料庫再次膨脹。
7. 查明測試或資料清理是否只大量 DELETE 後留下索引／空頁，並將測試資料與日常本機資料隔離。不得刪除真實事件、稽核日誌或軌跡解決容量問題。

`auth/me` 本次約 4ms，不能優先透過長時間權限快取換速度。若量測指出每請求查權限成為瓶頸，仍須保持帳號停用、角色變更與 session 撤銷即時生效。

## 六、影像與其他候選路徑

- `backend/src/video/video-reconciler.service.ts` 有週期 reconcile／probe，但 writeStatus 在狀態未變時不會每次推送 invalidation；不得錯誤認定每 10 秒就必然推送全站刷新。
- `backend/src/video/video-storage.service.ts` 的 status 路徑含檔案系統及資料庫統計。本次只約 8–16ms，先量測，不要先拆服務。若確有同步阻塞或每次昂貴全量聚合，再做最小修改並維持容量告警正確。
- `frontend/src/features/log-management/LogPage.tsx` 的 options/default query/data 是否有必要的串行依賴，需依實際邏輯判斷；可以獨立的才並行。
- 本次不更換串流協議、編碼器、錄影格式，也不調整事件業務語意。

## 七、測試與驗收

沿用目前前後端測試命令。先讀 package.json 與測試架構，為新增請求狀態邏輯補上有意義的測試，不寫只檢查程式文字的測試。

### 自動化必驗

- 同條件首讀成功後，timer／invalidation 更新期間既有資料持續顯示；回應後正確更新。
- 快速從條件 A 切到 B，即使 A 最後才完成也不能覆蓋 B；過期錯誤不能清除新請求的成功狀態。
- 背景更新失敗保留資料並可恢復；首次錯誤與空結果呈現不同。
- 連續 invalidation 不造成無界請求；卸載、登出、換帳號、權限撤銷均無殘留訂閱或舊資料洩漏。
- pending／confirmed 轉移、歷史查詢初始空白與手動查詢不被優化破壞。

### 實際瀏覽器必驗

1. 冷啟動及暖啟動分開：登入頁、登入後第一頁、影像資源、事件清單、日誌，記錄點擊到內容可操作時間、API 耗時、請求數與傳輸量。
2. 影像資源頁保持至少 65 秒，確認跨兩次保底刷新不閃回 Loading；再模擬一次真實來源變更。
3. 利用測試端延遲／受控回應驗證 1 秒慢請求與錯序回應，不改正式 API 的正常延遲。
4. 確認登入頁與事件頁的 Network 不會預先請求未使用的地圖編輯器及全部媒體／影像頁實作。保留必要共用依賴即可，不用追求零共用程式。
5. 跑型別、相關 lint、相關測試及 production build；較廣檢查若因既有錯誤失敗，區分既有與本次新增，不要隱瞞或順便改無關功能。

量測請保持同機、同資料、同啟動模式。每條關鍵 API 至少 10 次，報首次值、後續中位數與範圍；樣本不足不要宣稱 p95。不要以清空 DB 或停止使用者工作程式製造不公平的前後比較。

### 完成門檻

- 同條件背景刷新不再取代既有表格，且資料仍會更新。
- 登入／各頁面形成有效按需載入邊界，有 Network 或 bundle 依賴證據。
- 對事件初次延遲提出實測定位與已落地修正，或明確列出剩餘維護步驟和影響，不能宣稱未執行的資料庫維護已完成。
- 列出修改檔案、前後數據、測試結果與剩餘限制。不得僅以「加快了」「應該改善」作結。

## 八、交付要求

提交程式修正及精簡驗證紀錄，更新本文件末尾的完成紀錄即可，不再另外產生多份互相矛盾的效能指示。若未獲部署指示，完成到本機可檢視即可。

登入帳密由使用者另行提供，測試以執行環境注入或既有登入方式使用。不得寫入版本庫、文件、HAR、截圖、瀏覽器 console、測試 fixture 或命令輸出。不要為了量測關閉認證或擴大權限。

## 九、完成紀錄（2026-10-22）

### 已完成修改

- 新增 `frontend/src/lib/useCoalescedQuery.ts`，把資料條件與刷新觸發分離；同條件背景更新保留既有資料，連續失效只補跑一次，條件切換／卸載／權限停用會中止舊請求，成功與失敗回應都受請求代次保護。
- 影像資源、媒體分組、媒體排程三個實際存在相同問題的清單改用上述生命週期。影像資源仍保留 30 秒保底及既有資料失效通知；無列表權限時不查列表、標籤、不設 timer 或失效訂閱。
- `App.tsx` 於登入後才動態載入 shell；schedule-management shell 將圖資、班表、媒體、影像、事件、日誌、帳號及其他業務頁面改為 `React.lazy`。Suspense 只包內容區，側欄不因切頁卸載；圖資首次開啟後仍沿用原本保留掛載的行為。
- 事件 live 列表、精確計數及時區查詢改為並行；精確計數由會掃完整 heap 的 `FILTER aggregate` 改成可分別使用待確認／已確認部分索引的純量子查詢。計數仍包含舊資料中 `acknowledged_at IS NULL` 的已確認事件。
- 新增 `20261026-event-confirmed-index.sql` 及部署順序，補上涵蓋全部已確認事件的部分索引；沒有修改已發布 Migration，也沒有執行刪資料、VACUUM FULL、REINDEX 或正式部署。
- 檢查影像背景服務：reconciler 的 `writeStatus` 只在狀態改變時送失效通知，並非每 10 秒固定刷新全站；storage status 路徑保留原樣，本次沒有以未證實的推測拆服務。

### 同機實測

- 修改前事件精確計數 SQL（12 次）：首次 55.79 ms；後續中位數 2.92 ms、範圍 2.33–4.53 ms。暖查詢 EXPLAIN 為 Seq Scan，15 live rows 仍讀取 10,339 個 shared buffers，執行 2.343 ms。
- 修改後同語意 SQL（12 次）：首次 10.17 ms；後續中位數 0.83 ms、範圍 0.74–2.00 ms。暖查詢 EXPLAIN 使用 pending／confirmed index-only scans，17 個 shared buffers，執行 0.076 ms。樣本不足，未宣稱 p95。
- `security_event_logs`：15 live／15 dead，heap 81 MB、index 236 MB、總計 317 MB；最近 autovacuum／autoanalyze 為 2026-10-21，累計 autovacuum 41 次。`operator_action_logs`：80 live／7 dead，heap 68 MB、index 32 MB、總計 100 MB，統計中沒有最近 vacuum／analyze 時間。這證明關聯仍有歷史膨脹，但不是本次直接刪除資料或重寫表的理由。
- production build 的入口 JS 為 526.23 kB（gzip 198.43 kB）；修改前診斷產物是約 5.4 MB 的單一入口。影像資源 56.33 kB、事件 25.88 kB、日誌 9.66 kB、播放器 601.64 kB、地圖／編輯器等均為獨立按需 chunk。入口沒有靜態包含這些頁面 chunk。
- 實際瀏覽器進入事件頁時，只有內容區短暫顯示「正在載入頁面」，側欄持續存在；影像資源頁連續停留 70 秒、跨過兩次 30 秒保底刷新，清單維持兩列且沒有閃回 Loading。瀏覽器控制介面未提供 fetch/performance API，因此沒有捏造登入後 Network API 十次數據；API 前後數據以上述同機、同資料 SQL 實測呈現。

### 自動驗證

- 新 hook：4/4 通過，涵蓋背景保留、A→B 錯序、首次／背景錯誤、連續失效合併、權限停用中止及重新啟用不沿用舊資料。
- 媒體分組／排程相關：13/13 通過；影像全螢幕既有回歸：5/5 通過。
- 後端 event-log：2 suites、15/15 通過；新增測試確認兩種部分索引條件與歷史空確認時間仍計入總數。
- 本次變更檔案的 ESLint 通過；前端 production build、後端 Nest build 均通過。
- 較廣前端測試另有既有失敗：node:test 711 項中 4 項（facility bounds 2、zone partition 1、task move start 1）；Vitest 543 項中 1 項（RunHistoryPage 測試仍假設舊 native datetime-local）。全站 lint 仍有 631 個既有問題；本次新增／修改檔案已獨立檢查通過，未順便改動無關功能。
- Migration 已在隔離 transaction 的暫存 `security_event_logs` 表執行並檢查索引定義後 rollback，沒有修改或清理正式資料。

### 尚未執行的維護與限制

- 本次未獲部署指示，因此只完成本機程式、建置、隔離 Migration 與瀏覽器檢查，沒有部署或操作 GCP。
- 若要改善統計與可見性，可先在備份及監看下執行 `VACUUM (ANALYZE, VERBOSE) security_event_logs;` 與 `VACUUM (ANALYZE, VERBOSE) operator_action_logs;`；這只讓空間可重用，不保證歸還作業系統。
- 若確定需要回收膨脹索引，維護窗內先確認可用空間與備份，再評估 `REINDEX TABLE CONCURRENTLY security_event_logs;`／`operator_action_logs;`。heap 縮檔需另行評估 pg_repack 或會持有強鎖的 VACUUM FULL；本次沒有自動化或執行這些高影響操作。
- production build 仍提示播放器、路線與部分地圖 chunk 超過 500 kB；它們已離開登入入口，未在沒有 waterfall 證據下進一步拆分。

## 十、2026-10-28～29 再次查核：切頁／清單與圖台卡頓（交付 Claude Code）

### 10.1 任務目標與範圍

使用者已確認最慢的操作是：切換頁面／查詢清單，以及即時圖台更新、拖拉、縮放。請直接完成下述修正、回歸測試與實際瀏覽器效能驗收，不只回覆建議。先修已確認缺陷，再依 profile 處理昂貴演算法，不能憑猜測全面重構。

保留現有 UI、權限、班次分類、排序、精確總數、查詢條件、事件確認、歷史頁首次空白、紅綠燈、車輛定位與格位自動映射。不能靠清資料、關閉即時功能、拉長 Loading 延遲或把倒數降成數秒一跳掩蓋卡頓。不修改訂單／車隊／營運時鐘，不自動部署 GCP 或重啟正在運行的服務。

### 10.2 觀測結果：哪些已證實，哪些尚未證實

1. **服務並非整體無回應。** 查核樣本：backend 根路徑約 21ms；模擬器 `/api/state` 約 15ms（約 7KB）。這是基本回應，不是已登入業務 API 的完整頁面耗時，不能拿它證明所有後端都快。
2. Vite 監聽 IPv6 localhost：`127.0.0.1:5173` 拒絕連線，但 `localhost:5173` 正常。網站文件三次約 387／32／27ms，main.tsx 約 8～13ms。**不要把 IPv4 探測失敗誤認前端掛掉。** 未登入的 auth/me 只是 authenticated=false，不算已登入查詢測量。
3. DB 取樣時沒有其他 active 查詢、未觀察到鎖等待；產品 node CPU 當時低於 1%，Postgres 容器約 4.12%。瞬時取樣不能排除尖峰，但不支持直接宣稱資料庫鎖死或 CPU 長期滿載。
4. 資料規模：operation_orders 約 9,802 筆、60MB；vehicle_history_frames 約 6,449,907 筆、7,703MB；security_event_logs 約 7,011 筆、317MB。磁碟當時約 33GiB 可用、93% 已用。這些是容量背景，**未證明歷史資料表造成切頁查詢變慢**，不可因此刪資料。
5. 已在使用者 Chrome 本機頁面確認顯示班次運行紀錄，控制台取樣未出現 error／warn。瀏覽器工具未提供完整 Network／Performance 時序，本次沒有取得 long-task、FPS、React commit 或真實互動延遲數據；Claude Code 必須補齊。
6. 有一次未登入 Socket.IO 取樣 12 秒收到 0 筆失效通知，但後端要求登入後加入 invalidate room，**該樣本不能用來證明實際頁面沒有通知、沒有請求風暴**。不要繞過驗證取得事件，應用正常登入測量。

### 10.3 已實際重現：圖台失效通知造成飢餓等待

入口：`frontend/src/features/dashboard/elements/useWidgetData.ts`。

目前邏輯收到每個重疊 tag 的失效通知就：

- 把 `validFrom` 推到下一個請求序號，導致已送出但還未完成的結果不能顯示；
- 清掉 `lastGoodData`；
- 取消上一個 debounceTimer，再排 200ms 後重查。

因此通知若持續每 100ms 一次，重查會一直被延期；首次請求同時已失效，畫面可能一直 loading，直到至少 200ms 無通知才會再查。

**隔離重現已直接呼叫真實 useWidgetData，而非重寫一份相同算法。** 用 React createRoot、Vitest fake timers，mock 資料請求、事件 bus 及時鐘；首次請求送出後，通知使其回應失效，再每 100ms 注入一次、連續 10 次：資料請求數仍是 1、loading=true、資料空白。停止通知 201ms 後，第二個請求才開始並成功顯示。

此診斷測試 1/1 通過，證明問題條件可重現，**不是已量到線上當時每秒一定 10 筆通知**。臨時測試已從 repository 移除；查核當下副本在 `/tmp/syncdrive-useWidgetData-investigation.spec.ts`，不可假定交付時仍存在，請按此案例建立正式回歸測試。

### 10.4 已確認的其他資料處理問題

#### A. 班次清單每則通知直接重查，沒有併發／錯序保護

- `frontend/src/features/shift-records/components/ShiftRecordsListPage.tsx` 的失效訂閱命中 `table:operation_orders` 或名稱包含 operation 的 tag 就立刻 `load({silent:true})`。
- load 沒有 single-flight、dirty queue、AbortSignal 或查詢世代保護；每個回應直接 setItems/setTotal。快速切篩選／分頁時，舊回應可能覆蓋新條件；高頻通知會造成重疊查詢。
- 「silent 不顯示 Loading」只改善閃爍，**沒有減少重複資料處理**。
- API 入口 `frontend/src/features/shift-records/api/shiftRecordsApi.ts::fetchShiftRecordList()` 目前未帶中止訊號。
- 專案已有 `frontend/src/lib/useCoalescedQuery.ts`，先評估重用，不新增第二套全站資料框架。

#### B. SQL 快取失效會丟掉仍進行中的共享請求

- `frontend/src/features/dashboard/store/useDataSourceStore.ts::clearDatasourceQueryCacheForTags()` 會刪 `inflightQueries` 的項目並增加 queryGeneration，但原請求仍在執行。下個呼叫者找不到它，就再送一支。
- 世代號可避免舊結果寫回快取，但無法限制同 SQL 同時有多少請求；持續失效可能放大 backend／DB 工作量。
- `queryGeneration` 與 `useWidgetData` 的 `restShared` 尚無完整生命週期／容量回收；這是靜態可見風險，**尚未量到實際 heap 洩漏量**，請依實測決定最小修正。
- REST 共用的 2 秒重用與業務失效必須一致，不能硬失效後又拿同一份舊 Promise／舊結果冒充已更新。

#### C. 班次清單預設查詢反覆掃表

入口：`backend/src/order/order.service.ts::listOrders()`、`order-business-kind.ts::orderBusinessKindSql()`。

目前 `getCount()` → `getMany()` → `displayTimeZone()` 串行執行。主清單以 CASE／JSON 業務分類條件篩選，再依 planned_start DESC NULLS LAST、created_at DESC 排序。查核使用相同分類函式生成 WHERE，於唯讀 transaction 直接測 count 與 SELECT o.* LIMIT 20，**不是完整 HTTP 端到端測量，也未含 DTO／時區處理**。

| 查詢 | 首次 | 後續 9 次中位數 | 後續範圍 | 暖 EXPLAIN |
|---|---:|---:|---:|---|
| 主清單 count | 362.88ms | 65.12ms | 46.09～476.43ms | Seq Scan，讀 7,302 shared-hit blocks，execution 約 19.8ms |
| 最新 20 筆 | 51.16ms | 33.72ms | 17.72～189.58ms | Seq Scan＋top-N heapsort，讀 7,302 blocks，execution 約 39.9ms |

兩支查詢各掃約 9,807 rows，分類通過 9,521；LIMIT 20 的 SQL 結果 JSON 約 33,538 bytes。計畫估計通過 147 rows，與實際差很大。這顯示分類條件估計／索引使用有優化空間，但不能據此直接宣稱所有慢頁都是它造成。10 個樣本不宣稱 p95。

### 10.5 修正順序一：有界請求調度，消除飢餓與錯序

請先落實以下行為契約，重用／最小擴充 useCoalescedQuery 等既有能力：

1. **語意 key** 包含條件、分頁、資料來源／後端、帳號權限範圍及營運日／重播 run（若查詢有使用）；不能混入每次 reload 計數。
2. 每個 key 最多 1 個有效網路請求，期間的多次 soft invalidation 只設 `dirty=true`。完成後若 dirty 就補查一次，不為每則訊息排一個請求。
3. 首次載入立即啟動；後續採有界節流，預設 500ms 內合併。連續通知也必須有 maxWait，不能要求訊息停止才開查。不得用新的無限 trailing debounce 取代舊問題。
4. 在 1 秒請求延遲＋每秒 10 筆通知下，仍須持續取得可用的新快照，不能永遠 loading、每筆都取消或每筆都另發請求。
5. **分開 soft 更新與 hard 邊界**：一般遙測／ETA 更新可合併並保留先前有效畫面；登出、撤權、後端／條件切換、刪除／清空／重播換 run 必須有可靠 epoch／generation，硬邊界之前的結果不能回來復活舊資料。不能為避免飢餓而一律接受所有晚回應。
6. 只因一般資料改變，不清空整張已成功清單。用 refreshing／stale／error 的內部狀態區分背景更新，真刪除及權限撤銷仍按既有語意清除。
7. Abort 舊條件請求，且成功／失敗／finally 都檢查世代；若共用請求不能由一個元件卸載就全部 abort，需以共用生命週期處理。
8. 改 `ShiftRecordsListPage` 及 `fetchShiftRecordList`，讓分頁、篩選、通知與手動操作共用同一機制；限定語意 tag，不用 `includes('operation')` 無差別刷新所有操作頁。
9. 同來源同 SQL／REST 的進行中請求需共享；收到失效時標記 dirty／epoch，而非無限制刪 inflight 啟動另一支。完成後是否可進快取由 epoch 決定。
10. 失敗有有限退避、逾時與可恢復提示，不能失效通知觸發 tight retry loop。隱藏分頁／不可見頁面按 10.7 降載。
11. 保留秒級 ETA／時鐘：它們用營運時間本地更新，不每秒跑 SQL。此優化不能破壞停機不補充電、事件狀態、日期區間與已確認事件移動。

### 10.6 修正順序二：訂單查詢算法與索引

1. 先取得真實已登入 list API 的前後數據、SQL 計畫及 filters 分布。保留本節 CASE 的完整業務相容語意，不能只寫 line_kind='MAINLINE' 就漏掉過渡／舊 TEST plan_replay 等資料。
2. 優先評估把正常 line_kind 分支與舊相容分支改成可用索引且互斥的條件，或建立**與正式分類完全一致**的 expression index；由 EXPLAIN ANALYZE BUFFERS 決定。不要未測就同時新增多個重複大型索引，也不要藉此無條件回填歷史 payload。
3. 索引應支援實際排序、NULLS LAST、常用 vehicle/status/time 條件。必要時增加穩定 order_id tie-breaker，測試相同時刻下分頁不漏不重複。首頁依然保留現有頁碼與精確 total，不擅自換掉使用者操作為 cursor-only。
4. 將 list 查詢投影縮成 toShiftRecordListItem 真正需要的欄位；路線顯示所需 payload 子欄可抽取，完整 stations/actions 等放既有 detail API 按需載入。不在列表回傳不必要的大 JSON。
5. count、rows、時區若沒有相依可並行，但只併發並不能消除雙掃表；不可為快數毫秒把 pool 撐爆。若採短期共享／快取總數，必須按所有影響結果的條件、權限及生命週期失效，維持既有精確總數語意。
6. 修正分類統計估計與索引後核對主線／整備／過渡／TEST、狀態、keyword、時間及 vehicle 所有組合。不能只讓預設畫面快卻讓查詢漏資料。
7. migration 需可重跑、可回復，列出現有索引與磁碟需求；目前磁碟可用空間有限，不直接 VACUUM FULL／REINDEX 或清表。若使用 CREATE INDEX CONCURRENTLY，正確處理 migration transaction 與失敗後 invalid index。
8. vehicle_history_frames 雖大，但未證實參與這次 list 查詢；僅檢查即時路徑有無不必要全歷史掃描。若歷史查詢真的慢，先確認 `(vehicle_code, time/seq)` 與區間／分頁／下採樣計畫，再做最小修正。不得用丟幀、刪紀錄換取即時流暢。

### 10.7 修正順序三：圖台資料與渲染的增量處理

此區需用 profile 補證據。程式已對 buildTrackNetwork、buildRouteCorridors、yardSlotBoxes 等做 useMemo，mapKeyFor 使用 WeakMap；**不得寫成「每幀都 JSON.stringify 全圖」或宣稱幾何已確定每幀重建**。

1. 量測 sourceAreas／routes 的 reference 是否在沒有改圖時反覆換新，以及 useMemo 的命中次數。幾何／空間索引按地圖內容修訂建一次；遙測更新只更新受影響車輛及必要狀態。
2. 新增圖資內容修訂的正確失效依據，不能只看 mapId。使用者同 mapId 改格位橫直、位置、大小後，停著的車也必須自動重新映射；不能為了效能沿用錯誤舊位置／角度。
3. 將靜態道路／場區／設備背景與動態車輛／秒數更新隔離；不要用全地圖大物件變更觸發數百靜態節點重畫。
4. 遙測按 vehicleId 合併，保持未變項目的引用；同一 animation frame 最多提交一次可視更新。語意事件如到站、故障、號誌切換不可被當作普通位置樣本丟棄。
5. 動態幾何若 profile 顯示逐車逐軌掃描昂貴，先重用既有 trackNetwork/genIndex 的索引、預建 id Map、包圍盒候選，再精確投影；沒有證據不另加 kd-tree／R-tree 套件。路徑／站點查詢按 route、stations、map revision 快取，受容量限制且可失效。
6. `useVehiclePathTween` 既有約 30fps；不要再疊另一條 RAF 或把每幀更新向上冒泡到整個 Shell。停車無動畫時停止空轉，動畫結束後釋放 tick。
7. Shell 的圖資編輯器會在離開後保留掛載，靠 hidden 隱藏。這只證明保留 DOM，尚未證明它正在耗用多少 CPU；檢查並傳遞 active/visible，讓非可見頁的重查、車輛補間、動畫及不必要診斷暫停。編輯草稿仍保留，回來後補一份新快照，不重放所有歷史積欠事件。
8. 拖拉／縮放期間使用現有畫布 transform，限制 state 更新至每幀一次，別每個 pointermove 重算路網／全部 bbox。保存布局依既有節點結束或有界節流，不使未儲存資料消失。
9. `useWidgetData` 目前每個 consumer 對資料 JSON.stringify 後比較。優先在共享查詢層完成必要的版本／欄位比較，分發同一份不可變 snapshot；不要所有綁定相同 response 的數值卡各自序列化大資料。若改比較策略，測試語意值變動一定通知、單純順序及缺值處理與原契約一致。
10. SQL／REST 快取容量與過期回收要包含 promise／generation／listeners，依引用／在途狀態安全回收，不能把仍有 consumer 的 epoch 刪掉造成舊結果復活。記憶體與請求數需在長時間操作後有界。

### 10.8 必須補的測試與前後量測

**自動測試：**

- 實際 useWidgetData：首次請求 1 秒、100ms 一次通知持續 10 秒；沒有永久 Loading，併發有界，能提供新結果，停止通知後能收斂。
- 共用 SQL／REST：多 consumer＋密集失效不複製相同在途請求；硬刪除／清空／換 run 後晚回應不復活資料。
- 班次清單 A→B 快速切換，A 最後成功／失敗均不覆蓋 B；背景更新不清空、重新查詢可恢復；卸載／登出／撤權清理完整。
- 地圖只改一車：不重建全圖幾何；同 mapId 改圖：幾何及停車映射確實更新；圖台隱藏：動畫／查詢降載，回來資料最新。
- 資料分類、精確 total、穩定排序、所有篩選前後語意一致；相關 unit、型別、build 通過。

**同機瀏覽器：**正常登入，至少測班次運行紀錄、即時圖台，以及圖資管理→班次紀錄的切頁。不要清空 DB、停掉車隊或關閉即時功能後才拿來與原本比較。

| 指標 | 測量方式／驗收 |
|---|---|
| 切頁至內容可操作 | 冷載入與暖切換分開，各至少 10 次，列首次／中位數／範圍，不以 10 次宣稱 p95 |
| 清單請求量與併發 | 正常車隊 60 秒；同 key 同時最多 1 個有效請求，無每通知一請求的無界排隊 |
| 圖台飢餓場景 | 10Hz 通知、1 秒 API 延遲 10 秒，持續有進展；高頻下不永久 Loading |
| 後端／DB | 列出完整 API、count、rows、序列化時間；同查詢前後 EXPLAIN 的 buffers、rows、index、sort |
| 圖台動畫 | 11 車運行 60 秒；錄 Performance／React Profiler，區分真正網路等待與主執行緒長任務 |
| 拖拉／縮放 | 同視窗、同 11 車、同地圖操作 10 秒，列 frame time、掉幀與超過 50ms long tasks；目標拖拉接近 60fps、車輛動畫維持既有約 30fps，未達需指出剩餘瓶頸 |
| 背景頁 | 圖台／圖資頁離開 60 秒，不必要動畫與查詢停止或明確降載；返回僅做必要補查 |
| 長時間穩定 | 多次切頁＋10 分鐘運作後，listeners、快取項數、pending requests 不單向無界增加 |

資料庫優化必須有實測讀頁／時間下降；單純把 count 改 Promise.all、把 Loading 藏起來，不算完成資料處理優化。若不能安全落地索引，清楚列出限制與替代方案，不能宣稱未執行的 migration 已改善。

### 10.9 交付與限制

依優先序完成 10.5 → 10.6 → profile 後的 10.7。只處理有證據的路徑；不新增全站快取框架、不重做業務邏輯。

把交付記錄追加本文件第十一節：根因／證據、修改檔案、保留語意、測試、API 與互動前後數據、已執行 migration／未執行項目、本機／GCP 驗證範圍。保留第九節歷史，不能沿用舊量測冒充本次改善。

遵守 CLAUDE.md／AGENTS.md，修改程式後依規則更新 Graphify。不要覆蓋其他未提交修改，不自動 commit／push、部署、清庫或重啟線上車隊。若無法取得完整瀏覽器效能紀錄，明確標示，不把純單元測試當成 UI 已流暢的證據。

## 十一、修正交付（2026-10-29，Claude Code）

範圍：依第十節 10.5 → 10.6 → profile 後的 10.7 完成本機程式、測試與同機量測。未 commit／push、未部署 GCP、未重啟車隊或模擬器、未清庫；本機資料庫只做唯讀查詢與 session 內 TEMP 表實驗，**新索引 migration 尚未在任何資料庫執行**。量測環境是本機 Vite 開發伺服器（5173，React 開發版）＋ backend watch（3000），以專案內建開發管理員帳號 headless 登入，除登入、唯讀 `datasource/query` 與 Socket.IO 傳輸外的非 GET 請求一律攔下（期間只攔到儀表板自動存頁的 `PUT dashboard/module-pages`）。量測期間模擬器車隊多數卡在 PMS04 連鎖（另案），車輛移動與失效通知都比正常營運少，下列圖台／通知數字偏保守。

### 11.1 根因與證據

| 問題 | 證據 | 根因 |
|---|---|---|
| 圖台元件高頻通知下永遠 Loading | 正式回歸測試直接跑真的 `useWidgetData`：1 秒延遲＋每 100ms 一則通知，舊版 3/5 項失敗（請求數停在 1、loading 不收） | 每則通知都把重查延 200ms 並作廢在途結果，通知不停就永遠不查 |
| SQL 失效後複製在途請求 | `clearDatasourceQueryCacheForTags` 刪 inflight，下一個呼叫者再打一支 | 同 SQL 同時在途數無上限 |
| 班次清單重疊查詢／舊條件蓋新條件 | 程式確認：每則通知直接 `load`、無中止與世代保護；`includes('operation')` 無差別觸發 | 沒有單一請求生命週期 |
| 班次清單每次掃整張表 | 正式表唯讀 EXPLAIN：總數與前 20 筆各讀 7,302 blocks（Seq Scan）；列表回傳每張單完整 payload（20 筆約 33KB） | 業務分類整段 CASE 無法用索引；無排序索引；投影過大 |
| 即時圖台每 5 秒整張重畫 | React commit 記錄（DevTools 同法，60 秒）：`DemoSimulationProvider` 起頭的 commit 每分鐘 12 次、每次約 913 個元件重畫 | 營運時鐘每 5 秒查一次，`useOperatingClock` 每次給新物件；`useWidgetData`（幾乎每個元件）只用到 advancing／rate 也跟著重畫 |
| 綁定檢查每 30 秒整批重畫畫布元件 | 同上：`BindingHealthProvider` 每分鐘 5 次、每次約 877 個元件 | 重檢結果相同也換新陣列、`isChecking` 來回切，所有 `CanvasElement` 都訂閱整個 context |
| 拖拉／縮放卡頓 | CPU profile：拖拉 10 秒主執行緒 55.7% 忙碌，熱點全在元件重畫 | 滾輪／滑鼠每個事件 `setPanOffset`，整張平面每事件重畫 |

查無證據、未修改：圖台幾何（`buildTrackNetwork`、`buildRouteCorridors`、yard slot 映射）在 profile 前 30 名都沒有出現；圖資資料管理離開後保留掛載，60 秒實測主執行緒 0.0%、0 個 API 請求，不需另外降載；即時圖台離開後 60 秒 0～3 個請求、主執行緒 0.7～1.4%（原本就卸載）。

### 11.2 修改檔案

前端：
- `features/dashboard/elements/useWidgetData.ts`：有界調度——同時最多一支在途，期間通知只記 dirty，回來補一支；兩支至少隔 500ms（不是等通知停），失敗指數退避（上限 30 秒）。一般資料更新（`order_lifecycle`、`vehicle_position`、`security_event` 等）不再作廢在途結果；清空／重置／資料管理寫入／營運時鐘換段／未標原因的舊通知仍是硬邊界，邊界前送出的晚回應照舊丟掉。REST 共用改成單支在途＋失效後排隊補查、共用期過後自動回收。時鐘改用 `useOperatingClockPace`。
- `features/dashboard/store/useDataSourceStore.ts`：同 SQL 同時只有一支網路請求；失效把在途那支標 stale（不寫快取、不給失效後的呼叫共用），失效後的呼叫共用一支排在後面的補查。拿掉無上限的 `queryGeneration` Map。新增 `datasourceQueryCacheStats()` 供診斷。
- `features/dashboard/utils/datasourceInvalidationBus.ts`：`isSoftInvalidation()` 分一般更新與硬邊界。
- `lib/useCoalescedQuery.ts`：新增 `backgroundRefresh`（失效通知／定時保底用，500ms 節流、失敗退避）；`refresh` 維持使用者操作後立即查。影像資源、媒體分組、媒體排程的失效訂閱與 30 秒保底改走 `backgroundRefresh`。
- `features/shift-records/components/ShiftRecordsListPage.tsx`、`api/shiftRecordsApi.ts`：清單改用 `useCoalescedQuery`（分頁、篩選、通知同一生命週期，換條件中止舊請求）；API 帶 AbortSignal 與 15 秒逾時；只認 `table:operation_orders`／`domain:mainline_shifts`／`domain:maintenance_shifts`。勾選跟著查詢條件走，背景更新不再清空勾選。
- `features/dashboard/utils/operatingClock.ts`：新增 `useOperatingClockPace()`，只有「是否重播、是否推進、倍速」變了才更新；`DemoSimulationContext.tsx` 改用它。
- `features/dashboard/context/BindingHealthContext.tsx`：結果相同沿用舊陣列；`issueMap` 獨立 context（`useBindingIssueMap`），`CanvasElement.tsx`、`PropertiesPanel.tsx` 改用。
- `features/dashboard/PlaneWorkspace.tsx`：平移位移只存在 ref、直接寫外層 transform（每幀最多一次），平移中加 `will-change`、停 150ms 拿掉；滾輪縮放同一幀多格合併成一次 state 更新。

後端：
- `order/order-business-kind.ts`：`orderBusinessKindFilterSql()` 把業務分類拆成 direct（line_kind 直接是分類）與 legacy（line_kind 空白／TEST，照原本完整 CASE）兩段互斥條件。
- `order/order.service.ts` `listOrders()`：總數兩段分開數再相加；清單用 `(direct OR legacy)`、只取 `LIST_COLUMNS`＋`LIST_PAYLOAD_SQL` 摘要，排序加 `order_id DESC` 穩定定序。
- `order/order-list.util.ts`：`LIST_COLUMNS`、`LIST_PAYLOAD_SQL`（payload 只帶 route_name、無路線名時的站名、cancel_requested_at、vehicle_fault、vehicle_phase）。
- `database/entities/operation-order.entity.ts`：宣告兩個索引名稱，`synchronize: false`（本機自動同步不建也不刪）。
- 新增 `database/migrations/20261029-order-list-indexes.sql`（已登錄 `deploy/migrations/order.txt`，`migrate.sh --validate` 通過）：`IDX_ORDER_LIST_SORT (planned_start DESC NULLS LAST, created_at DESC, order_id DESC)`、`IDX_ORDER_LIST_KIND (line_kind, status, planned_start, vehicle_code)`。可重跑、不改資料；回復語句寫在檔頭。
- 新增 `scripts/verify-order-list-kind-sql.js`：TEMP 表驗證分類等價、投影等價、同時刻翻頁。

### 11.3 保留的語意

- 業務分類：含 840 筆合成舊資料（line_kind NULL／空白／TEST／未知值／小寫 × source × kind × 子類型）與全部正式資料，新舊條件逐列相同、兩段零重疊；主線／整備總數不變。
- 列表內容：11,029 張單逐一比對，用摘要 payload 算出的狀態、路線、時間等列表欄位與完整一列完全相同；中心端取消標記一致。`order/list` 的 `payload` 從完整內容變成上述摘要，完整內容仍由 `order/detail` 提供（目前前端只用到 `cancel_requested_at`）。
- 精確總數、頁碼、篩選、排序方向不變；同時刻 45 筆翻三頁不漏不重複。
- 硬邊界（清空、重置、換 run）前送出的查詢仍不能復活舊資料；權限停用、條件切換、卸載會中止並不收舊回應。
- 秒級 ETA／時鐘倒數照舊在前端本地推進，沒有改成每秒查 SQL；時鐘元件、ETA 卡片仍訂閱完整時鐘。

### 11.4 測試

- 新增：`useWidgetData.spec.tsx` 5 項（1 秒延遲＋10Hz 通知 10 秒：第 1 秒就顯示、同時最多 1 支、10 秒 8～11 支、持續換新、停下後收斂；硬邊界晚回應不顯示；失敗退避；卸載清理）、`restShared.spec.ts` 2 項、`ShiftRecordsListPage.spec.tsx` 5 項（A→B 晚回應成功／失敗都不覆蓋、背景更新不清空不閃 Loading、通知有界、不相干標籤不觸發、背景失敗保留資料、卸載中止退訂）、`useCoalescedQuery.spec.tsx` 新增 3 項、`datasourceQueryGeneration.spec.ts` 改寫 1 項＋新增 2 項。
- 舊版 `useWidgetData` 跑新測試：5 項中 3 項失敗（確認測試抓得到原問題）。
- 前端全套：vitest 107 檔 588 項中 585 通過，3 項失敗——媒體分組、媒體排程兩項在本次中途因節流影響使用者操作後的立即重查而失敗，已改成 `refresh` 立即／`backgroundRefresh` 節流後通過；另 1 項 RunHistoryPage 為第九節已知既有失敗。node:test 731 項 7 項失敗，均為地圖編輯器／時間模板／出廠車呈現的既有測試，本次未改動相關檔案。
- 後端 jest：79 suites、555 項全部通過；`node scripts/verify-order-list-kind-sql.js` 全部通過。
- TypeScript（前端 app、後端非 spec）、本次修改檔案 ESLint 無新增問題（PlaneWorkspace 既有 5 項降為 4 項）；前端 production build、Nest build 通過。

### 11.5 前後量測

**資料庫（同機；正式表唯讀 EXPLAIN、TEMP 複本加索引）**

| 查詢 | 修改前（正式表） | 修改後（TEMP 複本＋新索引） |
|---|---|---|
| 主線總數 | Seq Scan 7,302 blocks，執行 16.3ms；10 次首次 39.2、後續中位 16.4ms | Index Only Scan 47 blocks，Heap Fetches 1；中位 1.55ms（direct）＋0.82ms（legacy） |
| 主線前 20 筆 | Seq Scan＋top-N sort 7,302 blocks，執行 5.3ms；SQL 結果約 33.5KB | Index Scan（IDX_ORDER_LIST_SORT）15 blocks，執行 0.09ms；結果 6.9KB |
| 整備／已完成／單車／一天區間總數 | 全表掃描 | 全部 Index Only Scan，各約 0.6～1.5ms |

TEMP 複本是重新寫入的緊密表（2,356 blocks；正式表因更新歷史有 7,302 blocks），兩欄 blocks 不能直接相比；同一 TEMP 表上舊寫法總數中位 20.4ms、新寫法加索引 1.2～2ms 才是同基準對照。正式表 visibility map 全頁可見（relallvisible 7,302／7,302），index-only scan 前提成立。兩個索引在複本上合計約 1.1MB。

**班次清單 API（已登入、修改後程式、正式表尚未建新索引；各 10 次依序）**：主線預設首次 734.8ms（watch 重啟後冷啟）、後續中位 134.1ms（41.9～423.1ms）、回應 8,070B；整備中位 41.3ms；已完成中位 53.0ms；單車中位 25.2ms。**修改前的 HTTP 端到端沒有量到**（backend watch 在量測前已載入新程式），前後對照以上方 SQL 為準；索引建好前，總數仍是全表掃描。

**班次運行紀錄頁**：停留 60 秒 list 請求 3 支、同時在途最多 1（同期 3 則 operation_orders 通知）。切頁 10 次：切到圖資資料管理首次 1,598ms（含 chunk 載入）、後續中位 130ms（116～178）；切回班次運行紀錄（列表有資料、無 Loading）首次 211ms、後續中位 173ms（145～478）。只有修改後數據。

**即時圖台（1920×1080，React 開發版）**

| 場景 | 修改前 | 修改後 |
|---|---|---|
| 停留 60 秒 | 主執行緒 8.6%；長任務 20 個合計 1,856ms（最長 138ms）；58.6fps；>50ms 幀 16 | 5.8%；長任務 4 個合計 214ms（最長 61ms）；59.8fps；>50ms 幀 1 |
| 60 秒 React 重畫（平移修正後、時鐘與綁定檢查修正前） | 309 次 commit、元件重畫 22,093 次、selfBase 2,115ms | 297 次、7,162 次、990ms |
| 拖拉＋滾輪平移＋縮放 10 秒 | 55.7%；長任務 26 個合計 2,265ms；50.4fps；p95 49.9ms、p99 100ms | 29.2%；長任務 7 個合計 424ms（最長 71ms）；57.4fps；p95 16.8ms、p99 50ms |
| 離開圖台 60 秒 | 0.8%、0 請求 | 0.7%、0 請求 |
| 同 key 同時在途 | 最多 3 | 最多 3（量測以 REST 路徑或 SQL 前 160 字為 key，不區分 REST 查詢參數，未逐支拆開確認） |

拖拉剩下的長任務 profile 顯示為瀏覽器原生工作（繪製／合成，約 60～110ms），不是元件重畫；停留時剩下的重畫主要是班次群組（`GenericSlotsGroupView` 每分鐘 6 次、每次約 450 個元件）與 ETA 卡片，屬資料真的變了的更新，本次未再拆。車輛補間動畫因車隊卡住未能在 11 車移動下量測。

**長時間穩定（10 分鐘反覆切頁）**：見 11.7。

### 11.6 Migration 與未執行項目

- `20261029-order-list-indexes.sql` **尚未在 GCP 執行**。`migrate.sh` 以單一 transaction 執行，不能用 CONCURRENTLY；表約一萬列，建索引的 SHARE 鎖預期數十毫秒（期間訂單寫入等待、不失敗）。執行後請以 `EXPLAIN (ANALYZE, BUFFERS)` 確認正式表上的 index-only scan，再量一次 list API。
- 2026-10-29 經使用者同意，**本機已單獨執行此檔**（本機 DB 沒有 migration 帳本，`migrate.sh --plan` 會列出 25 支待執行，故不跑整批），之後 `ANALYZE operation_orders`。索引大小：`IDX_ORDER_LIST_SORT` 640 kB、`IDX_ORDER_LIST_KIND` 496 kB。正式表（10,327 張主線單）實測：

  | 項目 | 加索引前（正式表） | 加索引後（正式表） |
  |---|---|---|
  | 主線總數 | Seq Scan 7,302 blocks、約 16ms | direct：Index Only Scan 410 blocks、2.7ms（Heap Fetches 540，visibility map 尚未由 autovacuum 更新）；legacy：Bitmap Index Scan 10 blocks、0.4ms |
  | 前 20 筆 | Seq Scan＋排序 7,302 blocks | Index Scan `IDX_ORDER_LIST_SORT` 17 blocks、0.12ms |
  | API 主線預設（10 次依序，中位數） | 134ms（新程式、無索引） | 31.8ms |
  | API 整備／已完成／PMS03 | 41／53／25ms | 15.6／21.5／24.8ms |

  回應大小約 8 KB 不變（已是精簡投影）。direct 段 blocks 比 TEMP 複本（47）多，是 Heap Fetches 造成；autovacuum 更新 visibility map 後會再下降，不需手動 VACUUM。
- 新索引欄位（line_kind、status、planned_start、vehicle_code、created_at、order_id）多半不在訂單進度更新中變動；status 本來就在 `IDX_ORDER_VEHICLE_STATUS`，對 HOT update 比例影響預期很小，執行後可看 `pg_stat_user_tables.n_tup_hot_upd`。
- 未執行：GCP 部署與驗證、VACUUM／REINDEX、正式 HTTP 修改前基準、React Profiler（開發版以 DevTools 同法記錄 commit 代替）、11 車移動中的動畫量測、班次群組卡片的逐卡 memo。

### 11.7 長時間穩定

10 分鐘內在即時圖台／班次運行紀錄／圖資資料管理之間切頁 50 次，每分鐘強制 GC 後取樣：

| 時間 | 所在頁 | JS heap | DOM 節點 | JS 事件監聽 | window 監聽 | 在途請求 |
|---|---|---:|---:|---:|---:|---:|
| 1 分 | 班次紀錄 | 29.2MB | 1,244 | 300 | 10 | 0 |
| 5 分 | 即時圖台 | 30.4MB | 5,272 | 682 | 10 | 0 |
| 7 分 | 即時圖台 | 30.7MB | 5,304 | 3,390 | 10 | 0 |
| 10 分 | 即時圖台 | 31.0MB | 5,302 | 3,354 | 10 | 0 |
| 結束 | 班次紀錄 | 31.0MB | 1,244 | 300 | 10 | 0 |

回到同一頁時 DOM 與監聽數回到相同值（班次紀錄 1,244／300），window 監聽固定 10、沒有積欠的在途請求；heap 首分鐘載入頁面後在 29～31MB 間持平。監聽數差異是停在圖台的時間點不同（圖台是否已完成載入）。從頁面動態 import 取到的 SQL／REST 共用表項數一直是 0，無法確認是否與應用程式同一個模組實例，因此不拿它當證據；兩張表的回收改由單元測試驗證（`datasourceQueryCacheStats().inflight` 歸零、`restSharedSize()` 共用期後歸零）。

## 十二、獨立進度複核（2026-10-30，Codex）

**判定：主要效能修正已有程式與通過的回歸測試，本機索引已落地；尚不能宣稱完整負載驗收或 GCP 驗證完成。**

本次親自核對，不沿用第十一節測試數字作為親驗結果：

- 重跑 useWidgetData、restShared、datasourceQueryGeneration、ShiftRecordsListPage、useCoalescedQuery：5 檔、23 項全部通過。涵蓋持續通知下有進展、在途共用、條件切換晚回應與背景更新。
- 重跑後端 order-list／order-business-kind：2 suites、16 項全部通過。
- 執行 verify-order-list-kind-sql.js：包含 840 筆合成資料的分類等價、互斥條件、11,525 筆列表摘要比較及 45 筆同時刻分頁均通過。測試只寫 session TEMP 表，未變更正式資料。
- 唯讀查 pg_index：IDX_ORDER_LIST_KIND 與 IDX_ORDER_LIST_SORT 均 indisvalid=true、indisready=true，大小約 504 kB／648 kB。第十一節開頭「任何資料庫皆未執行」已過時，以 11.6 後續記錄及本次核對為準。
- 已讀目前請求合併、SQL 投影／分類、畫布 transform、時鐘與綁定 context 的相關變更。本次沒有重跑全套、build 或瀏覽器效能量測；11.5 的 fps／API 改善數字屬 Claude Code 交付量測，不是本次重測。

### 尚需完成的交付

1. 用完整語意 key（後端、資料來源、完整 SQL／REST URL 與參數、權限範圍）重測圖台在途請求；11.5 的路徑／SQL 前 160 字分組仍出現最多 3 支，既不能認定是真重複，也不能當作單支驗收通過。
2. 補 11 車實際移動中的 60 秒圖台及拖拉／縮放量測。此次唯讀 /api/state 為 fleet.running=false、vehicles=0；未自動啟動車隊，不能在此狀態宣稱正常車隊負載驗收完成。
3. 交付列出的既有失敗需附可重現基準與影響範圍，不能把有失敗的全套寫成全綠；本次限定相關 39 項通過。
4. GCP 的 migration、部署與同條件驗證仍是另一步，不能把本機索引存在當作 GCP 已完成。

### 與模擬器另案的關聯

`PMS04充電卡在分區入口_查核報告與Claude_Code修正指示.md` 第 9.3 節仍未修正：目前 simulator `recoverMission()` 還原 saved.parked，但位置被占會設 recoverPending；`finishOrder()` 只檢查 parkAt／parked，未阻擋 recoverPending。本次以記憶體 fixture 與假 API 重現：parked=true、recoverPending 有值時仍嘗試 END 一次，零網路呼叫。請先完成該文件第 9.3～9.5 的恢復 gate、真正停機接回測試，再進行受控車隊恢復與上述完整負載驗證。

本次僅追加複核記錄，未修改功能、正式資料、未重啟服務或部署。

## 十三、第十二節交付（2026-10-30，Claude Code）

### 13.1 圖台在途請求：完整語意 key 重測（12 之 1）

Playwright headless 登入本機 5173，打開「即時圖台」等 8 秒後錄 60 秒。非 GET 一律擋下，只放行登入、唯讀 `datasource/query` 與 Socket.IO。

key 的組成：
- 方法
- 完整 URL：含 origin 與全部查詢參數
- 完整 body 的雜湊：資料來源、完整 SQL、參數
- 權限範圍：Authorization／Cookie／x-api-key 的雜湊（不輸出原值）

| | 修正前（本節） | 修正後 |
|---|---|---|
| 60 秒請求數 | 227 | 190 |
| 完整 key 數 | 113 | 113 |
| 全部同時在途最多 | 36 | 17 |
| 同一完整 key 同時在途 >1 | 1 個：`GET /syncdrive-api/datasource/ping`，同一毫秒兩支、重疊 2 次 | 0 |

- 原因：`bindingHealth.ts` 的 `pingDataSourceById()` 依資料來源 id 逐一 ping。內部與 MQTT 資料來源指向同一個後端，同一個 URL 因此同時打兩支。
- 修正：同一後端的 ping 在途時共用同一個 promise，結束後移除，下次重新打；失敗也共用。新增 `bindingHealthPing.spec.ts` 2 項。
- 11.5 用路徑加 SQL 前 160 字分組時看到的「最多 3 支」，換成完整 key 後只剩這一組真重複，其餘都是 SQL 或參數不同的不同查詢。
- 同時在途最多 36 → 17 是兩次錄製的瞬間值，受當時失效通知時點影響。主要可歸因的是 ping 去重，不宣稱全部來自這次修改。
- 另外觀察到（不在本節範圍，未修改）：打開頁面時 `schedule-management/index.tsx` 的 effect 會在同步模組頁面清單後送出一支 `PUT dashboard/module-pages`（量測時被擋）。這是讀取頁面時的回寫，建議另案確認是否必要。

### 13.2 車隊上線中的圖台量測（12 之 2）

前置：模擬器 9.3／9.4 修正後，經使用者同意於 10:21 重啟 4300、以本機 target 讓 11 台車上線（PMS04 文件 10.4）。本機訂單由排程即時產生，量測期間照今天的計畫運行。

| 移動中車數 | 中位數 | 最多 | 最少 |
|---|---|---|---|
| 第一段（修正前，每 2 秒取樣，150 秒） | 2 | 2 | 1 |
| 第二段（修正後，300 秒） | 2 | 4 | 1 |

其餘車在充電、整備或待命。本機在這個時段沒有 11 台同時移動的計畫，所以本節量的是「11 台都在線、照計畫運行」的負載，不是 11 台同時行駛。

**車隊上線後的新發現**

| 即時圖台 60 秒（Playwright headless、開發版） | 車隊停止（11.5） | 車隊上線、修正前 | 車隊上線、修正後 |
|---|---|---|---|
| 主執行緒忙碌 | 5.8% | 60.4% | 49.8% |
| 長任務 | 4 | 19（最長 152ms） | 19（最長 128ms） |
| fps／p99 幀 | 59.8／— | 55.7／50.0ms | 58.1／33.4ms |
| 每分鐘重畫元件 | 7,162 | 265,898 | 40,140 |
| 拖拉＋縮放 10 秒忙碌 | 29.2% | 73.4% | 70.7% |
| 拖拉＋縮放 p95 幀 | 16.8ms | 33.3ms | 16.8ms |

找到的原因：
- 用 commit 起點統計，`MapAreaVehicleOverlay` 每分鐘被 `MapAreaVehiclesContext` 帶動 785 次，每次重畫約 209 個元件（全部 11 台車的整棵子樹）。
- 這是 `useSimExtrapolatedVehicles` 在模擬播放時約 20fps 逐幀插值造成的：每一幀替每台車產生新物件，停著的車也一樣。

修正：
- `useSimExtrapolatedVehicles.ts`：來源物件與插值位置、朝向都沒變的車沿用上一幀的物件；整幀都沒變就回傳同一個陣列，context 不變、車輛圖層不重畫。
- `MapAreaVehicleOverlay.tsx`：每台車的 `VehicleDefinitionMapView`、`MapVehicleBehaviorOverlay` 包 `memo`，props 沒變的車跳過。
- 結果：每次 commit 重畫的元件約 209 → 5（整頁平均 15），每分鐘重畫元件 −85%。
- 新增 `useSimExtrapolatedVehicles.spec.tsx` 2 項。舊的 hook 跑這 2 項都失敗，新的都通過。
- 這個 hook 的 lint error 數維持原本的 6（都是在 render 中讀 ref，是原有寫法），沒有增加；overlay 維持 11。

仍未解決，不宣稱已改善：
- 主執行緒忙碌仍約 50%。CPU 自身時間最大的是 `(program)` 約 17 秒／60 秒，是瀏覽器原生的樣式、版面、繪製，在 headless 軟體繪製下特別重，JS profile 無法歸到元件。其次是開發版 React 的 `jsxDEV` 約 4 秒，正式 build 沒有這項。
- 需要用正式 build、實際 GPU 的瀏覽器再量一次才能判斷，本次沒有做。
- 修正前後兩段的車輛移動與訂單事件不同，忙碌比例的差異不全是這次修改造成的。重畫元件數、每次 commit 重畫數是可直接歸因的指標。

車隊上線時的請求（完整語意 key，60 秒）：
- 376 支、114 個 key、全部同時在途最多 21。
- 同一完整 key 同時在途 >1：0 個。
- `station-eta` 三張卡各自查不同的站組合，每張約每 2.4 秒一支，屬於有界調度。

離開圖台（停在班次運行紀錄）60 秒：忙碌 1.8%，請求 2 支。

### 13.3 既有失敗：可重現基準與影響範圍（12 之 3）

基準做法：
- `git archive HEAD` 匯出到暫存目錄，不新增 worktree、不動工作目錄。
- node_modules 以符號連結共用，Node v24.21.0。
- 用同一個指令與目前工作目錄對照。

**前端 vitest**

| | 結果 |
|---|---|
| HEAD | 562 項中 1 失敗 |
| 目前 | 599 項中 1 失敗（13.2 加入 overlay 修正後重跑） |

兩邊失敗的都是 `RunHistoryPage.spec.tsx`「結束時間的『此刻』按鈕會依目前時區填入現在」（`Cannot read properties of undefined (reading 'value')`）。這是既有失敗，與本次無關。

**前端 node:test（`npx tsx --test`）**

| | 結果 |
|---|---|
| HEAD | 731 項中 4 失敗 |
| 目前 | 731 項中 7 失敗 |

| 測試 | HEAD | 目前 | 原因 |
|---|---|---|---|
| `time-templates/types/clampTaskMoveStart.spec.ts` | ✗ | ✗ | 既有（期望 240） |
| `map-editor/utils/zonePartition.spec.ts` | ✗ | ✗ | 既有（期望 130） |
| `map-editor/utils/facilityRefFieldBoundsAuto.spec.ts` 2 項 | ✗ | ✗ | 既有 |
| `map-editor/vehicles/yardExitStaging.spec.ts` 3 項（出廠車的呈現） | ✓ | ✗ | 讀取 `backend/data/published-maps/map-1789194688160-bu1e5q6.json`，這份圖資在工作目錄被改過（使用者在伺服器改圖後同步） |

yardExitStaging 3 項的歸因驗證：
- HEAD 程式＋HEAD 圖資：5/5 通過。
- HEAD 程式＋目前圖資：3 失敗。
- 目前程式＋目前圖資：3 失敗。

結論：是圖資內容改變（出入口鏈不再找得到「整備調度區」），不是程式退化。需要等圖資定案後更新測試的期望值。

**後端 jest**：79 suites、555 項全部通過（11.4，本節沒有改後端）。

**模擬器**：見 PMS04 文件 10.3。唯一的失敗是 `data/map.json` 點 094 改名造成；`data/map.json` 不進版控，乾淨匯出加上目前圖資一樣失敗。

**本節相關測試**：
- 前端 useWidgetData、restShared、datasourceQueryGeneration、ShiftRecordsListPage、useCoalescedQuery、bindingHealthPing、useSimExtrapolatedVehicles 都通過，包含在上面 599 項中。
- node:test 仍是 731 項中 7 失敗，與上表相同。
- `npm run build` 通過。
- 模擬器 yardPark 15 項通過。

### 13.4 GCP（12 之 4）

本次沒有執行。`20261029-order-list-indexes.sql` 只在本機執行過（11.6）；GCP 的 migration、部署、同條件驗證仍待另外進行，不以本機索引存在代表 GCP 完成。

### 13.5 本節修改檔案

- 前端：
  - `frontend/src/features/dashboard/template/bindingHealth.ts`，新增 `bindingHealthPing.spec.ts`
  - `frontend/src/features/map-editor/vehicles/useSimExtrapolatedVehicles.ts`，新增 `useSimExtrapolatedVehicles.spec.tsx`
  - `frontend/src/features/map-editor/vehicles/MapAreaVehicleOverlay.tsx`
- 模擬器：
  - `src/vehicle.js`
  - `src/fleet.js`
  - `scripts/interlock-sim.js`（測試用 `addVehicle` 可帶 `stateDir`，並回傳 `api`）
  - `test/yardPark.test.js`
- 已執行 graphify update（兩個 repo）。未 commit、未 push、未部署。經使用者同意重啟 4300 並讓本機車隊上線（PMS04 文件 10.4）。

## 14. 2026-10-31 獨立複核：主要修正完成，驗收尚未全部完成

本節核對第 13 節及 PMS04 文件第 10 節，區分程式已修正、獨立測試通過及仍待運行驗證。本次沒有修改功能、清除資料庫、啟動車隊或部署。

### 14.1 本次確認

- 模擬器恢復流程已修正：恢復時不直接沿用 `parked=true`；受阻先保持 `recoverPending`，`finishOrder()` 在此狀態直接返回。實際恢復到停車位置後，才確認停妥並開始計算停留時間。測試有經過真實持久化、建立新實例及訂單恢復流程。
- 車隊初始化已先讀取有效訂單的格位占用，再配置初始格位，降低閒置車占走預定目的格位的情況。
- 圖台健康檢查已合併相同端點的進行中請求；車輛插值保留未變動物件參照，減少不必要重繪。先前有界更新與查詢修正仍在。
- 最新另有修正頁面載入時不必要的 module dashboard PUT。
- 本次獨立重跑前端原有重點回歸 7 檔／27 項通過；另跑 `moduleDashboardPages.spec.tsx` 6 項通過，合計 33 項。模擬器 `yardPark`、`yardApproach`、`stuckWatch`、`energy` 合計 33 項通過。這是重點回歸，並非全套測試均通過。
- 目前主系統已有提交 `8a435af`、`b83efec`；模擬器已有 `bf38527`。第 13.5 節的「未 commit」是當時紀錄，已不是目前狀態；本節不據此推定已 push 或部署。

### 14.2 尚不能結案的項目及交給 Claude Code 的後續工作

1. **GCP 驗收未完成**：第 13.4 節明確尚未執行。部署時核對實際版本、migration 與索引是否有效，再以同查詢條件量測 API／圖台；不得用本機結果代替 GCP 結果。
2. **車隊負載驗收範圍有限**：交付紀錄是 11 車上線，但同時移動約 1–4 車，不是 11 車同時移動。本次讀取本機模擬器狀態為 `running=false`、車輛陣列為空，因此沒有宣稱重新完成線上車隊驗收。依班表正常運行驗證外，另以隔離情境測試多車同時移動的負載，不改正式班表來湊數。
3. **PMS04 原始情境待重現驗收**：測試與其他車輛充電結果已有佐證，但交付時 PMS04 沒有充電／入廠訂單。應安排可重現的測試訂單，記錄 PMS04 從入口至目的格位、停妥、充電、訂單完成及閉鎖釋放的完整鏈路；不可只憑其他車成功宣告原案例驗收完成。
4. **瀏覽器效能仍需正式版本量測**：第 13 節 headless 開發模式約 50% 主執行緒占用仍有負載。請用 production build、一般有 GPU 的瀏覽器，在相同圖資、車隊與觀測時長下量測幀率、長任務、CPU、請求數與切頁資源釋放。第 13 節的數值為 Claude 交付紀錄，本次沒有重跑瀏覽器效能採樣。
5. **全套測試尚未全綠**：已交付基線對照，可區分既有失敗及目前圖資相關失敗，但「因圖資改變」不等於功能一定正確。尤其 `yardExitStaging` 找不到整備調度區出入口鏈，應先驗證目前圖資的映射及出入廠行為，再決定修程式或更新測試，不可只改期望值讓測試通過。

後續交付請逐項列出執行環境、提交版本、實際測試資料與結果；未執行項目明確標示，保留本文件作為唯一效能驗收追蹤版本。
