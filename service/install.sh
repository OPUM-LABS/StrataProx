#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms (section 7): NOTICE.md
# Installs or updates the StrataProx service in a Debian 13 container or VM. Run as root from
# the unpacked package: bash install.sh, or bash install.sh --deploy if it may also set up new
# servers (--read takes that back). Login and certificate in /var/lib/strataprox stay.
set -euo pipefail
# Never without a word: what stopped it, and that it can simply be run again.
trap 'echo "install.sh stopped at line $LINENO: $BASH_COMMAND" >&2; echo "StrataProx is not installed completely. Run it again once that is solved." >&2' ERR

HERE=$(cd "$(dirname "$0")" && pwd)
TARGET=/opt/strataprox
DATA=/var/lib/strataprox

MODE=
case "${1:-}" in
  '') ;;
  --deploy) MODE=deploy ;;
  --read) MODE=read ;;
  *) echo "Use: bash install.sh [--deploy | --read]" >&2; exit 2 ;;
esac
[ "$(id -u)" = 0 ] || { echo "Run this as root." >&2; exit 1; }
[ -f "$HERE/strataprox.mjs" ] && [ -f "$HERE/app/index.html" ] ||
  { echo "Run this from the unpacked package." >&2; exit 1; }
if [ -d /etc/pve ]; then
  echo "This is a Proxmox VE server. Install StrataProx in a container or VM of its own." >&2
  exit 1
fi

missing=()
command -v node >/dev/null || missing+=(nodejs)
command -v openssl >/dev/null || missing+=(openssl)
command -v ssh >/dev/null && command -v ssh-keyscan >/dev/null || missing+=(openssh-client)
if [ "${#missing[@]}" -gt 0 ]; then
  apt-get update -q
  apt-get install -y -q --no-install-recommends "${missing[@]}"
fi
# Setting up servers: Proxmox's tool builds the installer ISO here (only for 64-bit Intel/AMD).
# Its repository gets a low priority, so it never replaces a package of Debian.
mode=$MODE
# A new container has no such file yet.
if [ -z "$mode" ] && [ -f /etc/default/strataprox ]; then
  mode=$(sed -n 's/^STRATAPROX_MODE=//p' /etc/default/strataprox | tail -n 1)
fi
if [ "$mode" = deploy ] && [ "$(dpkg --print-architecture)" = amd64 ] &&
  grep -q '^VERSION_CODENAME=trixie' /etc/os-release &&
  ! command -v proxmox-auto-install-assistant >/dev/null; then
  KEYRING=/usr/share/keyrings/proxmox-archive-keyring-trixie.gpg
  KEY_SHA256=136673be77aba35dcce385b28737689ad64fd785a797e57897589aed08db6e45
  apt-get update -q
  apt-get install -y -q --no-install-recommends ca-certificates curl
  curl -fsSL -o "$KEYRING.new" https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg
  echo "$KEY_SHA256  $KEYRING.new" | sha256sum -c --quiet ||
    { rm -f "$KEYRING.new"; echo "Proxmox's key has another checksum than expected." >&2; exit 1; }
  mv "$KEYRING.new" "$KEYRING"
  echo "deb [arch=amd64 signed-by=$KEYRING] http://download.proxmox.com/debian/pve trixie pve-no-subscription" \
    > /etc/apt/sources.list.d/proxmox-iso-tool.list
  printf 'Package: *\nPin: origin download.proxmox.com\nPin-Priority: 100\n' \
    > /etc/apt/preferences.d/proxmox-iso-tool
  apt-get update -q
  apt-get install -y -q --no-install-recommends proxmox-auto-install-assistant xorriso
fi

# Setting up servers: dnsmasq for the installer's optional DHCP server, started from the page.
if [ "$mode" = deploy ] && ! command -v dnsmasq >/dev/null; then
  apt-get update -q
  apt-get install -y -q --no-install-recommends dnsmasq-base
fi

node -e 'const [a, b] = process.versions.node.split(".").map(Number);
process.exit(a > 20 || (a === 20 && b >= 19) ? 0 : 1)' ||
  { echo "Node.js 20.19 or newer is needed (Debian 13 has it), found $(node -v)." >&2; exit 1; }

