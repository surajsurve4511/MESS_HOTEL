#!/bin/bash
set -eu
umask 077
dir="$HOME/.config/hos-sales"
mkdir -p "$dir"
read -rp 'HubSpot account ID: ' portal
read -rp 'Notion tracker page UUID: ' tracker
read -rp 'New lead stage ID: ' lead
read -rp 'Pilot active stage ID: ' active
read -rp 'Feedback and retest stage ID: ' review
[[ $portal =~ ^[0-9]+$ && $tracker =~ ^[a-fA-F0-9-]+$ && $lead =~ ^[0-9]+$ && $active =~ ^[0-9]+$ && $review =~ ^[0-9]+$ ]] || exit 1
read -rsp 'HubSpot service key (deal read only): ' hub
printf '\n'
read -rsp 'Notion internal integration token (tracker page only): ' notion
printf '\n'
[[ -n "$hub" && -n "$notion" ]] || exit 1
printf '%s\n' "$portal" "$tracker" "$lead" "$active" "$review" > "$dir/workspace"
printf '%s' "$hub" > "$dir/hubspot"
printf '%s' "$notion" > "$dir/notion"
unset hub notion
systemctl --user start hos-sales.service
systemctl --user status hos-sales.timer --no-pager
