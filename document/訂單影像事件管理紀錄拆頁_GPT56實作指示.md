# 訂單、影像與事件管理紀錄拆頁 — GPT 5.6 實作指示

日期：2026-10-24。交付內容是實作要求，尚未代表功能已完成。

## 一、最終需求與命名

請直接完成下列前後端整合及驗證，不只改側欄名稱。使用者最新要求優先於之前的三標籤合併及「歷史錄影在資源頁內」設計；本輪完成後更新舊文件相應段落，保持單一有效版本。

最終導覽：

- 服務管理模組
  - 排程訂單管理：保留目前日／週排程功能。
  - **訂單管理記錄**：新增獨立查詢頁。
- 事件管理模組
  - **即時事件管理**：原「事件管理清單」，只保留「待確認」「已確認」兩個標籤。
  - **事件管理紀錄**：將原「歷史事件查詢」拉出為獨立查詢頁。
  - 即時影像監控：保留。
  - 影像資源管理：保留來源管理。
  - **影像管理紀錄**：將原「歷史錄影」拉出為獨立查詢頁。

名稱請逐字使用：訂單頁是「訂單管理**記錄**」，事件與影像頁是「管理**紀錄**」。側欄、頁面標題、ARIA、麵包屑（若有）、i18n、提示與文件一致；不要沿用示意圖的「訂單記錄清單」作正式名稱。

**三個紀錄頁共通：每次進入都沒有結果，只有使用者按「搜尋」之後才查資料。**即時事件管理的兩標籤仍自動載入及更新，不套用這項限制。

## 二、實作前先核對目前程式

依 CLAUDE.md，先使用 `/opt/miniconda3/bin/graphify query "問題"` 定位，再閱讀原始碼；關係用 path/explain。保護現有未提交修改，不回退別人已完成的排程頁、圖資或部署修改。

本輪已查到以下現況，請以實作當下檔案再確認：

| 位置 | 目前行為與本輪影響 |
| --- | --- |
| `frontend/src/features/schedule-management/types.ts` | SERVICE_NAV_ITEMS 有 scheduled-orders；event-history/video-history 是舊識別；video-resources 權限包含歷史檢視，因之前承載歷史子頁 |
| `frontend/src/features/schedule-management/index.tsx` | event-history 仍開 EventManagementPage initialTab=history；video-history 初始值被改導 video-resources；全域影像事件也切到資源頁 |
| `frontend/src/features/event-management/EventManagementPage.tsx` | pending/confirmed/history 三標籤，且同時掛載 HistoryEventsPage；容器維護 socket、invalidation 與保底刷新 |
| `frontend/src/features/event-management/HistoryEventsPage.tsx` | 已有 applied=null 與按查詢才 fetchEvents 的設計，應搬出沿用；進頁可只取 options/timeZone |
| `frontend/src/features/video/VideoResourcesPage.tsx` | 內含 history state、VideoHistoryPage、takeHistoryRequest、來源歷史入口與整頁返回功能 |
| `frontend/src/features/video/VideoHistoryPage.tsx` | request 到達且 sources 有值後會自動 availability/query/playback；這與最新要求衝突 |
| `frontend/src/features/video/history-link.ts` | openVideoHistory 與 openVideoResources 共用事件識別並用 history flag 分流，pending request 由資源頁消費；拆頁須一起改 |
| `frontend/src/features/event-management/EventReplayDialog.tsx` | 有「在影像資源管理的歷史錄影開啟」等舊入口及權限提示 |
| `backend/src/order/scheduled-order.controller.ts` | 已有 `/order/schedule/options`、calendar、detail、create；查看權限為 service.scheduled-orders.view |
| `backend/src/order/scheduled-order.service.ts` | calendar 最多八日且混合 order/schedule/plan 投影，不可直接當作任意歷史查詢 API |

本輪只建立查詢頁與拆分入口。沿用既有 orders、events、recordings 與詳情／播放後端；不要建立第二套歷史資料庫、複製錄影或重新設計車端協議。

## 三、三個紀錄頁共用的「尚未搜尋」契約

### 3.1 進入時

