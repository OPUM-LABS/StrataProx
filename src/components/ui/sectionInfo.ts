// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createContext } from 'react';

/** What a page knows about one of its sections, shown while it is folded. */
export interface SectionInfo {
  /** The answers in it, in one line. */
  text: string;
  /** Nothing in it was changed. */
  isDefault: boolean;
  /** Not one of the main questions: it starts folded. */
  folded: boolean;
}

/** By section id; a section the page says nothing about is as it is. */
export const SectionInfoContext = createContext<Readonly<Record<string, SectionInfo>>>({});
