// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The part of the collector that finds out what runs in the guests and whom they talk to, for the
 * suggestions under Services (engine/insides.ts). A container is looked at from its server, and
 * nothing is run in it. A VM only with the tag below: on Linux its guest agent hands out a few
 * files; Windows has no such files, so the two commands below are run there. Pure.
 */

/** On a VM in Proxmox VE: there everybody sees it, and taking it away is enough to end it. */
export const INSIDE_TAG = 'strataprox-services';

/** Run in a Windows VM with the tag, and nothing else. Both only show something. */
export const WINDOWS_COMMANDS = [
  ['C:\\Windows\\System32\\sc.exe', 'query', 'bufsize=', '262144'],
  ['C:\\Windows\\System32\\netstat.exe', '-a', '-n', '-p', 'TCP'],
] as const;

const word = (w: string) => `'${w}'`;
const [SC, NETSTAT] = WINDOWS_COMMANDS.map((c) => c.map(word).join(' '));

/** Only these names of processes are told; whatever else runs in a container is not. */
const PROCESSES =
  'postgres|mysqld|mariadbd|mongod|redis-server|valkey-server|memcached|influxd|nginx|apache2|httpd|caddy|traefik|haproxy|php-fpm[0-9.]*|named|unbound|dnsmasq|pihole-FTL|AdGuardHome|kea-dhcp4|dhcpd|smbd|slapd|dovecot|exim4|rspamd|mosquitto|grafana|grafana-server|prometheus|zabbix_server|asterisk|jellyfin|Plex Media Serv|minio|vaultwarden|cupsd|openvpn|gitea|forgejo';
/** The same for the services of Windows. */
const WINDOWS_SERVICES =
  'NTDS|DNS|DHCPServer|W3SVC|MSSQLSERVER|MSSQL\\$[A-Za-z0-9_]{1,16}|MSExchangeIS|MSExchangeTransport|CertSvc|Tssdis|TermServLicensing|VeeamBackupSvc|WsusService|IAS|ADSync|MySQL[0-9]*|MariaDB|postgresql[A-Za-z0-9._-]{0,20}|OracleService[A-Za-z0-9_]{1,16}|MongoDB|Apache2[.]4|Tomcat[0-9]*';
/** Databases and the like: who uses them is told as well. Never for others, as those are people. */
const PART_PORTS = '1433 1521 3050 3306 5432 5672 6379 9092 9200 11211 27017';

