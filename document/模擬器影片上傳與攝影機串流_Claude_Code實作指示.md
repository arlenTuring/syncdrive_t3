# 模擬器影片上傳與攝影機串流實作指示

> **2026-10-26 更新**：影像頁不再選主機或另外連線，改跟隨模擬器頂部的共用對測主機；GCP 目標改用 GCP 上的獨立測試攝影機容器（回程與部署要求見[模擬器班表事件與防碰撞升級指示](模擬器班表事件與防碰撞升級_Claude_Code實作指示.md) §10.6～10.7）。本文以下「選區網 IP、儲存對外主機」只適用本機目標，已移到影像頁的進階設定。

> 2026-10-26 最新補充：全站共用目標、先取憑證、GCP 影像預設與驗收，統一依 [模擬器升級指示第 10.6～10.8 節](模擬器班表事件與防碰撞升級_Claude_Code實作指示.md)；本文件其餘媒體處理與協議契約繼續沿用。

主系統影像產品規則統一見 [影像資源管理與即時影像監控實作指示](影像監控標籤頁與歷史錄影_Claude_Code實作指示.md)，本檔只定義模擬器對應，不另建一版影像產品規格。

請依本文件完成獨立模擬器的影片上傳、攝影機串流及主系統整合測試。這是可執行委託，包含功能、啟動腳本、測試與文件，不只做畫面。先讀兩個專案適用的 AGENTS.md，保留其他工作中的變更。

## 一 已檢查的實作與本次目標

產品專案：`/Users/arlen/Desktop/development/syncdrive_t3`。
模擬器專案：`/Users/arlen/Desktop/development/syncdrive_t3_simulator`。

目前程式已具備：

- 產品 `backend/src/video/`：實際 VideoConfigService、VideoLiveService、VideoReconcilerService、VideoHistoryService、VideoStorageService、VideoArchiveService 與 MediaMtxClient；不再是空 provider。
- 產品 `frontend/src/features/video/`：監控標籤、來源設定、LivePlayer、獨立歷史影像頁。LivePlayer 先試 WebRTC／WHEP，無畫面改用 HLS。
- 產品的 MediaMTX 1.21.2 與 Control API v3；正式來源由後端以 `vs_<revisionId去掉連字號>` 建立，暫時預覽為 `vt_`。來源採 RTSP TCP 拉流，錄影為 fMP4、約 60 秒片段，完成 hook＋補漏索引。
- `scripts/video-test-cameras.sh`：獨立合成攝影機服務，18554，使用 FFmpeg testsrc2；它不是影片上傳功能。
- 模擬器 `server.js`：Node 原生 http、固定 routes 表、127.0.0.1:4300；`public/index.html`、`public/app.js` 為主要控制 UI。`web/` 的 React 是路線編輯器，不要誤將整個新功能只放到該子頁。
- 模擬器 package.json 目前 runtime dependency 只有 mqtt，尚未看到影片上傳 parser、影片資產管理與推流工作管理。
- `scripts/simulator-start.sh` 轉呼叫姊妹專案 `sim.sh`，啟停仍應集中在模擬器處理。

已閱讀產品 `document/影像監控與歷史錄影_交付紀錄.md`。其中先前的合成串流、錄影及壓縮測試結果屬 Claude Code 的交付紀錄，本次未重跑，不把那些數字當成本次驗收。該紀錄也明列：12 路實測、GCP 網路／GCS、部分瀏覽器尚未驗證，共用 H.264 proxy 與即時平衡／節省 preset 尚未完成。

本次要讓使用者在模擬器選擇並上傳一個影片，將它綁到 PMS01 等載具的攝影機通道，按開始後像真攝影機一樣持續提供串流，主系統使用既有來源設定、預覽、監看、錄影與歷史回放。不要要求使用者自己開 terminal 跑 ffmpeg 才算完工。

## 二 協議邊界與唯一採用架構

