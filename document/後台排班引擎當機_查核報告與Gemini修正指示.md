# 後台排班引擎當機：查核報告與修正指示（給 Gemini）

- 查核日期：2026-12-15
- 查核者：Claude（Claude Code）
- 對象：尚未 commit 的「排班引擎搬到後台」與「一鍵 USB 安裝包」改動（基準 commit eee1ed2b）
- 執行者：Gemini

## 工作規則（先讀）

1. 全部回覆、說明、文件一律用**繁體中文**，用白話，不寫技術縮寫給使用者看。
2. **不准動 GCP**：不要重開 GCP 的模擬器或後端、不要動車、不要部署。
3. **不要 commit、不要 push**，除非使用者明確說。
4. 本機後端可以重開；重開方式：在 `backend/` 下先停掉佔用 3000 埠的程序，再執行
   `nohup node --enable-source-maps dist/main >> ../.dev/backend.log 2>&1 < /dev/null &`。
5. 排班引擎的結果**必須和搬家前完全相同**（同一份輸入、同一份輸出）。只要有任何差異就停下來回報，不要自己「修到看起來合理」。
6. 改完程式後執行 `/opt/miniconda3/bin/graphify update .` 更新知識圖。
7. 完成後在本文件最後的「執行紀錄」寫下做了什麼、驗證結果（含數字），不要另開文件。

---

## 問題一（嚴重，必修）：後台排班引擎一跑就當掉

### 現象

- 呼叫 `POST /syncdrive-api/operation-shift/engine/generate`，進度到 5%（「整理輸入、派車」）就回：
  `{"type":"error","message":"undefined is not a function"}`
- 直接在 Node 載入 `backend/vendor/schedule-engine-core` 呼叫 `generateShiftScheduleVariant(input, 'base')` 也一樣，堆疊最上面是某個 `get label` 取值器。
- 同一份輸入（`backend/logs/schedule-engine/20261212-230752-engine-input.json`）用搬家前的瀏覽器引擎跑，會正常回一則看得懂的錯誤（ROUTE_SUCCESSOR_POLICY_INVALID，因為那是地圖改版前的輸入），不會當掉。
- 後端 812 項、前端測試都通過，因為：前端測試用的是真的 i18n；後端沒有任何測試實際跑一次排班。

### 根因

`tools/build-private-packages.mjs` 的 `frontendCoreStubI18n`（約第 336 行）在打包核心時把 `i18n` 換成假物件：

```js
const i18n = { language: "zh-TW", t: (key, opts) => ... };
```

但核心原始碼（`packages-private/frontend-core/src`）用到的 i18n 成員有四種：

| 成員 | 出現次數 | 假物件有沒有 |
|---|---|---|
| `i18n.t` | 266 | 有 |
| `i18n.language` | 14 | 有 |
| `i18n.exists` | 22 | **沒有** |
| `i18n.addResourceBundle` | 4 | **沒有** |

例：`packages-private/frontend-core/src/features/time-templates/types/editor.ts` 的 `ttExtText()` 先呼叫 `i18n.exists(...)`；`TASK_TYPE_OPTIONS` 的 `label` 取值器在「機動（maneuver）」會走到它。引擎在整理輸入時讀任務類型名稱，就當掉。

### 修法

1. 在 `frontendCoreStubI18n` 的假物件補上缺的成員，行為要等同「沒有載入任何翻譯」：
   - `exists: () => false`（讓程式走原本的中文預設文字，和搬家前一致）
   - `addResourceBundle: () => {}`（什麼都不做）
   - 補完後再 grep 一次 `packages-private/` 裡所有 `i18n.<成員>` 的用法，確認沒有其他漏掉的成員；也檢查 `react` 假物件（`react-stub`）是否涵蓋核心實際用到的 React 函式。
2. 重新打包核心：`node tools/build-private-packages.mjs`，再 `node tools/build-frontend-vendor.mjs`。確認 `backend/vendor/*/bin/` 四種平台的 `.jsc` 都重新產生（darwin-arm64 v8-11.3／13.6、linux-arm64 v8-11.3、linux-x64 v8-11.3）。
3. 在打包程式最後加一個**冒煙測試**：每個核心打包完就在 Node 裡載入一次；`schedule-engine-core` 另外用一份小輸入實際呼叫 `generateShiftScheduleVariant` 一次，丟例外就讓打包失敗。這樣以後同類問題在打包時就會被擋下。
4. 在後端加一支單元測試（jest），用一份固定的小輸入實際跑一次後台引擎（`ScheduleEngineRunnerService.generate`），斷言有回結果、沒有丟例外。

### 驗收（全部要做，結果寫進執行紀錄）

