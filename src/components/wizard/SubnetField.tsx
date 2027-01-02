// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useLocale, useT } from '../../i18n/index.ts';
import { subnetUsed } from '../../engine/networkUse.ts';
import { networkCidr } from '../../lib/ipv4.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { useProject } from '../../store/projectStore.ts';
import { TextField } from './NetworkFields.tsx';

/**
 * The addresses of a network. One address with its length is no network: which one is meant is
 * said, and a click takes it.
 */
export function SubnetField({
  row,
  value,
  parse,
  onCommit,
  ...field
}: {
  /** Its line in the table; with it, another network of the VMs cannot have the same addresses. */
  row?: string;
  hint?: string;
  field?: string | undefined;
  of: string;
  value: string;
  parse: (text: string) => ParseResult<string>;
  onCommit: (subnet: string) => void;
  placeholder?: string;
}) {
  const T = useT().wizard;
  const t = T.guestVlans;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const whole = (text: string): string | null => {
    const r = parse(text);
    // What is there already is not complained about.
    if (!r.ok || !r.value || text.trim() === value) return null;
    const subnet = networkCidr(r.value);
    return subnet === r.value ? null : subnet;
  };
  return (
    <TextField
      label={T.network.colSubnet}
      {...field}
      value={value}
      parse={(text) => {
        const r = parse(text);
        const subnet = whole(text);
        if (subnet) return { ok: false, error: t.notANetwork(subnet) };
        const by = r.ok && r.value && row && r.value !== value ? subnetUsed(config, r.value, row, locale) : null; // prettier-ignore
        return by ? { ok: false, error: t.subnetTaken(by) } : r;
      }}
      offer={(text) => {
        const subnet = whole(text);
        return subnet ? { label: t.useSubnet(subnet), run: () => onCommit(subnet) } : null;
      }}
      onCommit={onCommit}
      mono
    />
  );
}
