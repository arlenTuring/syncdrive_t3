# PMS04 充電卡在分區入口：查核報告與 Claude Code 修正指示

查核日期：2026-10-28，Asia/Taipei。範圍為本機產品、模擬器現況、執行紀錄與本機資料庫唯讀查詢。未重啟、未派單、未移動車輛、未修改資料庫。

## 一、結論

這不是格位橫直顯示映射問題，也不是這次的直接紅燈閉鎖問題。PMS04 實際在等 E1，而 E1 被沒有執行中訂單的 PMS01 長期占著。

更深層是三個模擬器狀態問題相連：

1. 啟動時依格位代號分配停車位置，E1／E2 被當一般待命位置；本次 PMS01／PMS02 分別留在這兩格，但它們應前往 D5／M1 的長時段待命單，被統一的晚發政策略過，沒有後續騰位動作。
2. 入場移動只規劃到入口，真正停格是另一個 `placeAt` 動作；該動作被占用擋住時，移動執行器仍已 done，`tick()` 仍回報 END，於是「抵達入口」被誤當成「已完成前往 E1」。
3. 後續 E1 充電單起點被占，超過發車寬限就被移入 handled；同張單即使中心端仍為 PENDING，也不會再自動嘗試。PMS04 留下無訂單的 parkPending，持續卡在入口。

這是「實體格位占用、入場任務完成條件、不同任務晚發政策」未對齊。不是靠多等幾秒、清快取、刪庫或把紅燈全放綠就能修正。

## 二、現場證據

### 2.1 兩次讀取車隊狀態

讀取 `GET http://127.0.0.1:4300/api/state`，時間分別為 22:12:25 與 22:14:10，相隔約 105 秒。

| 車輛 | 真實位置 | 狀態 |
|---|---|---|
| PMS04 | (-140.58, -11.03)，充電洗車入口點 | `waiting_park`；`startBlocked.reason=occupied`、`by=PMS01`；`order=null`；能源 idle |
| PMS01 | (-241.275, -4.95) | 待命，order=null，能源 idle |
| PMS02 | (-260.83, -5.01) | 待命，order=null，能源 idle |

三台在兩次查核位置與狀態相同。新版圖資中心：E1=(-239.475,-4.95)，E2=(-259.03,-5.01)；PMS01／02 的座標是套用後軸偏移後的 E1／E2 停車姿態，不是停在入口的顯示錯覺。

模擬器圖資名稱「地圖_20261005」、v0.4、fingerprint `d249796d`。這次讀取的 fingerprint 與前次格位方向問題查核不同，請不要把舊圖摘要寫死成判定條件。

### 2.2 PMS04 實際訂單鏈

| 訂單 | 計畫 | 模擬器紀錄／資料庫 |
|---|---|---|
| `261028-IN042200` | 22:00:10～22:01:10，NW下發1 → E1 | 22:01:10 模擬器記 completed=true、onTime=true、stopsOnTarget=true、endReported=true；DB 已 END |
| `261028-E042201` | 22:01:10～10/29 00:00，E1 → E1 充電 | 22:01:40 記 late_start：「起點被 PMS01 佔用，不追趕、不發車」；DB 仍 PENDING |

充電 payload 正常提供 E1、3 kWh/min、上限 100%，此次沒有證據顯示是缺充電參數。查核時 PMS04 電量約 36%、能源 idle，不能把畫面「充電」任務標籤當成真的正在加電。

### 2.3 占格車原本應去哪裡

- PMS01：`261028-S011934`，D5 → D5，計畫 19:34:50～23:56；中心端 PENDING。模擬器 19:35:20 曾記起點被 PMS11 占用而 late_start；21:56:14 再次上線時記已過發車時間、不發車。
- PMS02：`261028-S021935`，M1 → M1，計畫 19:35:50～24:00；中心端 PENDING。21:56:16 記 late_start。
- 用目前圖資的 `collectYardSlots()`／`nonOverlappingSlots()` 計算，預設格位順序為 E1、E2、E3、E4、H1…；前兩格 park pose 正好與本次 PMS01／02 實際姿態一致。這支持它們是啟動待命分配占著充電格，而不是仍在合法充電作業。
- 本次未追查 PMS11 在 19:35 的完整占格生命週期，不把它當成已查清的另一個死鎖案例。

## 三、直接原因對應程式

模擬器位置：`/Users/arlen/Desktop/development/syncdrive_t3_simulator`。