1. 頁面顯示標題、查詢條件、搜尋／重置及空結果區，提示「請設定條件後按搜尋」。不能用「查無資料」代替尚未搜尋。
2. appliedQuery=null、result=null；沒有假資料、上次結果、預載 rows、資料總數或頁碼。不要顯示「共 0 筆」讓使用者以為已經查過。
3. **不能發出結果清單、結果總數、錄影片段、錄影可用性、月份錄影日曆、manifest、播放 session、影片 segment 或預先 export 請求。**不得先打 API 再把畫面藏起來。
4. 允許讀取必要的時區與篩選選項，如載具、事件類型、影像來源；選項不得偷偷附帶結果清單或觸發歷史內容預載。
5. 時間欄可預填合理範圍（沿既有設定，無統一規則時以最近七天；影像沿原本最近一小時），但預填不等於套用。遲到的 options 回應不能覆寫使用者已改的輸入。
6. 切換側欄離開再進來、重新整理、直接開啟、舊路由或其他頁帶條件進入，都以未搜尋開始。可以預填條件，**不能帶出上次結果或自動提交**。
7. 若 shell 保留掛載，進入時必須重置查詢工作階段；若本來離頁就卸載，沿用卸載即可。不能只靠 CSS hidden 將已查詢內容藏住，卻在回來時繼續輪詢。

### 3.2 搜尋與結果

- 表單草稿 draft 與已套用條件 applied 分開。更改選項、日期、輸入文字或接收外部條件，都不自行查詢。
- 唯一首次執行入口為「搜尋」操作。搜尋按鈕的鍵盤啟動與點擊等價；不要全區攔截 Enter，讓使用者選下拉、操作日期或文字欄時意外搜尋。
- 搜尋先驗證條件、日期先後與既有後端範圍限制，再複製為 immutable applied，回第 1 頁、建立新查詢代次。相同條件再次搜尋也必須重新查，而不是因 key 相同完全無動作。
- 第一次搜尋顯示載入；成功空陣列才顯示「沒有符合條件的紀錄」；失敗顯示錯誤與明確重試，不能顯示空結果或假成功。
- 翻頁、排序及結果操作只使用 applied，不使用尚未按搜尋的 draft。畫面明示「已套用條件」或條件已修改尚未搜尋，避免顯示 A 條件但實際結果是 B。
- 搜尋後允許有界分頁／排序／手動重試。紀錄頁不掛即時事件訂閱或定時結果刷新；新事件、新訂單、錄影變更不應把未搜尋頁自動變成有資料。
- 有結果後重新搜尋，清楚區隔新條件與舊資料；舊請求成功／失敗不能蓋掉新代次。AbortController 加有效代次檢查，涵蓋成功與失敗分支。

### 3.3 重置、離開與登入切換

- 重置恢復預設草稿、清空 applied、rows、total、分頁、錯誤、snapshot／游標、已開詳情與播放結果，回「請設定條件後按搜尋」。**重置不送搜尋請求**。
- 重置及離頁取消請求、使舊代次失效；若網路端不理會 abort，遲到回應仍不得顯示。
- 影像需暫停並卸載播放器、停止主時鐘／RAF、清 manifest/availability/days，釋放仍有效的 session（如既有 API 支援），停止本頁 job polling；已在後端執行的匯出工作不因此假稱已取消，也不可誤刪錄影。
- 登出、換帳號、權限撤銷同樣清理，不跨使用者共用結果或帶權限資料的快取。
- 未搜尋前分頁、排序、匯出、下載、保護、刪除等結果動作禁用或不顯示；允許選擇草稿來源不代表已選中可刪除片段。

## 四、訂單管理記錄

### 4.1 畫面

參考圖1的深色清單，但初始表格內容為空。工具列包含：

- 關鍵字（訂單編號、顯示名稱；可沿既有能力包含班次代號）。
- 開始／結束日期時間，採目前網站共用時間元件，完整單行顯示。
- 載具，預設全部；歷史已移除載具仍可查，不只列現役車。
- 訂單狀態／顯示分類，預設全部。
- 搜尋、重置。

結果欄位：訂單編號、訂單名稱、載具名稱／代號、訂單狀態、計畫開始時間、計畫結束時間、「查看更多」。若已有另行約定的實際時間欄位，可補充顯示，但不能讓截圖「結束時間」誤用 planned_end 當實際完成。

查詢時間本輪依**計畫開始時間**套用 `[from,to)`，欄位標題或說明寫清楚。沒有 planned_start 的舊單不能假造時間；若要另支援建立／實際時間查詢，需沿既有契約明確選擇，不默默混查多種時間。

- 使用真實 order_id，示意圖 01–10 不是列序號規格。
- 名稱沿排程頁名稱 metadata／排程關聯，舊單退回 trip_code、order_id，不造第二份名稱表。
- 預設計畫開始時間降冪，order_id 作穩定 tie-breaker；排序欄位後端白名單，不能前端只排序當頁卻讓使用者以為排序全部。
- 使用者可查待執行、執行中、結束、取消、異常，不因頁名「記錄」只查終態。這些是既有訂單的展示分類，不新增 CANCELLED enum。
- 已取消請求但未收到車端確認須保留「取消請求中／待確認」；正常 END 不因曾取消就歸為未正常完成。共用排程頁現有分類函式，不另寫相反規則。
- 「查看更多」沿用既有唯讀 Drawer/detail，包含路線站序、時間與原因；不新增派車、狀態改寫或確認動作。

