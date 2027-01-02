// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { create } from 'zustand';
import type { Traffic } from '../engine/topology.ts';

/**
 * What is highlighted in the live topology and the port overview together: pointing at a link
 * or a kind of traffic in one shows it in the other, as both use the same colours. Not saved.
 */
export const useHighlight = create<{
  /** Kept highlighted by a click on the legend. */
  pinned: Traffic | null;
  /** Under the pointer or focused. */
  preview: Traffic | null;
  /** A link by its name, or `mesh`. */
  link: string | null;
  pin: (traffic: Traffic | null) => void;
  show: (traffic: Traffic | null) => void;
  point: (link: string | null) => void;
}>()((set) => ({
  pinned: null,
  preview: null,
  link: null,
  pin: (pinned) => set({ pinned }),
  show: (preview) => set({ preview }),
  point: (link) => set({ link }),
}));