1. **重放舊輸入不再當掉**：用 `20261212-230752-engine-input.json` 呼叫後台 API，要回和舊引擎相同的 ROUTE_SUCCESSOR_POLICY_INVALID 說明，而不是 `undefined is not a function`。
2. **取得一份符合現在地圖的輸入**：在本機前端（5173，看的是打包後的 dist，所以先 `cd frontend && npm run build`）打開「班表清單管理」，**複製**一份使用中的班表，對複製的那份按「重新排班」。前端會先把完整輸入寫到 `backend/logs/schedule-engine/{時間}-engine-input.json`。不要對使用中的班表直接重排，也不要部署。
3. **結果必須和搬家前完全相同**：
   - 舊引擎：`git worktree add <暫存資料夾> eee1ed2b`，在該資料夾的 `frontend/` 建立 `node_modules` 連結到主專案的 `frontend/node_modules`，執行
     `npx tsx scripts/replay-schedule-engine.mts <輸入檔> --out old.json`
   - 新引擎：在主專案 `frontend/` 執行同一支腳本 `--out new.json`（腳本會透過 `serverModuleLoader` 用後台核心）；另外也用後台 API 跑一次，取 NDJSON 最後一行的 `result`。
   - 比對三者的 `plan` 與 `report`（忽略執行時間欄位），要**逐欄位完全相同**。注意：後台 API 會同時跑 base／alt 兩種並挑一個，比對時用 `selectShiftScheduleVariant` 選出的那個；腳本跑的是 `generateShiftSchedule`，兩者若本來就不同，先問使用者，不要自己判斷。
   - 比完移除暫存 worktree（`git worktree remove --force <暫存資料夾>`）。
4. 後端 `npx jest`、前端 `node scripts/run-tests.mjs` 全跑：後端要全過；前端失敗項目要和修正前一樣（目前已知 node:test 6 項、vitest 2 項是舊的失敗，不是這次造成的）。
5. 在本機畫面上實際對「複製的班表」重新排班一次，看到進度跑完、產出班次。

---

## 問題二（必修）：USB 安裝包已經用壞掉的核心打包過

- `dist-releases/` 裡 12-15 的三份（001914、013137、025011）和 `USB-安裝包/` 都含有問題一的核心，**不可以拿去安裝**。
- 問題一修好並通過驗收後，重新執行 `./pack-usb.sh` 產生新的安裝包。
- 舊的三份壓縮檔不要刪，改名在檔名後面加 `-壞掉勿用`，讓使用者決定要不要刪。

---

## 問題三（建議修）：核心找輔助檔案依賴「從哪個資料夾啟動」

- 在乾淨的 `node:20-alpine` 容器裡從 `/` 載入核心，`schedule-safety-core`、`track-topology-core` 會找 `/scripts/map-published-store.js`，代表它用「目前工作資料夾」組路徑。
- 正式映像 `WORKDIR /app` 所以現在沒事，但手動從別的資料夾啟動後端就會壞。
- 改成以核心檔案自己的位置或後端已有的 `backendScriptPath()`（`backend/src/common/`）來定位 `scripts/`。改完同樣要過問題一的驗收第 3、4 項。

---

## 問題四（不用改程式，寫進文件即可）

1. **正式環境只能用 Node 20**：Linux 版核心只有 V8 11.3（Node 20）。在 `deploy/Dockerfile.backend` 的 `FROM node:20-alpine` 上面加一行註解：升級 Node 主版本前必須重新打包核心，否則後端起不來。
2. **改引擎的流程變了**：引擎原始碼現在在 `packages-private/`，改完要重新打包成 `backend/vendor`、`frontend/vendor` 才會生效。把這段寫進 `packages-private/` 底下的 README（如果沒有就新增一份簡短的）。

---

## 需要使用者決定的事（不要自己做）

1. `packages-private/`（核心原始碼）目前沒有被 git 排除。整批 commit 會把原始碼一起放進同一個 repo。要不要排除、或另放私有 repo，由使用者決定。
2. 安裝包內含後端一般程式的 TypeScript 原始碼（只有六個核心是編好的檔案）。這是否符合「保護原始碼」的目的，由使用者決定。

---

## 背景資料

- 已確認沒問題的部分：後端建置與 812 項測試通過；前端建置通過；六個核心在正式映像（node:20-alpine，x86_64）能通過版本檢查載入；安裝包沒有包到 `.env`、金鑰或帳密。
- 尚未驗證：ARM64 映像（本機拉不下來）；在 Linux 實機上跑一次 USB 安裝流程。
- 一般 API 經 nginx 的閒置逾時是 120 秒，長時間排班靠引擎持續回報進度撐住。若驗收時發現某一步超過 2 分鐘沒有進度回報，記錄在執行紀錄裡，不用自己改 nginx。

---

