// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The live look at a cluster (`collect.sh --look`): what somebody checks first when something is
 * wrong or slow, asked from all servers at the same time. A part of the collector, whose helpers
 * it uses, so the key for reading can start it, too. Like the rest of it, it changes nothing.
 *
 * It answers within seconds, whatever is broken: every question runs beside the others and is cut
 * off after a while, as a storage that is gone makes some of them hang for good.
 *
 * What it does not print: who started a task, and lines of the log that are not about disks, links
 * or memory. How long processes wait for disks (iowait, pressure) is left out on purpose: Proxmox
 * VE 9 can show it near 100 % while the disks are idle. How long a disk takes to answer is measured.
 */

/** Seconds a question may take. */
const LIMIT = 8;

export const LOOK_PART = String.raw`
# ------------------------------------------------------------------ the live look (--look)
# Four moments, a second apart: CPU, memory, how long each disk takes, and what hangs in all of them.
look_sample() {
  SYSB="$SYS/block" PROC="$ROOT/proc" PAUSE=${'$'}{STRATAPROX_LOOK_PAUSE:-1} perl -MJSON::PP -e '
    my ($p, $sys, $pause) = @ENV{qw(PROC SYSB PAUSE)};
    my $all = sub { open my $f, "<", $_[0] or return ""; local $/; my $t = <$f>; $t // "" };
    my $take = sub {
      my %m;
      my ($cpu) = $all->("$p/stat") =~ /^cpu\s+(.*)$/m;
      my @c = split " ", $cpu // "";
      # Waiting for a disk counts as idle: that number cannot be trusted.
      $m{idle} = ($c[3] // 0) + ($c[4] // 0);
      $m{all} = 0; $m{all} += $_ // 0 for @c[0 .. 7];
      my $v = $all->("$p/vmstat");
      $m{swap} = 0; $m{swap} += $1 while $v =~ /^pswp(?:in|out) (\d+)$/mg;
      for (split /\n/, $all->("$p/diskstats")) {
        my @d = split " ";
        next unless ($d[2] // "") =~ /^(?:sd[a-z]+|vd[a-z]+|nvme\d+n\d+)$/;
        $m{disks}{$d[2]} = [$d[3] + $d[7], $d[6] + $d[10], $d[12]];
      }
      for my $s (glob "$p/[0-9]*/stat") {
        $m{stuck}{$1} = $2 if $all->($s) =~ /^(\d+) \((.*)\) D /s;
      }
      \%m;
    };
    my @m = ($take->());
    for (1 .. 3) { select undef, undef, undef, $pause; push @m, $take->() }
    my ($a, $z) = @m[0, 3];
    my $time = 3 * ($pause || 1);
    my $mem = $all->("$p/meminfo");
    my $kb = sub { $mem =~ /^$_[0]:\s+(\d+)/m ? $1 + 0 : undef };
    my $total = $z->{all} - $a->{all};
    my @disks;
    for my $n (sort keys %{ $z->{disks} // {} }) {
      my ($x, $y) = ($a->{disks}{$n}, $z->{disks}{$n}); next unless $x;
      my $ios = $y->[0] - $x->[0];
      my ($r) = $all->("$sys/$n/queue/rotational") =~ /(\d)/;
      push @disks, { name => $n, rotational => ($r // 0) == 1 ? JSON::PP::true : JSON::PP::false,
        perSecond => $ios / $time, ms => $ios > 0 ? ($y->[1] - $x->[1]) / $ios : undef,
        busy => ($y->[2] - $x->[2]) / ($time * 1000) };
    }
    my @stuck = grep { my $id = $_; !grep { !exists $_->{stuck}{$id} } @m } keys %{ $z->{stuck} // {} };
    my $swap = $kb->("SwapTotal");
    print JSON::PP->new->utf8->canonical->encode({
      cpu => $total > 0 ? 1 - ($z->{idle} - $a->{idle}) / $total : undef,
      cores => scalar(() = $all->("$p/stat") =~ /^cpu\d+ /mg),
      memTotalKb => $kb->("MemTotal"), memFreeKb => $kb->("MemAvailable"),
      swapUsedKb => defined $swap ? $swap - ($kb->("SwapFree") // 0) : undef,
      swapPerSecond => ($z->{swap} - $a->{swap}) * 4 / $time,
      disks => \@disks, stuck => [map { $z->{stuck}{$_} } sort { $a <=> $b } @stuck],
    })'
}
# What runs just now, without who started it.
look_tasks() {
  json pvesh get "/nodes/$HOST/tasks" --source active --output-format json | perl -MJSON::PP -0777 -e '
    my $d = eval { JSON::PP->new->utf8->decode(<STDIN>) };
    print ref $d eq "ARRAY" ? JSON::PP->new->utf8->canonical->encode([map { { type => $_->{type}, id => $_->{id}, since => $_->{starttime} } } @$d]) : "null"'
}
# Only what tells of a broken disk or link, or of memory that ran out.
look_log() {
  have journalctl || { echo null; return; }
  s "$(run journalctl -k -p warning --since '-2h' -o cat --no-pager |
    grep -E 'I/O error|Medium Error|critical (medium|target)|nvme.*(timeout|resetting|controller is down)|ata[0-9.]+: .*(failed command|exception|hard resetting)|[Ll]ink( is)? [Dd]own|blocked for more than|Out of memory' |
    cut -c1-200 | sort | uniq -c | sort -rn | head -n 12)"
}
look_one() { # 1 = also asks what is the same for the whole cluster
  local at
  LIMIT=${LIMIT}
  at=$(mktemp -d) || exit 1
  look_sample > "$at/sample" 2>/dev/null &
  look_tasks > "$at/tasks" 2>/dev/null &
  look_log > "$at/log" 2>/dev/null &
  json pvesh get "/nodes/$HOST/storage" --output-format json > "$at/storages" 2>/dev/null &
  { if have zpool; then s "$(run zpool status | grep -E '^ *(pool|state|scan|errors):')"; else echo null; fi; } > "$at/zpool" 2>/dev/null &
  if [ "$1" = 1 ]; then
    json pvesh get /cluster/status --output-format json > "$at/cluster" 2>/dev/null &
    text ha-manager status > "$at/ha" 2>/dev/null &
    json pvesh get /cluster/resources --type vm --output-format json > "$at/guests" 2>/dev/null &
    ceph_json -s > "$at/ceph" 2>/dev/null &
    ceph_json osd perf > "$at/osdPerf" 2>/dev/null &
    ceph_json osd tree > "$at/osdTree" 2>/dev/null &
  fi
  wait
  printf '{"strataprox":"look","host":%s,"at":"%s"' "$(s "$HOST")" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  for f in "$at"/*; do
    printf ',"%s":' "$(basename "$f")"
    if [ -s "$f" ]; then tr -d '\n' < "$f"; else printf null; fi
  done
  printf '}\n'
  rm -rf "$at"
}
# This server and every other one of its cluster, all at once; one line of JSON for each.
look_all() {
  local all name addr i=0
  all=$(mktemp -d) || exit 1
  look_one 1 > "$all/0" &
  if [ "$CLUSTER" = 1 ]; then
    while read -r name addr; do
      [ -n "$name" ] || continue
      i=$((i + 1))
      {
        timeout 25 ssh -o BatchMode=yes -o ConnectTimeout=4 "root@$addr" 'bash -s -- --look' < "$SELF" > "$all/$i" 2>/dev/null
        [ -s "$all/$i" ] || printf '{"strataprox":"look","host":%s,"silent":true}\n' "$(s "$name")" > "$all/$i"
      } &
    done <<< "$(LIMIT=${LIMIT} run pvesh get /cluster/status --output-format json | perl -MJSON::PP -0777 -e '
      my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") } or exit;
      for (@$d) { print "$_->{name} ", ($_->{ip} || $_->{name}), "\n" if $_->{type} eq "node" && !$_->{local} }')"
  fi
  wait
  cat "$all"/*
  rm -rf "$all"
}
if [ "$LOOK" != 0 ]; then
  [ -r "$SELF" ] || CLUSTER=0
  if [ "$LOOK" = 1 ] && [ "$CLUSTER" = 0 ]; then look_one 0; else look_all; fi
  exit 0
fi
`;
