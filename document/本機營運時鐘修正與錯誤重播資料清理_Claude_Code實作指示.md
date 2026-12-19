# 本機營運時鐘修正與錯誤重播資料清理：Claude Code 完整作業指示

日期：2026-10-27（Asia/Taipei）。本次要求為實際修復、備份、清理、重啟及驗證，不只提交計畫。依序完成；先保留工作目錄其他修改，遵守兩個專案的規範及 Graphify 要求。

產品：`/Users/arlen/Desktop/development/syncdrive_t3`。
模擬器：`/Users/arlen/Desktop/development/syncdrive_t3_simulator`。
查核依據：[本機圖台舊故障卡與營運時鐘不同步](本機圖台舊故障卡與營運時鐘不同步_查核報告.md)。先重查現況，以下數量是查核當下快照，不能硬當目前一定不變。

## 1. 要修好的結果

- 接受系統即時派單時，模擬器與主系統都確認 realtime，圖台時間恢復目前台北時間且持續前進。
- 即時正線、整備與底部車卡選取目前有效任務，不混入舊重播故障與任意未來待發訂單。
- 已備份後，精準清除已識別舊重播批次的故障／殘留待發資料。這是刪除錯誤資料列，不是刪除整個 database。
- 保留正常完成歷史、正式班表／路線、今天在跑的車與訂單、正常事件／確認紀錄、錄影及系統身份資料。

## 2. 已確認的根因及本次清理邊界

後端 `system_settings.operation.operating_clock` 保存 mode=replay、runId=mvafnd8f、operatingDay=2026-10-16，最後一段 paused=true、opStart=1792131252510，即台北 10/16 14:14:12.510。模擬器本機卻是 mode=realtime。

模擬器重啟 reset 後本機已為 realtime；`OperatingClock.release()` 只在 wasReplay 時 publish，會漏掉把後端舊 replay 切回 realtime。`/api/run/start` 也沒有驗證兩端營運時鐘一致。卡片 SQL 以後端的舊營運時間查詢，舊 FAULTED 優先排序，因此每次刷新仍得到相同紅卡。

本次已識別批次：

- 訂單 ID 固定前綴 `SIM-PLAN-mvafnd8f-`。
- `payload.source = plan_replay`。
- `payload.operating_day = 2026-10-16`。
- 查核共 853 筆：FAULTED 10、PENDING 14、END 829、PROCESSING 0。
- payload.run_id 查核為 null，不可假設用 payload.run_id 能找到本批次。
- order_events 與 order_action_states 查核匹配數各 0；資料庫當下未見直接引用 operation_orders 的 FK，但其他邏輯關聯仍需查明。

**預設清理只限上述三個批次條件同時成立、且 status 為 FAULTED／PENDING 的 24 筆。** 829 筆 END 不因屬測試就自動判錯，不在本次刪除範圍；其他 SIM-PLAN 批次也不包含。若另有錯誤批次，列證據及建議範圍，不擅自擴大。不要執行 `DELETE WHERE status='FAULTED'`、`DELETE WHERE vehicle_code LIKE 'PMS%'`、全部 SIM-PLAN 刪除、TRUNCATE、DROP DATABASE 或全庫重建。

## 3. 先做環境核對、備份與 dry-run

1. 確認目標為本機：實際 DB host、port、database、服務 cwd、後端埠與模擬器 target。使用本機明確連線配置，不沿用可能指向 GCP 的通用 shell 環境；清理腳本預設拒絕非 loopback DB，不提供繞過到 GCP 的旗標。
2. 重新查看雙專案 git status、運行模式、主系統 operating-clock、車隊及訂單。用正常授權身份讀既有 API；401 就處理身份／權限，不繞過授權或把 API 改 public。
3. 本機建立不納入 Git、權限受限的備份目錄，以台北日期及唯一操作 ID 命名。用現有 pg_dump 工具／資料庫容器做可還原完整備份，另外匯出目標 24 筆完整資料與精確主鍵 manifest，以及相關設定、畫布被改欄位、依賴列。輸出備份檔大小及雜湊，不輸出 DB 密碼、API key 或私鑰。
4. 驗證備份可讀，最好還原到隔離臨時 DB 核對目標筆數與 schema；不將還原測試覆蓋正在用的資料庫。不為了備份建立新公開資料庫服務。
5. dry-run 列出每筆 order_id、車號、狀態、營運日與計畫時間，以及各關聯表預計刪除筆數。先固定 manifest，再由同一 manifest 執行，不能 dry-run 與 apply 使用兩份不同 where。
6. 檢查模擬器／重播／派單器沒有正在持有這 24 筆舊訂單或會重建該 run；若有，先用該舊 run 的正常停止與結案流程消除競態。不要取消今日訂單；若只能整體短暫停止，使用既有 graceful 流程，記錄原狀態，維護結束恢復。

候選 SQL（只讀，腳本須參數化；前綴用 starts_with 或等價精確前綴判斷）：

