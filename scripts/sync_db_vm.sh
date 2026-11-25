#!/bin/bash
set -euo pipefail

# Sync market_data.db (and tickers/ CSVs) between local Mac and Google Compute Engine VM
# Usage:
#   ./scripts/sync_db_vm.sh sync [VM_NAME] [ZONE]   # Bidirectional merge + tickers/ sync + VM dashboard restart
#   ./scripts/sync_db_vm.sh push [VM_NAME] [ZONE]   # Overwrite VM DB with local DB
#   ./scripts/sync_db_vm.sh pull [VM_NAME] [ZONE]   # Overwrite local DB with VM DB

export PATH="/opt/homebrew/share/google-cloud-sdk/bin:/opt/homebrew/bin:$PATH"

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
ACTION="${1:-}"
VM_NAME="${2:-${GCE_VM_NAME:-market-data-vm}}"
ZONE="${3:-${GCE_ZONE:-us-west1-b}}"
PROJECT_ID="${GCE_PROJECT:-market-data-vm-pm2026}"
SSH_HOST="${VM_NAME}.${ZONE}.${PROJECT_ID}"

RAW_LOCAL_DB="${SQLITE_DB_PATH:-$HOME/projects/.data/market_data.db}"
LOCAL_DB="${RAW_LOCAL_DB/#\~/$HOME}"
REMOTE_DIR="~/projects/.data"
REMOTE_DB="$REMOTE_DIR/market_data.db"
TMP_BACKUP="/tmp/market_data_sync_$$.db"
TMP_REMOTE_PULL="/tmp/market_data_remote_pull_$$.db"

cleanup() {
    rm -f "$TMP_BACKUP" "$TMP_REMOTE_PULL"
}
trap cleanup EXIT

if [[ "$ACTION" != "push" && "$ACTION" != "pull" && "$ACTION" != "sync" ]]; then
    echo "Usage: $0 <sync|push|pull> [VM_NAME (default: market-data-vm)] [ZONE (default: us-west1-b)]"
    exit 1
fi

