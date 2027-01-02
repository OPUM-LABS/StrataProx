// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';

type Tone = 'error' | 'warning' | 'success' | 'info';

const TONES: Record<Tone, { box: string; Icon: typeof XCircle; icon?: string }> = {
  error: {
    box: 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200',
    Icon: XCircle,
  },
  warning: {
    box: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
    Icon: AlertTriangle,
  },
  info: {
    box: 'border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200',
    Icon: Info,
    icon: 'text-blue-600 dark:text-blue-400',
  },
  success: {
    box: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200',
    Icon: CheckCircle2,
  },
};

interface BannerProps {
  tone: Tone;
  title: ReactNode;
  children?: ReactNode;
  onDismiss?: () => void;
  /** Comes into sight whenever this is another one: what went wrong stands at the top of the page. */
  shows?: unknown;
}

export function Banner({ tone, title, children, onDismiss, shows }: BannerProps) {
  const self = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shows) self.current?.scrollIntoView({ block: 'nearest' });
  }, [shows]);
  const { box, Icon, icon = '' } = TONES[tone];
  const t = useT();
  return (
    <div
      ref={self}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex scroll-mt-24 gap-3 rounded-lg border px-4 py-3 text-sm ${box}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${icon}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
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
