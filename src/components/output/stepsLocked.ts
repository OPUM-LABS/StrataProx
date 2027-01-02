// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createContext } from 'react';

/** The steps that are done belong to a deployment that has ended: their ticks are a record. */
export const StepsLocked = createContext(false);