1. `src/fleet.js::start()`、`assignHomes()`、`src/mapGeometry.js::collectYardSlots()`、`src/traffic.js::nonOverlappingSlots()`：依可用格位及代號順序分配 home，沒有把未執行的正式 E1 任務與通用待命 home 使用對齊。
2. `src/yardApproach.js::planYardApproach()`：進場終點改成入口 waypoint，另保存 parkAt。場區內省略行駛是既有模型假設，本次不要求重建完整場內自駕。
3. `src/vehicle.js::motionSubstep()`：`ex.done && order.parkAt && !order.parked` 才嘗試 parkPose/placeAt；失敗留下 parkPending。
4. `src/vehicle.js::tick()`：只看 executor.done 即呼叫 finishOrder，沒有檢查 parkAt 對應的格位是否停妥。
5. `src/vehicle.js::finishOrder()`：回報 END、清除 this.order、存檔、呼叫 afterOrderEnded；沒有 parked gate。
6. `src/vehicle.js::tryStartNext()`、接單對帳流程、`markMissed()`：所有已超過啟動寬限的訂單都可能略過；markMissed 寫入 handled／missedUnreported，但不讓中心端 PENDING 自動變成完成或故障。需保留協議真實性，不可直接亂改 DB。
7. `src/stuckWatch.js::graph()`：hasTask 主要看 v.order，planned 主要看 executor phase；order=null 的 parkPending 不被當成一般卡死任務，也缺完整 parkPending→blocker 等待邊。

產品位置：`/Users/arlen/Desktop/development/syncdrive_t3`。目前沒有證據要求改產品調度資料或 MQTT 協議；先查並沿用既有狀態契約。

## 四、已做的隔離重現

沒有改動線上車隊；使用 `Object.create(SimulatedVehicle.prototype)` 和記憶體 stub／spy 直接呼叫現有方法：

1. fixture 為 executor.done=true、parkAt 有值、parked=false、parkPending 有值；呼叫 tick，finishOrder spy 被呼叫一次。確認「未停格也結案」是可重現的條件缺口。
2. fixture 為 maintenance service、已有 arriveAt，但 parked=false；呼叫 chargeDuring，一分鐘後電量增加。確認能源函式未直接防止「未停妥卻加電」。**這是額外可重現風險，本次 PMS04 的實際 energy=idle，沒有發生這個加電現象。**

沒有執行整套測試或宣稱其他入口車輛都屬相同原因。

## 五、Claude Code 修正要求

### 5.1 先建立真實格位占用／預定的一致性

- 分開「實際車身占用」「已承諾進場目的格」「一般啟動 home」。不能只依 home 字母排序就讓無任務車占住後續充電目的格。
- 啟動時先透過現有對外訂單／任務介面讀取同一目標、同一營運日的有效任務，再完成 home 分配及恢復。不得直接讀產品 DB 作模擬器正常運行依賴。
- 優先採合法恢復姿態及正式有效任務的格位。剩餘無任務車放一般待命格，依圖資用途／正式任務判定，不把 H/M/E 字首寫成唯一業務規則。
- 已有真正充電／整備作業的車不能為了清空格位硬移走；普通 home 車與正在執行正式任務的占用者必須能區分。
- 同一格的占用與承諾要有單一管理來源，生命週期涵蓋啟動、入場、換單、取消、完成、斷線、恢復及換目標；不另外建立與 TrafficController 不一致的第二套車身判斷。
- 不得自行把中心端指定 E1 換成 E3；若需要換格必須走既有中心端允許的調度／重派機制。
- 在運行中發現無任務 home 車占到正式目的格時，應有明確的本機騰位／重新分配流程，使用現有安全 placement、occupancy、interlock guard；不能把碰撞檢查關掉或把正式作業中的車瞬移。若無安全空位，保留等待並報出具體原因。
- 保留現有場內抽象模型即可；不擴大成新場區路網、全新排程器或替產品接管調度。

### 5.2 抵達入口不等於完成入格

- 對有 parkAt 的移動／入場任務，只有正確目標格位實際停妥才可完成。不得只看 executor.done。
- 在回報 END 的唯一入口加完成條件檢查，並讓 tick、共同步進、單車執行、recover、debug 的完成路徑一致；不能只補某個呼叫點而另一條路仍可錯誤結案。
- 入場被擋時保留原任務、指定格位身份、等待開始時間、阻擋者及重試；持續計算真實延誤。中心端尚未完成的任務應保持既有協議允許的執行／等待語意，不先報 END。
- 格位空出後重試成功，確認車身中心／後軸姿態正確、TrafficController 占用已更新、parked=true，才允許後續交接及 END，且只回報一次。
- 不把 terminal-arrived／stopsOnTarget 的入口事件當成格位驗收；執行紀錄應分開 drive_arrived_at_entry 與 parked_at_target 的事實。可先作模擬器本機紀錄，不要求新增 MQTT schema。
- parkPending 需綁定 orderId、slotId、map/target 版本及原因；取消、換單、離線、恢復要明確處理，不能留下上一張單的裸座標重試，後來把正在跑的新單拉回舊格。
- 等待期間不能長時間把入口／閉鎖出口當成無成本停車場；在現有安全模型內確認等待位置的合法性與隊列占用，不允許擠進區內再宣布卡住。

