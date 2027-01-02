#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms (section 7): NOTICE.md
# Installs strataprox-service.tar.gz twice (new, then as an update) in a fresh Debian 13, as
# service/DEBIAN.md says, and asks whether it answers. Needs Docker. There is no systemd in it, so
# a stand-in starts the service with the settings of its unit.
set -euo pipefail
cd "$(dirname "$0")/.."

docker run --rm -i -v "$PWD/strataprox-service.tar.gz:/package.tar.gz:ro" debian:trixie-slim bash -s <<'INSIDE'
set -euo pipefail
cat > /usr/local/bin/systemctl <<'EOF'
#!/bin/bash
case "$*" in
  "restart strataprox")
    [ ! -f /run/spx.pid ] || { kill "$(cat /run/spx.pid)"; sleep 1; }
    set -a; [ ! -f /etc/default/strataprox ] || . /etc/default/strataprox; set +a
    run=$(sed -n 's/^ExecStart=//p' /etc/systemd/system/strataprox.service)
    runuser -u strataprox -- $run > /run/spx.log 2>&1 < /dev/null &
    echo $! > /run/spx.pid ;;
  "is-active -q strataprox") kill -0 "$(cat /run/spx.pid)" ;;
esac
EOF
chmod 755 /usr/local/bin/systemctl
apt() { apt-get -qq "$@" > /dev/null 2>&1; }
apt update
# In a real container these are there.
apt install -y --no-install-recommends procps hostname

answers() {
  for _ in $(seq 20); do
    runuser -u strataprox -- node /opt/strataprox/strataprox.mjs health 2> /dev/null && return
    sleep 1
  done
  echo "StrataProx does not answer:" >&2
  cat /run/spx.log >&2
  exit 1
}
cd /root
for round in installed updated; do
  rm -rf strataprox-service && tar xzf /package.tar.gz
  out=$(bash strataprox-service/install.sh 2>&1) || { echo "$out"; exit 1; }
  grep -q "StrataProx.* is $round" <<< "$out" || { echo "$out"; exit 1; }
  answers
  echo "$round: $(sed -n 1p /run/spx.log)"
  id=$(cat /var/lib/strataprox/projects/service-id)
  [ "${before:=$id}" = "$id" ] || { echo "The update lost the data" >&2; exit 1; }
done
kill "$(cat /run/spx.pid)"
INSIDE
