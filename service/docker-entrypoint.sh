#!/bin/sh
# SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms (section 7): NOTICE.md
# Starts StrataProx in its image, always as an ordinary user. The DHCP server for the installer
# needs three rights. Docker gives added rights (cap_add) only to root, so a small program with
# just these three hands them on, if compose.host.yaml or compose.macvlan.yaml allowed them.
set -eu

NET=0x3400 # CAP_NET_BIND_SERVICE (10), CAP_NET_ADMIN (12), CAP_NET_RAW (13)
of() { sed -n "s/^$1:[[:space:]]*//p" /proc/self/status; }

set -- node /opt/strataprox/strataprox.mjs "$@"
if [ "$(of NoNewPrivs)" = 0 ] && [ $((0x$(of CapBnd) & NET)) -eq $((NET)) ]; then
  caps=+net_bind_service,+net_admin,+net_raw
  exec /usr/local/bin/strataprox-net --inh-caps="$caps" --ambient-caps="$caps" "$@"
fi
exec "$@"