### 5.3 晚發政策按任務語意區分

- 先讀現有文件／對外契約與程式，明確列出客運班次、入出場、待命、整備、充電各自允許的執行窗。不要直接把 MAX_START_LATE_MS 全域調大或刪掉。
- 客運班次保留既有錯過即不追趕政策；不要為解充電問題重跑整日過期客運。
- 長作業窗的待命／充電／整備，開始時刻過了但結束時間尚未到，不應僅用與班次相同的 30 秒啟動門檻就永久吞掉。是否允許進入剩餘作業窗，須依已存在的契約處理；若文件禁止，回報明確不可執行原因並走既有重派流程，不能假裝成功。
- 充電因目的格暫占未開始時可重試；只能利用剩餘有效窗，不能補算過去未充的電，也不能把低電量瞬間補滿。
- 本機 handled、pending、missedUnreported 與中心端 PENDING 的差異要可見、可追蹤；中心端沒有允許 SKIPPED 狀態時，不自行增加 enum 或直接 UPDATE DB。
- 已被舊程式誤列 handled 的長作業窗任務，修正後需有明確、限縮、冪等的再對帳策略。核對仍 PENDING、未取消、當日同目標、剩餘有效窗、未曾完成及安全目的格後才允許重新排入；不能清空整個 handled、重派全部歷史訂單。
- PMS01 的 D5 舊代號與目前圖資 H 系列可能涉及別名相容：本次直接 skip 原因是 late_start，尚未證明 D5 無法解析。請查對真實 facility ID 與別名；先核實再修，不以改名字猜測解決。

### 5.4 能源計算須守住停妥條件

- chargeDuring 不只看任務 marks 的 arriveAt；還要確定正確充電格位已停妥、沒有 parkPending/recoverPending、沒有駕駛中、任務未取消且有有效作業窗。
- 無 parkAt 的舊版合法任務可用可靠的實體格位與設備驗證，不能只因少一個新旗標就讓既有充電永遠失效；以資料契約作相容。
- 入口等待、起點被占、移動完成但停格失敗時能源為 charge_blocked／pending 等既有語意，不增加電量。
- 格位停妥之後才從有效實際停妥時間起算；暫停／倍速／上限、斷線重連的游標維持正確，過去等待期間不得追補。

### 5.5 診斷與畫面狀態

- 將 waiting_park、parkPending、startBlocked 及其 blocker 納入 StuckWatch 等待圖與卡死快照；order=null 的孤兒停格等待不能被當普通待命忽略。
- 顯示簡潔但具體的狀態：「等 E1：PMS01 占用，已等 N 秒」，區別等待紅燈、跟車、等待目的格；不要一律 PATH_BLOCKED 或故障。
- 快照包括目前位置、目標格、占用車、該車任務／home 來源、前後任務、pending/handled 原因、parked、能源狀態及圖資摘要。敏感憑證不進快照。
- 占用不會自行解除、無安全空格或被取消的情況需明確診斷，不能每 20ms 刷同一警告。真正作業中正常停放不算卡死。

## 六、必要回歸測試

1. E1 被普通 home 車占用，PMS04 接「前往 E1→充電」：不得錯報前往完成、不得先加電、不得入口永久孤兒等待。
2. E1 合法充電車仍作業中：PMS04 安全等待；不能擠走它或偷偷換 E3。格位正常釋放後可停格並完成交接。
3. late-start 場景：客運過期不重跑；長時段待命／充電依契約利用剩餘有效窗，不補算過去作業。
4. 啟動同日中途重連：普通 home 分配避開有效任務所需格位；真實進行中任務能恢復，兩車不重疊。
5. executor.done=true、parked=false、parkPending 有值：tick／finishOrder 不發 END。停格成功後 END 只一次；API 回報失敗重試不重放車。
6. maintenance service、arriveAt 有值、parked=false：chargeDuring 不加電。停妥後僅累計後續有效時間。
7. parkPending 取消、下一單、重啟、換目標、圖資更新：不會沿用舊座標、不會拉回正在執行的新單。
8. 小格／格位車身重疊／沒有可用空格：維持碰撞與閉鎖安全，不無條件 teleport／忽略 blocker。
9. 等入口無 order、blocker 無任務時，StuckWatch 能產生等待鏈；正常整備 service 不誤報。
10. 使用真實圖資 E1/E2 與 PMS01/PMS02/PMS04 對應姿態做隔離整合測試，至少涵蓋一次初始分配、派單、入口、占用重試、停格、充電、結案及重啟恢復。
11. 掃描同類其他車的入口等待，逐台列 blocker 與任務；不可把所有卡住車都說成同一原因。