export const INSIDE_PART = `# What runs in the guests and whom they talk to, to suggest which of them are one service. Containers
# are looked at from here: names of known programs, ports, addresses, and nothing is run in them.
# VMs only with the tag ${INSIDE_TAG}: on Linux the guest agent hands out the same files; in Windows
# it runs two commands that only show the services and the connections (service_vm). Of the
# connections only those to private addresses count, and who connects is told for databases only.
INSIDE_LIB='use strict; my %part = map { $_ => 1 } qw(${PART_PORTS});
  sub home { my ($a, $b) = split /[.]/, $_[0]; $a == 10 || $a == 172 && $b > 15 && $b < 32 || $a == 192 && $b == 168 || $a == 100 && $b > 63 && $b < 128 }
  sub address { my $h = uc shift; return "0.0.0.0" if $h =~ /^0+$/; return "127.0.0.1" if $h eq "0" x 24 . "01000000";
    $h =~ s/^0{16}FFFF0000//; length $h == 8 ? join ".", reverse map { hex } $h =~ /../g : "" }
  # Lines of /proc/net/tcp as address, port, other address, other port; the last is 0 when it waits
  # for others. What has just ended counts too.
  sub table { map { m{^\\s*\\d+: ([0-9A-F]+):([0-9A-F]{4}) ([0-9A-F]+):([0-9A-F]{4}) (01|06|08|0A) }i ? [address($1), hex $2, address($3), $5 =~ /0A/i ? 0 : hex $4] : () } split /\\n/, $_[0] // "" }
  sub found { my ($g, $inner, @c) = @_; my %waits;
    for (grep { !$_->[3] } @c) { $waits{$_->[1]} = 1; $g->{ports}{$_->[1]} = 1 if !$inner && $_->[0] !~ /^127[.]/ && $_->[1] < 32768 }
    for (grep { $_->[3] } @c) { my ($a, $p, $b, $q) = @$_; next if $a eq "" || $b eq "" || $a eq $b || $b =~ /^(?:0|127)[.]/ || !home($b);
      $g->{own}{$a} = 1 if !$inner && home($a);
      if ($waits{$p}) { $g->{from}{"$b:$p"} = 1 if $part{$p} } elsif ($p > 32767 || $q < 32768) { $g->{to}{"$b:$q"} = 1 } } }
  sub names { my ($g, $text) = @_; $g->{to}{"$_:53"} = 1 for grep { home($_) } ($text // "") =~ /^nameserver\\s+([0-9]+(?:[.][0-9]+){3})\\s*$/mg }
  sub report { my $g = shift; for my $k (qw(ports programs own to from)) { my @l = sort { $k eq "ports" ? $a <=> $b : $a cmp $b } keys %{ $g->{$k} // {} };
      $#l = 199 if @l > 200; $g->{$k} = [map { $k eq "ports" ? $_ + 0 : $_ } @l] }
    print JSON::PP->new->utf8->canonical->encode($g), "\\n" }'

insides() {
  local id n=0 end=$((SECONDS + 90))
  [ -d "$ROOT/etc/pve/nodes/$HOST" ] || { echo null; return; }
  printf '['
  {
    # shellcheck disable=SC2046
    perl -MJSON::PP -MFcntl -e "$INSIDE_LIB"'
      my $root = shift; my (%of, %first);
      for (@ARGV) { my ($id, $pid) = split /:/; $first{$id} = $pid }
      for my $p (map { m{/([0-9]+)$} ? $1 : () } glob "$root/proc/[0-9]*") {
        open my $h, "<", "$root/proc/$p/cgroup" or next; my ($id) = join("", <$h>) =~ m{/lxc/([0-9]+)(?:/|$)}m;
        push @{ $of{$id} }, $p if defined $id && $first{$id} }
      my $slurp = sub { open my $h, "<", $_[0] or return ""; local $/; read $h, my $t, 4e6; $t // "" };
      for my $id (sort { $a <=> $b } keys %first) {
        my $g = { id => $id + 0 }; my $main = $first{$id}; my $net = readlink("$root/proc/$main/ns/net") // ""; my %seen;
        for my $p ($main, @{ $of{$id} // [] }) {
          if ($slurp->("$root/proc/$p/comm") =~ /^(${PROCESSES})$/m) { $g->{programs}{$1} = 1 }
          # Containers of Docker in it have a network of their own.
          my $ns = readlink("$root/proc/$p/ns/net") // ""; next if $seen{$ns}++ || keys %seen > 200;
          found($g, $ns ne $net, map { table($slurp->("$root/proc/$p/net/$_")) } qw(tcp tcp6)) }
        my $trie = $slurp->("$root/proc/$main/net/fib_trie");
        while ($trie =~ /\\|-- ([0-9.]+)\\n\\s+\\/32 host LOCAL/g) { $g->{own}{$1} = 1 if home($1) }
        # Its servers for names, opened inside its own root, so that no link leads out of it.
        my $child = open(my $in, "-|");
        if (defined $child && !$child) { alarm 5; my $dir = "$root/proc/$main/root";
          if ($root eq "") { chroot $dir and chdir "/" or exit; $dir = "" }
          sysopen(my $h, "$dir/etc/resolv.conf", O_RDONLY | O_NONBLOCK) or exit; -f $h or exit;
          read $h, my $t, 8192; print $t; close STDOUT; exit }
        if ($child) { local $/; names($g, scalar <$in>); close $in }
        report($g) }' "$ROOT" $(running_containers) 2>/dev/null
    for id in $(tagged_vms ${INSIDE_TAG}); do
      [ $SECONDS -lt $end ] || break
      service_vm "$id" &
      n=$((n + 1)); [ $((n % 8)) != 0 ] || wait
    done
    wait
  } | paste -sd, - | tr -d '\\n'
  printf ']'
}

# One VM with the tag. Only one that says itself that it is Windows gets the two commands.
service_vm() {
  local os
  os=$(run bash -c 'qm guest cmd "$1" get-osinfo 2>&1' _ "$1")
  case "$os" in
    *"guest agent is not running"*) printf '{"id":%s,"failed":"agent"}\\n' "$1" ;;
    *'"mswindows"'*)
      {
        run qm guest exec "$1" --timeout 15 -- ${SC}
        printf '\\001'
        run qm guest exec "$1" --timeout 15 -- ${NETSTAT}
      } | perl -MJSON::PP -0777 -e "$INSIDE_LIB"'
        my $g = { id => $ARGV[0] + 0 }; my ($services, $net) = map { my ($j) = /^(\\{.*\\})/ms; my $d = eval { JSON::PP->new->decode($j // "") }; ref $d eq "HASH" && $d->{exited} && !$d->{exitcode} ? $d->{"out-data"} : undef } split /\\x01/, <STDIN> // "", 2;
        if (!defined $services || !defined $net) { print "{\\"id\\":$g->{id},\\"failed\\":\\"refused\\"}\\n"; exit }
        $g->{programs}{$1} = 1 while $services =~ /^[^\\s:][^:\\n]*: (${WINDOWS_SERVICES})\\r?$/mg;
        found($g, 0, map { m{^\\s*TCP\\s+([0-9.]+):(\\d+)\\s+([0-9.]+):(\\d+)\\s} ? [$1, $2 + 0, $3, $4 + 0] : () } split /\\n/, $net);
        report($g)' "$1" ;;
    *)
      perl -MJSON::PP -e "$INSIDE_LIB"'
        my ($id, $host) = @ARGV; my $g = { id => $id + 0 };
        my $ask = sub { open my $p, "-|", "timeout 20 pvesh get /nodes/$host/qemu/$id/agent/file-read --file $_[0] --output-format json 2>/dev/null" or return; local $/;
          my ($j) = (<$p> // "") =~ /^(\\{.*\\})\\s*\\z/ms; my $d = eval { JSON::PP->new->utf8->decode($j // "") }; ref $d eq "HASH" ? $d->{content} : undef };
        my $tcp = $ask->("/proc/net/tcp"); if (!defined $tcp) { print "{\\"id\\":$g->{id},\\"failed\\":\\"refused\\"}\\n"; exit }
        found($g, 0, table($tcp), table($ask->("/proc/net/tcp6"))); names($g, $ask->("/etc/resolv.conf")); report($g)' "$1" "$HOST" ;;
  esac
}
`;