```text
使用者瀏覽器
  └─ 檔案上傳 → 模擬器 Node HTTP API（4300，控制面仍只綁 loopback）
                    └─ 有界檔案庫 → ffprobe／必要的一次性正規化
                                        └─ FFmpeg 即時推流
                                             ↓ RTSP/TCP publish
                                   模擬器自己的 MediaMTX 攝影機服務
                                             ↑ RTSP/TCP read
                          主系統 MediaMTX：依既有 video source 拉流
                                 ├─ WebRTC／HLS → 主系統授權播放器
                                 └─ fMP4 錄影 → hook／索引 → 歷史頁
```

1. MQTT `v1/vtms/{vehicle}/...` 維持車態／營運／健康／控制／事件，不塞影片、base64、HLS 分段或任意新影像 topic。
2. RTSP/TCP 是目前產品已實際接入的攝影機傳輸；WHEP／HLS 是產品對瀏覽器的播放，不是模擬器應拿來 publish 的協議。
3. 模擬器不讀主系統資料庫、不寫 recordings volume、不直接送 segment-complete hook，不自己建立產品的 `vs_`／`vt_` 路徑。只提供真實可拉的攝影機來源。
4. 模擬器 MediaMTX 與主系統 MediaMTX 為不同服務、不同帳號與儲存。禁止重用產品 `VIDEO_MEDIAMTX_PASSWORD`、`VIDEO_PUBLISH_PASSWORD`，也不能靠產品匿名 all_others 路徑偷偷推入正式媒體服務。
5. 預設不在模擬器錄影，只保存使用者上傳的原檔與必要正規化檔；正式錄影由主系統來源的「儲存錄影」與容量政策決定，不依賴監控格子。
6. 不改原有 MQTT 身分、訂單 API、mTLS、11 台車隊執行方式。影像通道可獨立啟停，即使車隊未啟動仍可測串流。