先跑對應 slot／yardApproach／mission／energy／startup／StuckWatch 測試，再跑必要整合檢查。不要只用無阻擋路徑的 happy path 驗收。

## 七、目前現場如何處理與交付

- 本次先完成程式與隔離測試，保留現場證據。不要直接刪 PENDING 單、清 energy、刪 runtime 或把 IN042200 的歷史 END 值改回來冒充從未結案。
- 舊程式已錯誤結案的歷史任務要保留查核紀錄；若需補正產品歷史，另列出精確 ID、理由與受影響引用，走正式補正流程，不在模擬器修正裡偷改。
- 現場恢復只處理當前目標與當日有效任務：確認合法格位用途／占用，安全解除普通 home 占格，重新對帳尚有效的待命／充電單，確認 PMS04 真正停格才開始充電。若需要停止／重新連線或影響其他車，交付具體操作與影響，不自動重啟正在跑的車隊。
- 正常啟動／重連流程應能避免再發，不能要求使用者每次手動挪 PMS01 或清資料庫。
- 交付記錄寫回本文件：根因修正對應檔案、正式契約依據、測試命令與結果、同類車輛查核、尚未驗證及是否需受控現場恢復。聲明本機／GCP 分別驗證到哪裡。
- 遵守兩個 repository 的規則與 Graphify 更新要求；保留其他未提交變更，不自動 commit／push 或部署 GCP。

## 八、修正交付（2026-10-28，Claude Code）

只改模擬器（`/Users/arlen/Desktop/development/syncdrive_t3_simulator`），產品程式、產品資料庫、MQTT 協議都沒動。未重啟 4300、未派單、未移動車輛，未 commit／push，未部署 GCP。

### 8.1 根因與對應修正

| 指示 | 修正 | 檔案 |
|---|---|---|
| 5.2 抵達入口≠完成入格 | `finishOrder()`（回報 END 的唯一入口）加條件：有 `parkAt` 的單要 `parked=true` 才結案；tick、共同步進、單車除錯、接回都走這裡。END 時刻改用真正停妥的計畫時刻。 | `src/vehicle.js` |
| 5.2 入格被擋保留原任務 | 新 `tryParkOrder()`：執行器到終點（done 或整備作業 `service`）就試著停格；被擋時單保持執行中，記 `order.parkWait={slot,by,since,orderId}`、延誤累計到 `waits.park`；停妥時更新交通占用、記 `parkedAt`。紀錄分開 `arrivedEntryAt`（開到入口點）與 `parkedAt／parkedSlot／parkWaitS`（停進格位），不新增 MQTT 欄位。單的停格不再用車上的裸座標 `parkPending`，取消／換單時隨單一起清掉。 | `src/vehicle.js` |
| 5.2 等待位置合法性 | 出發前檢查目的格：被作業中的車佔著、或佔格的是待命車但沒有安全空格可讓，就不出發，原因寫明（例：「目的格 E1 被 PMS01 佔用（作業中，不會讓）」），不去入口點（在 NORTH 區間內）佔路。 | `src/vehicle.js`、`src/fleet.js` |
| 5.1 占用與承諾一致 | `Fleet.slotYieldable()`：只有普通待命車（沒有單、沒在發車／接回／故障、兩分鐘內沒有要在原地開始的格位單）能請它讓；作業中的車不動。`Fleet.rehomeIdleOccupants()`（每模擬秒）：手上單開往格位、或兩分鐘內要開始的格位單，目的格被普通待命車佔著，就用既有 `placeAt`（不疊車、不進別人用的區間）把待命車放到別的安全空格，避開其他車要用的格；沒有空格就讓等的車繼續等，同一組只記一次。占用來源仍只有 TrafficController，沒有第二套車身判斷。不改中心端指定的格位（E1 不會換成 E3）。 | `src/fleet.js` |
| 5.3 晚發政策依語意 | `lateStartVerdict()`：`passenger`／`movement` 照舊超過 30 秒不追趕；`maintenance`（待命、充電、整備）作業窗還剩 1 分鐘以上就從現在開始做剩下的，計畫時鐘從現在起算、不補過去。對帳、待執行挑單、`pendingWillNeverStart`（畫面顯示）用同一個判斷。協議（車端介接說明書）沒有規定車端晚發政策（逾時門檻「由車輛監控系統端自行設定」），`payload.kind` 只有三種，依此分。 | `src/vehicle.js` |
| 5.3 再對帳 | `handled` 只在記憶體。重啟後對帳只會挑「中心端仍 PENDING、未取消、作業窗還有剩」的單，用新政策判斷；不清歷史、不重派。已經 END 的 IN042200 不會被改回。 | 沿用既有對帳 |
| 5.3 D5 別名 | 已查證：資料庫 `261028-S011934` 起訖 `id=141`、名稱 `D5`；目前圖資設施 141 叫 H5（D1～D5 改名 H1～H5，ID 132、138～141 不變），車端以 ID 解析，不需要別名修正。PMS01 被略過確實是 late_start。 | 只查證 |
| 5.4 能源停妥條件 | `chargeDuring()`：有 `parkAt` 的單要 `parked` 且沒有 `recoverPending` 才加電，從 `parkedAtPlanMs` 起算；入口等待時狀態 `charge_blocked／pending`，說明「等停進 E1（PMS01）」。接回的單停妥時刻從接回那一刻算，停機期間不補。沒有 `parkAt` 的舊單（直接開到充電點）照舊以抵達為準。 | `src/vehicle.js` |
| 5.5 診斷 | StuckWatch：等目的格、沒有單的停格等待、待執行單起點／目的格被佔都算「想動卻動不了」，加等待邊；停妥作業中的整備車不算卡。快照加 `parkWait`、`parkPending`、`parked`、`startBlocked`、`home`、待執行單、未回報的錯過單、能源、電量、圖資摘要（不含憑證）。畫面狀態：「等 E1：PMS01 佔用，已等 N 秒」。 | `src/stuckWatch.js`、`src/vehicle.js` |
| 隔離工具 | `scripts/interlock-sim.js` 起始格位 D1～D3 改成 H1～H3（圖資改名後原本跑不起來），並接上讓位判斷。 | `scripts/interlock-sim.js` |