upload_backup_to_vm() {
    local src_backup="$1"
    echo "Ensuring remote directory $REMOTE_DIR exists on $VM_NAME ($ZONE)..."
    gcloud compute ssh "$VM_NAME" --project="$PROJECT_ID" --zone="$ZONE" --quiet \
        --command="mkdir -p $REMOTE_DIR"

    echo "Uploading database snapshot to $VM_NAME..."
    gcloud compute scp --compress "$src_backup" "$VM_NAME:/tmp/market_data_upload.db" \
        --project="$PROJECT_ID" --zone="$ZONE" --quiet

    echo "Verifying uploaded database integrity, swapping into place, and restarting VM dashboard..."
    gcloud compute ssh "$VM_NAME" --project="$PROJECT_ID" --zone="$ZONE" --quiet --command="
        set -e
        INTEGRITY=\$(sqlite3 /tmp/market_data_upload.db 'PRAGMA integrity_check;')
        if [ \"\$INTEGRITY\" != 'ok' ]; then
            echo \"Remote integrity check failed: \$INTEGRITY\" >&2
            rm -f /tmp/market_data_upload.db
            exit 1
        fi
        pkill -f '[p]ortfolio_dashboard.py' || true
        sleep 1
        rm -f $REMOTE_DB-wal $REMOTE_DB-shm
        mv /tmp/market_data_upload.db $REMOTE_DB
        cd ~/projects/market_data && ./scripts/run_dashboard.sh
    "
}

if [ "$ACTION" = "push" ]; then
    if [ ! -f "$LOCAL_DB" ]; then
        echo "Error: Local database not found at $LOCAL_DB"
        exit 1
    fi

    echo "Creating atomic SQLite backup of $LOCAL_DB..."
    sqlite3 "$LOCAL_DB" ".backup '$TMP_BACKUP'"
    upload_backup_to_vm "$TMP_BACKUP"
    echo "Push complete!"

elif [ "$ACTION" = "pull" ]; then
    mkdir -p "$(dirname "$LOCAL_DB")"

    echo "Creating atomic backup on remote VM $VM_NAME ($ZONE) and downloading..."
    gcloud compute ssh "$VM_NAME" --project="$PROJECT_ID" --zone="$ZONE" --quiet \
        --command="sqlite3 $REMOTE_DB \".backup '/tmp/market_data_remote_backup.db'\""
    gcloud compute scp --compress "$VM_NAME:/tmp/market_data_remote_backup.db" "$TMP_BACKUP" \
        --project="$PROJECT_ID" --zone="$ZONE" --quiet
    gcloud compute ssh "$VM_NAME" --project="$PROJECT_ID" --zone="$ZONE" --quiet \
        --command="rm -f /tmp/market_data_remote_backup.db"

    echo "Verifying downloaded database integrity..."
    INTEGRITY="$(sqlite3 "$TMP_BACKUP" 'PRAGMA integrity_check;')"
    if [ "$INTEGRITY" != "ok" ]; then
        echo "Error: Downloaded database failed integrity check: $INTEGRITY"
        exit 1
    fi

    rm -f "${LOCAL_DB}-wal" "${LOCAL_DB}-shm"
    mv "$TMP_BACKUP" "$LOCAL_DB"
    echo "Pull complete! Updated $LOCAL_DB"

elif [ "$ACTION" = "sync" ]; then
    if [ ! -f "$LOCAL_DB" ]; then
        echo "Error: Local database not found at $LOCAL_DB"
        exit 1
    fi

    echo "1/4 Pulling remote VM database snapshot to merge newer close prices & period ranks..."
    gcloud compute ssh "$VM_NAME" --project="$PROJECT_ID" --zone="$ZONE" --quiet \
        --command="sqlite3 $REMOTE_DB \".backup '/tmp/market_data_remote_backup.db'\""
    gcloud compute scp --compress "$VM_NAME:/tmp/market_data_remote_backup.db" "$TMP_REMOTE_PULL" \
        --project="$PROJECT_ID" --zone="$ZONE" --quiet
    gcloud compute ssh "$VM_NAME" --project="$PROJECT_ID" --zone="$ZONE" --quiet \
        --command="rm -f /tmp/market_data_remote_backup.db"

    INTEGRITY="$(sqlite3 "$TMP_REMOTE_PULL" 'PRAGMA integrity_check;')"
    if [ "$INTEGRITY" != "ok" ]; then
        echo "Error: Remote database failed integrity check: $INTEGRITY"
        exit 1
    fi

    echo "2/4 Merging VM market_data_close & period_rank_filter records into local DB..."
    sqlite3 "$LOCAL_DB" <<EOF
PRAGMA busy_timeout=10000;
ATTACH DATABASE '$TMP_REMOTE_PULL' AS vm_db;
BEGIN;
INSERT OR IGNORE INTO main.market_data_close SELECT * FROM vm_db.market_data_close;
INSERT OR IGNORE INTO main.period_rank_filter SELECT * FROM vm_db.period_rank_filter;
INSERT OR IGNORE INTO main.ticker_meta_profile SELECT * FROM vm_db.ticker_meta_profile;
COMMIT;
DETACH DATABASE vm_db;
EOF

    echo "3/4 Syncing local tickers/ CSV directory to $SSH_HOST:~/projects/market_data/tickers/..."
    rsync -az --delete "$SCRIPT_DIR/tickers/" "$SSH_HOST:~/projects/market_data/tickers/"

    echo "4/4 Creating merged backup and pushing to $VM_NAME..."
    sqlite3 "$LOCAL_DB" ".backup '$TMP_BACKUP'"
    upload_backup_to_vm "$TMP_BACKUP"
    echo "Sync complete! Both local Mac and $VM_NAME databases and tickers/ CSVs are up to date."
fi
