// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * A server with pretend disks for the script that clears them. lsblk, blkid, wipefs, the LVM
 * and ZFS tools answer from one model in a file, with the options the script uses, and change
 * it. Every command that changes a disk is logged.
 */
export interface FakePart {
  fs?: string;
  label?: string;
  mount?: string;
  uuid?: string;
  /** What sits on it: logical volumes, a RAID, multipath. */
  on?: { name: string; type: string; mount?: string }[];
}
export interface FakeDisk extends FakePart {
  size?: number;
  tran?: string;
  model?: string;
  serial?: string;
  wwn?: string;
  rm?: number;
  ro?: number;
  parts?: Record<string, FakePart>;
}
export interface FakeServer {
  disks: Record<string, FakeDisk>;
  /** Devices of the imported pools. */
  pools?: string[];
  root: { fs: string; source: string };
}

const COLUMNS = 'name type up fs label mount uuid size rm ro tran model serial wwn'.split(' ');

/** Perl, as it starts at once: the script asks these tools dozens of times. */
const TOOL = String.raw`#!/usr/bin/perl
use strict; use warnings;
my ($dir, $tool) = $0 =~ m{(.*)/bin/(.*)};
my ($file, $log, @a) = ("$dir/model", "$dir/log", @ARGV);
my @cols = qw(${COLUMNS.join(' ')});
my (@n, %set);
open(my $in, '<', $file) or die; while (<$in>) { chomp; my @f = split /\|/, $_, -1;
  if ($f[0] eq '@') { $set{$f[1]} = $f[2]; next } my %h; @h{@cols} = @f; push @n, \%h } close $in;
sub base { my $d = shift; $d =~ s{.*/}{}; $d }
sub find { my $b = base(shift); grep { $_->{name} eq $b } @n }
sub up { my $n = shift; grep { $_->{name} eq $n->{up} } @n }
sub under { my $n = shift; ($n, map { under($_) } grep { $_->{up} eq $n->{name} } @n) }
sub save { open(my $o, '>', $file) or die; print $o "\@|$_|$set{$_}\n" for sort keys %set;
  print $o join('|', @$_{@cols}), "\n" for @n; close $o }
sub note { open(my $o, '>>', $log) or die; print $o join(' ', $tool, map { m{/dev/} ? base($_) : $_ } @a), "\n"; close $o }
my $last = @a ? $a[-1] : '';
my %has = map { $_ => 1 } @a;
if ($tool eq 'lsblk') {
  my ($o) = grep { $a[$_] eq '-o' } 0..$#a; my @want = split /,/, $a[$o + 1]; my $dev = $a[$o + 2];
  my $flags = join '', grep { /^-/ } @a[0..$o - 1]; my @list = @n;
  if (defined $dev) { @list = find($dev) or exit 32;
    if ($flags =~ /s/) { my @l; for (@list) { my @up = ($_); while (@up) { push @l, $up[0]; @up = up($up[0]) } } @list = @l }
    elsif ($flags !~ /d/) { @list = map { under($_) } @list }
  } elsif ($flags =~ /d/) { @list = grep { $_->{up} eq '' } @n }
  for my $n (@list) { my %v = %$n; $v{mountpoint} = $v{mount}; $v{name} = "/dev/$v{name}" if $flags =~ /p/;
    print join(' ', map { $v{lc $_} } @want), "\n" }
} elsif ($tool eq 'blkid') {
  if ($a[0] eq '-U') { my ($n) = grep { $_->{uuid} eq $a[1] } @n; $n or exit 2; print "/dev/$n->{name}\n" }
  else { my ($n) = find($last); $n && $n->{fs} ne '' or exit 2;
    if ($has{TYPE}) { print "$n->{fs}\n" } elsif ($n->{label} ne '' && $n->{fs} ne 'LVM2_member') { print "$n->{label}\n" } }
} elsif ($tool eq 'wipefs') {
  my ($n) = find($last);
  if ($a[0] eq '-n') { print "0x0 something\n" if $n->{fs} ne '' || grep { $_->{up} eq $n->{name} } @n }
  else { note(); exit 1 if ($set{broken} // '') eq $n->{name}; $n->{fs} = $n->{label} = '';
    if ($n->{type} eq 'disk') { @n = grep { $_->{up} ne $n->{name} } @n } save() }
} elsif ($tool eq 'pvs') {
  my @pv = grep { $_->{fs} eq 'LVM2_member' } @n;
  if ($has{'pv_name,vg_name'}) { print "  /dev/$_->{name} $_->{label}\n" for @pv }
  else { my ($n) = grep { $_->{name} eq base($last) } @pv; $n or exit 5; print "  $n->{label}\n" }
} elsif ($tool eq 'lvs') { my ($n) = find($last); $n && $n->{type} eq 'lvm' or exit 5; my ($u) = up($n); print "  $u->{label}\n"
} elsif ($tool eq 'vgchange') { note(); exit 5 if ($set{stuck} // '') eq $last;
  my %pv = map { $_->{name} => 1 } grep { $_->{fs} eq 'LVM2_member' && $_->{label} eq $last } @n;
  @n = grep { !$pv{$_->{up}} } @n; save()
} elsif ($tool eq 'zpool') { if ($a[0] eq 'status') { print "\t    /dev/$_  ONLINE 0 0 0\n" for split / /, $set{pools} // '' } else { note() }
} elsif ($tool eq 'findmnt') { print $has{FSTYPE} ? $set{fs} : $set{source}, "\n"
} elsif ($tool eq 'dd') { note() }
`;

