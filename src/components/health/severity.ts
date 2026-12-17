import { AlertOctagon, AlertTriangle, Info, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { Severity } from '../../engine/rulesEngine.ts';

export const SEVERITY_STYLE: Record<
  Severity | 'accepted',
  { icon: LucideIcon; label: string; text: string; border: string; chip: string }
> = {
  critical: {
    icon: AlertOctagon,
    label: 'Critical',
    text: 'text-red-600 dark:text-red-400',
    border: 'border-l-red-500',
    chip: 'bg-red-500/10 text-red-700 dark:text-red-300',
  },
  warning: {
    icon: AlertTriangle,
    label: 'Warning',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-l-amber-500',
    chip: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  info: {
    icon: Info,
    label: 'Recommendation',
    text: 'text-sky-600 dark:text-sky-400',
    border: 'border-l-sky-500',
    chip: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  accepted: {
    icon: ShieldCheck,
    label: 'Accepted risk',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-l-amber-500/60',
    chip: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  },
};

export function scoreVerdict(score: number, hasCritical: boolean) {
  const red = 'text-red-700 dark:text-red-400';
  if (hasCritical) return { label: 'Critical issues', color: '#ef4444', text: red };
  if (score >= 85)
    return { label: 'Healthy', color: '#10b981', text: 'text-emerald-700 dark:text-emerald-400' };
  if (score >= 60)
    return {
      label: 'Needs attention',
      color: '#f59e0b',
      text: 'text-amber-700 dark:text-amber-400',
    };
  return { label: 'At risk', color: '#ef4444', text: red };
}
