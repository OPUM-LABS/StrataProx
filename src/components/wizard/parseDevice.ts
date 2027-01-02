// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { zodParser } from '../../lib/parsers.ts';
import { DeviceAddressSchema } from '../../model/schema.ts';

/** The address of a device beside the servers. 127.x is this very server: no other reaches it. */
export const parseDevice = zodParser(
  DeviceAddressSchema.refine((a) => !/^(127|0)\./.test(a), {
    error: 'Enter an address the servers reach, not 127.x',
  }),
);
