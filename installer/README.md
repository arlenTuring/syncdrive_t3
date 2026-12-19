# SyncDrive T3 安裝更新器（`installer/`）

本目錄包含 SyncDrive T3 安裝更新器的核心模組、服務端、介面與更新包（`.sdpkg`）打包／簽章工具。

## 目錄結構

- `core/`：更新包讀取、Ed25519 驗簽、逐檔完整性雜湊、目標系統分析、結構比對與資料同步邏輯。
- `server/`：本機網頁介面服務（`127.0.0.1` + 一次性存取碼）與遠端目標代理服務（`agent`）。
- `ui/`：安裝更新器網頁介面（沿用 T3 設計系統元件與色票）。
- `build/`：簽章金鑰管理、預期資料庫結構匯出、可同步資料匯出與 `.sdpkg` 封裝腳本。

## 簽章金鑰產生與保管（Ed25519）

更新包內的 `manifest.json` 必須以打包機的 Ed25519 私鑰簽出 `manifest.sig`；安裝更新器與遠端代理內嵌對應的公鑰（`installer/core/release-public-key.ts`），簽章或任一檔案雜湊不符一律拒絕載入。

1. **私鑰存放位置**：`~/.syncdrive/release-signing.key`（權限 `0600`）。
   - **嚴禁將私鑰提交至 Git，亦嚴禁打包進任何安裝包或映像檔。**
2. **第一次產生或同步公鑰**：
   ```bash
   cd installer && npm run keygen
   ```
   - 若 `~/.syncdrive/release-signing.key` 尚未存在，會自動產生一組新的 Ed25519 私鑰（`0600`）與 `~/.syncdrive/release-signing.pub`，並將公鑰寫入 `installer/core/release-public-key.ts`。
   - 若私鑰已存在，不會覆蓋私鑰，只會從現有私鑰推導公鑰並確認 `installer/core/release-public-key.ts` 一致。
3. **更換簽章金鑰時**：先備份舊私鑰，刪除或移開 `~/.syncdrive/release-signing.key` 後重新執行 `npm run keygen`，並重新編譯安裝更新器執行檔使新公鑰生效。

## 產生更新包（`.sdpkg`）

於專案根目錄執行：

```bash
./tools/build-update-bundle.sh                       # 預設：含程式映像與本機開發資料庫之可同步資料
./tools/build-update-bundle.sh --no-data             # 只含程式與結構，不含可同步資料
./tools/build-update-bundle.sh --data-from <容器名>   # 指定其他 PostgreSQL 容器作為資料匯出來源
```

產出的 `.sdpkg` 位於 `dist-releases/`，打包完成時會自動使用內嵌公鑰完整驗簽並逐檔核對 SHA-256。
