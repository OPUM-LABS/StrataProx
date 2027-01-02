// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { useExpert } from '../../lib/expert.ts';
import { copyBlocks, type StepCommands } from '../../lib/stepCommands.ts';
import { Commands } from '../ui/Commands.tsx';

/** The text of a step; in the expert view with its commands as blocks around it. */
export function CommandStep({
  commands,
  children,
}: {
  commands: StepCommands | undefined;
  children: ReactNode;
}) {
  const expert = useExpert();
  // The text keeps its width; a long command needs all there is, or its end goes unseen.
  const text = <div className="max-w-prose">{children}</div>;
  if (!expert || !commands || commands.looks.length + commands.acts.length === 0) return text;
  const { looks, acts } = copyBlocks(commands);
  return (
    <div className="flex flex-col gap-1.5 pb-1.5">
      {looks.map((c) => (
        <Commands key={c} text={c} className="" />
      ))}
      {text}
      {acts.map((c) => (
        <Commands key={c} text={c} className="" />
      ))}
    </div>
  );
}