### 4.2 資料與 API

本頁查詢**已實際存在的 operation_orders**，包括自動班次產生與人工排程已發行的訂單。未發行的 scheduled_order_entries／未實體化班表計畫仍屬「排程訂單管理」，不在記錄表中冒充真實訂單。

優先重用已存在且契約相容的內部紀錄讀取能力；若缺少，於現有 order 模組新增一支有界分頁的 records 讀取端點與必要 options，不新增實體表。

- 不使用 calendar API 的八日範圍與每組截斷代替查詢分頁；也不把 mainline/maintenance 兩分頁各取前 100 筆後在前端合併。
- 一次查詢完整涵蓋權限允許的業務類型。關鍵字、時間、車號、分類、排序、分頁與 total 在後端一致處理。
- 盡量重用 ScheduledOrderService 的名稱／狀態／站序投影及 OrderService 詳情，但先檢查其 permission 與 side effects。讀取不得建單、採用每日計畫、發 MQTT 或改狀態。
- 大量資料不全表下載；以既有查詢快照或穩定分頁模式避免新單插入造成翻頁大量重複，不強行新增全站查詢框架。
- from/to 為 epoch ms，排序與 pageSize 有限且驗證。沿既有日期最大範圍，若新增限制需 UI 與 Swagger 一致，不能無限制查全歷史。

## 五、影像管理紀錄

### 5.1 獨立頁面與舊入口

把既有 VideoHistoryPage 當作獨立頁面掛到 shell，標題「影像管理紀錄」。影像資源管理不再承載它，也不再用 history state 取代來源列表。

- 移除資源頁頂部整體「歷史錄影」入口（側欄已有正式入口），並刪除只用來嵌入歷史子頁的 state/import/effect/onBack。
- 保留來源列的便利入口，改為「查看影像紀錄」：前往獨立頁並預填該 sourceId，仍要按搜尋。若來源列不顯示此操作亦可，但不要留下原內嵌入口。
- 事件回放的歷史錄影跳轉改為「前往影像管理紀錄」，預填來源／載具／前後時間，不自動查片段或播放。
- 影像資源的儲存狀態／錄影開關／來源設定保留；即時監控不受拆頁影響。

### 5.2 查詢及播放

沿用既有來源選擇、標籤／載具輔助篩選、時間區間、多畫面、可用片段時間軸與播放能力，不重新設計錄影儲存或轉碼。

- 移除 VideoHistoryPage 目前 request effect 的自動 availability／query 行為。request 只能預填 draft，不建立 session。
- 來源或事件載具到歷史來源的關聯若需讀歷史 revision，放在搜尋後解析；進頁可預填 vehicleCode 但不能為找 sourceId 先查 availability。
- 現有 request 分支只取前 12 個來源找歷史關聯，不能沿用成「查不到就是沒錄影」；來源查找應涵蓋有權限的完整候選並在後端／分頁處理，**顯示最多 12 路**的限制只在最後選取播放來源時套用。
- 搜尋取得真實 availability 後才顯示結果。可沿用既有搜尋後建立歷史 session 的流程，但缺片段時不要建無意義播放器；不能進頁就播放。
- 新查詢的 selected sourceIds／時間窗口作為 applied snapshot；播放器、時間軸、下載、保護、刪除都使用該 snapshot，不能用使用者後來改的草稿選取誤刪別段影像。
- 參考 sources 包括停用／已移除但仍有保留錄影的來源，依法定既有權限顯示，不讓「現在不在線」導致歷史不可查。
- 未搜尋、查無片段、有缺段、片段到期／損壞、權限不足與查詢失敗分開呈現。
- 既有下載、保護、刪除仍依原權限與確認流程，本輪不新增自動刪除或改保留策略。
- 沿網站時區，檢查 VideoHistoryPage 現在固定 TZ='Asia/Taipei' 的使用；能取得網站時區時應共用，不擴散硬編碼。前後端半開區間不改變。

### 5.3 跳轉橋接設計

修改 `history-link.ts`、shell listener 及所有呼叫者：

