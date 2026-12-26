import { MESSAGES } from '../src/i18n/messages.ts';
import { describe, expect, it } from 'vitest';
import { summarizeOutput, asRunByApp } from '../src/lib/scriptOutput.ts';

const OUTPUT = `Reading package lists...
Install 2 updates now? [y/N] y
> apt-get -y full-upgrade
Reading package lists...
Setting up foo (1.2) ...

== Host names (/etc/hosts) ==
  backup: /etc/hosts.bak
+ /etc/hosts: written
  backup: /etc/hosts.strataprox.bak

== Network cards ==
= nic0 up
! Not on this server: nic4
  Present are: nic0 nic1

== Ceph ==
~ ceph.conf: would change
--- /etc/pve/ceph.conf
+++ /etc/pve/ceph.conf (StrataProx)
@@ -1,1 +1,2 @@
 [global]
+ mon_host = 1.2.3.4
-old
~ /etc/hosts: would change
    --- /etc/hosts
    +++ /etc/hosts (StrataProx)
    +192.0.2.1 pve1
> lab3: pveceph mon create
Pseudo output
  indented output

== Result ==
Changed: /etc/hosts
Nothing needed to change.
`;

describe('the summary of a script output', () => {
  const s = summarizeOutput(OUTPUT);

  it('groups the lines by their sections and counts problems and changes', () => {
    expect(s.map((x) => [x.title, x.problems, x.changes])).toEqual([
      ['', 0, 0],
      ['Host names (/etc/hosts)', 0, 1],
      ['Network cards', 1, 0],
      ['Ceph', 0, 2],
      ['Result', 0, 0],
    ]);
  });

  it('does not call a part right that was refused', () => {
    for (const { engine } of Object.values(MESSAGES)) {
      const { msg, sections } = engine.script;
      const out = [
        `== ${sections.upgrade} ==`,
        msg.upgradeHint,
        `== ${sections.hosts} ==`,
        '= /etc/hosts: unchanged',
        `== ${sections.done} ==`,
        msg.stillOpen.replace('%s', msg.open.updates),
      ].join('\n');
      expect(summarizeOutput(out).map((x) => x.open)).toEqual([true, false, true]);
    }
  });

  it('leaves out what a command prints, and keeps the details of a line', () => {
    expect(s[0]!.lines.map((l) => [l.mark, l.text])).toEqual([
      ['text', 'Reading package lists...'],
      ['text', 'Install 2 updates now? [y/N] y'],
      ['command', 'apt-get -y full-upgrade'],
    ]);
    expect(s[1]!.lines).toEqual([
      { mark: 'text', text: 'backup: /etc/hosts.bak', details: [] },
      {
        mark: 'change',
        text: '/etc/hosts: written',
        details: ['backup: /etc/hosts.strataprox.bak'],
      },
    ]);
    expect(s[2]!.lines[1]).toEqual({
      mark: 'problem',
      text: 'Not on this server: nic4',
      details: ['Present are: nic0 nic1'],
    });
    expect(s[3]!.lines.map((l) => l.mark)).toEqual(['change', 'change', 'command']);
    expect(s[3]!.lines[1]!.diff).toEqual([
      '--- /etc/hosts',
      '+++ /etc/hosts (StrataProx)',
      '+192.0.2.1 pve1',
    ]);
    // A diff belongs to its change, also its lines that look like marks.
    expect(s[3]!.lines[0]!.diff).toEqual([
      '--- /etc/pve/ceph.conf',
      '+++ /etc/pve/ceph.conf (StrataProx)',
      '@@ -1,1 +1,2 @@',
      ' [global]',
      '+ mon_host = 1.2.3.4',
      '-old',
    ]);
    expect(s[4]!.lines.map((l) => l.text)).toEqual([
      'Changed: /etc/hosts',
      'Nothing needed to change.',
    ]);
  });

  it('reads nothing into an empty output', () => {
    expect(summarizeOutput('')).toEqual([]);
  });
});

describe('the output of a script the app runs', () => {
  it('asks nobody to tick what is ticked by itself', () => {
    const { script, clusterScript } = MESSAGES.en.engine;
    const out = `Changed: /etc/hosts\n${script.msg.tick}\n${MESSAGES.de.engine.script.msg.tick}\n`;
    expect(asRunByApp(out)).toBe('Changed: /etc/hosts\n');
    expect(asRunByApp(`${JSON.stringify(clusterScript)}`)).toContain('"Done."');
  });
});
