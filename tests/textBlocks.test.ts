// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { asMarkdown, textBlocks } from '../src/lib/textBlocks.ts';
import { MESSAGES } from '../src/i18n/messages.ts';

describe('the text of a step', () => {
  it('has paragraphs, points and steps', () => {
    expect(textBlocks('Do this.\n- one\n- two\n\nThen:\n1. a\n2. b\nWell done.\nReally.')).toEqual([
      { kind: 'text', text: 'Do this.' },
      { kind: 'list', ordered: false, items: ['one', 'two'] },
      { kind: 'text', text: 'Then:' },
      { kind: 'list', ordered: true, items: ['a', 'b'] },
      { kind: 'text', text: 'Well done.\nReally.' },
    ]);
  });

  it('is left alone when it has none', () => {
    for (const text of ['One sentence. 1. is no list - nor is this.', '-5 °C', '10.0 GB per disk'])
      expect(textBlocks(text)).toEqual([{ kind: 'text', text }]);
  });

  it('counts its steps itself, whatever was left out in between', () => {
    expect(asMarkdown('1. a\n3. b\n7. c')).toEqual(['1. a\n2. b\n3. c']);
  });

  it('of the move is a guide and no wall of words, in both languages', () => {
    for (const { moves, engine } of Object.values(MESSAGES)) {
      const c = engine.checklist;
      const h = moves.how;
      const vm = { windows: 'new', tpm: true, appliance: false } as const;
      const all = [
        ...[c['migrate.prepare'].detail(true, true), c['migrate.connect'].detail],
        ...[c['migrate.waves'].detail(4, [2, 4]), c['migrate.after'].detail(true, true, true)],
        ...[c['migrate.finish'].detail, c['migrate.hyperv-prepare'].detail(true)],
        ...[c['migrate.hyperv-connect'].detail, c['migrate.hyperv-waves'].detail([2, 4])],
        ...[c['migrate.hyperv-after'].detail(true, true, true)],
        ...[c['migrate.hyperv-finish'].detail(true), c['migrate.pilot'].detail(true)],
        ...[h.prepare.vmware(vm), h.prepare.hyperv(vm), h.off.vmware, h.off.hyperv],
        ...[
          h.look('192.0.2.1', true),
          h.look('192.0.2.1', false),
          h.cd.text.vmware,
          h.cd.text.hyperv,
          h.goBackText.vmware,
          h.goBackText.hyperv,
        ],
        h.clicks({ id: '100', name: 'a', storage: 's', bridge: 'b', vlan: '4', windows: true, old: true, mac: true, tpm: true, on: 'Take pve2.' }), // prettier-ignore
      ];
      for (const text of all) {
        const blocks = textBlocks(text);
        expect(
          blocks.some((b) => b.kind === 'list' && b.items.length > 1),
          text,
        ).toBe(true);
        for (const b of blocks)
          for (const part of b.kind === 'text' ? [b.text] : b.items)
            expect(part.length, part).toBeLessThan(420);
      }
      // Both sides at once is what does the damage.
      expect(h.goBackText.vmware).toMatch(/never run it on both|nie auf beiden/i);
    }
  });
});
