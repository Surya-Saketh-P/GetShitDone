#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DATA_DIR="$ROOT_DIR/.mysql-data"
SOCKET_PATH="$DATA_DIR/mysql.sock"
PID_FILE="$DATA_DIR/mysql.pid"
LOG_FILE="$DATA_DIR/mysql.log"
SCHEMA_FILE="$ROOT_DIR/server/src/db/schema.sql"

mkdir -p "$DATA_DIR"

if [ ! -d "$DATA_DIR/mysql" ]; then
  echo "Initializing local MariaDB data directory in $DATA_DIR..."
  mariadb-install-db --datadir="$DATA_DIR" --auth-root-authentication-method=normal >/dev/null
fi

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "Local MariaDB already running (PID $(cat "$PID_FILE"))."
else
  echo "Starting local MariaDB on 127.0.0.1:3306..."
  nohup mariadbd \
    --datadir="$DATA_DIR" \
    --socket="$SOCKET_PATH" \
    --pid-file="$PID_FILE" \
    --log-error="$LOG_FILE" \
    --port=3306 \
    --bind-address=127.0.0.1 \
    >/dev/null 2>&1 &
  for _ in $(seq 1 20); do
    if mariadb-admin --socket="$SOCKET_PATH" ping >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

mariadb --socket="$SOCKET_PATH" -u root <<'SQL'
CREATE DATABASE IF NOT EXISTS one_percent_better;
CREATE USER IF NOT EXISTS 'onepercent'@'127.0.0.1' IDENTIFIED BY 'onepercent_dev';
CREATE USER IF NOT EXISTS 'onepercent'@'localhost' IDENTIFIED BY 'onepercent_dev';
GRANT ALL PRIVILEGES ON one_percent_better.* TO 'onepercent'@'127.0.0.1';
GRANT ALL PRIVILEGES ON one_percent_better.* TO 'onepercent'@'localhost';
FLUSH PRIVILEGES;
SQL

mariadb --socket="$SOCKET_PATH" -u onepercent -ponepercent_dev one_percent_better < "$SCHEMA_FILE"
echo "Local MariaDB ready and PRD §13 schema applied."