### 8.2 測試

- 新增 `test/yardPark.test.js` 9 項，連跑 3 次都通過。整合測試使用真圖資的 E1／E2／H5、充電洗車入口點、NW下發1，以及實際單號格式：
  1. E1 被普通待命車佔：PMS01 讓位、PMS02 不動。PMS04 停進 E1 才回報 END，只回報一次。充電單接著開始，停妥後才加電。
  2. E1 被作業中的車佔：PMS04 開到入口點不結案、不加電、不擠走對方，狀態「等 E1：PMS01 佔用，已等 N 秒」。對方作業結束後才讓位，PMS04 停妥後 END 一次；紀錄的入口與停格時刻分開。
  3. 目的格被作業中的車佔：開進格位的單不出發，說明原因。
  4. 晚發政策：載客與空車移動不追；待命與充電作業窗還有剩就做剩下的，計畫時鐘不往回補。141 解析成 H5，PMS01 去 H5 後 E1 空出。
  5. 單元測試（照指示 4. 的寫法）：`executor.done`、`parked=false` 時不回報 END，停妥後只回報一次；有 `arriveAt` 但沒停妥時不加電，停妥後只算之後那一分鐘。
  6. StuckWatch 等待鏈：等目的格、沒有單的停格等待都會出現，正常作業不誤報。
  7. 啟動配置：E1、E2 照順序分給 PMS01、PMS02。PMS04 兩分鐘內要停 E2 時，PMS02 先讓出；E1 沒人要，PMS01 不動。所有車身不相交。
  8. 沒有安全空格：開進格位的單不出發、說明原因，同一組只記一次。
  9. 等格位時中心端取消：沒有留下舊座標，之後不會自己去停 E1，也不回報 END。
- 全套測試 `npm test`：252 項中 250 通過、1 失敗。失敗的是「實際地圖：T3下行到S2W下行停靠沿軌找得到路」，改之前就失敗，跟這次無關。
- 11 車隔離評估 `node scripts/interlock-sim.js --cars 11 --minutes 30 --rate 10`（只有載客單）：車身重疊 0、互等 0、停止線違規 0、非法綠燈 0，與修正前相同。
- 同一批改動另含換圖後閉鎖區間設定自動重建（`src/interlockAutoConfig.js`、`test/interlockAutoConfig.test.js`，3 項通過）。這是前一個問題的修正，一起列出。

### 8.3 同類車輛查核（現場 4300 唯讀，2026-10-28 14:3x）

| 車 | 狀態 | 擋住它的 |
|---|---|---|
| PMS04 | `waiting_park`，order=null，等 E1 | PMS01（待命、無任務，佔 E1） |
| PMS03 | 出口滿 T01，約 2670 秒，IN032212 | PMS04（停在充電洗車入口點，佔 NORTH 出口空間） |
| PMS06 | 出口滿 T05，約 2082 秒，TN2214 | PMS03（T05 出口） |
| PMS07、PMS08 | 出口滿 T05，跟車 | 前車 PMS06、PMS07 |
| PMS01、PMS02、PMS05、PMS11 | 待命 | — |
| PMS09、PMS10 | 整備作業中 | — |

