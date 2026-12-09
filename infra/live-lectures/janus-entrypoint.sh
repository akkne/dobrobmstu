#!/bin/sh
set -eu
: "${LIVE_TURN_SECRET:?Set LIVE_TURN_SECRET}"
admin_key=$(printf 'live-janus-admin:%s' "$LIVE_TURN_SECRET" | sha256sum | cut -d' ' -f1)
sed -i "s/admin_secret = \"janusoverlord\"/admin_secret = \"$admin_key\"/" /etc/janus/janus.jcfg
unset admin_key LIVE_TURN_SECRET
exec janus "$@"