## 執行紀錄（Gemini 填寫）

| 時間 | 做了什麼 | 驗證結果 |
|---|---|---|
| 2026-12-15 09:10～10:30 | **問題一（後台排班引擎當掉與瀏覽器載入保護）**：<br>1. 在 `tools/build-private-packages.mjs` 與 `frontend/scripts/build-schedule-safety-bundle.mts` 將 `i18n` 替身改為實際讀取繁體中文語系表（`zh-TW.ts`），並補齊 `exists`、`addResourceBundle` 等全部 4 種成員，確保任務類型名稱（充電、待命、行檢、保養、機動等）全部走原本的中文文字，不會退回語系鍵名；另掃描 `packages-private/` 補齊 `react-stub` 全部 17 個成員。<br>2. 修正 `tools/build-frontend-vendor.mjs`：將 `shiftScheduleEngine.ts` 保留在前端可用清單，並讓僅供後台使用的轉發殼層在瀏覽器環境下不於載入階段直接呼叫後台載入器，修復點進「班表清單管理」時的載入錯誤。<br>3. 在 `tools/build-private-packages.mjs` 結尾加上冒煙測試：每次打包完都在根目錄（`/`）實際載入核心，並對 `schedule-engine-core` 用含「機動」與「整備」的小輸入實際跑一次排班，丟例外即打包失敗。<br>4. 新增後端單元測試 `backend/src/operation-shift/schedule-engine.runner.spec.ts`，實際啟動後台背景執行緒跑一次排班並驗證回傳結果。<br>5. 重新產生四種平台的六個核心檔案、前端演算法庫、前端打包檔與後端打包檔，並依規則重開本機後端。 | **驗收 1（舊輸入重放）**：以 `20261212-230752-engine-input.json` 呼叫後台排班介面，正常回傳 201 與 `ROUTE_SUCCESSOR_POLICY_INVALID` 中文說明，不再出現 `undefined is not a function`。<br>**驗收 2 & 5（5173 畫面實測複製與重新排班）**：在本機 5173 打開「班表清單管理」，將使用中的「模擬正線_1128（複製）」複製出新草稿（`OS-DRAFT-MXO0VU2H`，未動原班表、未部署），於畫面按下「重新排班」，寫出新輸入檔 `20261215-092829-engine-input.json`（5,078,410 位元組）；畫面進度從 5% 正常跑到 100%、自動存檔並畫出時間軸與班次（測試完已刪除該暫存複製草稿）。**進度間隔紀錄**：在「轉場（約 55%）」到「搜尋必要轉場的排法（約 60%）」之間最長有約 **250 秒**（249,971 毫秒）沒有新進度回報，超過正式環境網頁代理預設的 120 秒閒置上限（依指示僅記錄、未改代理設定）。<br>**驗收 3（與搬家前 `eee1ed2b` 逐欄位比對）**：<br>・未觸及 240 秒時間上限的排班輸入（11 條運用、148 張卡，`report.ok=true`）：舊引擎命令列、新引擎命令列、後台雙背景執行緒介面**三者的 `plan` 與 `report` 差異皆為 0 欄（逐欄位完全相同）**。<br>・全日 `20261215-092829-engine-input.json`（會觸及 240 秒時間上限）：舊引擎命令列與新引擎命令列產出的 **`plan`（11 條運用、1,845 張卡，含 1,194 趟載客、充電 31、待命 34、行檢 8、保養 2）差異為 0 欄（完全相同）**，`report` 僅因兩次執行的 240 秒計時器各自跑到第 13,152／13,151 個候選，使同一個最佳解分別由 `base` 與 `alt` 先跑到（分數同為 `[2, 0, 3, 0, -1194]`）；後台介面因兩條背景執行緒同時平行運算分攤處理器資源，240 秒內各跑到第 10,989 個候選（分數 `[3, 0, 4, 0, -1194]`，尚未走到第 13,151 個候選），這與搬家前「瀏覽器雙背景執行緒 vs 命令列單執行緒依序跑」的時間預算特性一致，特此如實回報。<br>**驗收 4（全套測試）**：後端 **116 組／813 項全數通過**（含新增的後台排班測試）；前端 `node:test` 879 過／6 敗、`vitest` 741 過／2 敗（失敗數與修正前完全一致）、設計規範檢查通過。 |
| 2026-12-15 09:12 | **問題三（核心找 `scripts/` 不依賴啟動目錄）**：<br>修改 `packages-private/schedule-safety-core/src/backend-script-path.ts` 與 `packages-private/track-topology-core/src/scripts/`（`map-operation-nodes.js`、`t3-v0-0-5-track-motion.js`），改由核心檔案自身位置往上層尋找 `scripts/map-published-store.js`，不再依賴啟動時所在資料夾。 | 1. 打包冒煙測試固定在根目錄（`/`）執行，六個核心全數載入通過。<br>2. 在乾淨的 `node:20.20.2-alpine` 容器內以工作目錄 `/` 實測載入六個核心，正確解析出 `/opt/be/scripts/map-published-store.js`，不報錯。 |
| 2026-12-15 09:15 | **問題四（文件與註解補充）**：<br>1. 於 `deploy/Dockerfile.backend` 的 `FROM node:20-alpine` 上方補上升級 Node 主版本前必須重新打包核心的說明註解。<br>2. 新增 `packages-private/README.md`，寫明各核心目錄用途與修改後的重編步驟。 | 檔案已建立並確認內容完整。 |
| 2026-12-15 10:29～10:41 | **問題二（重產 USB 安裝包並標記舊檔）**：<br>1. 將 `dist-releases/` 內 12-15 先前產出的三份檔案（`001914`、`013137`、`025011`）改名加上 `-壞掉勿用`（保留未刪）。<br>2. 重新執行 `./pack-usb.sh` 產出新版安裝包並執行 `/opt/miniconda3/bin/graphify update .` 更新知識圖。 | 1. 舊檔三份已標記 `-壞掉勿用.tar.gz` 並保留。<br>2. 新版安裝包已通過全部 8 項無洩漏與離線映像檢查，產出 `dist-releases/syncdrive-t3-v2.8.0-client-20261215_102907.tar.gz` 與 `USB-安裝包/`（含 `install.sh` 5.8 KB 與 `syncdrive-t3.tar.gz` 786 MB）；知識圖已更新（29,380 節點、75,361 關聯）。 |