PMS03、06、07、08 都是下游連鎖，根源是 PMS04 沒有單卻停在入口點，不是各自另有原因。StuckWatch 已寫出多份現場快照（模擬器 `data/diagnostics/20261028T141320-…` 到 `20261028T142910-…`，idle-blocker 鏈都指到 PMS04）。

### 8.4 尚未驗證／需受控現場恢復

- 現場 4300 還是舊程式；PMS04 的孤兒 `parkPending`、PMS01／PMS02 占格都還在。恢復方式：在模擬器把車隊停止再上線，或重啟 4300。重啟後：
  - 對帳會用新政策重新挑仍 PENDING 的 `E042201`（到 10/29 00:00）、`S011934`（141＝H5）、`S021935`（M1）。
  - 待命車會被請離有人要用的格位。
  - 這會影響全部 11 台車（重新上線），需要使用者同意後再做，本次沒有做。
- 本次沒做重啟接回的完整整合測試（指示第六節第 10 項的「重啟恢復」）。接回時 `parked` 讀存檔、停妥時刻從接回起算有改，但沒有模擬一次停機再接回。
- 啟動時沒有先向中心端查當日任務再分 home。做法是等任務出現（手上的單或兩分鐘內要開始的單）再請待命車讓位，結果等效，但不是在分配當下就避開。
- 只在本機隔離環境驗證，GCP 上的模擬器沒有驗證。
- 歷史紀錄沒有補正：`IN042200` 在中心端已是 END，那是舊程式在 PMS04 還沒停進 E1 時就回報的。若要補正產品歷史，需另走正式流程（單號 261028-IN042200；理由：車停在充電洗車入口點、未入 E1）。

## 九、獨立複核結果（2026-10-28，Codex）

**判定：已完成主要程式修正與一部分隔離驗證，但尚未完成整項任務，不能視為現場已修復或全部驗收通過。**

### 9.1 已獨立確認

- `finishOrder()` 已增加有 parkAt 就必須 parked 才可 END 的檢查。
- 已有 `tryParkOrder()`、普通 home 車讓位機制、maintenance 剩餘作業窗政策、未停妥不加電、StuckWatch 停格等待鏈。
- 獨立執行：`/Users/arlen/.nvm/versions/node/v24.21.0/bin/node --test test/yardPark.test.js test/yardApproach.test.js test/stuckWatch.test.js test/energy.test.js`，**27 項通過、0 失敗**。未重跑全套或把 Claude 記錄的全套結果當成本次親驗結果。
- 修改仍在 working tree，未 commit。本任務沒有要求 commit，所以這不是驗收缺陷。

### 9.2 現場仍未恢復

唯讀 `GET /api/state` 顯示 PMS04 仍位於 (-140.58,-11.03)，order=null、waiting_park、被 PMS01 擋住，energy=idle。PMS01／PMS02 仍在 E1／E2 待命；PMS03 等 T01 出口約 3151 秒，PMS06／07／08 等 T05 出口。這與「舊程式還在運行，尚未受控重啟」的交付說明一致。

沒有為了驗收自動重啟 4300、停止車隊、重派訂單或移動車輛。不能把隔離測試通過說成現場已解卡。

### 9.3 複核新增缺陷：恢復未成功仍可 END

`recoverMission()` 直接從存檔還原 `order.parked = Boolean(saved.parked)`；若恢復目標位置被占，會設定 `recoverPending`，表示車尚未成功放回停妥位置。

但 `finishOrder()` 的新 gate 只檢查 `order.parkAt && !order.parked`，沒有檢查 `recoverPending`。因此存檔 parked=true，但恢復位置仍被占的任務，仍可能通過 END 條件。`tick()` 對 executor.done 的單照樣會呼叫 finishOrder。

已使用記憶體 fixture／API spy 隔離呼叫現有 `finishOrder()`：設定有 parkAt、parked=true、recoverPending 有值，仍捕獲一次 END API 呼叫。未連外、未改產品資料。這與能源函式已檢查 recoverPending 的行為也不一致。

Claude Code 必須補正：

1. 明確區分「存檔曾停妥」與「本次恢復已成功」，不能以舊 parked 旗標當本次成功證據。
2. 回報 END 的 gate 同時保護恢復尚未完成的情況；不能只在呼叫點加 if，另一條完成路徑仍可漏過。
3. 恢復成功後重新確認實體格位／占用、更新必要的停妥時間與能源游標，不能把恢復前等待算成充電，也不能永遠卡住已完成的單。
4. 補真正的 persist → 建立新車輛 instance → recoverMission → 目標被占 → 釋放 → 恢復成功 → END 一次測試。測試期間未實際恢復不能 END、不加電、不得覆蓋別車。
5. 涵蓋 parked=false 的入口等待存檔、parked=true 的作業中存檔、executor 已 done 的存檔，以及換目標／取消，避免舊停格重試污染新單。

