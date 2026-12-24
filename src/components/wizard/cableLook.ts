import type { CableOf } from '../../engine/switchFaces.ts';

/** As in the picture of the documents (engine/switchFaces.ts); the words beside it tell it too. */
export const CABLE_LOOK: Record<CableOf, string> = {
  server: 'border-slate-400 bg-slate-200 dark:border-slate-600 dark:bg-slate-800',
  device: 'border-blue-400 bg-blue-100 dark:border-blue-800 dark:bg-blue-950',
  mgmt: 'border-amber-500/60 bg-amber-100 dark:border-amber-800 dark:bg-amber-950/70',
  peer: 'border-violet-400 bg-violet-100 dark:border-violet-800 dark:bg-violet-950',
  own: 'border-dashed border-slate-400 bg-white dark:border-slate-500 dark:bg-slate-950',
};
