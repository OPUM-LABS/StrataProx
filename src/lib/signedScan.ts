// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { fileAddress, filesOf } from './fileApi.ts';
import { getAccess } from '../store/access.ts';
import { hasService } from './service.ts';

/** The paper with the signatures as it was added to the project, for the package; null = none. */
export async function signedScan(
  project: string,
  name: string,
  /** When the text that is signed was made: a scan from before shows another record. */
  since = '',
): Promise<{ name: string; data: Uint8Array } | null> {
  const customer = getAccess().projects[project]?.customer;
  if (!hasService || !customer) return null;
  const { files } = await filesOf(customer);
  const f = files.find((x) => x.record && x.project === project && !x.removed && x.at >= since);
  if (!f) return null;
  const r = await fetch(fileAddress(f));
  if (!r.ok) throw new Error(`file ${r.status}`);
  const end = /\.[a-z0-9]{2,5}$/i.exec(f.name)?.[0].toLowerCase() ?? '';
  return { name: `${name}${end}`, data: new Uint8Array(await r.arrayBuffer()) };
}