### 9.4 仍未滿足原要求的部分

- 原指示要求啟動前讀取有效任務再完成 home 分配；目前仍先把 E1/E2 分給一般 home 車，再等手上或兩分鐘內任務觸發讓位。這是執行時補救，不能宣稱與「初始分配即避開」完全等效。請補啟動前有效任務核對與格位保留，或提出具體測試證明替代流程在所有啟動／恢復順序都安全，再明確記錄差異。
- 完整重啟恢復整合測試未完成，且本次已在該路徑找到漏檢，不得以其他 27 項通過取代。
- 本機現場受控恢復與 GCP 均未驗證；GCP 不在本次自動部署範圍。
- 舊錯誤歷史不應擅自回寫，維持原補正流程。

### 9.5 接續交付順序

先修 9.3、補啟動與重啟恢復測試，再重跑相關測試並追加結果。完成後提供本機受控恢復所需動作與對 11 車的影響；現場恢復後再核對 PMS04 停進正確格、能源實際增加、後方等待鏈解除與沒有碰撞。不要現在只重啟服務，就把尚未測過的恢復流程當作修好了。

## 十、9.3～9.5 修正交付（2026-10-30，Claude Code）

只改模擬器（`/Users/arlen/Desktop/development/syncdrive_t3_simulator`）。未重啟 4300、未啟動車隊、未派單，未 commit／push，未部署 GCP。

### 10.1 9.3：恢復未成功仍可 END

| 9.3 要求 | 修正（`src/vehicle.js`） |
|---|---|
| 1. 區分「存檔曾停妥」與「本次恢復成功」 | `recoverMission()` 不再把 `saved.parked` 當成停妥：接回時 `order.parked=false`、`order.savedParked=存檔值`、`parkedAtPlanMs=null`。新 `confirmRecoveredPark()`：車真的放上去（沒有 `recoverPending`），而且現在的位置就是這張單格位的停格姿態（0.5 m 內），才標 `parked`、從那一刻起算 `parkedAtPlanMs`。位置對不上就交給一般入格流程 `tryParkOrder()` 重新停。 |
| 2. END gate 同時擋恢復未完成 | gate 放在回報 END 的唯一入口 `finishOrder()`：`recoverPending` 有值就不結案（不分有沒有 parkAt），再檢查 parkAt 必須 parked。tick、共同步進、單車除錯都走這裡。 |
| 3. 恢復成功後重新確認、能源游標 | `motionSubstep` 放上去成功時呼叫 `confirmRecoveredPark()`；能源本來就要求 `parked && !recoverPending` 且從 `parkedAtPlanMs` 起算，所以停機、等待放回的時間都不算充電。放回去後執行器已 done 的單照常結案，不會永遠卡住。 |
| 防止暫時位置污染 | `persistState()`：等著放回去時，存檔的 pose 仍是原本的位置（`recoverPending`），`parked` 仍記停妥過，再次重啟不會從暫時位置接。`tryStartNext()`：還沒放回去不開始新單，新單的起點不從暫時位置算。 |

### 10.2 9.4：上線前讀有效任務再分 home

`src/fleet.js`：
- `Fleet.start()` 分格位前呼叫 `activeSlotClaims()`：對每台車唯讀 `GET order/active`，每台 5 秒逾時，讀不到的記一筆、照沒有任務處理。
- 純函式 `slotClaims()`：只看 PENDING／PROCESSING、沒有 `cancel_requested_at`、結束時間未過的單。起點或終點在格位內就算這張單要用那一格；同一格多張單時取最早開始的。
- `assignHomes(..., claims)`：
  - 最早那張單從某一格開始（整備、待命）的車，直接放在那一格。
  - 其他待命車先分沒有任務要用的格；不夠才分到別人要用的格，記下對象，執行時由 `rehomeIdleOccupants` 讓位。
  - 沒有 claims 時與原本的順序分配完全相同。
- 與原指示的差異：只看 `order/active` 能拿到的未結案單。上線後才派的單，仍靠執行時讓位（`rehomeIdleOccupants`）。

### 10.3 測試

新增 6 項，都在 `test/yardPark.test.js`：

1. 存檔停妥（作業中充電），存檔位置被作業中的車佔著：
   - 等待時：不嘗試 END、不加電、不疊車。
   - 等待中再存檔：位置仍是 E1、仍記停妥過。
   - 對方變成普通待命後：讓出 E1，PMS04 放回 E1，從放回那一刻才加電，作業結束 END 一次。