1. 資源管理與紀錄查詢使用不同目的地／事件識別；openVideoResources 只能到來源列表，openVideoHistory（可保留 API 名稱）只能到影像管理紀錄。
2. 舊 video-history view 不再 redirect 到 video-resources，直接開獨立紀錄頁。
3. 舊共用事件的相容處理依 history flag 分流，不能把所有資源設定／容量提示一律導去歷史頁。
4. request 由目的頁或 shell 統一消費，不能同時由資源頁與紀錄頁各 take 一次，造成 request 消失。
5. 已在紀錄頁時再從別處帶條件跳入，也要開始新的未搜尋工作階段、停止舊播放並預填新條件，不能靠只執行一次的 consumed ref 忽略第二次請求。
6. 舊的 autoplay/autoQuery 類旗標不得穿透繞過本次規則。重載或返回不自動重送上次查詢。

## 六、即時事件管理與事件管理紀錄

### 6.1 即時事件管理

- 「事件管理清單」更名為「即時事件管理」，保留原 event-list 穩定 view ID 即可，避免無必要的資料遷移。
- EventManagementPage 的 EventTab 移除 history，刪除歷史 tab/panel/import，鍵盤左右／Home／End 導覽改為兩標籤。
- 兩標籤維持待確認、已確認及真實數量，socket／invalidation／保底刷新僅屬此即時頁；不是一進來空白等待搜尋。
- 待確認填好緣由並確認後，事件移到已確認。即時表格不增加多餘處理狀態欄，不把確認操作移進詳情。
- 詳情依舊唯讀，顯示既有確認人、時間、緣由；查看不確認、不派車，也不代表故障解除。

### 6.2 事件管理紀錄

- 原 HistoryEventsPage 直接成為 event-history 的獨立頁（可改元件名，無須為更名重寫全部查詢）。標題、側欄為「事件管理紀錄」。
- 現行工具列為事件 ID、日期、載具、事件類型、搜尋、重置與 CSV；嚴重度、來源不再作為此頁篩選，但仍保留在資料、表格與唯讀詳情。事件 ID 是 `security_event_logs.id` 的十進位字串，可精確查詢完整保存期間；有 ID 時不套日期條件。
- 日期時間使用緊湊版共用時間區間元件；未輸入事件 ID 時仍沿用 snapshot／排序／CSV 與唯讀詳情，初次進入及重置後不自動查詢。
- 移除為三標籤容器才存在的 refreshSignal 耦合，不接即時事件刷新；不能因待確認新增或確認成功，讓紀錄頁在未搜尋時打清單 API。
- 初始 applied=null 的既有機制保留並測試；新增紀錄頁入口本身不能初始化 applied，也不能載入 options 後自動 search。
- 不在紀錄表加入確認狀態欄、確認狀態篩選或確認按鈕；處理紀錄仍在詳情最上方。歷史紀錄未確認也只讀，如要處置指引到「即時事件管理」。
- CSV 只在已搜尋後開放，使用相同 applied 條件與既有快照語意。詳情／回放與來源權限沿用。
- 更新 EventDetailDialog 內「請回待確認標籤」提示為「請至即時事件管理的待確認標籤」，避免在獨立歷史頁找不到標籤。

## 七、Shell、權限、樣式與後端範圍

### 7.1 導覽與元件接入

- 更新 ShellView、SERVICE_NAV_ITEMS、EVENTS_NAV_ITEMS、VIEW_PERMISSIONS、isEventsView、useWorkspaceChrome、shell render 與 lazy import。三個獨立紀錄頁都要真正可達。
- 建議保留 event-history、video-history 作正式獨立 view；新增 order-records。現有 saved dashboard/module page references 要檢查相容，不只是換文字。
- 更新 zh-TW、en-US 與元件內文，清除「三標籤」「歷史在資源管理內」等過期註解／文案／測試。
- 各紀錄頁使用目前共用查詢列、深色下拉、時間欄、表格、錯誤、分頁、Drawer；工具列可合理換列，日期不拆開、操作文字不被擠成一字一行。
- 不為三頁抽一個龐大的萬用歷史框架；先沿用現有 query pattern，只共用確實一致的小元件／狀態工具。

### 7.2 權限

