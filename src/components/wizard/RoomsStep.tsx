// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { QuietContext } from '../ui/short.ts';
import { PowerSection } from './PowerSection.tsx';
import { RoomsSection } from './RoomsSection.tsx';

/** Where everything stands, in which rack, and its power: after all that stands there is known. */
export function RoomsStep() {
  return (
    <QuietContext value={true}>
      <RoomsSection />
      <PowerSection />
    </QuietContext>
  );
}