2. 存檔在入口點等格位（parked=false）：
   - 入口點沒人，直接放回；E1 被佔時不 END。
   - E1 空了才停進去，END 一次。
3. 執行器已做完、存檔停妥、END 沒送出：位置被佔時 0 次 END 嘗試；放回去後 END 一次。
4. 等著放回去時中心端取消，再派新的 H5 待命單：
   - 舊單不 END。
   - 還沒放回去，新單不出發。
   - 放回後新單停進 H5，不是 E1。
5. 上線前讀有效任務：
   - 舊分配把 E1 給 PMS01；新分配讓 E1、H5 不分給待命車，PMS05 直接放在 H5。
   - 取消、過期的單不算；讀不到的車記錄、不擋上線。
   - 車身互不相交。
6. 純函式：格位不夠時才用任務要用的格，並記下對象；沒有任務時與原順序相同；兩台車搶同一格時，較早開始的那台拿到。

結果：
- 把 9.3 的兩處改回舊寫法（`parked: Boolean(saved.parked)` 與沒有 recoverPending gate）時，1、3 失敗，複核所述缺陷重現。改回新寫法後全部通過。
- `node --test test/yardPark.test.js`：15 項通過。
- 全套 `node --test test/*.test.js`（Node v24.21.0）：258 項中 256 通過、1 失敗、1 略過。
  - 失敗的是「實際地圖：T3下行 到 S2W下行停靠 沿軌找得到路」。
  - 原因：`data/map.json` 不進版控，目前圖資把點 094 改名為「SW下停1」，測試仍寫「S2W下行停靠」。
  - 以 `git archive HEAD` 匯出的乾淨程式加上目前的 `data/map.json` 執行，同樣失敗；沒有圖資時這項會略過。所以是圖資改名，不是程式退化。
  - 8.2 說「改之前就失敗」，結論相同，但當時沒有附上這段重現。
- 用 Node v20.17.0 跑全套時，`operatingClockSync.test.js` 另有 2 項被取消（cancelledByParent）。單獨跑該檔 3 次都 6/6 通過，Node v24 全套也通過，屬於執行環境差異。
- `node scripts/interlock-sim.js --cars 11 --minutes 30 --rate 10`：車身重疊 0、停止線違規 0、非法綠燈 0、死結 0、長時間互等 0。

### 10.4 現場受控恢復（2026-10-30 10:21，使用者同意後執行）

使用者同意後的動作：
1. 停掉舊的 4300 程序（pid 26262，10/28 23:35 起，車隊已停、0 台車）。
2. 以同一個 Node（/usr/local/bin/node v20.12.2）重新啟動 `node server.js`，記錄寫到 `data/server-4300.log`。
3. 以 target `local` 啟動 11 台車。
未動 GCP。

上線紀錄：
- 「上線前讀到有效任務要用的格位：H1（PMS05）、E1（PMS01）、E4（PMS02）、E2（PMS06）、E3（PMS07），不先分給其他待命車」。
- 這 5 台都直接從自己的格位開始作業，沒有發生讓位。
- 10/28 留下的 6 張 PROCESSING（PMS03 IN032212、PMS06 TN2214、PMS07 TN2220、PMS08 TN2226、PMS09 M090000、PMS10 M100000）都已過結束時間，依既有政策回報 FAULTED、不接回。
- 結束時間已過、未曾開始的單只在車上記為錯過，不回報。

10:36 唯讀核對：
- 10/28 的等待鏈（PMS03 等 T01、PMS06／07／08 等 T05，根源是 PMS04 佔住入口點）已不存在。
- StuckWatch 在重啟後沒有寫出新的快照。
- 11 台車身兩兩相交 0 組。
- 能源有實際增加：PMS01 充電單 97% → 100%（charge_limit_reached），PMS02、06 也到上限。
- PMS04 照今天的計畫跑載客單：TS1026、ST1029 準時完成；TN1032 晚到 15～22 秒（容許 15 秒）。
- 未驗證：PMS04 今天到 10:36 為止沒有充電或格位單，所以「停進指定格、停妥後才加電」只能由 10.3 的整合測試與 PMS01／02 的充電佐證，PMS04 本身尚未在現場重演。
- 另外觀察到：PMS09、PMS10 電量 5%、待命中，今天到目前為止沒有充電任務。這屬於計畫面，不在本次修正範圍。

訂單的來由：本機訂單是排程即時產生的（約在發車前幾分鐘才建立）。08:1x 查詢時看不到之後的單，所以 13.2 第一版寫的「今天之後沒有排程」是誤判，以本節為準。
