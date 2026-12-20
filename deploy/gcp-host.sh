# SyncDrive T3 — GCP 主機連線設定（給 deploy/sync.sh、tools/publish-release.sh、tools/set-update-password.sh 共用）
#
# 2026-12-20 起 GCP 主機是 syncdrive-t3-v1（34.80.212.207）：主系統、模擬器、更新倉庫都在這台。
# 用一般 ssh（GCP 的 OS Login／專案金鑰），不用 gcloud。可用環境變數覆寫：
#   GCP_HOST（預設 34.80.212.207）、GCP_USER（預設本機使用者）、GCP_SSH_KEY、GCP_KNOWN_HOSTS、REMOTE_DIR
GCP_HOST="${GCP_HOST:-34.80.212.207}"
GCP_USER="${GCP_USER:-$(id -un)}"
GCP_SSH_KEY="${GCP_SSH_KEY:-$HOME/.ssh/google_compute_engine}"
GCP_KNOWN_HOSTS="${GCP_KNOWN_HOSTS:-$HOME/.ssh/google_compute_known_hosts}"
REMOTE_DIR="${REMOTE_DIR:-/opt/syncdrive_t3}"
GCP_SSH_OPTS=(-o BatchMode=yes -o ServerAliveInterval=30 -o StrictHostKeyChecking=accept-new
  -i "$GCP_SSH_KEY" -o "UserKnownHostsFile=$GCP_KNOWN_HOSTS")

gcp_ssh() { ssh "${GCP_SSH_OPTS[@]}" "$GCP_USER@$GCP_HOST" "$@"; }
# gcp_scp <本機檔案…> <遠端路徑>
gcp_scp() {
  local dest="${*: -1}"
  scp -q "${GCP_SSH_OPTS[@]}" "${@:1:$#-1}" "$GCP_USER@$GCP_HOST:$dest"
}
