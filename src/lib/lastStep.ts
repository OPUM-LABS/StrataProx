import type { WizardStep } from './routes.ts';

/** The page of Design somebody was on last, for each project; until the app is opened again. */
const last = new Map<string, WizardStep>();

export const rememberStep = (project: string, step: WizardStep): void =>
  void last.set(project, step);
export const lastStep = (project: string): WizardStep | undefined => last.get(project);
