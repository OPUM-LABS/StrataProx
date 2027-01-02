// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { HOST_DEVICES, hostName, patternDeviceName, patternName } from '../../model/naming.ts';
import { DeviceLabelSchema, HostLabelSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const orEmpty =
  (parse: (text: string) => ReturnType<ReturnType<typeof zodParser<string>>>) => (text: string) =>
    // prettier-ignore
    text.trim() === '' ? ({ ok: true, value: '' } as const) : parse(text.trim());
const parseHost = orEmpty((text) => zodParser(HostLabelSchema)(text.toLowerCase()));
const parseLabel = orEmpty(zodParser(DeviceLabelSchema));

/**
 * The name of a server (`server-1`) or any other device, wherever it is shown. What runs an
 * operating system has a host name, all others whatever is on their label.
 */
export function DeviceNameInput({
  deviceKey,
  label,
  id,
  describedBy,
}: {
  deviceKey: string;
  /** What it is, for screen readers. */
  label: string;
  id?: string;
  describedBy?: string | undefined;
}) {
  const s = useT().wizard.names;
  const config = useProject((st) => st.config);
  const set = useProject((st) => st.setDeviceName);
  const node = Number(/^server-(\d+)$/.exec(deviceKey)?.[1] ?? 0);
  const fallback = node ? patternName(config, node) : patternDeviceName(config, deviceKey);
  const own = node
    ? hostName(config, node) === fallback
      ? ''
      : hostName(config, node)
    : (config.network.naming.devices?.[deviceKey] ?? '');
  return (
    <ValidatedInput
      {...(id ? { id } : {})}
      {...(describedBy ? { describedBy } : {})}
      value={own}
      parse={node || HOST_DEVICES.has(deviceKey) ? parseHost : parseLabel}
      onCommit={(name) => set(deviceKey, name)}
      placeholder={fallback ?? s.noName}
      ariaLabel={s.nameOf(label)}
      mono
    />
  );
}
