// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BootDisks } from '../engine/answerFile.ts';

/** Whether the machine is a VM of Proxmox VE or plain QEMU, by what its installer sent. */
export const isQemu = (m: { vendor: string; model: string }) =>
  /qemu/i.test(m.vendor) || /qemu|^standard pc\b/i.test(m.model);

/**
 * Examples for the boot disks, to take with a click. The installer sends no disks, so none of
 * these is read from the machine; they only fit its kind and how many disks the plan needs.
 */
export function diskExamples(
  property: BootDisks['property'],
  qemu: boolean,
  mirror: boolean,
): string[] {
  if (property === 'list') {
    const other = qemu ? ['vda', 'vdb'] : ['nvme0n1', 'nvme1n1'];
    return [['sda', 'sdb'], other].map((p) => (mirror ? p.join(' ') : p[0]!));
  }
  if (property === 'ID_MODEL') return qemu ? ['QEMU_HARDDISK'] : ['*BOSS*', 'Samsung_SSD_*'];
  return qemu ? ['*drive-scsi0'] : ['S3Z*'];
}
