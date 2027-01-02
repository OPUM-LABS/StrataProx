// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TEXT_DATES } from '../../i18n/dates.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import type { ServerDisk, ServerFacts } from '../../model/serverFacts.ts';
import { formatTb } from '../cephCapacity.ts';
import { installedRamGb } from '../collector.ts';
import { formatGb } from '../computeSizing.ts';
import { diskState, plausible } from '../measuredWear.ts';
import { purposeOf } from '../realStorage.ts';
import { allNodes } from '../networkRenderer.ts';
import { heading, note, table, text, type Context } from './context.ts';
import type { Block } from './model.ts';

/**
 * The machines as read: model, serial number, disks and network cards, to find a part, to order
 * one, or to call the maker's support. A read from before a new installation still tells the
 * hardware. Nothing for servers that were never read.
 */
export function inventory({ config, project, locale }: Context): Block[] {
  const M = MESSAGES[locale];
  const t = M.engine.report.inventory;
  const num = M.common.num;
  const nodes = allNodes(config);
  const read = nodes.flatMap((n) => {
    const facts = (project.servers ?? {})[String(n.index)];
    return facts ? [{ name: facts.host || n.hostname, facts }] : [];
  });
  if (read.length === 0) return [];
  const date = (f: ServerFacts) => {
    const at = Date.parse(f.collectedAt);
    return Number.isNaN(at)
      ? '–'
      : new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(at);
  };
  const missing = nodes.filter((n) => !(project.servers ?? {})[String(n.index)]);
  const kind = (d: ServerDisk) =>
    d.transport === 'nvme' ? t.nvme : d.rotational ? t.hdd : `${d.transport.toUpperCase()} SSD`.trim(); // prettier-ignore
  const size = (bytes: number) =>
    bytes >= 1e12 ? num(formatTb(bytes / 1e12)) : `${Math.round(bytes / 1e9)} GB`;
  const disks = read.flatMap(({ name, facts }) =>
    facts.disks.map((d) => ({ name, facts, d, wear: plausible(d.wear ?? null, d.used) })),
  );
  /** One of them tells of trouble. */
  const ill = disks.some((x) => ['failing', 'worn', 'soon', 'errors'].includes(diskState(x.d)));
  const worn = disks.some((x) => x.wear?.used !== null && x.wear?.used !== undefined);
  const cards = read.flatMap(({ name, facts }) =>
    (facts.devices?.pci ?? [])
      .filter((d) => d.kind === 'gpu' || d.kind === 'accelerator' || d.kind === 'media')
      // The sound of a graphics card is no card of its own.
      .filter((d, _, all) => {
        const slot = d.address.replace(/\.\d$/, '');
        return all.find((x) => x.address.startsWith(slot)) === d;
      })
      .map((d) => [name, d.name, d.address]),
  );
  return [
    text(t.intro),
    ...(missing.length ? [note(t.missing(missing.map((n) => n.hostname).join(', ')))] : []),
    heading(2, t.servers),
    table(
      t.serversHead,
      read.map(({ name, facts: f }) => [
        [{ text: name, bold: true }],
        [f.hardware.vendor, f.hardware.product].filter(Boolean).join(' ') || '–',
        f.hardware.serial || '–',
        f.cpu ? `${Math.max(1, f.cpu.sockets)}× ${f.cpu.model}` : '–',
        f.memGib ? num(formatGb(installedRamGb(f.memGib))) : '–',
        f.hardware.bios || '–',
        f.pveVersion || '–',
        date(f),
      ]),
      true,
    ),
    ...(disks.length
      ? [
          heading(2, t.disks),
          table(
            [...t.disksHead, ...(worn ? [t.worn] : []), ...(ill ? [t.health] : [])],
            disks.map(({ name, facts, d, wear }) => [
              name,
              d.name,
              d.model || '–',
              d.serial || '–',
              size(d.sizeBytes),
              kind(d),
              purposeOf(
                config,
                read.map((r) => r.facts),
                facts,
                d.name,
                { system: M.storage.disks.system, cephOdd: t.cephOdd, cephLike: t.cephLike },
              ) || (d.used ? t.inUse : t.free),
              ...(worn ? [wear?.used == null ? '–' : `${num(String(wear.used))} %`] : []),
              ...(ill ? [M.storage.step.ssdWear.states[diskState(d)]] : []),
            ]),
            true,
          ),
        ]
      : []),
    heading(2, t.ports),
    table(
      t.portsHead,
      read.flatMap(({ name, facts }) =>
        facts.nics.map((n) => [
          name,
          n.name,
          n.mac || '–',
          n.maxMbps ? `${num(String(n.maxMbps / 1000))} GbE` : '–',
          [n.driver, n.firmware].filter(Boolean).join(', ') || '–',
        ]),
      ),
      true,
    ),
    ...(cards.length ? [heading(2, t.cards), table(t.cardsHead, cards)] : []),
  ];
}