- 事件管理紀錄沿 `events.events.view`，CSV 沿 `events.events.export`，確認仍需原 manage 權限。
- 影像管理紀錄沿 `events.video-history.view`，下載／保護／刪除用原權限；不能要求先具備來源 configure 或即時 video.view 才可查已授權錄影。
- 歷史權限不再需要透過 video-resources 才有入口，調整資源頁的 view permission，讓「只有歷史權限」的人可進影像管理紀錄、不可因舊 OR 配置而看見來源設定。只具 recording-manage 的實際必要資源權限仍保留。
- 訂單管理記錄先查目前權限目錄；若沒有獨立紀錄查看權限，建議新增最小 `service.order-records.view`，包含 rows/options/detail；角色 seed/catalog/UI 一起更新。不能直接把 create 或 schedule.records.view 當作每個使用者皆有的權限，也不能讓只具紀錄權限的人被迫打限 scheduled-orders.view 的 options/detail。
- API 每次驗證權限與範圍，不靠側欄隱藏；內部紀錄端點不加入車端對外通道。

### 7.3 後端

- 事件與影像優先沿既有讀取、分頁、影片索引與 session API；頁面搬移本身不需新資料表或修改既有事件／訂單／錄影格式。
- 訂單如需要補 records API，僅補同一 order 模組的查詢投影與權限，不更改發行流程、ID、狀態 enum 或 MQTT。
- 後端不必依賴 `searched=true` 作資料授權；這是前端請求時機規則，API 的必要條件／範圍／pageSize 驗證仍須成立。
- 保留查詢範圍上限、穩定排序與合理索引；有 SQL 證據才新增索引，不以搬頁為由無故改 schema。

## 八、文件同步與驗證

### 8.1 文件

實作完成時同步：

- `document/事件管理與日誌管理_Claude_Code實作指示.md`：改為即時兩標籤＋獨立事件管理紀錄，移除三標籤作為現行設計的內容。
- `document/影像監控標籤頁與歷史錄影_Claude_Code實作指示.md`：更新為三個職責獨立的頁面（資源、即時監控、影像管理紀錄），舊資源內歷史方案標示已取代。
- `document/排程訂單管理_GPT56實作指示.md` 及現有模組指引：補訂單管理記錄的邊界與連結，不把本輪所有紀錄查詢又塞回日曆頁。
- README、_sidebar、官方功能說明中相關導覽／名稱，以及交付紀錄，保持正確且明示實際完成狀態。
- 若新增 endpoint／permission，明確列出。沒有 schema 改動就明說，不為文件漂亮虛構後端新增。

### 8.2 必要自動化測試

1. 每個紀錄頁首次進入：只有允許的選項請求，結果／count／availability／calendar／playback／manifest API 呼叫 **0 次**。
2. 修改日期／下拉／輸入不觸發結果 API；點搜尋一次查已驗證條件；相同條件再次搜尋仍有效。
3. 搜尋中重置／離頁，遲到成功與錯誤都不能恢復 rows、total 或播放器。再次進入仍未搜尋。
4. 已有查詢後改 draft，翻頁／排序／匯出使用 applied；錯序 A/B 回應不互相覆蓋。
5. 影像帶 sourceId／vehicleCode／eventId／時間從所有舊入口跳入：只預填，搜尋前播放與片段請求仍為 0；第二次帶條件也正確。
6. 即時事件管理只剩兩標籤，仍自動載入、即時更新，填緣由後移入已確認；沒有因拆頁失去訂閱或重複註冊。
7. 事件紀錄頁不寫 acknowledgement；歷史詳情與 CSV 保留正確確認紀錄。
8. 訂單全類型篩選、狀態分類、計畫時間查詢與真實分頁，不把未發行計畫當真實訂單。
9. 只有歷史影像權限、只有訂單紀錄權限、只有事件唯讀權限的帳號，可正確導航／查詢且無越權操作。
10. 登出／帳號切換／撤權不洩漏前一人的結果，舊 saved view 與 module page 參照相容。

可使用 API spy 或受控 mock 驗證「沒有請求」，不能只 assert 畫面沒有文字。影片 tests 要檢查 session、manifest、media 的請求，而不是只檢查 list endpoint。

### 8.3 真瀏覽器與交付

- 三頁各驗證：第一次空白 → 輸入條件仍空白 → 搜尋有結果／無結果 → 查看詳情 → 重置空白 → 離開重進空白 → reload 空白。
- 影像追加來源列、事件回放、舊 view 的跳轉驗證，確認進去不自動播放；搜尋後原播放與時間軸功能仍正常。
- Network 取證確認沒有預查；截圖至少包括三頁初始狀態、訂單結果、即時兩標籤與獨立事件／影像紀錄頁。
- 跑相關前後端測試、型別／lint／production build，區分既有失敗與本次新增失敗。完成程式修改後依 CLAUDE.md 執行 graphify update .。
- 最終報告列修改檔案、舊入口處理、API／權限變更、測試與截圖、未完成事項。不得僅改標題就宣稱已拆頁，也不以「先打 API 但畫面空白」算符合需求。
