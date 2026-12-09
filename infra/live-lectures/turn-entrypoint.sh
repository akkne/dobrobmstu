#!/bin/sh
set -eu
server_pid=$$
(
  previous=$(sha256sum /tls/chain.pem)
  while sleep 30; do
    current=$(sha256sum /tls/chain.pem)
    if [ "$previous" != "$current" ]; then
      kill -USR2 "$server_pid"
      previous=$current
    fi
  done
) &
exec turnserver "$@"
