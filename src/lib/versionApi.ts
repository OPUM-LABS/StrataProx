// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { postJson, readJson } from './serviceApi.ts';
import type { VersionState } from './versionTypes.ts';

/** Which StrataProx this is, and whether there is a newer one (service/updates.ts). */
export const versionState = () => readJson<VersionState>('version');
/** Looks at once when it is switched on. */
export const lookForNewer = (on: boolean) => postJson<VersionState>('version', { on });
export const lookNow = () => postJson<VersionState>('version/look', {});