id strataprox >/dev/null 2>&1 ||
  useradd --system --user-group --home-dir "$DATA" --shell /usr/sbin/nologin strataprox
install -d -o strataprox -g strataprox -m 0700 "$DATA"

UPDATE=
[ -f "$TARGET/strataprox.mjs" ] && UPDATE=1
rm -rf "$TARGET.new"
install -d -m 0755 "$TARGET.new"
cp -r "$HERE/app" "$HERE/strataprox.mjs" "$HERE/LICENSE" "$HERE/NOTICE.md" "$TARGET.new/"
[ ! -f "$HERE/version" ] || cp "$HERE/version" "$TARGET.new/"
chown -R root:root "$TARGET.new"
chmod -R u=rwX,go=rX "$TARGET.new"
rm -rf "$TARGET"
mv "$TARGET.new" "$TARGET"

cat > /usr/local/bin/strataprox <<'EOF'
#!/bin/sh
# setup-code or reset-login, as the user of the service
exec runuser -u strataprox -- /usr/bin/node /opt/strataprox/strataprox.mjs "${@:-setup-code}"
EOF
chmod 0755 /usr/local/bin/strataprox
install -m 0644 "$HERE/strataprox.service" /etc/systemd/system/strataprox.service
# Deploy mode: the DHCP server needs its port (67) and to answer machines without an address yet.
# These three rights are given only then; --read takes them away again.
DROPIN=/etc/systemd/system/strataprox.service.d/dhcp.conf
if [ "${MODE:-$mode}" = deploy ]; then
  install -d -m 0755 "$(dirname "$DROPIN")"
  cat > "$DROPIN" <<'EOF'
# Made by install.sh --deploy: StrataProx may run dnsmasq for the installer's DHCP server.
[Service]
AmbientCapabilities=CAP_NET_BIND_SERVICE CAP_NET_RAW CAP_NET_ADMIN
CapabilityBoundingSet=CAP_NET_BIND_SERVICE CAP_NET_RAW CAP_NET_ADMIN
EOF
else
  rm -f "$DROPIN"
fi
if [ -n "$MODE" ]; then
  touch /etc/default/strataprox
  sed -i '/^STRATAPROX_MODE=/d' /etc/default/strataprox
  echo "STRATAPROX_MODE=$MODE" >> /etc/default/strataprox
fi
systemctl daemon-reload
systemctl enable -q strataprox
systemctl restart strataprox

for _ in $(seq 20); do
  [ -f "$DATA/login.json" ] || [ -f "$DATA/setup-code" ] && break
  sleep 0.5
done
if ! systemctl is-active -q strataprox; then
  echo "The service does not run:" >&2
  journalctl -u strataprox -n 20 --no-pager >&2
  exit 1
fi

# What to do now, in this order.
BUILD=$(cat "$TARGET/version" 2>/dev/null) || BUILD=
step=0
next() { step=$((step + 1)); echo; echo "$step. $1"; }
echo
echo "------------------------------------------------------------"
if [ -n "$UPDATE" ]; then
  echo "StrataProx is updated${BUILD:+ to $BUILD} and runs. Projects and settings are as before."
else
  echo "StrataProx${BUILD:+ $BUILD} is installed and runs."
fi
next "Open it in a browser:"
for ip in $(hostname -I); do
  case "$ip" in *:*) ;; *) echo "     https://$ip:8443" ;; esac
done
if [ ! -f "$DATA/tls.crt" ] && [ -f "$DATA/self-signed.crt" ]; then
  next "The browser warns, as StrataProx made its certificate itself. Go on if this is its SHA-256 fingerprint:"
  echo "     $(openssl x509 -in "$DATA/self-signed.crt" -noout -fingerprint -sha256 | cut -d= -f2)"
fi
if [ -f "$DATA/login.json" ]; then
  next "Sign in as before. Password or phone lost: strataprox reset-login"
else
  next "Set up the login with this setup code:"
  echo "     $(cat "$DATA/setup-code")"
  echo "   To see it again: strataprox setup-code"
fi
echo "------------------------------------------------------------"
