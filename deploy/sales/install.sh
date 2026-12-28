#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
app="$HOME/.local/share/hos-sales"
unit="$HOME/.config/systemd/user"
mkdir -p "$app" "$unit" "$HOME/.local/state/hos-sales"
install -m600 sync.mjs "$app/"
install -m700 connect.sh "$app/"
install -m600 hos-sales.service hos-sales.timer "$unit/"
systemctl --user daemon-reload
systemctl --user enable --now hos-sales.timer
systemctl --user start hos-sales.service
systemctl --user list-timers hos-sales.timer --no-pager
systemctl --user show hos-sales.service -p Result -p ExecMainStatus
