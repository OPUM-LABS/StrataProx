// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

const SPELLED: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** A file-name-safe form of the project name. */
export function fileSlug(name: string): string {
  // As German is written without umlauts; other accents just go.
  const spelled = name.replace(/[äöüß]/gi, (c) => SPELLED[c.toLowerCase()]!);
  const slug = spelled
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'proxmox-plan';
}
