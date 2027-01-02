// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { WizardStep } from './routes.ts';

/** The page of Design somebody was on last, for each project; until the app is opened again. */
const last = new Map<string, WizardStep>();

export const rememberStep = (project: string, step: WizardStep): void =>
  void last.set(project, step);
export const lastStep = (project: string): WizardStep | undefined => last.get(project);
