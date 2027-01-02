// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { useExpert } from '../../lib/expert.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

/** A block to run in a root shell of the machine itself, where nobody signs in with a password. */
export function ByHand({
  title,
  text,
  name,
  code,
  filename,
  children,
}: {
  title: string;
  text: string;
  /** Of the block. */
  name: string;
  code: string;
  filename: string;
  children?: ReactNode;
}) {
  const expert = useExpert();
  return (
    <details className="text-sm" open={expert || undefined}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-2 flex flex-col gap-3">
        <p className="text-slate-600 dark:text-slate-400">
          <InlineCode text={text} />
        </p>
        <CodeBlock title={name} code={code} filename={filename} foldable />
        {children}
      </div>
    </details>
  );
}
