// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { create } from 'zustand';

/** What was just finished on a page that led here: said once, where one arrives. */
export const useNotice = create<{ text: string; say: (text: string) => void }>((set) => ({
  text: '',
  say: (text) => set({ text }),
}));