/** The model as the stand-ins keep it: a line per device. */
function write(server: FakeServer & { broken?: string; stuck?: string }): string {
  const rows: string[] = [];
  const set = (k: string, v: string) => rows.push(`@|${k}|${v}`);
  set('pools', (server.pools ?? []).join(' '));
  set('fs', server.root.fs);
  set('source', server.root.source);
  if (server.broken) set('broken', server.broken);
  if (server.stuck) set('stuck', server.stuck);
  const add = (name: string, type: string, up: string, d: FakeDisk) => {
    const all: Record<string, unknown> = { rm: 0, ro: 0, ...d, name, type, up };
    rows.push(COLUMNS.map((c) => String(all[c] ?? '')).join('|'));
    for (const x of d.on ?? []) add(x.name, x.type, name, { mount: x.mount });
    for (const [p, part] of Object.entries(d.parts ?? {})) add(p, 'part', name, part);
  };
  for (const [name, d] of Object.entries(server.disks)) add(name, 'disk', '', d);
  return `${rows.join('\n')}\n`;
}

export function diskSandbox(server: FakeServer, dir = mkdtempSync('/tmp/spx-')) {
  const root = join(dir, 'root');
  const bin = join(dir, 'bin');
  const ask = join(dir, 'ask');
  const model = join(dir, 'model');
  const log = join(dir, 'log');
  for (const d of [root, bin, ask]) mkdirSync(d, { recursive: true });
  writeFileSync(model, write(server));
  writeFileSync(log, '');
  const stub = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  for (const t of 'lsblk blkid wipefs pvs lvs vgchange zpool findmnt dd'.split(' ')) {
    writeFileSync(join(bin, t), TOOL);
    chmodSync(join(bin, t), 0o755);
  }
  stub('hostname', 'echo pve1');
  stub('readlink', 'echo "${@: -1}"');
  for (const t of ['blockdev', 'udevadm', 'vgs']) stub(t, 'exit 0');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, STRATAPROX_ROOT: root };
  const put = (path: string, content = '') => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  return {
    dir,
    bin,
    root,
    env,
    put,
    stub,
    /** What is on a device now, `null` when it is gone. */
    fsOf: (name: string): string | null => {
      const row = readFileSync(model, 'utf8')
        .split('\n')
        .map((l) => l.split('|'))
        .find((f) => f[0] === name);
      return row ? row[COLUMNS.indexOf('fs')]! : null;
    },
    /** Changes the server while the script waits. */
    change: (to: (m: FakeServer & { broken?: string; stuck?: string }) => void) => {
      const m = structuredClone(server);
      to(m);
      writeFileSync(model, write(m));
    },
    log: () => readFileSync(log, 'utf8').split('\n').filter(Boolean),
    bash: (script: string, args: string[] = []) =>
      spawnSync('bash', ['-s', '--', ...args], { env, input: script, encoding: 'utf8' }),
    /** Runs the script as the app does; `answer` gets the question's text. */
    async apply(script: string, answer: (text: string) => string | Promise<string>) {
      const file = join(dir, 'script.sh');
      writeFileSync(file, script);
      const p = spawn('bash', [file, '--apply'], { env: { ...env, STRATAPROX_ASK: ask } });
      let out = '';
      p.stdout.on('data', (c: Buffer) => (out += c.toString()));
      p.stderr.on('data', (c: Buffer) => (out += c.toString()));
      const ended = new Promise<number | null>((r) => p.on('exit', r));
      let code: number | null | undefined;
      void ended.then((c) => (code = c));
      const question = join(ask, 'question');
      while (code === undefined && !existsSync(question))
        await new Promise((r) => setTimeout(r, 25));
      let asked: string | null = null;
      if (code === undefined) {
        const [, kind, text] = readFileSync(question, 'utf8').trim().split(' ');
        asked = `${kind} ${Buffer.from(text!, 'base64').toString('utf8')}`;
        const reply = await answer(asked);
        writeFileSync(join(ask, 'answer-1'), reply);
      }
      code = await ended;
      return { code, out, asked };
    },
    done: () => rmSync(dir, { recursive: true, force: true }),
  };
}