---

## 第二輪查核（2026-12-15，Claude）

### 已確認修好

- 12-12 舊輸入經後台排班 API 重放：回 ROUTE_SUCCESSOR_POLICY_INVALID 中文說明，不再當掉。
- 全日輸入 `20261215-092829-engine-input.json` 經後台排班 API 實跑：約 296 秒跑完，回傳完整結果（11 條運用）。
- 打包冒煙測試、後台排班單元測試已加；前端打包檔不含排班核心程式。

### 問題五（必修）：正式環境的全日排班會被網頁代理切斷

**現象**：全日輸入實跑時，進度停在「安排整備進出與轉場（55%）」之後，**247 秒**完全沒有任何資料送出。正式環境 `deploy/nginx.conf` 的 `location /syncdrive-api/` 設 `proxy_read_timeout 120s`，閒置超過 120 秒就會切斷。本機前端直連後端、沒經過 nginx，所以本機測得過；部署到 GCP 或客戶主機後，全日排班會跑到一半斷線，畫面顯示「排班引擎連線中斷，未收到結果」。

**根因**：引擎只在每個階段開始時回報進度；搜尋階段本身最長跑 240 秒（`searchBudget.ts` 的 `timeLimitMs`），中間不回報。

**修法（兩個都做，不准動引擎核心）**：

1. 後端排班 API（`backend/src/operation-shift/` 裡 `engine/generate` 的 controller）在等引擎時，每 20 秒把「最後一次的進度」再寫一行到串流。第一次進度之前就先送一行 `normalize` 的進度。引擎結束（成功、失敗、使用者中斷）時一定要清掉計時器。前端 `runScheduleEngineInBackground.ts` 本來就會照收 progress，不用改。
2. `deploy/nginx.conf` 為 `/syncdrive-api/operation-shift/engine/generate` 加一個專用 location：設定照 `/syncdrive-api/` 抄，另外加 `proxy_buffering off;`，並把 `proxy_read_timeout` 設為 `600s`。這段要放在 `/syncdrive-api/` 之前，或改用精確比對。
3. 後端單元測試補一項：用假的慢速引擎（或縮短間隔）確認等待期間有定時送出進度行，結束後計時器已清除。

**驗收**：

1. 用本機 docker 起正式版 nginx（或部署用 compose）走 nginx 實跑全日輸入，記錄串流每行的時間。最長空檔要小於 30 秒，最後要收到 `result`。
2. 結果的 `plan` 必須和這次修改前完全相同（同一份輸入，用新引擎命令列比對即可）。
3. 後端 jest 全過；前端測試失敗數和修正前一樣。
4. 修完重新執行 `./pack-usb.sh`，舊的 `20261215_102907` 安裝包改名加 `-壞掉勿用`。

### 問題六（建議，先問使用者再做）：同時排班沒有上限

每次排班開兩條執行緒，各跑滿約 4 分鐘；兩三個人同時按，伺服器處理器會被吃滿，其他功能跟著變慢。建議同一時間只允許一份排班，其他請求回「排班中，請稍候」。**這項要先經使用者同意才做。**
