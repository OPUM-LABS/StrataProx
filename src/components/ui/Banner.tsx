import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';

type Tone = 'error' | 'warning' | 'success' | 'info';

const TONES: Record<Tone, { box: string; Icon: typeof XCircle }> = {
  error: {
    box: 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200',
    Icon: XCircle,
  },
  warning: {
    box: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
    Icon: AlertTriangle,
  },
  info: {
    box: 'border-slate-300 bg-slate-50 text-slate-900 dark:border-slate-900 dark:bg-slate-950/60 dark:text-slate-200',
    Icon: Info,
  },
  success: {
    box: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200',
    Icon: CheckCircle2,
  },
};

interface BannerProps {
  tone: Tone;
  title: string;
  children?: ReactNode;
  onDismiss?: () => void;
}

export function Banner({ tone, title, children, onDismiss }: BannerProps) {
  const { box, Icon } = TONES[tone];
  const t = useT();
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-lg border px-4 py-3 text-sm ${box}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {children && <div className="mt-1 opacity-90">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="h-fit rounded p-0.5 opacity-70 hover:opacity-100"
          aria-label={t.app.ui.dismiss}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
