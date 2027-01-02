// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { SwitchPlug } from '../../model/schema.ts';

/** What a port looks like: a jack with its notch, or a flat slot. */
export function PlugMark({ plug, className = '' }: { plug: SwitchPlug; className?: string }) {
  return (
    <svg
      viewBox="0 0 12 9"
      aria-hidden
      className={`h-[9px] w-3 shrink-0 fill-none stroke-current ${className}`}
      strokeWidth="1.2"
    >
      {plug === 'rj45' ? (
        <path d="M1.5 8.2V3.4H4V1.2h4v2.2h2.5V8.2z" />
      ) : (
        <>
          <rect x="0.7" y="2.2" width="10.6" height="5" rx="0.5" />
          <path d="M3 5h6" />
        </>
      )}
    </svg>
  );
}