FFmpeg 官方支援以輸入讀取速率控制近似即時輸出及檔案循環；RTSP 接入與發布沿用 MediaMTX 支援的模式。選項及語意應以實際固定版本驗證。[FFmpeg 官方文件](https://ffmpeg.org/ffmpeg.html)、[MediaMTX RTSP 文件](https://mediamtx.org/docs/features/rtsp-specific-features)。

## 三 一次可完成的使用者流程

在模擬器主要控制頁加入「影像串流模擬」入口／區塊，沿用目前模擬器的卡片、按鈕、狀態與錯誤樣式，不重做全站 UI。

1. 上傳一個影片，顯示進度、取消、名稱、大小、時長、解析度、fps、音訊與檔案準備狀態。
2. 選擇該影片，選擇載具（沿用目前 fleet 可用識別碼，不強制寫死只有 11 個）與攝影機名稱，例如 PMS01／front。允許無載具的固定場域測試來源；全站最多 12 個啟用影像通道，不表示必須有 PMS12。
3. 預設 720p、15 fps 的相容輸出，靜音；可勾選保留來源音訊、循環播放，預設循環開啟。提供有限品質選項，進階才顯示碼率與 GOP。
4. 按「啟動串流」，顯示準備中／發布中／可拉流／主系統未連線／失敗、運行時間、實際 fps／碼率、讀取者數（有量到才顯示）。
5. 顯示主系統可用的來源設定摘要與「複製來源設定」。主系統登入後在「影像資源管理 → 新增來源」填入設定、分類標籤、測試預覽與儲存錄影；再到「即時影像監控」從格內下拉選取該來源。
6. 使用者可停止、重新開始、換檔案；一個檔案可供多個通道共用，原檔不複製 12 份。
7. 預設單次運行上限 10 分鐘，可調整至最多 2 小時；循環不代表無限運行。到期自動停止並提示，避免忘記關閉導致主系統錄影塞滿磁碟。
8. 「停止影像」不停止 MQTT 車隊；「停止車隊」不偷偷停止獨立影像通道，頁面要清楚顯示還在串流的數目；`sim.sh stop` 則必須清掉本模擬器的全部媒體工作。

第一版做到「上傳一次 → 啟動一個通道 → 主系統看見 → 主系統歷史頁查到」後，再補多路及全部邊界驗證；不能以只播放本機檔案預覽取代網路管線。

## 四 上傳 API 與檔案庫

模擬器新增獨立 `src/video/` 模組，避免把上傳 parser、轉碼與程序管理塞進現有大型 server.js。

- API 採 multipart/form-data 串流接收，檔案直接流到 staging，不能套用現有 JSON readBody，更不能先收完整 Buffer 或 base64。可新增一個成熟小型 parser，例如 Busboy，更新 package-lock，不為此改成整套 Express。
- `public/app.js` 現有 `api()` 一律 JSON.stringify body，不能用它原樣送 FormData。上傳另用 fetch／XHR，顯示進度時可用 XHR；Content-Type boundary 由瀏覽器產生，不手填。
- 初始限制：單檔 512 MiB，影片長度 1 秒至 2 小時，整個模擬器影片原檔＋衍生快取預算 2 GiB，允許由環境設定調整。剩餘空間不滿最低餘量（初始 2 GiB）時拒絕新上傳／正規化，既有串流不任意中斷。
- 接受 MP4／MOV／WebM／MKV 作容器候選，ffprobe 必須確認有可解碼 video stream；副檔名與 MIME 只是初步過濾，音訊檔、損壞、無限時長／不明時長、超尺寸、極端解析度不直接採用。
- 上傳檔名只作顯示；磁碟路徑用 UUID，位於模擬器 `data/video/` 下。不可從 request 讀 OS 任意路徑或網路 URL，不允許 `../` 與多層 playlist 引用外部資源。
- 上傳中預留配額、上傳超時與取消清理；併發上傳也不能一起穿透磁碟上限。採 staging → probe → READY 的原子完成流程，失敗與中止刪 staging。
- 資產 manifest 用既有本機檔案持久化慣例及 atomic rename；包含 assetId、原名、bytes、sha256、probe 摘要、正規化狀態、建立時間。影片位於目前已忽略的 data/ 下，不能 git add 影片或憑證。
- 資產只能透過 assetId 使用；UI 可預覽本機已上傳的檔案，但靜態 server 不可暴露整個 data/ 目錄。預覽支援 Range、限制根目錄並處理取消。
- 刪除使用中的影片回 409，或由使用者明確停止引用通道後刪除；不默默 kill 其他通道。允許只清衍生快取，原始使用者影片不自動刪；新增前超過預算時提示管理檔案。

## 五 輸出相容性與 FFmpeg 管線

產品交付紀錄已明列共用 H.264 proxy 尚未完成，所以這次相容輸出必須在模擬器做好，不能把不相容 HEVC／AV1 丟給主系統然後聲稱前端支援。

### 正規化一次 共用多路

- 依 source sha256＋preset＋轉碼器版本建立可重用的正規化快取，最多一個同鍵工作並行；不是每次開始重新轉一次，也不是每路都即時重新編碼。
- 相容目標：H.264、yuv420p、偶數尺寸、無 B frame、約 2 秒 GOP、最高 1280×720／15 fps、初始約 1.5 Mbps 上限。保留長寬比、不放大小來源、校正旋轉與 SAR；檔案不足 15 fps 不以插幀冒充來源品質。
- 需要來源音訊時正規化為 AAC-LC 供 HLS；WebRTC 不能保證直接支援 AAC，因此產品有聲播放可走現有 HLS fallback。第一版不要承諾所有瀏覽器 AAC WebRTC 音訊，也不為此次需求重做產品音訊轉碼平台。
- 若選無聲，`-an`；音訊選用時 `-map 0:a:0?`，無音訊檔仍可正常播。要 HLS 有聲必須測聲畫同步。
- 自動 stream copy 只在 probe／相容性條件與實測通過時採用；H.264 也可能含 B frame、10-bit、過長 GOP，不能只比 codec 名稱就放行。預設相容 preset 可統一一次性正規化。
- 正規化進程限時、限制 thread／記憶體、併發 1、可取消，不阻塞 Node HTTP、車輛 MQTT 或即時調度。

### 持續發布

啟動已準備的相容 MP4 時，以 child_process.spawn 的固定 argv 執行，不能拼 shell。下列只示意結構，實作須用 argv 與實際版本核對：

```text
ffmpeg -hide_banner -loglevel warning -nostdin
  -re [-stream_loop -1] -i <受控的正規化檔案>
  -map 0:v:0 [-map 0:a:0?] -c copy [-an]
  -t <本次運行秒數>
  -progress pipe:1 -nostats
  -f rtsp -rtsp_transport tcp <內部publish網址>
```

- `-re`、`-stream_loop` 在 `-i` 前，`-t` 為輸出總運行上限；是否 loop／audio 用不同 argv 分支，不直接把方括號文字傳入 FFmpeg。
- 同時由 Node manager 設 wall-clock deadline，避免 FFmpeg 停滯時單靠輸出時間不能如期停止。
- 每個通道 path 唯一穩定，例如 `/sim/pms01/front`，用 whitelist slug 從 cameraId 生成，不把原始檔名當 path。換片仍可沿用同一攝影機身份，但明示重啟及間斷；新增不同攝影機才建立新 path。
- 發布到模擬器本機 MediaMTX 的內部位址；對產品顯示另外的可達 read address，兩者不可混淆。
- 檔尾循環測試至少跨三次 loop，檢查時間戳、RTP／RTCP、主系統播放與錄影片段都繼續；不能每次 loop 停掉進程重新啟動造成固定缺段，也不能把原影片 PTS 當 UTC。
- 檔案修改／刪除與串流啟停必須有序；儲存中、正規化中、啟動中重複點開始只產生一次工作。

## 六 攝影機服務與兩種位址

模擬器新增自己的固定版本 MediaMTX 配置與啟動腳本，可沿用產品驗證過的同版本與 digest，但不共用產品容器或管理帳密。不要直接執行會 `docker rm -f vtms_test_cameras` 的既有合成測試腳本。

- 專屬容器／程序名稱如 `syncdrive_sim_video`，RTSP 預設 18554，避開產品 8554；若被佔用，清楚報錯或讓使用者設定其他 port，不能自動刪除別人的容器或 pkill 一整類 ffmpeg。
- 攝影機服務：只開 RTSP TCP 與本機管理需要的介面；錄影關閉，未用 RTMP／SRT／WebRTC 關閉。模擬器本機預覽若走 HLS，僅綁 loopback 並由 4300 同源代理，不擴大 LAN 管理面。
- 控制 API 只給模擬器 server，按需動態建立 `source: publisher` 的限定 `sim/...` 路徑；發布帳號與讀取帳號分離，權限限定 `sim/` 命名空間。禁止匿名無限制 publish/read。
- 讀取帳密為模擬器專用，存在本機受控 credential store／環境設定，普通 status/log 回應遮罩。來源設定區可在明確「取得測試讀取憑證」操作下提供必要 read credential，不能把 publish／管理憑證送進瀏覽器。
- 顯示「攝影機對外主機」與 port，持久化 `advertiseHost`；預設列舉本機可用 LAN 位址供選擇，不硬猜 en0 一定正確。內部 publish 可以用 loopback，產品來源不可用 loopback。
- 產品目前 `checkHostAllowed()` 拒絕 127.0.0.1、localhost、link-local／metadata，即使加入 allowlist 也不會放行；不得為測試拿掉此限制。本機產品用模擬器所在電腦的 LAN IP，並從真正執行來源拉流的 backend／media 容器測可達。
- Docker 容器與 macOS host 的 localhost 各有意義，不能把容器內的 127.0.0.1 當成模擬器 host；不以加入全網 allowlist 掩蓋位址錯誤。

## 七 主系統來源的明確對應

例：模擬器 host 為 `192.168.50.10`、RTSP 18554、通道 PMS01/front，主系統操作如下：

| 主系統來源欄位 | 值／規則 |
| --- | --- |
| 影像名稱 | 模擬 PMS01 前鏡頭，可自行命名 |
| protocol | rtsp |
| host | 192.168.50.10，需對主系統可達 |
| port | 18554 |
| path | /sim/pms01/front |
| username/password | 模擬器專用 read credential，不用產品管理密碼 |
| vehicleCode | PMS01，必須對上實際主系統識別碼；只有 metadata 綁定不會替車輛註冊 |
| cameraId | front，或全站唯一的 pms01-front |
| recordingProfile | original；模擬器已輸出相容 H.264，不宣稱產品其他 profile 已實作 |
| timestampBasis | center，依目前真實錄製時刻建立索引 |
| 來源 recordingEnabled | 在來源對話框勾選；來源啟用即依容量政策錄影，未綁監控格也要能錄 |

1. 使用產品既有 `POST /syncdrive-api/video/source-tests`：`{ connection: { mode:'fields', protocol, host, port, path, username, password } }`，依其暫時測試契約拿預覽與清理。
2. 正式建立來源用既有 `POST /sources` 契約：name、connection、vehicleCode、cameraId、recordingProfile、timestampBasis；加上來源 tags／recordingEnabled，來源啟用後即錄影；tab/tile API 只綁定顯示，不要求錄影。不能自己 invent 新的 video register MQTT。
3. 預設採使用者在產品 UI 設定，模擬器提供複製欄位／非敏感配置，不預設自動登入產品、擷取 session 或直接塞管理 API。
4. 若實作「一鍵建立測試來源」，必須先查現有 simulator API key 權限是否明確開放影像管理；沒有授權時不加匿名端點、不擴大 API key 到所有 video API。第一版可不做此捷徑，手動產品 UI 是完整可驗收流程。
5. 不覆寫使用者已設的來源、標籤、global defaults、儲存策略與 allowlist；需要新增精準主機／網段時由有權管理者操作。

## 八 本機與 GCP 網路情境

| 情境 | 可用方式 | 必須驗證 |
| --- | --- | --- |
| 模擬器與本機產品 | 產品拉模擬器 host LAN IP:18554 | backend 與 MediaMTX 都能連、RTSP read 授權通過 |
| 模擬器與 GCP 在同 VPC／VPN 可達網路 | GCP 拉可路由的模擬器私網位址 | 路由、精準防火牆及產品 allowlist |
| 模擬器在家用 NAT、GCP 無回程路由 | 先配置雙向可達的 VPN，或將模擬器媒體服務部署到 GCP 可達的測試主機 | 不能聲稱換成 GCP 目標就自動可播；控制 API 可達不等於 RTSP 回程可達 |

- 本次主路徑是攝影機 RTSP pull，不預設加遠端 publish 特權、SSH 自動隧道或裸露 GCP 的 8554。產品正式 compose 的 RTSP 8554 目前僅 expose 在容器網路，不能假設外部可 publish。
- 使用者切換目標時，影像工作保存 targetId 與來源對應；若仍在傳輸且配置要改主機／路由，先停止確認，不能把已運行工作悄悄掛到新目標。
- LAN 串流可綁指定介面；UI 4300 繼續只綁 127.0.0.1。文件提供各情境檢查步驟，不要求對全網開放上傳頁、攝影機 port 或 MediaMTX Control API。
- 檢查結果區分「模擬器已發布」「主系統可讀」「產品正在播放」「產品已錄影」。本機 RTSP ready 不能作為遠端 GCP 已驗收的證據。

## 九 時鐘與模擬速度

現有模擬器有 OperatingClock 與班表加速，但影像錄製／串流是另一個時鐘領域，須明確處理：

- 第一版固定影片 1× 真實時間推流，時間戳採當下錄製時刻；原檔 creation_time／拍攝日期不當作現在事件時間。
- 班表切 10× 不自動讓影片 10×，也不因 MQTT 車隊暫停就 kill 影像。介面顯示「影像以真實時間播放」，不讓使用者誤認同步。
- 要驗事件與軌跡同步時使用真實時間 1× 測試、同主機時鐘／NTP，選該時段事件；加速／過去營運日不能拿它當絕對時間對齊驗收。
- 若將來要支援影像隨模擬營運時鐘播放，需另外定義 wall clock、operating clock、影片 offset 與錄影索引契約；本次不改產品時間戳或偽造過去錄影。
- 可選的通道標籤／當下時間 overlay 必須在 UI 明示是合成內容；會破壞 stream copy，預設關閉，不能為每路疊字造成 12 次無界重編。

## 十 建議模組與 API

模擬器建議新增 `src/video/assets.js`、`probe.js`、`profiles.js`、`streamManager.js`、`mediaServer.js`、`routes.js`；依現有風格可合併小檔案，不為未來擴充製造平台。

| 模擬器本機 API | 行為 |
| --- | --- |
| GET `/api/video/capabilities` | FFmpeg／ffprobe／MediaMTX 可用性、容量、限制，不回 secret |
| GET/POST `/api/video/assets` | 資產清單／串流 multipart 上傳 |
| GET `/api/video/assets/:id` | probe／處理進度與結果 |
| GET `/api/video/assets/:id/content` | 同源受控原檔預覽、Range；不公開目錄 |
| DELETE `/api/video/assets/:id` | 刪除，使用中拒絕 |
| GET/POST `/api/video/channels` | 通道設定與真實執行狀態／新建 |
| PATCH/DELETE `/api/video/channels/:id` | 停止狀態修改／刪除；運行中需明確停再改 |
| POST `/api/video/channels/:id/start`、`/stop` | 冪等啟停，回工作 ID 與狀態 |
| GET `/api/video/channels/:id/source-config` | 主系統對應欄位與遮罩 URL；不回 publish credential |
| PUT `/api/video/network` | advertiseHost／bind／port 等精確驗證；影像運行中有序套用 |

現有 routes 為固定 key 表，若新增動態 `:id`，需明確 router match，不把參數當成字面 key。新 router 在 API fallback 前掛載；未找到的 API 應回 JSON 404，不落到靜態 index.html。

- 與 `/api/test-orders` 同級的 Host／Origin 防護套用到影像寫入、上傳及憑證取得 API；JSON 與 multipart 分別驗 content-type，檔案串流不被共用 JSON parser 提前消耗。
- 明確狀態碼：413 超上限、415 不支援、422 無有效 video、409 使用中／版本衝突、503 缺媒體依賴；現有 server catch 都回 400，新增模組須保留正確 status，不把每種錯誤硬壓成 400。
- 狀態可接現有 logBus SSE 或有界輪詢，log 不輸出每幀／完整 ffmpeg argv。stderr 最多保存有限尾端並遮罩 URL、帳密；錯誤和 status 不包含絕對私密路徑。

## 十一 程序生命週期與安全停止

- 通道工作狀態：STOPPED、PREPARING、STARTING、RUNNING、STOPPING、COMPLETED、FAILED。RUNNING 需已發布且媒體路徑 ready；ffmpeg spawn 成功不等於串流 ready。
- 資產正規化與通道運行分開。並發 start 合併，stop 可中止 preparation 並釋放預留配額，故障原因可讀。
- FFmpeg 用 spawn(argv, shell:false)，針對自有 child／process group 停止；SIGTERM 等待短期限後才 SIGKILL。對 stdout/stderr 持續 drain，避免 pipe 塞住程序。
- 斷線採有上限退避重試且仍受總 deadline 控制；使用者停止／期限到不得被重試機制重新啟動。
- server 同時處理 SIGINT／SIGTERM，先停 video jobs／child 再關既有 fleet／poller。`sim.sh stop`／restart 的程序收尾一起測；不能只補 SIGINT，因腳本可能送 SIGTERM。
- 重啟保留資產／通道設定，但預設不自動恢復推流，避免無人值守錄影；清理上一輪自有殘留與 staging，PID 檢查包含實際工作身分，不能殺掉被 OS 重用的無關 PID。
- 12 路上限同時套在 API 與工作管理；可先共用一份已編碼 MP4，每通道各做輕量 RTSP mux，不生成 12 份檔案。CPU／檔案描述符／記憶體仍需量測，不宣稱 copy 毫無成本。

## 十二 啟動與部署接軌

- 擴充模擬器 `sim.sh`：影像功能首次使用時檢查並啟動自有媒體服務；影片功能缺依賴時精確提示，不讓原有車隊控制整頁無法使用。
- 有本機 ffmpeg／ffprobe 時直接使用可配置絕對路徑；無本機工具可使用固定版本工具容器。host runner／container runner 各有完整路徑與 network 對應；每台機器選定一種，不能 ingest 用 host、start 卻找不到同一檔案。
- MediaMTX 配置與密碼存在本模擬器 `.dev`／data 受控目錄，掛載唯讀；憑證文件權限限制。不要在 runtime `apk add` 字型／套件依賴網路才能啟動，overlay 非必要。
- 修改 README、操作說明與 `.env.example`，列 asset 上限、工作期限、media port、advertiseHost、工具選擇及本機／GCP 可達條件。
- 產品只在確實需要時改啟動檢查或整合測試。原則不改既有 video protocols、不增管理權限捷徑、不為本次上傳重寫 sync.sh／資料同步。
- 兩個 repo 分別有 diff、lockfile 與測試結果；產品的 caller 腳本仍只轉呼叫 sim.sh，不複製一套媒體啟停邏輯。

## 十三 必須執行的測試與交付

先用小型本機 fixture（例如 5–10 秒），測試有 wall-clock、容量與輸出上限。正常整合測試以 1–2 路為主，12 路為另外明確限時的負載測試；不啟動無限模擬器、不調低正式錄影安全閾值偷過測試。

1. 上傳：成功、中文／空白檔名、偽副檔名、純音訊、壞檔、無音訊、超大小、超長、取消、逾時、磁碟不足、兩個上傳競爭配額；不殘留 staging。
2. 正規化：HEVC／AV1／MOV／VFR 候選轉 H.264 相容、奇數尺寸／旋轉／長寬比、同檔多路只處理一次、取消／轉碼失敗清理。
3. 串流：單次與循環、跨三個檔尾、time limit、start 重入、stop 重入、換檔、誤 port／壞帳密、媒體服務中斷、重試後停止不復活。
4. 清理：SIGINT、SIGTERM、sim.sh stop/restart、自有進程組、無關 ffmpeg／既有 vtms_test_cameras 不受影響，失敗工作不持續占用 CPU。
5. 主系統：實際建立測試來源／綁格子、source-tests 真實預覽、LivePlayer 實際第一幀、HLS fallback、來源狀態、同源多格只錄一份、關模擬器後 offline。
6. 錄影：主系統保留預設約 60 秒切段時，測試至少等待兩個真實完成片段，記錄 from/to、實體檔案、索引；「影像資源管理 → 歷史錄影」子畫面能定位、seek、播放有內容，Range 回 206。不要只 assert 回應 count>0 或 mock 錄影。
7. 在主系統來源對話框取消儲存錄影後仍可即時監看且無新增正式錄影；歷史保留；停止通道／重新開始有真實缺段及新錄影時刻。
8. 本機容器、LAN、GCP／VPN 可達分開驗證；未有 VPN／實機權限時清楚列未驗項，不因本機 ready 就報 GCP 通過。測試 RTSP 不在 allowlist、127.0.0.1 拒絕，不能關 SSRF 保護。
9. 1／2／12 路測量首幀、fps、掉幀、CPU、記憶體、磁碟與網路；基礎 720p 15 fps 的測試輸出每路需實際被產品解碼驗證，12 個格子指同一 source 不算 12 個獨立通道負載。
10. 原有 MQTT 車隊、訂單、路線編輯器、目標切換、班表重播與中止流程回歸；影像工作不影響原有時鐘契約。

在模擬器執行 `npm test`、`npm run build:web`，新增 node:test 測試納入目前 `test/*.test.js` runner；新增無限迴圈測試必須有 abort／timeout。產品若有修改，執行相關 video 測試及 build；媒體整合測試使用獨立帳號／測試標籤與來源，只刪本次自己建立的資料，還原任何明確暫改的設定。

交付以下檔案與證據：

- 兩個 repository 的實際變更清單，模擬器完整 UI/API/runner、lockfile、啟停腳本及配置範例。
- 「一個影片 → PMS01/front → 主系統來源欄位 → 預覽 → 即時影像監控 → 影像資源管理的歷史錄影」的操作步驟；一般使用者不需手寫 ffmpeg 或讀工程缺項清單。
- 真實執行的測試命令與結果，獨立通道／sourceId／revision／錄影時間窗對應、實際瀏覽器首幀與歷史播放證據；不記密碼或完整 token。
- 故障定位分層表：檔案／轉碼、publisher、模擬器 RTSP ready、產品網路與授權、產品來源 ready、WebRTC/HLS、錄影／索引／歷史。
- 明列未驗證的 GCP 網路、12 路目標主機或特定瀏覽器，不擅自部署正式環境。完成可落地的上傳與真實管線後才交付，不停在設計或把它替換成本機影片播放示範。
