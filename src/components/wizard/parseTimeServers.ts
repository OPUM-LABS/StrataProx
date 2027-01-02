// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { NetworkSchema } from '../../model/schema.ts';

const parseList = zodParser(
  NetworkSchema.shape.addressing.shape.timeServers.unwrap(),
  (s: string) => [...new Set(s.split(/[\s,;]+/).filter(Boolean))],
);

/** Several in one field, as they are shown again: `192.0.2.1, ntp.example.com`. */
export const parseTimeServers = (text: string): ParseResult<string> => {
  const r = parseList(text);
  return r.ok ? { ok: true, value: r.value.join(', ') } : r;
};
/** undefined = none. */
export const timeServerList = (text: string): string[] | undefined => {
  const list = text.split(', ').filter(Boolean);
  return list.length > 0 ? list : undefined;
};