```sql
SELECT order_id, vehicle_code, status, planned_start, planned_end,
       payload->>'source' AS source,
       payload->>'operating_day' AS operating_day
FROM operation_orders
WHERE starts_with(order_id, 'SIM-PLAN-mvafnd8f-')
  AND payload->>'source' = 'plan_replay'
  AND payload->>'operating_day' = '2026-10-16'
  AND status IN ('FAULTED', 'PENDING')
ORDER BY order_id;
```

如果 PostgreSQL 版本無 starts_with，用 LEFT(order_id, length($1))=$1，避免廣義萬用字元比對。任何候選成為 PROCESSING、屬正式來源或與 manifest 不符時中止清理並重新判讀，不能強行湊到 24。

## 4. 修正時鐘同步，不以刪設定列代替

修改模擬器 `src/operatingClock.js`、`server.js` 及實際呼叫端：

- 新增或重用可 await 的「明確同步目前模式」流程。即時模式要送 `{mode:'realtime'}` 到目前目標既有 `/dispatch/operating-clock`，不依本機 wasReplay 決定是否省略。
- `/api/run/start` 在憑證及必要通道就緒後、啟用接新單之前同步並驗證回應 mode=realtime；初次車隊上線也以此為前置。已在線重新連線時同樣先完成一致性確認，再解除 hold。
- 不依賴目前 publish 的 fire-and-forget。同步失敗／逾時回報失敗，保留原安全狀態，不標「全部就緒」，不得悄悄用舊時鐘繼續。若伺服器可能已切換但回應遺失，用 GET 對帳，不盲重做其他副作用。
- 所有切回 realtime 的呼叫端都走同一份修正；切換主機與非同步 ticket／版本機制沿用現有 TargetSession，舊主機回應不能污染新主機。
- 只有明確開始即時測試／模式切換才能宣告時鐘；首頁載入、重整、一般輪詢與切頁不能自動改全域時鐘。
- 目前存在其他有效的 replay 執行端時先判斷擁有者與有效性，拒絕搶走活躍執行。不能僅因 paused 就視為無主；本次已確認過期的 mvafnd8f 可在清理與維護流程中明確解除。若需最小補後端 mode transition／expected runId 檢核，沿既有 API 與權限擴充並測試，不用無條件 force。
- 維護恢復用既有服務 API 改時鐘，使記憶體、持久化與資料失效通知一致。不能只 DELETE／UPDATE system_settings 然後讓服務記憶體仍是舊值；不得把所有 replay 預設永久禁用。

產品端核對 `backend/src/operating-day/operating-clock.service.ts`、`operating-clock.ts`、dispatch controller 與資料失效機制，維持合法重播暫停／結束行為，不把 paused 自動推成實際時間。

## 5. 修正即時資料選取，包括已保存的畫布

目前畫布 plane_id=`15b60fad-85a3-4d43-8ca1-c52ded76eae3`、班次組件 id=`6rhr2zd`，兩來源為正線／過渡及整備；需核對最新 schema 與範本，不只改 frontend constants。

1. 修正共用的有效任務判斷：目前營運日／有效執行範圍、目前車實際執行的 order_id、合理的下一筆待發。不要把所有歷史故障永遠排在當前 PROCESSING 前，也不能無條件排除目前真故障。
2. 整備來源補正線已有的營運日／執行範圍邏輯與合理待發窗口；跨午夜／長期保養仍按有效占用、實際執行與既有營運日規則保留，不能單純 planned_start::date=今天。
3. 故障「訂單已結案但歷史可查」與「車輛目前仍故障」分清楚；車端 FAULTED 真值、REST 訂單狀態仍按協議，不靠 SQL 篡改。避免正線、整備與底部車卡各選不同時期的任務。
4. 查詢／巨集／範本統一修改後，備份並窄範圍遷移資料庫已保存的那份畫布來源 SQL。以 plane ID、element ID、source ID、舊內容指紋檢查定位，保留其餘版面、元件、資料來源與使用者修改，不用整份 demoPlane 覆蓋畫布。若內容已被他人改過，重新判讀差異再修改。
5. 補上畫布版本／更新時間及既有資料失效通知，確保瀏覽器會取得修正；驗證頁面重新載入也生效。快取不應以舊回應反覆覆蓋新資料。
6. 時鐘旁用簡短文字區分即時／重播暫停／失聯，沿既有風格；不能只顯示日期卻把停住重播稱作即時監控。

## 6. 精準資料清理與關聯處理

製作可 dry-run、apply、restore 的一次性維護工具，預設 dry-run；apply 需指定本次 manifest 與已驗證備份。使用者已授權本機上述錯誤測試資料清理，符合此範圍即可執行，不另增加無必要的人工批准階段。

實作必須：

