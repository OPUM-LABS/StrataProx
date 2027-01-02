// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

/** What goes wrong most after a move. */
export function MoveHelp() {
  const h = useT().moves.help;
  return (
    <FormSection id="moves-help" title={h.title} description={h.text}>
      {Object.entries(h.items).map(([id, item]) => (
        <Fold key={id} title={item.title}>
          <ol className="flex max-w-3xl list-decimal flex-col gap-1.5 pl-5 text-sm">
            {item.steps.map((s) => (
              <li key={s}>
                <InlineCode text={s} />
              </li>
            ))}
          </ol>
        </Fold>
      ))}
    </FormSection>
  );
}