- 重新盤點 FK 與沒有 FK 的邏輯關聯，包括 order_events、order_action_states、scheduled_order_entries.operation_order_id、vehicle_history_frames.order_id；在安全範圍內查 JSON payload 的明確 order_id 關聯。只依精確主鍵集合處理，不用車號／日期推定一整批事件屬錯誤資料。
- 本次預設僅刪目標訂單及與它們專屬、可確認為同批測試產物的 action／order event。scheduled_order_entries 若引用，不能刪整份人工排程；需判斷並備份必要的解除引用，非同批正式排程關聯則中止該列清理、列出原因。
- security_event_logs、確認緣由、操作稽核、車輛歷史、telemetry、錄影／索引預設保留。它們是歷史觀測資料，不因訂單清理就任意刪除；若需避免 UI 查不到已刪訂單，保留快照／正常缺失顯示。來源 event_id 可能跨車重複，不以 event_id 字串或同一車號當唯一刪除依據。
- 若備份／關聯分析發現目標資料不能和正式歷史安全切開，先保留有疑義資料列、列明缺口，不以 CASCADE 或關閉 FK 強刪。
- 在一個交易內建立／載入精確目標 ID 集合，鎖定候選訂單，重查來源／營運日／狀態與 manifest 的一致性；刪除依賴列後刪父列，所有 delete 均 join manifest，RETURNING 收集精確 ID；筆數異常或發生未知關聯即整筆 ROLLBACK。
- 今日 `261027-*`、其他批次及 829 筆本批 END 都不許被刪除。不能把 FAULTED 改成 END 當作清理，也不能替舊 PENDING 補造假的完成回報。
- 同步檢查模擬器 data/runtime、重播狀態及 order-records 中是否有會重新送出同一舊 run 的活躍恢復狀態。只讓本批失效、備份精確相關檔案／記錄，不清空整個 runtime、全部 order-records、圖資、影片或憑證。若只是唯讀歷史，不必刪。
- 檢查 MQTT retained 狀態是否仍引用這些精確 order_id；只有已證實本機專屬測試 topic 且確需清除的殘留才逐 topic 處理，保留記錄並讓有效車端重發。禁止萬用字元清 retained、清 Broker 全部持久化或刪今天車端狀態。

交易示意（實際欄位與依賴以盤點為準）：

```sql
BEGIN;
-- 由備份的 manifest 載入 cleanup_targets(order_id)，設定 PRIMARY KEY。
-- SELECT ... JOIN cleanup_targets ... FOR UPDATE；核對 source/day/status 及筆數。
-- DELETE FROM order_action_states a USING cleanup_targets t WHERE a.order_id=t.order_id RETURNING ...;
-- DELETE FROM order_events e USING cleanup_targets t WHERE e.order_id=t.order_id RETURNING ...;
-- DELETE FROM operation_orders o USING cleanup_targets t
--   WHERE o.order_id=t.order_id AND o.status IN ('FAULTED','PENDING')
--   AND o.payload->>'source'='plan_replay'
--   AND o.payload->>'operating_day'='2026-10-16'
--   RETURNING o.order_id;
-- 程式 assert 父列/子列/保留列檢查一致；否則 ROLLBACK。
COMMIT;
```

此處為作業示意，不能把註解去掉就假裝已具完整防護；先在隔離 DB 演練 apply 與 restore，再對本機目標操作。

## 7. 恢復服務與驗收

順序：修正與隔離測試通過 → 維護窗口內確認舊 run 不再寫入 → 備份／manifest 重新核對 → 窄範圍清理 → 經服務 API 確認主系統 realtime → 恢復需要的服務／既有即時車隊 → 觀察 UI 與重建行為。

不可只修改原始檔卻讓舊 backend dist 或模擬器程序繼續跑。使用專案既有建置／啟停方法，核對實際 PID、cwd 與版本；不任意 kill 全部 node、Docker 或 ffmpeg 程序。

必測：

- 保存 paused replay 後重啟模擬器，本機已 realtime，明確連線仍會同步後端；等回應確認後才成功。網路失敗、權限不足、另一有效 owner、目標切換與延遲回應都正確處理。
- 原合法重播暫停仍保留，不因網頁刷新被強制恢復實際時間。
- 查詢同時包含舊 FAULTED、目前 PROCESSING、跨日整備、未來 PENDING 時，各卡正確選取。
- 清理工具 dry-run 零寫入；限定 24 筆快照範圍、其他 prefix/day/source/status 不碰；關聯資料與計數不符時回滾；同一 manifest 重跑不誤刪、只報已清理；restore 可還原目標列且不覆蓋後續新資料。
- 清理後本批目標 FAULTED／PENDING 為零（或列出有正式依賴而保留者），829 筆 END 與今日訂單不變；關聯不產生未預期孤兒。
- 主系統 operating-clock GET 確認 mode=realtime、operating_now 接近 real_now 且連續兩次前進；DB 保存值一致。圖台秒數／日期更新，舊 mvafnd8f 紅卡消失，真故障仍能正常呈現。
- 模擬器與主系統以同一 order_id 對應，速度、位置、事件、來源 MQTT 與訂單進度都持續更新；等待超過數個補查週期、重新載入瀏覽器及安全重啟後，舊批次不再復活。

## 8. 交付紀錄

交付：兩專案實際變更檔、備份路徑及雜湊、manifest、dry-run／實刪數量、保留資料檢查、時鐘 API 前後狀態、瀏覽器截圖、實測結果、還原命令與限制。敏感備份不進 Git，交付紀錄不含金鑰與密碼。

本文件由 Codex 產出指示，尚未執行刪除或功能修改。Claude Code 應在實際完成後另記錄真實結果，不直接把上述計畫數字複製為驗收通過。
